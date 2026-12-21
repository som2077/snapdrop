import os
import sys
import re
import shutil
import json
import html
from typing import Dict, Any, List, Optional
import httpx
import requests
import yt_dlp
from yt_dlp.networking.impersonate import ImpersonateTarget

backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from security import is_safe_url
from snapchat import extract_spotlight
from reddit_public import extract_public_reddit

import time
import threading
from collections import OrderedDict

class MetadataTTLCache:
    """
    High-performance thread-safe LRU TTL cache.
    Eliminates repeated yt-dlp latency for recent queries (15m TTL).
    """
    def __init__(self, maxsize: int = 500, ttl_seconds: int = 900):
        self.maxsize = maxsize
        self.ttl = ttl_seconds
        self.cache: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self.lock = threading.Lock()

    def get(self, key: str) -> Optional[Any]:
        with self.lock:
            if key not in self.cache:
                return None
            ts, val = self.cache[key]
            if time.time() - ts > self.ttl:
                del self.cache[key]
                return None
            self.cache.move_to_end(key)
            return val

    def set(self, key: str, val: Any) -> None:
        with self.lock:
            if key in self.cache:
                del self.cache[key]
            elif len(self.cache) >= self.maxsize:
                self.cache.popitem(last=False)
            self.cache[key] = (time.time(), val)

    def size(self) -> int:
        with self.lock:
            return len(self.cache)

METADATA_CACHE = MetadataTTLCache(maxsize=500, ttl_seconds=900)

def find_node_path() -> Optional[str]:
    which_node = shutil.which("node")
    if which_node:
        return which_node
    for fallback in ["/usr/bin/node", "/usr/local/bin/node", "/bin/node"]:
        if os.path.exists(fallback) and os.access(fallback, os.X_OK):
            return fallback
    return None

NODE_PATH = find_node_path()

def get_ydl_opts(url: str = "", player_clients: Optional[List[str]] = None) -> Dict[str, Any]:
    opts = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'socket_timeout': 15,       # Fast socket timeout for rapid failover
        'retries': 2,
        'fragment_retries': 2,
        'noplaylist': True,         # Single item extraction only
    }

    # Use maintained extractor defaults; forcing old clients skips current challenges.
    if player_clients:
        opts['extractor_args'] = {'youtube': {'player_client': player_clients}}

    if detect_platform(url) == 'facebook':
        opts['impersonate'] = ImpersonateTarget.from_str('chrome')

    # Load cookies file if present (place cookies.txt in backend/ dir for extra auth)
    cookies_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cookies.txt')
    if os.path.exists(cookies_path):
        opts['cookiefile'] = cookies_path

    if NODE_PATH and os.path.exists(NODE_PATH):
        opts['js_runtimes'] = {'node': {'path': NODE_PATH}}

    return opts

def detect_platform(url: str) -> str:
    url_lower = url.lower()
    from urllib.parse import urlparse
    host = (urlparse(url).hostname or "").lower()
    for platform, domains in (("vimeo", ("vimeo.com",)),
                              ("dailymotion", ("dailymotion.com", "dai.ly")),
                              ("bilibili", ("bilibili.com", "b23.tv"))):
        if any(host == domain or host.endswith("." + domain) for domain in domains):
            return platform
    if 'youtube.com' in url_lower or 'youtu.be' in url_lower:
        return 'youtube'
    elif 'instagram.com' in url_lower:
        return 'instagram'
    elif 'facebook.com' in url_lower or 'fb.watch' in url_lower:
        return 'facebook'
    elif 'tiktok.com' in url_lower:
        return 'tiktok'
    elif 'twitter.com' in url_lower or 'x.com' in url_lower:
        return 'twitter'
    elif 'pinterest.com' in url_lower or 'pin.it' in url_lower:
        return 'pinterest'
    elif 'reddit.com' in url_lower or 'redd.it' in url_lower:
        return 'reddit'
    elif 'twitch.tv' in url_lower:
        return 'twitch'
    elif 'snapchat.com' in url_lower:
        return 'snapchat'
    elif 'threads.net' in url_lower or 'threads.com' in url_lower:
        return 'threads'
    elif 'linkedin.com' in url_lower:
        return 'linkedin'
    return 'generic'

def format_duration(seconds: Optional[int]) -> str:
    if not seconds:
        return "00:00"
    mins, secs = divmod(int(seconds), 60)
    hours, mins = divmod(mins, 60)
    if hours > 0:
        return f"{hours:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"

def format_filesize(size_bytes: Optional[int]) -> str:
    if not size_bytes or size_bytes <= 0:
        return "Unknown size"
    mb = size_bytes / (1024 * 1024)
    if mb >= 1024:
        return f"{mb / 1024:.2f} GB"
    elif mb >= 0.1:
        return f"{mb:.1f} MB"
    return f"{round(size_bytes / 1024)} KB"

