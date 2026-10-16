import Constants from "expo-constants";
import { StorageService, defaultSettings } from "./storage";
import { SecurityValidator } from "./securityValidator";

export interface ExtractedFormat {
  format_id: string;
  label: string;
  quality: string;
  ext: string;
  filesize: string;
  type: "video" | "audio" | "video_mux" | "image";
  url?: string;
  video_url?: string;
  audio_url?: string;
  direct: boolean;
  requires_proxy?: boolean;
  headers?: Record<string, string>;
}

export interface ExtractedMedia {
  type: "video" | "carousel" | "image";
  platform: string;
  title: string;
  uploader?: string;
  thumbnail?: string;
  duration?: string;
  formats?: ExtractedFormat[];
  items?: Array<{
    id: string;
    type: "video" | "image";
    title: string;
    url: string;
    thumbnail?: string;
    width?: number;
    height?: number;
    requires_proxy?: boolean;
    headers?: Record<string, string>;
  }>;
}

export const ApiService = {
  async getBackendUrl(): Promise<string> {
    const settings = await StorageService.getSettings();
    let url = settings.backendUrl;

    // If url points to 127.0.0.1 or localhost on a physical mobile device:
    if (url.includes("127.0.0.1") || url.includes("localhost")) {
      const debuggerHost =
        Constants.expoConfig?.hostUri ||
        (Constants as any).manifest?.debuggerHost ||
        (Constants as any).manifest2?.extra?.expoClient?.hostUri;
      if (debuggerHost) {
        const hostIp = debuggerHost.split(":")[0];
        if (hostIp && hostIp !== "localhost" && hostIp !== "127.0.0.1") {
          return `http://${hostIp}:8000`;
        }
      }
      // On real device where 127.0.0.1 is unreachable, fall back to live Render backend
      return "https://snapdrop-yu8c.onrender.com";
    }

    return url.replace(/\/+$/, "");
  },

  /**
   * Fire-and-forget proactive heartbeat to wake up Render backend from idle before user clicks search.
   */
  async pingBackend(): Promise<boolean> {
    try {
      const baseUrl = await this.getBackendUrl();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`${baseUrl}/api/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return res.ok;
    } catch {
      return false;
    }
  },

  async extractInfo(
    targetUrl: string,
    maxRetries = 2,
  ): Promise<ExtractedMedia> {
    // 1. Strict client-side validation against SSRF and malformed schemes before network call
    const validation = SecurityValidator.validateIncomingUrl(targetUrl);
    if (!validation.isValid || !validation.cleanUrl) {
      throw new Error(validation.error || "Invalid link provided.");
    }

    const verifiedUrl = validation.cleanUrl;
    const baseUrl = await this.getBackendUrl();
    let lastError: any = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const controller = new AbortController();
        // Generous 65s timeout to survive Render cold-start wakeups
        const timeoutId = setTimeout(() => controller.abort(), 65000);

        const response = await fetch(`${baseUrl}/api/extract`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ url: verifiedUrl }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const data = await response.json();
        if (!response.ok) {
          throw new Error(
            data.detail || "Failed to extract media information.",
          );
        }
        return data as ExtractedMedia;
      } catch (err: any) {
        lastError = err;
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
      }
    }

    throw new Error(
      lastError?.message ||
        "Could not connect to downloader server. If the server was sleeping, please retry in a few seconds.",
    );
  },

  async getDownloadUrl(
    format: ExtractedFormat,
    title: string,
    forceProxy = false,
  ): Promise<string> {
    // Direct Fast-Path (SnapTube style CDN download without routing through Render bandwidth)
    if (!forceProxy && format.requires_proxy === false && format.url) {
      return format.url;
    }

    const baseUrl = await this.getBackendUrl();
    const safeTitle = SecurityValidator.sanitizeFileName(
      title,
      format.type === "audio"
        ? "audio"
        : format.type === "image"
          ? "photo"
          : "video",
    );
    const safeQuality = SecurityValidator.sanitizeFileName(
      format.quality || "HD",
      "media",
    );

    // 1. Video + Audio Muxing (for YouTube 1080p/4K DASH streams, Reddit v.redd.it)
    if (format.type === "video_mux" && format.video_url && format.audio_url) {
      const vUrl = encodeURIComponent(format.video_url);
      const aUrl = encodeURIComponent(format.audio_url);
      const fname = `${safeTitle}_${safeQuality}.mp4`;
      return `${baseUrl}/api/stream?video_url=${vUrl}&audio_url=${aUrl}&filename=${encodeURIComponent(fname)}&type=video`;
    }

    // 2. Direct Progressive Stream (Instagram Reels, TikTok, Facebook, Audio MP3, HD Images, YouTube 720p)
    const directUrl = format.url || format.video_url;
    if (directUrl) {
      const mUrl = encodeURIComponent(directUrl);
      const ext = SecurityValidator.sanitizeExtension(
        format.ext,
        format.type === "audio"
          ? "audio"
          : format.type === "image"
            ? "image"
            : "video",
      );
      const fname = `${safeTitle}_${safeQuality}.${ext}`;
      return `${baseUrl}/api/stream?url=${mUrl}&filename=${encodeURIComponent(fname)}&type=${format.type}`;
    }

    throw new Error("Invalid format configuration for download.");
  },

  async getBackendProxyUrl(
    format: ExtractedFormat,
    title: string,
  ): Promise<string> {
    return this.getDownloadUrl(format, title, true);
  },

  async getStreamProxyUrl(
    mediaUrl: string,
    filename: string,
    type: "video" | "audio" | "image" = "image",
  ): Promise<string> {
    const baseUrl = await this.getBackendUrl();
    const safeName = SecurityValidator.sanitizeFileName(filename, "download");
    return `${baseUrl}/api/stream?url=${encodeURIComponent(mediaUrl)}&filename=${encodeURIComponent(safeName)}&type=${type}`;
  },
};
