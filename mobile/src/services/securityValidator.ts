/**
 * SecurityValidator: Comprehensive validation and sanitization for SnapDrop.
 * Follows OWASP MASVS guidelines for input validation, SSRF defense,
 * path-traversal protection, and media signature verification.
 */

const MAX_URL_LENGTH = 2048;
const MAX_FILENAME_LENGTH = 36;
const ALLOWED_EXTENSIONS = new Set([
  "mp4",
  "mp3",
  "m4a",
  "jpg",
  "jpeg",
  "png",
  "webp",
]);

// Private and local IP ranges to protect against SSRF (Server-Side Request Forgery)
const FORBIDDEN_IP_PATTERNS = [
  /^localhost$/i,
  /^127\.\d+\.\d+\.\d+$/, // Loopback
  /^169\.254\.\d+\.\d+$/, // Link-local / Cloud metadata (169.254.169.254)
  /^10\.\d+\.\d+\.\d+$/, // RFC1918 Private
  /^192\.168\.\d+\.\d+$/, // RFC1918 Private
  /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/, // RFC1918 Private
  /^0\.0\.0\.0$/,
  /^::1$/, // IPv6 loopback
  /^fe80:/i, // IPv6 link-local
];

// Valid registered domains for supported platforms
const SUPPORTED_PLATFORM_DOMAINS = [
  /(^|\.)vimeo\.com$/i,
  /(^|\.)dailymotion\.com$/i,
  /^dai\.ly$/i,
  /(^|\.)bilibili\.com$/i,
  /^b23\.tv$/i,
  /(^|\.)youtube\.com$/i,
  /^youtu\.be$/i,
  /(^|\.)instagram\.com$/i,
  /^instagr\.am$/i,
  /(^|\.)tiktok\.com$/i,
  /(^|\.)facebook\.com$/i,
  /^fb\.watch$/i,
  /^fb\.com$/i,
  /(^|\.)twitter\.com$/i,
  /(^|\.)x\.com$/i,
  /^t\.co$/i,
  /(^|\.)pinterest\.[a-z]{2,}(\.[a-z]{2})?$/i,
  /^pin\.it$/i,
  /(^|\.)reddit\.com$/i,
  /^redd\.it$/i,
  /(^|\.)threads\.net$/i,
  /(^|\.)linkedin\.com$/i,
  /(^|\.)twitch\.tv$/i,
  /(^|\.)snapchat\.com$/i,
  /(^|\.)threads\.com$/i,
];