def estimate_filesize(
    f: Dict[str, Any],
    duration: Optional[int],
    effective_res: int = 720,
    is_audio: bool = False
) -> str:
    """
    Intelligently estimates filesize from exact bytes, bitrate, or duration heuristics.
    Never returns 'Unknown size'.
    """
    # 1. Exact filesize from platform
    size = f.get('filesize') or f.get('filesize_approx')
    if size and size > 0:
        return format_filesize(size)

    # 2. Estimate from bitrate if available
    tbr = f.get('tbr') or ((f.get('vbr') or 0) + (f.get('abr') or 0))
    if tbr and duration and duration > 0:
        calc_bytes = int((tbr * 1024 / 8) * duration)
        if calc_bytes > 0:
            return format_filesize(calc_bytes)

    # 3. Estimate from duration & standard streaming bitrate
    if duration and duration > 0:
        if is_audio:
            calc_bytes = int(24 * 1024 * duration)  # ~192kbps MP3
        elif effective_res >= 2160:
            calc_bytes = int(500 * 1024 * duration)
        elif effective_res >= 1440:
            calc_bytes = int(350 * 1024 * duration)
        elif effective_res >= 1080:
            calc_bytes = int(200 * 1024 * duration)
        elif effective_res >= 720:
            calc_bytes = int(120 * 1024 * duration)
        elif effective_res >= 480:
            calc_bytes = int(60 * 1024 * duration)
        else:
            calc_bytes = int(40 * 1024 * duration)
        return format_filesize(calc_bytes)

    # 4. Fallback for unknown duration (typical clip sizes)
    if is_audio:
        return "1.2 MB"
    elif effective_res >= 1080:
        return "8.5 MB"
    elif effective_res >= 720:
        return "4.8 MB"
    elif effective_res >= 480:
        return "2.5 MB"
    return "2.0 MB"

def get_quality_label(width: int, height: int) -> tuple[str, str, int]:
    """
    Returns (label, quality_str, effective_res).
    Properly handles both landscape and vertical (Reels/Shorts) video dimensions.
    """
    if width > 0 and height > 0:
        effective_res = min(width, height)
    else:
        effective_res = height or width or 0

    if effective_res >= 2160:
        return "4K (2160p)", "2160p", 2160
    elif effective_res >= 1440:
        return "2K (1440p)", "1440p", 1440
    elif effective_res >= 1080:
        return "1080p (Full HD)", "1080p", 1080
    elif effective_res >= 720:
        return "720p (HD)", "720p", 720
    elif effective_res >= 480:
        return "480p (SD)", "480p", 480
    elif effective_res >= 360:
        return "360p (SD)", "360p", 360
    elif effective_res > 0:
        return f"{effective_res}p", f"{effective_res}p", effective_res
    return "Original video", "Original", 0

def get_download_headers(url: Optional[str]) -> Dict[str, str]:
    if not url:
        return {}
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "*/*",
    }
    url_l = url.lower()
    if "tiktok" in url_l or "byteoversea" in url_l or "ibytedtos" in url_l:
        headers["Referer"] = "https://www.tiktok.com/"
    elif "instagram" in url_l or "cdninstagram" in url_l or "fbcdn.net" in url_l:
        headers["Referer"] = "https://www.instagram.com/"
    elif "facebook" in url_l:
        headers["Referer"] = "https://www.facebook.com/"
    elif "twitter" in url_l or "x.com" in url_l or "twimg" in url_l:
        headers["Referer"] = "https://x.com/"
    elif "pinterest" in url_l or "pinimg" in url_l:
        headers["Referer"] = "https://www.pinterest.com/"
    elif "reddit" in url_l or "redd.it" in url_l:
        headers["Referer"] = "https://www.reddit.com/"
    elif "googlevideo" in url_l or "youtube" in url_l:
        headers["Referer"] = "https://www.youtube.com/"
        headers["Origin"] = "https://www.youtube.com"
    return headers

