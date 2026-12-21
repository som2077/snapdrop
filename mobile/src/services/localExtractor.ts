import type { ExtractedMedia } from "./api";

/** Public TikTok feed fast path. Other URLs and unavailable feeds use the API. */
export async function extractLocally(
  url: string,
): Promise<ExtractedMedia | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "https:" ||
    !/(^|\.)tiktok\.com$/i.test(parsed.hostname)
  )
    return null;
  const id = parsed.pathname.match(/\/video\/(\d+)(?:\/|$)/)?.[1];
  if (!id) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const mediaUrl = (value: unknown): string | undefined => {
    if (typeof value !== "string") return undefined;
    try {
      const u = new URL(value);
      return u.protocol === "https:" && !u.username && !u.password
        ? u.toString()
        : undefined;
    } catch {
      return undefined;
    }
  };
  try {
    const response = await fetch(
      `https://api22-normal-c-alisg.tiktokv.com/aweme/v1/feed/?aweme_id=${id}`,
      {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent":
            "com.zhiliaoapp.musically/2022600030 (Linux; U; Android 7.1.2; es_ES; SM-G988N; Build/NRD90M; tt-ok/3.12.13.1)",
        },
      },
    );
    if (!response.ok) return null;
    const aweme = (await response.json())?.aweme_list?.[0];
    if (!aweme || String(aweme.aweme_id) !== id) return null;
    const title =
      typeof aweme.desc === "string" && aweme.desc
        ? aweme.desc
        : "TikTok Media";
    const images = aweme.image_post_info?.images;
    if (Array.isArray(images)) {
      const items = images.flatMap((image: any, index: number) => {
        const link = mediaUrl(image?.display_image?.url_list?.[0]);
        return link
          ? [
              {
                id: String(index),
                type: "image" as const,
                title: `TikTok Image ${index + 1}`,
                url: link,
                thumbnail: link,
                requires_proxy: false,
              },
            ]
          : [];
      });
      if (items.length)
        return {
          type: "carousel",
          platform: "tiktok",
          title,
          thumbnail: items[0].url,
          items,
        };
    }
    const video = aweme.video;
    const link = mediaUrl(video?.play_addr?.url_list?.[0]);
    if (!link) return null;
    const durationMs = Number(video?.duration);
    const durationSeconds = Number.isFinite(durationMs) && durationMs > 0
      ? Math.floor(durationMs / 1000)
      : 0;
    const duration = durationSeconds > 0
      ? `${String(Math.floor(durationSeconds / 60)).padStart(2, "0")}:${String(durationSeconds % 60).padStart(2, "0")}`
      : undefined;
    const musicUrl = mediaUrl(aweme.music?.play_url?.url_list?.[0]);
    const formats: NonNullable<ExtractedMedia["formats"]> = [
      {
        format_id: "local_tiktok",
        label: "Original Video",
        quality: video?.height ? `${video.height}p` : "Original",
        ext: "mp4",
        filesize: "",
        type: "video",
        url: link,
        direct: true,
        requires_proxy: false,
        headers: { Referer: "https://www.tiktok.com/" },
      },
    ];
    if (musicUrl) {
      formats.push({
        format_id: "local_tiktok_audio",
        label: "Original Sound",
        quality: "Audio",
        ext: "mp3",
        filesize: "",
        type: "audio",
        url: musicUrl,
        direct: true,
        requires_proxy: true,
        headers: { Referer: "https://www.tiktok.com/" },
      });
    }
    return {
      type: "video",
      platform: "tiktok",
      title,
      thumbnail: mediaUrl(video?.cover?.url_list?.[0]),
      duration,
      formats,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
