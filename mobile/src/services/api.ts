import Constants from "expo-constants";
import { Platform } from "react-native";
import { StorageService } from "./storage";
import { SecurityValidator } from "./securityValidator";
import { extractLocally } from "./localExtractor";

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
  badge?: string;
  description?: string;
  bitrate?: string;
}

export interface ExtractedMedia {
  type: "video" | "carousel" | "image";
  platform: string;
  title: string;
  uploader?: string;
  thumbnail?: string;
  duration?: string;
  formats?: ExtractedFormat[];
  items?: {
    id: string;
    type: "video" | "image";
    title: string;
    url: string;
    thumbnail?: string;
    width?: number;
    height?: number;
    requires_proxy?: boolean;
    headers?: Record<string, string>;
  }[];
}

let cachedActiveBackend: string | null = null;
let lastHealthCheck = 0;

export const ApiService = {
  async getBackendUrl(): Promise<string> {
    const now = Date.now();
    if (cachedActiveBackend && now - lastHealthCheck < 30000) {
      return cachedActiveBackend;
    }

    // 1. Check local reverse-port / ADB reverse / emulator endpoints first (high speed, no cloud rate limits)
    const localCandidates: string[] = __DEV__ ? [
      "http://127.0.0.1:8000",
      "http://localhost:8000",
    ] : [];

    const debuggerHost =
      Constants.expoConfig?.hostUri ||
      (Constants as any).manifest?.debuggerHost ||
      (Constants as any).manifest2?.extra?.expoClient?.hostUri;
    if (__DEV__ && debuggerHost) {
      const hostIp = debuggerHost.split(":")[0];
      if (hostIp && hostIp !== "localhost" && hostIp !== "127.0.0.1") {
        localCandidates.unshift(`http://${hostIp}:8000`);
      }
    }

    for (const candidate of localCandidates) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 700);
        const res = await fetch(`${candidate}/api/health`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          cachedActiveBackend = candidate;
          lastHealthCheck = now;
          return candidate;
        }
      } catch {
        // Probe next candidate
      }
    }

    // 2. Fall back to settings or cloud backend
    const settings = await StorageService.getSettings();
    let fallback =
      settings.backendUrl || "https://snapdrop-api-production.up.railway.app";
    if (fallback.includes("127.0.0.1") || fallback.includes("localhost")) {
      fallback = "https://snapdrop-api-production.up.railway.app";
    }
    cachedActiveBackend = fallback.replace(/\/+$/, "");
    lastHealthCheck = now;
    return cachedActiveBackend;
  },

  /**
   * Fire-and-forget proactive heartbeat to wake up backend before user clicks search.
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
    if (Platform.OS === "android") {
      const local = await extractLocally(verifiedUrl);
      if (local) return local;
    }
    const primaryUrl = await this.getBackendUrl();

    // Prepare failover endpoints in case primary is rate-limited or sleeping
    const candidateEndpoints = [primaryUrl];
    if (primaryUrl !== "https://snapdrop-api-production.up.railway.app") {
      candidateEndpoints.push("https://snapdrop-api-production.up.railway.app");
    }

    let lastError: any = null;

    for (const baseUrl of candidateEndpoints) {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const controller = new AbortController();
          // Allow time for backend cold starts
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

          cachedActiveBackend = baseUrl;
          lastHealthCheck = Date.now();
          if (data.duration === "00:00" || data.duration === "0:00") {
            delete data.duration;
          }
          return data as ExtractedMedia;
        } catch (err: any) {
          lastError = err;
          const msg = (err?.message || "").toLowerCase();
          // If rate-limited or login page blocked on this endpoint, immediately try next endpoint
          if (
            msg.includes("rate-limit") ||
            msg.includes("login") ||
            msg.includes("authentication") ||
            msg.includes("sign in") ||
            msg.includes("bot") ||
            msg.includes("redirected to the login page")
          ) {
            break;
          }
          if (attempt < maxRetries) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
          }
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
    sourceUrl?: string,
  ): Promise<string> {
    // Device-compatible progressive files can be fetched without contacting our backend.
    if (!forceProxy && format.requires_proxy === false && format.url &&
        (format.type === "video" || format.type === "image" ||
          (format.type === "audio" && new RegExp(`\\.${SecurityValidator.sanitizeExtension(format.ext, "audio")}(?:[?#]|$)`, "i").test(format.url)))) {
      return format.url;
    }
    if (sourceUrl && format.type !== "audio" && format.type !== "image" &&
        /(^|\.)(youtube\.com|youtu\.be)$/i.test(new URL(sourceUrl).hostname)) {
      const baseUrl = await this.getBackendUrl();
      const filename = `${SecurityValidator.sanitizeFileName(title, "video")}.mp4`;
      return `${baseUrl}/api/youtube/download?source_url=${encodeURIComponent(sourceUrl)}&format_id=${encodeURIComponent(format.format_id)}&filename=${encodeURIComponent(filename)}`;
    }
    // Direct Fast-Path (SnapTube style CDN download without routing through Render bandwidth)
    if (
      !forceProxy &&
      format.type !== "audio" &&
      format.requires_proxy === false &&
      format.url
    ) {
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
      const bitrateParam = format.bitrate
        ? `&bitrate=${encodeURIComponent(format.bitrate)}`
        : "";
      return `${baseUrl}/api/stream?url=${mUrl}&filename=${encodeURIComponent(fname)}&type=${format.type}${bitrateParam}`;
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
    // Keep the media extension: the backend uses it for Content-Type and
    // gallery indexing. sanitizeFileName deliberately removes dots.
    const extension = filename.match(/\.([a-z0-9]+)$/i)?.[1];
    const safeExtension = SecurityValidator.sanitizeExtension(extension, type);
    const stem = extension
      ? filename.slice(0, -(extension.length + 1))
      : filename;
    const safeName = `${SecurityValidator.sanitizeFileName(stem, "download")}.${safeExtension}`;
    return `${baseUrl}/api/stream?url=${encodeURIComponent(mediaUrl)}&filename=${encodeURIComponent(safeName)}&type=${type}`;
  },
};