def extract_tiktok_fast_path(url: str) -> Optional[Dict[str, Any]]:
    """
    Direct API fast-path for TikTok posts inspired by SnapTube.
    Extracts no-watermark direct CDN MP4 links in <500ms using the Aweme mobile feed API.
    Returns None if fast-path is unavailable or fails, allowing clean fallback to yt-dlp.
    """
    try:
        target = url
        # 1. Resolve short links (vm.tiktok.com / vt.tiktok.com / /t/)
        if "vm.tiktok.com" in target or "vt.tiktok.com" in target or "/t/" in target:
            with httpx.Client(timeout=3.0, follow_redirects=True) as client:
                resp = client.head(target)
                target = str(resp.url)

        # 2. Extract video ID
        match = re.search(r'/video/(\d+)', target)
        if not match:
            match = re.search(r'id=(\d+)', target)
        if not match:
            return None

        video_id = match.group(1)
        api_url = f"https://api22-normal-c-alisg.tiktokv.com/aweme/v1/feed/?aweme_id={video_id}"
        headers = {
            "User-Agent": "com.zhiliaoapp.musically/2022600030 (Linux; U; Android 7.1.2; es_ES; SM-G988N; Build/NRD90M;tt-ok/3.12.13.1)",
            "Accept": "application/json",
        }

        with httpx.Client(timeout=3.5) as client:
            resp = client.get(api_url, headers=headers)
            if resp.status_code != 200:
                return None
            data = resp.json()

        aweme_list = data.get("aweme_list")
        if not aweme_list:
            return None
        aweme = aweme_list[0]

        # Check for photo mode (carousel)
        images = aweme.get("image_post_info", {}).get("images")
        if images:
            items = []
            for idx, img in enumerate(images):
                display_img = img.get("display_image", {})
                img_urls = display_img.get("url_list", [])
                if img_urls:
                    items.append({
                        "id": str(idx + 1),
                        "type": "image",
                        "title": f"TikTok Image {idx + 1}",
                        "url": img_urls[0],
                        "thumbnail": img_urls[0],
                        "width": display_img.get("width"),
                        "height": display_img.get("height"),
                        "requires_proxy": False,
                        "headers": {"Referer": "https://www.tiktok.com/"},
                    })
            if items:
                return {
                    "type": "carousel",
                    "platform": "tiktok",
                    "title": aweme.get("desc") or "TikTok Photos",
                    "thumbnail": items[0]["thumbnail"],
                    "items": items,
                    "total_items": len(items),
                }

        # Video extraction
        video = aweme.get("video", {})
        play_urls = video.get("play_addr", {}).get("url_list", [])
        if not play_urls:
            return None

        direct_video_url = play_urls[0]
        title = aweme.get("desc") or "TikTok Video"
        cover_urls = video.get("cover", {}).get("url_list", [])
        thumbnail = cover_urls[0] if cover_urls else None
        duration_ms = video.get("duration", 0)
        duration_sec = int(duration_ms / 1000) if duration_ms else 0
        w = video.get("width", 0)
        h = video.get("height", 0)
        label, quality_str, eff_res = get_quality_label(w, h)

        size_bytes = video.get("play_addr", {}).get("data_size")
        size_str = format_filesize(size_bytes) if size_bytes else estimate_filesize({}, duration_sec, eff_res)

        formats = [
            {
                "format_id": "hd_no_watermark",
                "label": f"{label} (No Watermark)",
                "quality": quality_str,
                "ext": "mp4",
                "filesize": size_str,
                "type": "video",
                "url": direct_video_url,
                "direct": True,
                "requires_proxy": False,
                "headers": {"Referer": "https://www.tiktok.com/"},
            }
        ]

        # Audio track if available
        music = aweme.get("music", {})
        music_urls = music.get("play_url", {}).get("url_list", [])
        if music_urls:
            formats.append({
                "format_id": "audio_original",
                "label": "Original Sound (Audio)",
                "quality": "Audio",
                "ext": "mp3",
                "filesize": estimate_filesize({}, duration_sec, is_audio=True),
                "type": "audio",
                "url": music_urls[0],
                "direct": True,
                "requires_proxy": True,
                "headers": {"Referer": "https://www.tiktok.com/"},
            })

        return {
            "type": "video",
            "platform": "tiktok",
            "title": title,
            "uploader": aweme.get("author", {}).get("nickname") or "TikTok Creator",
            "thumbnail": thumbnail,
            "duration": format_duration(duration_sec),
            "duration_seconds": duration_sec,
            "formats": formats,
        }
    except Exception:
        return None

