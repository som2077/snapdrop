import os
import re
import shutil
from typing import Dict, Any, List, Optional
import yt_dlp
from security import is_safe_url

def find_node_path() -> Optional[str]:
    which_node = shutil.which("node")
    if which_node:
        return which_node
    for fallback in ["/usr/bin/node", "/usr/local/bin/node", "/bin/node"]:
        if os.path.exists(fallback) and os.access(fallback, os.X_OK):
            return fallback
    return None

NODE_PATH = find_node_path()

def get_ydl_opts(url: str = "") -> Dict[str, Any]:
    opts = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'nocheckcertificate': True,
        'socket_timeout': 30,
        'retries': 3,
        'fragment_retries': 3,
        'http_headers': {
            'User-Agent': (
                'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 '
                '(KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
            ),
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Sec-Fetch-Mode': 'navigate',
        }
    }

    # YouTube-specific: use android client to bypass bot detection on server IPs
    is_youtube = 'youtube.com' in url or 'youtu.be' in url
    if is_youtube:
        opts['extractor_args'] = {
            'youtube': {
                'player_client': ['android', 'web'],
                'player_skip': ['webpage', 'configs'],
            }
        }

    # Load cookies file if present (place cookies.txt in backend/ dir for extra auth)
    cookies_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cookies.txt')
    if os.path.exists(cookies_path):
        opts['cookiefile'] = cookies_path

    if NODE_PATH and os.path.exists(NODE_PATH):
        opts['js_runtimes'] = {'node': {'path': NODE_PATH}}

    return opts

def detect_platform(url: str) -> str:
    url_lower = url.lower()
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
    elif 'reddit.com' in url_lower:
        return 'reddit'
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
        effective_res = height or width or 720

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
    return "HD Video", "HD", 720

def extract_media_info(url: str) -> Dict[str, Any]:
    """
    Extracts structured media information and download options from any supported social platform.
    """
    # Extract clean HTTP(S) URL if user shared text with a URL embedded
    match = re.search(r'https?://[^\s"\'<>]+', url.strip())
    clean_url = match.group(0) if match else url.strip()
    clean_url = clean_url.rstrip(').,;>"\']')

    # If user provided domain/path without protocol (e.g. instagram.com/reel/...), auto-prefix https://
    if not clean_url.startswith(('http://', 'https://')):
        # Check if it looks like a valid web address (has domain.tld)
        if '.' in clean_url.split('/')[0]:
            clean_url = 'https://' + clean_url

    # Security: Validate URL to prevent SSRF and internal network scanning
    if not is_safe_url(clean_url):
        raise ValueError("Invalid or restricted URL. Only public HTTP/HTTPS links are supported.")

    platform = detect_platform(clean_url)
    opts = get_ydl_opts(clean_url)

    with yt_dlp.YoutubeDL(opts) as ydl:
        try:
            info = ydl.extract_info(clean_url, download=False)
        except Exception as e:
            raise RuntimeError(f"Could not extract info: {str(e)}")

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
            is_video = entry.get('vcodec') != 'none' and entry.get('vcodec') is not None
            items.append({
                "id": str(idx + 1),
                "type": "video" if is_video else "image",
                "title": entry.get('title') or f"Item {idx + 1}",
                "url": entry.get('url'),
                "thumbnail": entry.get('thumbnail') or entry.get('url'),
                "width": entry.get('width'),
                "height": entry.get('height'),
            })
        return {
            "type": "carousel",
            "platform": platform,
            "title": info.get('title') or "Photo / Video Album",
            "thumbnail": items[0]['thumbnail'] if items else None,
            "items": items,
            "total_items": len(items)
        }

    # Single Media extraction (Video / Audio)
    title = info.get('title') or "Downloaded Media"
    thumbnail = info.get('thumbnail')
    duration = info.get('duration')
    uploader = info.get('uploader') or info.get('channel') or platform.capitalize()

    raw_formats = info.get('formats', [])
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

    # Audio option (MP3)
    if best_audio and best_audio.get('url'):
        audio_size = estimate_filesize(best_audio, duration, is_audio=True)
        formats.append({
            "format_id": str(best_audio.get('format_id', 'audio')),
            "label": "Audio Only (MP3)",
            "quality": "Audio",
            "ext": "mp3",
            "filesize": audio_size,
            "type": "audio",
            "url": best_audio.get('url'),
            "direct": True
        })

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

        if has_audio:
            formats.append({
                "format_id": str(f.get('format_id', 'video')),
                "label": label,
                "quality": quality_str,
                "ext": "mp4",
                "filesize": size_str,
                "type": "video",
                "url": f.get('url'),
                "direct": True
            })
        elif best_audio and best_audio.get('url'):
            formats.append({
                "format_id": f"{f.get('format_id')}+{best_audio.get('format_id')}",
                "label": label,
                "quality": quality_str,
                "ext": "mp4",
                "filesize": size_str,
                "type": "video_mux",
                "video_url": f.get('url'),
                "audio_url": best_audio.get('url'),
                "direct": False
            })
        else:
            formats.append({
                "format_id": str(f.get('format_id', 'video')),
                "label": label,
                "quality": quality_str,
                "ext": "mp4",
                "filesize": size_str,
                "type": "video",
                "url": f.get('url'),
                "direct": True
            })

    # Universal fallback if no formats extracted from raw_formats
    if not any(f['type'].startswith('video') for f in formats) and info.get('url'):
        formats.append({
            "format_id": "best",
            "label": "HD Video (MP4)",
            "quality": "HD",
            "ext": "mp4",
            "filesize": estimate_filesize(info, duration, effective_res=720, is_audio=False),
            "type": "video",
            "url": info.get('url'),
            "direct": True
        })

    return {
        "type": "video",
        "platform": platform,
        "title": title,
        "uploader": uploader,
        "thumbnail": thumbnail,
        "duration": format_duration(duration),
        "duration_seconds": duration,
        "formats": formats
    }