export const SecurityValidator = {
  /**
   * Validates and cleans incoming URLs from Share Sheet, Clipboard, or user input.
   * Prevents SSRF, malformed schemes, overly long payloads, and non-social links.
   */
  validateIncomingUrl(rawUrl: string): {
    isValid: boolean;
    cleanUrl?: string;
    error?: string;
  } {
    if (!rawUrl || typeof rawUrl !== "string") {
      return { isValid: false, error: "Empty or invalid URL provided." };
    }

    const trimmed = rawUrl.trim();

    // 1. Length boundary
    if (trimmed.length > MAX_URL_LENGTH) {
      return {
        isValid: false,
        error: "URL exceeds maximum permitted length (2048 characters).",
      };
    }

    // 2. Reject control characters (CR, LF, NULL, tabs, etc.)
    if (/[\x00-\x1F\x7F]/.test(trimmed)) {
      return {
        isValid: false,
        error: "URL contains forbidden control characters.",
      };
    }

    // 3. Auto-prefix https if scheme is missing
    let candidate = trimmed;
    if (!candidate.startsWith("http://") && !candidate.startsWith("https://")) {
      candidate = `https://${candidate}`;
    }

    // 4. Strict URL structure parsing
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      return { isValid: false, error: "Malformed URL format." };
    }

    // 5. Scheme whitelist: Only HTTP/HTTPS permitted
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        isValid: false,
        error: `Scheme '${parsed.protocol}' is not allowed. Only HTTPS is supported.`,
      };
    }

    const hostname = parsed.hostname.toLowerCase();

    if (hostname === "open.spotify.com" || hostname === "spotify.com") {
      return {
        isValid: false,
        error: "Spotify songs cannot be saved as MP3 from a Spotify link. Use Spotify's own offline download in the Spotify app.",
      };
    }

    // 6. Anti-SSRF check: Reject local, loopback, or private IP addresses
    for (const pattern of FORBIDDEN_IP_PATTERNS) {
      if (pattern.test(hostname)) {
        return {
          isValid: false,
          error:
            "Requests to private or internal network addresses are blocked.",
        };
      }
    }

    // 7. Verify hostname matches supported platforms
    const matchesSupported = SUPPORTED_PLATFORM_DOMAINS.some((regex) =>
      regex.test(hostname),
    );

    if (!matchesSupported) {
      return {
        isValid: false,
        error: `Domain '${hostname}' is not a supported social platform (YouTube, Instagram, TikTok, Facebook, Twitter/X, Pinterest, Reddit, Twitch, Snapchat).`,
      };
    }

    return { isValid: true, cleanUrl: parsed.toString() };
  },

  /**
   * Sanitizes media file extensions to prevent path traversal and arbitrary file types.
   */
  sanitizeExtension(
    ext?: string,
    defaultType: "video" | "audio" | "image" = "video",
  ): string {
    if (!ext || typeof ext !== "string") {
      return defaultType === "audio"
        ? "mp3"
        : defaultType === "image"
          ? "jpg"
          : "mp4";
    }

    const cleaned = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (ALLOWED_EXTENSIONS.has(cleaned)) {
      return cleaned;
    }

    return defaultType === "audio"
      ? "mp3"
      : defaultType === "image"
        ? "jpg"
        : "mp4";
  },

  /**
   * Sanitizes file names to eliminate directory traversal characters (../, /, \, %00).
   */
  sanitizeFileName(rawTitle?: string, fallback = "media"): string {
    if (!rawTitle || typeof rawTitle !== "string") {
      return fallback;
    }

    // Remove path separators, directory markers, control characters
    const safe = rawTitle
      .replace(/\.\.+/g, "_")
      .replace(/[\\/\x00-\x1F\x7F]/g, "_")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/^_+|_+$/g, "")
      .substring(0, MAX_FILENAME_LENGTH);

    return safe || fallback;
  },

  /**
   * Inspects magic bytes from the initial slice of a downloaded file to confirm
   * that it is genuine media and NOT an HTML error page (e.g. 502/504) or JSON error.
   */
  verifyFileIntegrity(
    base64Header: string,
    expectedType: "video" | "audio" | "image",
  ): { isValid: boolean; detectedType?: string; error?: string } {
    if (!base64Header || base64Header.length < 8) {
      return { isValid: false, error: "File header is empty or too short." };
    }

    let asciiHeader = "";
    try {
      if (typeof atob === "function") {
        asciiHeader = atob(base64Header.substring(0, 48));
      } else {
        const b64 = base64Header.substring(0, 48);
        const chars =
          "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
        for (let i = 0; i < b64.length; i += 4) {
          const enc1 = chars.indexOf(b64.charAt(i));
          const enc2 = chars.indexOf(b64.charAt(i + 1));
          const enc3 = chars.indexOf(b64.charAt(i + 2));
          const enc4 = chars.indexOf(b64.charAt(i + 3));
          const chr1 = (enc1 << 2) | (enc2 >> 4);
          const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
          const chr3 = ((enc3 & 3) << 6) | enc4;
          if (enc1 >= 0 && enc2 >= 0) asciiHeader += String.fromCharCode(chr1);
          if (enc3 >= 0 && enc3 !== 64)
            asciiHeader += String.fromCharCode(chr2);
          if (enc4 >= 0 && enc4 !== 64)
            asciiHeader += String.fromCharCode(chr3);
        }
      }
    } catch {
      asciiHeader = base64Header;
    }

    // 1. Detect if downloaded file is an HTML or JSON error page from server / CDN
    const lower = asciiHeader.toLowerCase();
    if (
      lower.includes("<!doctype") ||
      lower.includes("<html") ||
      lower.includes("<body") ||
      lower.includes("<head") ||
      lower.includes('{"detail":') ||
      lower.includes('{"error":') ||
      lower.includes("502 bad gateway")
    ) {
      return {
        isValid: false,
        error: "Server returned an HTML or error response instead of media.",
      };
    }

    // 2. Validate MP4: Contains "ftyp" in bytes 4..12
    if (expectedType === "video") {
      if (
        asciiHeader.includes("ftyp") ||
        asciiHeader.includes("moov") ||
        asciiHeader.includes("mdat")
      ) {
        return { isValid: true, detectedType: "mp4" };
      }
      // WebM video
      if (
        asciiHeader.startsWith("\x1A\x45\xDF\xA3") ||
        base64Header.startsWith("GkXf")
      ) {
        return { isValid: true, detectedType: "webm" };
      }
      return {
        isValid: false,
        error: "Downloaded file is not a valid video stream.",
      };
    }

    // 3. Validate Audio: MP3 starts with ID3 header or MPEG sync word (0xFF 0xFB/F3/F2)
    if (expectedType === "audio") {
      if (asciiHeader.startsWith("ID3") || base64Header.startsWith("SUQz")) {
        return { isValid: true, detectedType: "mp3" };
      }
      if (asciiHeader.length >= 2) {
        const b0 = asciiHeader.charCodeAt(0);
        const b1 = asciiHeader.charCodeAt(1);
        if (b0 === 0xff && (b1 & 0xe0) === 0xe0) {
          return { isValid: true, detectedType: "mp3" };
        }
      }
      // M4A / AAC with ftyp
      if (asciiHeader.includes("ftyp")) {
        return { isValid: true, detectedType: "m4a" };
      }
      return {
        isValid: false,
        error: "Downloaded file is not a valid audio format.",
      };
    }

    // 4. Validate Image: JPEG, PNG, WebP
    if (expectedType === "image") {
      // JPEG: 0xFF 0xD8 0xFF
      if (base64Header.startsWith("/9j/")) {
        return { isValid: true, detectedType: "jpg" };
      }
      // PNG: 0x89 0x50 0x4E 0x47
      if (base64Header.startsWith("iVBORw0KGgo")) {
        return { isValid: true, detectedType: "png" };
      }
      // WebP: RIFF ... WEBP
      if (asciiHeader.startsWith("RIFF") && asciiHeader.includes("WEBP")) {
        return { isValid: true, detectedType: "webp" };
      }
      return {
        isValid: false,
        error: "Downloaded file is not a valid image format.",
      };
    }

    return { isValid: true };
  },
};