def extract_reddit_fast_path(url: str) -> Optional[Dict[str, Any]]:
    """
    Direct Snooserv challenge solver & extractor for Reddit videos and media.
    Bypasses Reddit's anti-bot JS challenge without browser or credentials.
    Extracts high-resolution signed HLS streams and builds multi-resolution video options.
    """
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        }

        with httpx.Client(follow_redirects=True, headers=headers, timeout=12.0) as client:
            resp = client.get(url)
            page_html = resp.text

            # Solve Snooserv JS Challenge if encountered
            if "js_challenge" in page_html or "jsc_token" in page_html:
                m_seed = re.search(r'e\s*\+\s*e\)\s*\(\s*["\']([0-9a-fA-F]+)["\']', page_html)
                if not m_seed:
                    m_seed = re.search(r'name=["\']seed["\']\s+value=["\']([^"\']+)["\']', page_html)
                if not m_seed:
                    m_seed = re.search(r'\(\s*["\']([0-9a-fA-F]{16,64})["\']\s*\)', page_html)

                m_token = re.search(r'name=["\']jsc_token["\']\s+value=["\']([^"\']+)["\']', page_html)
                m_action = re.search(r'<form[^>]+action=["\']([^"\']+)["\']', page_html)

                if m_seed and m_token and m_action:
                    seed = m_seed.group(1)
                    token = m_token.group(1)
                    action = m_action.group(1)
                    solution = seed + seed
                    base_action = f"https://www.reddit.com{action}" if action.startswith("/") else action
                    solve_url = f"{base_action}?solution={solution}&js_challenge=1&jsc_token={token}&jsc_orig_r="
                    resp2 = client.get(solve_url)
                    if resp2.status_code == 200:
                        page_html = resp2.text

        # Extract title and uploader from <shreddit-post> or meta tags
        title = "Reddit Media"
        uploader = "Reddit"
        m_post = re.search(r'<shreddit-post[^>]+>', page_html)
        if m_post:
            post_tag = m_post.group(0)
            m_t = re.search(r'post-title=["\']([^"\']+)["\']', post_tag)
            if m_t:
                title = html.unescape(m_t.group(1))
            m_a = re.search(r'author=["\']([^"\']+)["\']', post_tag)
            m_sub = re.search(r'subreddit-prefixed-name=["\']([^"\']+)["\']', post_tag)
            if m_sub and m_a:
                uploader = f"{m_sub.group(1)} • u/{m_a.group(1)}"
            elif m_sub:
                uploader = m_sub.group(1)
            elif m_a:
                uploader = f"u/{m_a.group(1)}"

        # 1. Native Reddit Video (<shreddit-player>)
        m_player = re.search(r'<shreddit-player[^>]+>', page_html)
        if m_player:
            player_tag = m_player.group(0)
            m_src = re.search(r'src=["\']([^"\']+)["\']', player_tag)
            m_poster = re.search(r'poster=["\']([^"\']+)["\']', player_tag)
            m_pt = re.search(r'post-title=["\']([^"\']+)["\']', player_tag)
            if m_pt and title == "Reddit Media":
                title = html.unescape(m_pt.group(1))

            thumbnail = html.unescape(m_poster.group(1)) if m_poster else None

            if m_src:
                hls_url = html.unescape(m_src.group(1))
                hls_opts = get_ydl_opts(hls_url)
                with yt_dlp.YoutubeDL(hls_opts) as ydl:
                    hls_info = ydl.extract_info(hls_url, download=False)

                duration = hls_info.get("duration") or 0
                raw_formats = hls_info.get("formats", [])

                # Find best audio track
                best_audio = None
                for f in raw_formats:
                    if f.get("url") and f.get("vcodec") == "none":
                        note = str(f.get("format_note") or "").lower()
                        url_s = str(f.get("url") or "").lower()
                        is_high = "high" in note or "128" in url_s or "128" in note
                        best_note = str(best_audio.get("format_note") or "").lower() if best_audio else ""
                        best_url_s = str(best_audio.get("url") or "").lower() if best_audio else ""
                        best_is_high = "high" in best_note or "128" in best_url_s or "128" in best_note
                        if not best_audio:
                            best_audio = f
                        elif is_high and not best_is_high:
                            best_audio = f
                        elif (f.get("abr") or 0) > (best_audio.get("abr") or 0):
                            best_audio = f

                formats: List[Dict[str, Any]] = []

                # Add standard SnapDrop Audio options
                if best_audio and best_audio.get("url"):
                    a_url = best_audio.get("url")
                    def get_audio_size(kbps: int) -> str:
                        if duration and duration > 0:
                            calc_b = int((kbps * 1024 / 8) * duration)
                            return format_filesize(calc_b)
                        fallbacks = {70: "184.1 KB", 128: "321.8 KB", 160: "365.7 KB", 320: "731.4 KB"}
                        return fallbacks.get(kbps, "500 KB")

                    audio_defs = [
                        {
                            "format_id": "audio_fast",
                            "label": "Fast",
                            "quality": "M4A (128K)",
                "bitrate": "128k",
                            "ext": "m4a",
                            "filesize": get_audio_size(128),
                            "type": "audio",
                            "description": "M4A (128K), best for mobile play",
                            "url": a_url,
                            "direct": False,
                            "requires_proxy": True,
                            "headers": get_download_headers(a_url),
                        },
                        {
                            "format_id": "audio_mp3_70k",
                            "label": "Classic MP3 (70K)",
                            "badge": "Low",
                            "quality": "70K",
                            "ext": "mp3",
                            "filesize": get_audio_size(70),
                            "type": "audio",
                            "bitrate": "70k",
                            "description": "Supports Bluetooth speakers, phones, car stereos, smartwatches, etc",
                            "url": a_url,
                            "direct": False,
                            "requires_proxy": True,
                            "headers": get_download_headers(a_url),
                        },
                        {
                            "format_id": "audio_mp3_128k",
                            "label": "Classic MP3 (128K)",
                            "quality": "128K",
                            "ext": "mp3",
                            "filesize": get_audio_size(128),
                            "type": "audio",
                            "bitrate": "128k",
                            "description": "Supports Bluetooth speakers, phones, car stereos, smartwatches, etc",
                            "url": a_url,
                            "direct": False,
                            "requires_proxy": True,
                            "headers": get_download_headers(a_url),
                        },
                        {
                            "format_id": "audio_mp3_160k",
                            "label": "Classic MP3",
                            "quality": "160K",
                            "ext": "mp3",
                            "filesize": get_audio_size(160),
                            "type": "audio",
                            "bitrate": "160k",
                            "description": "MP3 (160K), support Bluetooth speaker, mobile phone, car, watch etc.",
                            "url": a_url,
                            "direct": False,
                            "requires_proxy": True,
                            "headers": get_download_headers(a_url),
                        },
                        {
                            "format_id": "audio_mp3_320k",
                            "label": "Classic MP3 (320K)",
                            "badge": "Slow",
                            "quality": "320K",
                            "ext": "mp3",
                            "filesize": get_audio_size(320),
                            "type": "audio",
                            "bitrate": "320k",
                            "description": "Supports Bluetooth speakers, phones, car stereos, smartwatches, etc",
                            "url": a_url,
                            "direct": False,
                            "requires_proxy": True,
                            "headers": get_download_headers(a_url),
                        },
                    ]
                    formats.extend(audio_defs)

                # Collect video streams
                video_formats = []
                for f in raw_formats:
                    if not f.get("url"):
                        continue
                    if f.get("vcodec") == "none":
                        continue
                    if f.get("vcodec") or f.get("height") or f.get("width") or f.get("ext") in ("mp4", "webm"):
                        video_formats.append(f)

                def sort_key(f):
                    w = f.get("width") or 0
                    h = f.get("height") or 0
                    res = min(w, h) if w > 0 and h > 0 else (h or w or 0)
                    return (res, f.get("tbr") or f.get("filesize") or 0)

                video_formats.sort(key=sort_key, reverse=True)

                seen_qualities = set()
                for f in video_formats:
                    w = f.get("width") or 0
                    h = f.get("height") or 0
                    label, quality_str, eff_res = get_quality_label(w, h)

                    if quality_str in seen_qualities:
                        continue
                    seen_qualities.add(quality_str)

                    size_str = estimate_filesize(f, duration, effective_res=eff_res, is_audio=False)
                    v_url = f.get("url")

                    badge = None
                    desc = "Standard video quality"
                    clean_label = label
                    if eff_res <= 240:
                        clean_label = "Fast (240p)"
                        badge = "Low"
                        desc = "Low quality for quick play"
                    elif eff_res <= 270:
                        clean_label = "Fast (270p)"
                        desc = "Low quality for quick play"
                    elif eff_res <= 360:
                        clean_label = "Fast (360p)"
                        desc = "Normal quality for quick play"
                    elif eff_res <= 480:
                        clean_label = "Fast (480p)"
                        desc = "Normal quality for quick play"
                    elif eff_res <= 720:
                        clean_label = "High quality (720p)"
                        desc = "Clear view and quick play"
                    elif eff_res <= 1080:
                        clean_label = "High quality (1080p)"
                        desc = "High details for full screen play"

                    has_audio = f.get("acodec") is not None and f.get("acodec") != "none"
                    if has_audio:
                        formats.append({
                            "format_id": str(f.get("format_id", "video")),
                            "label": clean_label,
                            "badge": badge,
                            "description": desc,
                            "quality": quality_str,
                            "ext": "mp4",
                            "filesize": size_str,
                            "type": "video",
                            "url": v_url,
                            "direct": False if ".m3u8" in (v_url or "") else True,
                            "requires_proxy": True if ".m3u8" in (v_url or "") else False,
                            "headers": get_download_headers(v_url),
                        })
                    elif best_audio and best_audio.get("url"):
                        a_url = best_audio.get("url")
                        formats.append({
                            "format_id": f"{f.get('format_id')}+{best_audio.get('format_id')}",
                            "label": clean_label,
                            "badge": badge,
                            "description": desc,
                            "quality": quality_str,
                            "ext": "mp4",
                            "filesize": size_str,
                            "type": "video_mux",
                            "video_url": v_url,
                            "audio_url": a_url,
                            "direct": False,
                            "requires_proxy": True,
                            "headers": get_download_headers(v_url),
                        })
                    else:
                        formats.append({
                            "format_id": str(f.get("format_id", "video")),
                            "label": clean_label,
                            "badge": badge,
                            "description": desc,
                            "quality": quality_str,
                            "ext": "mp4",
                            "filesize": size_str,
                            "type": "video",
                            "url": v_url,
                            "direct": False if ".m3u8" in (v_url or "") else True,
                            "requires_proxy": True if ".m3u8" in (v_url or "") else False,
                            "headers": get_download_headers(v_url),
                        })

                if formats:
                    return {
                        "type": "video",
                        "platform": "reddit",
                        "title": title,
                        "uploader": uploader,
                        "thumbnail": thumbnail,
                        "duration": format_duration(duration),
                        "duration_seconds": duration,
                        "formats": formats,
                    }

        # 2. Reddit Image Post
        img_match = re.search(r'content-href=["\'](https://i\.redd\.it/[^"\']+)["\']', page_html)
        if not img_match:
            img_match = re.search(r'https://i\.redd\.it/[a-zA-Z0-9_\-]+\.(?:jpg|jpeg|png|webp)', page_html)

        if img_match:
            img_url = img_match.group(1) if img_match.groups() else img_match.group(0)
            ext = "png" if ".png" in img_url.lower() else "jpg"
            return {
                "type": "image",
                "platform": "reddit",
                "title": title,
                "uploader": uploader,
                "thumbnail": img_url,
                "duration": "Photo",
                "duration_seconds": 0,
                "formats": [{
                    "format_id": "image_hd",
                    "label": "High Definition Photo (HD)",
                    "quality": "HD Photo",
                    "ext": ext,
                    "filesize": "HD Image",
                    "type": "image",
                    "url": img_url,
                    "direct": True,
                    "requires_proxy": False,
                    "headers": get_download_headers(img_url),
                }],
            }

        return None
    except Exception:
        return None

