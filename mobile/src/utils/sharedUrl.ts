import { SecurityValidator } from "../services/securityValidator";

/** Parse a shared message or deep link into a supported public media URL. */
export function extractSupportedMediaUrl(text: string): string | null {
  if (!text) return null;
  // Filter out internal Expo / Metro development launcher URLs
  if (
    text.includes("expo-development-client") ||
    text.includes("expo-auth-session") ||
    text.includes(":8081") ||
    text.includes("localhost") ||
    text.includes("127.0.0.1") ||
    text.includes("exp+") ||
    text.includes("10.211.") ||
    text.includes("192.168.")
  ) {
    return null;
  }

  // 1. Try regex extraction of fetchUrl, url, or text query parameter from text
  let candidate: string | null = null;
  const paramMatch = text.match(/[?&](?:fetchUrl|url|text)=([^&]+)/i);
  if (paramMatch && paramMatch[1]) {
    try {
      candidate = decodeURIComponent(paramMatch[1]);
    } catch {
      candidate = paramMatch[1];
    }
  }

  // 2. Try URL searchParams
  if (!candidate) {
    try {
      const parsed = new URL(text);
      candidate =
        parsed.searchParams.get("fetchUrl") ||
        parsed.searchParams.get("url") ||
        parsed.searchParams.get("text") ||
        null;
    } catch {}
  }

  // 3. If candidate contains surrounding text (e.g. "Check out https://..."), extract the URL
  if (candidate) {
    const match = candidate.match(/https?:\/\/[^\s"'>]+/);
    if (match) {
      candidate = match[0];
    }
  }

  // 4. Fallback: decode text and scan for any https?://
  if (!candidate) {
    let decoded = text;
    try {
      decoded = decodeURIComponent(text);
    } catch {}
    const match = decoded.match(/https?:\/\/[^\s"'>]+/);
    candidate = match ? match[0] : null;
  }

  // 5. Fallback: scan for domain-like text (e.g. instagram.com/reel/..., pin.it/...)
  if (!candidate) {
    const match = text.match(
      /(?:(?:www\.)?(?:instagram\.com|youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|twitter\.com|x\.com|pinterest\.com|pin\.it|reddit\.com|redd\.it|threads\.net|threads\.com|linkedin\.com|twitch\.tv|snapchat\.com)\/[^\s"'>]+)/i,
    );
    if (match) {
      candidate = `https://${match[0]}`;
    }
  }

  if (!candidate) return null;

  // Reject internal / dev candidate URLs
  if (
    candidate.includes(":8081") ||
    candidate.includes("localhost") ||
    candidate.includes("127.0.0.1") ||
    candidate.includes("10.211.") ||
    candidate.includes("192.168.") ||
    candidate.includes("expo-development-client")
  ) {
    return null;
  }

  // 4. Strip tracking parameters and trailing punctuation
  let cleanUrl = candidate
    .replace(/[?&](igsh|si|ref|fbclid|share_id)=[^&]*/gi, "")
    .replace(/[?&]utm_[^&]*/gi, "")
    .replace(/[?&]+$/, "")
    .replace(/\)+$/, "")
    .replace(/[.,;>'"]+$/, "");

  if (!cleanUrl.includes("?") && cleanUrl.includes("&")) {
    cleanUrl = cleanUrl.replace("&", "?");
  }

  if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
    cleanUrl = `https://${cleanUrl}`;
  }

  // 5. Strict security and domain validation
  const validation = SecurityValidator.validateIncomingUrl(cleanUrl);
  if (!validation.isValid || !validation.cleanUrl) {
    return null;
  }
  cleanUrl = validation.cleanUrl;

  return cleanUrl;
}