def extract_media_info(url: str) -> Dict[str, Any]:
    """
    Extracts structured media information and download options from any supported social platform.
    Features:
    - Zero-latency LRU TTL cache lookup (<5ms for repeated queries).
    - Multi-platform format extraction (4K, 1080p, 720p, MP3).
    - Multi-item carousel album detection (Instagram, Reddit, TikTok).
    - Single photo & Pinterest image pin detection.
    """
    # Extract clean HTTP(S) URL if user shared text with a URL embedded
    match = re.search(r'https?://[^\s"\'<>]+', url.strip())
    clean_url = match.group(0) if match else url.strip()
    clean_url = clean_url.rstrip(').,;>"\']')

    # If user provided domain/path without protocol (e.g. instagram.com/reel/...), auto-prefix https://
    if not clean_url.startswith(('http://', 'https://')):
        if '.' in clean_url.split('/')[0]:
            clean_url = 'https://' + clean_url

    # Security: Validate URL to prevent SSRF and internal network scanning
    if not is_safe_url(clean_url):
        raise ValueError("Invalid or restricted URL. Only public HTTP/HTTPS links are supported.")

    # Cache key normalization: strip transient tracking query params
    normalized_url = re.sub(r'([?&])(igsh|si|ref|fbclid|utm_[^&=]+)=[^&#]*', '', clean_url)
    normalized_url = re.sub(r'[?&]+$', '', normalized_url)

    # 1. Fast Cache Hit (<5ms)
    cached_data = METADATA_CACHE.get(normalized_url)
    if cached_data:
        return cached_data

    platform = detect_platform(clean_url)

    # 2. Fast-Path Direct API Extraction (Sub-500ms TikTok)
    if platform == 'tiktok':
        fast_result = extract_tiktok_fast_path(clean_url)
        if fast_result:
            METADATA_CACHE.set(normalized_url, fast_result)
            return fast_result

    if platform == 'reddit':
        public_result = extract_public_reddit(clean_url)
        if public_result:
            METADATA_CACHE.set(normalized_url, public_result)
            return public_result

    # Existing Reddit fallback
    if platform == 'reddit':
        reddit_result = extract_reddit_fast_path(clean_url)
        if reddit_result:
            METADATA_CACHE.set(normalized_url, reddit_result)
            return reddit_result

    opts = get_ydl_opts(clean_url)

    info = None
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(clean_url, download=False)
    except Exception as primary_err:
        # SnapTube-inspired multi-client failover for YouTube
        if platform == 'youtube':
            try:
                fallback_opts = get_ydl_opts(clean_url, player_clients=['tv_embedded', 'ios'])
                with yt_dlp.YoutubeDL(fallback_opts) as fallback_ydl:
                    info = fallback_ydl.extract_info(clean_url, download=False)
            except Exception:
                raise RuntimeError(f"Could not extract info: {str(primary_err)}")
        elif platform == 'snapchat':
            info = extract_spotlight(clean_url)
        elif platform == 'reddit':
            if "authentication" in str(primary_err).lower() or "sign in" in str(primary_err).lower():
                raise RuntimeError("Reddit requires authentication for this post or server. Check that the post is public and accessible in your browser.")
            raise RuntimeError(f"Could not extract info: {str(primary_err)}")
        elif ((platform == 'pinterest' and 'No video formats found' in str(primary_err)) or
              (platform == 'instagram' and 'There is no video in this post' in str(primary_err))):
            # These extractors can reject public photo posts as video errors.
            page = requests.get(clean_url, headers={'User-Agent': 'Mozilla/5.0'}, timeout=15)
            page.raise_for_status()
            image = re.search(r'<meta[^>]+(?:property="og:image"[^>]+content="([^"]+)"|content="([^"]+)"[^>]+property="og:image")', page.text)
            if not image:
                raise RuntimeError(f"Could not extract info: {primary_err}")
            image_url = html.unescape(image.group(1) or image.group(2))
            if not is_safe_url(image_url):
                raise RuntimeError('Image URL was invalid.')
            info = {'title': f'{platform.capitalize()} image', 'url': image_url,
                    'ext': image_url.split('?', 1)[0].rsplit('.', 1)[-1].lower(),
                    'thumbnail': image_url}
        else:
            raise RuntimeError(f"Could not extract info: {str(primary_err)}")

    if not info:
        raise RuntimeError("No media found at this URL.")

    # Reject active live streams (cannot stream/mux progressive file)
    if info.get('is_live'):
        raise ValueError("Live streams cannot be extracted or downloaded.")

    # Guard against excessively long media (e.g., > 4 hours)
    duration = info.get('duration')
    if duration and duration > 14400:
        raise ValueError("Media duration exceeds the 4-hour limit.")

    # Check for multi-item / carousel entries (e.g., Instagram carousel or playlist)
    if 'entries' in info and info['entries']:
        items = []
        for idx, entry in enumerate(info['entries']):
            if not entry:
                continue
            item_url = entry.get('url')
            codec = entry.get('vcodec')
            entry_ext = (entry.get('ext') or '').lower()
            url_path = (item_url or '').split('?', 1)[0].lower()
            is_video = codec != 'none' and (
                codec is not None or entry_ext in ('mp4', 'webm', 'mov', 'mkv')
                or url_path.endswith(('.mp4', '.webm', '.mov', '.mkv'))
            )
            items.append({
                "id": str(idx + 1),
                "type": "video" if is_video else "image",
                "title": entry.get('title') or f"Item {idx + 1}",
                "url": item_url,
                "thumbnail": entry.get('thumbnail') or item_url,
                "width": entry.get('width'),
                "height": entry.get('height'),
                "requires_proxy": False,
                "headers": get_download_headers(item_url),
            })
        carousel_result = {
            "type": "carousel",
            "platform": platform,
            "title": info.get('title') or "Photo / Video Album",
            "thumbnail": items[0]['thumbnail'] if items else None,
            "items": items,
            "total_items": len(items)
        }
        METADATA_CACHE.set(normalized_url, carousel_result)
        return carousel_result

    # Single Media extraction (Video / Audio)
    title = info.get('title') or "Downloaded Media"
    thumbnail = info.get('thumbnail')
    duration = info.get('duration')
    uploader = info.get('uploader') or info.get('channel') or platform.capitalize()

    raw_formats = list(info.get('formats') or [])
    # Some extractors return one direct media URL instead of a formats list.
    image_exts = ('jpg', 'jpeg', 'png', 'webp', 'gif')
    if not raw_formats and info.get('url') and info.get('ext') not in image_exts:
        raw_formats = [info]
    # Some progressive MP4 extractors omit audio codec metadata.
    if platform in ('twitch', 'facebook', 'linkedin'):
        raw_formats = [dict(f, acodec='unknown') if f.get('ext') == 'mp4'
                       and f.get('acodec') is None else f for f in raw_formats]
    formats: List[Dict[str, Any]] = []
    seen_qualities = set()

    # Find best audio track
    best_audio = None
    for f in raw_formats:
        if f.get('url') and f.get('vcodec') == 'none' and f.get('acodec') != 'none':
            if not best_audio or (f.get('abr') or 0) > (best_audio.get('abr') or 0):
                best_audio = f

    # Fallback: if no dedicated audio-only track, pick any stream with audio
    if not best_audio:
        for f in raw_formats:
            if f.get('url') and f.get('acodec') is not None and f.get('acodec') != 'none':
                best_audio = f
                break

    # Audio options (SnapTube style)
    if best_audio and best_audio.get('url'):
        audio_url = best_audio.get('url')
        is_yt = 'googlevideo.com' in (audio_url or '').lower() or 'youtube' in platform

        def get_audio_size(kbps: int) -> str:
            if duration and duration > 0:
                calc_b = int((kbps * 1024 / 8) * duration)
                return format_filesize(calc_b)
            fallbacks = {70: "184.1 KB", 128: "321.8 KB", 160: "365.7 KB", 320: "731.4 KB"}
            return fallbacks.get(kbps, "500 KB")

        audio_defs = [
            {
                "format_id": "audio_fast",
                "label": "Fast",
                "quality": "M4A (128K)",
                "bitrate": "128k",
                "ext": "m4a",
                "filesize": get_audio_size(128),
                "type": "audio",
                "description": "M4A (128K), best for mobile play",
                "url": audio_url,
                "direct": False,
                "requires_proxy": True,
                "headers": get_download_headers(audio_url),
            },
            {
                "format_id": "audio_mp3_70k",
                "label": "Classic MP3 (70K)",
                "badge": "Low",
                "quality": "70K",
                "ext": "mp3",
                "filesize": get_audio_size(70),
                "type": "audio",
                "bitrate": "70k",
                "description": "Supports Bluetooth speakers, phones, car stereos, smartwatches, etc",
                "url": audio_url,
                "direct": True,
                "requires_proxy": True,
                "headers": get_download_headers(audio_url),
            },
            {
                "format_id": "audio_mp3_128k",
                "label": "Classic MP3 (128K)",
                "quality": "128K",
                "ext": "mp3",
                "filesize": get_audio_size(128),
                "type": "audio",
                "bitrate": "128k",
                "description": "Supports Bluetooth speakers, phones, car stereos, smartwatches, etc",
                "url": audio_url,
                "direct": True,
                "requires_proxy": True,
                "headers": get_download_headers(audio_url),
            },
            {
                "format_id": "audio_mp3_160k",
                "label": "Classic MP3",
                "quality": "160K",
                "ext": "mp3",
                "filesize": get_audio_size(160),
                "type": "audio",
                "bitrate": "160k",
                "description": "MP3 (160K), support Bluetooth speaker, mobile phone, car, watch etc.",
                "url": audio_url,
                "direct": True,
                "requires_proxy": True,
                "headers": get_download_headers(audio_url),
            },
            {
                "format_id": "audio_mp3_320k",
                "label": "Classic MP3 (320K)",
                "badge": "Slow",
                "quality": "320K",
                "ext": "mp3",
                "filesize": get_audio_size(320),
                "type": "audio",
                "bitrate": "320k",
                "description": "Supports Bluetooth speakers, phones, car stereos, smartwatches, etc",
                "url": audio_url,
                "direct": True,
                "requires_proxy": True,
                "headers": get_download_headers(audio_url),
            },
        ]
        formats.extend(audio_defs)

    # Collect video formats (must have url and must have video content)
    video_formats = []
    for f in raw_formats:
        if not f.get('url'):
            continue
        if f.get('vcodec') == 'none':
            continue
        if f.get('vcodec') or f.get('height') or f.get('width') or f.get('ext') in ('mp4', 'webm'):
            video_formats.append(f)

    # Sort video formats by quality (resolution / filesize) descending
    def sort_key(f):
        w = f.get('width') or 0
        h = f.get('height') or 0
        res = min(w, h) if w > 0 and h > 0 else (h or w or 0)
        return (res, f.get('filesize') or f.get('filesize_approx') or 0)

    video_formats.sort(key=sort_key, reverse=True)

    for f in video_formats:
        w = f.get('width') or 0
        h = f.get('height') or 0
        label, quality_str, eff_res = get_quality_label(w, h)

        if quality_str in seen_qualities:
            continue
        seen_qualities.add(quality_str)

        has_audio = f.get('acodec') is not None and f.get('acodec') != 'none'
        size_str = estimate_filesize(f, duration, effective_res=eff_res, is_audio=False)
        v_url = f.get('url')
        is_yt = 'googlevideo.com' in (v_url or '').lower() or 'youtube' in platform
        is_hls = f.get('protocol') in ('m3u8', 'm3u8_native') or '.m3u8' in (v_url or '').lower()

        badge = None
        desc = "Standard video quality"
        clean_label = label
        if eff_res == 0:
            clean_label = "Original video"
            desc = "Source resolution"
        elif eff_res <= 144:
            clean_label = "Fast (144p)"
            badge = "Low"
            desc = "Poor video quality"
        elif eff_res <= 240:
            clean_label = "Fast (240p)"
            desc = "Low quality for quick play"
        elif eff_res <= 360:
            clean_label = "Fast (360p)"
            desc = "Normal quality for quick play"
        elif eff_res <= 480:
            clean_label = "Fast (480p)"
            desc = "Normal quality for quick play"
        elif eff_res <= 720:
            clean_label = "High quality (720p)"
            desc = "Clear view and quick play"
        elif eff_res <= 1080:
            clean_label = "High quality (1080p)"
            desc = "High details for full screen play"
        elif eff_res <= 1440:
            clean_label = "High quality (1440p)"
            desc = "2K QHD video"
        else:
            clean_label = "High quality (4K)"
            desc = "4K Ultra HD video"

        if has_audio:
            formats.append({
                "format_id": str(f.get('format_id', 'video')),
                "label": clean_label,
                "badge": badge,
                "description": desc,
                "quality": quality_str,
                "ext": "mp4",
                "filesize": size_str,
                "type": "video",
                "url": v_url,
                "direct": True,
                "requires_proxy": is_yt or is_hls,
                "headers": get_download_headers(v_url),
            })
        elif best_audio and best_audio.get('url'):
            a_url = best_audio.get('url')
            formats.append({
                "format_id": f"{f.get('format_id')}+{best_audio.get('format_id')}",
                "label": clean_label,
                "badge": badge,
                "description": desc,
                "quality": quality_str,
                "ext": "mp4",
                "filesize": size_str,
                "type": "video_mux",
                "video_url": v_url,
                "audio_url": a_url,
                "direct": False,
                "requires_proxy": True,
                "headers": get_download_headers(v_url),
            })
        else:
            formats.append({
                "format_id": str(f.get('format_id', 'video')),
                "label": clean_label,
                "badge": badge,
                "description": desc,
                "quality": quality_str,
                "ext": "mp4",
                "filesize": size_str,
                "type": "video",
                "url": v_url,
                "direct": True,
                "requires_proxy": is_yt or is_hls,
                "headers": get_download_headers(v_url),
            })

    # Check if content is a single image / photo (Pinterest image pin, Instagram photo, etc.)
    is_image = False
    info_ext = (info.get('ext') or '').lower()
    if info_ext in ('jpg', 'jpeg', 'png', 'webp', 'gif'):
        is_image = True
    elif not video_formats and not best_audio:
        is_image = True

    if is_image:
        img_url = info.get('url') or thumbnail
        formats = [{
            "format_id": "image_hd",
            "label": "High Definition Photo (HD)",
            "quality": "HD Photo",
            "ext": info_ext if info_ext in ('png', 'webp') else "jpg",
            "filesize": "HD Image",
            "type": "image",
            "url": img_url,
            "direct": True,
            "requires_proxy": False,
            "headers": get_download_headers(img_url),
        }]
        image_result = {
            "type": "image",
            "platform": platform,
            "title": title,
            "uploader": uploader,
            "thumbnail": thumbnail or img_url,
            "duration": "Photo",
            "duration_seconds": 0,
            "formats": formats
        }
        METADATA_CACHE.set(normalized_url, image_result)
        return image_result

    if not formats:
        raise RuntimeError('No downloadable media formats found at this URL.')

    video_result = {
        "type": "video",
        "platform": platform,
        "title": title,
        "uploader": uploader,
        "thumbnail": thumbnail,
        "duration": format_duration(duration),
        "duration_seconds": duration,
        "formats": formats
    }
    METADATA_CACHE.set(normalized_url, video_result)
    return video_result
