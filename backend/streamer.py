import os
import sys
import re
import subprocess
import shutil
import urllib.parse
import httpx
from typing import AsyncGenerator, Dict, Any, Optional

backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from security import is_safe_url

CHUNK_SIZE = 1024 * 64  # 64 KB chunks

DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

def get_ffmpeg_path() -> Optional[str]:
    # 1. System PATH (e.g., Linux package / Docker)
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    # 2. imageio-ffmpeg bundled static binary
    try:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.exists(exe):
            return exe
    except Exception:
        pass
    return None

def is_ffmpeg_available() -> bool:
    return get_ffmpeg_path() is not None

def get_headers_for_url(url: str, custom_headers: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    """
    Returns platform-specific headers (Referer, User-Agent, Origin) to prevent CDN 403 Forbidden.
    """
    headers = {
        "User-Agent": DEFAULT_USER_AGENT,
        "Accept": "*/*",
        "Accept-Encoding": "identity",
        "Connection": "keep-alive",
    }
    url_lower = (url or "").lower()

    if "tiktok" in url_lower or "byteoversea" in url_lower or "ibytedtos" in url_lower:
        headers["Referer"] = "https://www.tiktok.com/"
    elif "instagram" in url_lower or "cdninstagram" in url_lower or "fbcdn.net" in url_lower:
        headers["Referer"] = "https://www.instagram.com/"
    elif "facebook" in url_lower:
        headers["Referer"] = "https://www.facebook.com/"
    elif "twitter" in url_lower or "x.com" in url_lower or "twimg" in url_lower:
        headers["Referer"] = "https://x.com/"
    elif "reddit" in url_lower or "redd.it" in url_lower:
        headers["Referer"] = "https://www.reddit.com/"
    elif "pinterest" in url_lower or "pinimg" in url_lower:
        headers["Referer"] = "https://www.pinterest.com/"
    elif "googlevideo" in url_lower or "youtube" in url_lower:
        headers["Referer"] = "https://www.youtube.com/"
        headers["Origin"] = "https://www.youtube.com"

    if custom_headers:
        headers.update(custom_headers)
    return headers

def build_ffmpeg_headers_arg(headers: Dict[str, str]) -> str:
    """
    Formats headers into CRLF-separated string required by FFmpeg's -headers argument.
    Sanitizes keys and values to prevent header injection.
    """
    lines = []
    for k, v in headers.items():
        if k.lower() != "user-agent":
            clean_k = str(k).replace("\r", "").replace("\n", "").strip()
            clean_v = str(v).replace("\r", "").replace("\n", "").strip()
            if clean_k and clean_v:
                lines.append(f"{clean_k}: {clean_v}\r\n")
    return "".join(lines)

async def proxy_stream(media_url: str, custom_headers: Optional[Dict[str, str]] = None) -> AsyncGenerator[bytes, None]:
    """
    Streams a direct media URL to the client chunk by chunk with proper headers.
    """
    if not is_safe_url(media_url):
        raise ValueError("Invalid or restricted media stream URL.")

    async with httpx.AsyncClient(follow_redirects=False, timeout=120.0) as client:
        current_url = media_url
        for _ in range(6):
            if not is_safe_url(current_url):
                raise ValueError("Invalid or restricted media redirect URL.")
            headers = get_headers_for_url(current_url, custom_headers)
            async with client.stream("GET", current_url, headers=headers) as resp:
                if resp.is_redirect:
                    location = resp.headers.get("location")
                    if not location:
                        raise ValueError("Media redirect has no destination.")
                    current_url = urllib.parse.urljoin(current_url, location)
                    continue
                resp.raise_for_status()
                async for chunk in resp.aiter_bytes(chunk_size=CHUNK_SIZE):
                    yield chunk
                return
        raise ValueError("Media URL redirected too many times.")

def mux_and_stream(video_url: str, audio_url: str, custom_headers: Optional[Dict[str, str]] = None):
    """
    Uses FFmpeg to mux separate video and audio streams on the fly into an MP4 stream.
    Includes proper HTTP headers to prevent CDN 403 Forbidden.
    """
    if not is_safe_url(video_url) or not is_safe_url(audio_url):
        raise ValueError("Invalid or restricted media stream URL.")

    ffmpeg_bin = get_ffmpeg_path()
    if not ffmpeg_bin:
        raise RuntimeError("FFmpeg is not installed on this server to perform on-the-fly muxing.")

    v_headers = get_headers_for_url(video_url, custom_headers)
    a_headers = get_headers_for_url(audio_url, custom_headers)

    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-hide_banner",
        "-loglevel", "error",
        "-protocol_whitelist", "http,https,tcp,tls,crypto",
    ]

    # Video input with headers
    v_hdr_str = build_ffmpeg_headers_arg(v_headers)
    if v_hdr_str:
        cmd.extend(["-headers", v_hdr_str])
    cmd.extend([
        "-user_agent", v_headers.get("User-Agent", DEFAULT_USER_AGENT),
        "-timeout", "15000000",
        "-reconnect", "1",
        "-reconnect_streamed", "1",
        "-reconnect_delay_max", "5",
        "-i", video_url,
    ])

    # Audio input with headers
    a_hdr_str = build_ffmpeg_headers_arg(a_headers)
    if a_hdr_str:
        cmd.extend(["-headers", a_hdr_str])
    cmd.extend([
        "-user_agent", a_headers.get("User-Agent", DEFAULT_USER_AGENT),
        "-timeout", "15000000",
        "-reconnect", "1",
        "-reconnect_streamed", "1",
        "-reconnect_delay_max", "5",
        "-i", audio_url,
        "-map", "0:v:0",
        "-map", "1:a:0",
        "-c:v", "copy",
        "-c:a", "aac",
        "-shortest",
        "-movflags", "frag_keyframe+empty_moov+default_base_moof",
        "-f", "mp4",
        "pipe:1"
    ])

    def stream_generator():
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            bufsize=CHUNK_SIZE
        )
        try:
            while True:
                data = proc.stdout.read(CHUNK_SIZE)
                if not data:
                    break
                yield data
        finally:
            try:
                proc.kill()
            except Exception:
                pass
            try:
                if proc.stdout:
                    proc.stdout.close()
            except Exception:
                pass
            try:
                if proc.stderr:
                    proc.stderr.close()
            except Exception:
                pass
            try:
                proc.wait(timeout=2)
            except Exception:
                pass

    return stream_generator()

def transcode_audio_to_mp3(
    audio_url: str,
    custom_headers: Optional[Dict[str, str]] = None,
    bitrate: str = "192k",
    title: Optional[str] = None,
    artist: Optional[str] = None,
    thumbnail_url: Optional[str] = None,
    output_format: str = "mp3",
):
    """
    Transcodes any input audio stream (AAC, M4A, Opus, WebM) to real, universal MP3 on-the-fly.
    Supports variable bitrates: 70k, 128k, 160k, 320k.
    Injects ID3v2 metadata (Title, Artist, Album) and embedded album art thumbnail if provided.
    """
    if not is_safe_url(audio_url):
        raise ValueError("Invalid or restricted media stream URL.")

    ffmpeg_bin = get_ffmpeg_path()
    if not ffmpeg_bin:
        raise RuntimeError("FFmpeg is not installed on this server to perform audio transcoding.")

    if output_format not in ("mp3", "m4a"):
        raise ValueError("Unsupported audio output format.")

    # Sanitize bitrate string
    clean_bitrate = "192k"
    if bitrate and re.match(r'^\d+[kK]?$', str(bitrate)):
        clean_bitrate = str(bitrate).lower()
        if not clean_bitrate.endswith('k'):
            clean_bitrate += 'k'

    a_headers = get_headers_for_url(audio_url, custom_headers)
    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-hide_banner",
        "-loglevel", "error",
        "-protocol_whitelist", "http,https,tcp,tls,crypto",
    ]

    a_hdr_str = build_ffmpeg_headers_arg(a_headers)
    if a_hdr_str:
        cmd.extend(["-headers", a_hdr_str])

    cmd.extend([
        "-user_agent", a_headers.get("User-Agent", DEFAULT_USER_AGENT),
        "-timeout", "15000000",
        "-reconnect", "1",
        "-reconnect_streamed", "1",
        "-reconnect_delay_max", "5",
        "-i", audio_url,
    ])

    # Optional cover art input
    has_thumb = False
    if output_format == "mp3" and thumbnail_url and is_safe_url(thumbnail_url):
        try:
            with httpx.Client(timeout=2.0) as client:
                res = client.head(thumbnail_url, headers=get_headers_for_url(thumbnail_url, custom_headers), follow_redirects=True)
                if res.status_code == 200:
                    has_thumb = True
        except Exception:
            has_thumb = False

    if has_thumb:
        t_headers = get_headers_for_url(thumbnail_url, custom_headers)
        t_hdr_str = build_ffmpeg_headers_arg(t_headers)
        if t_hdr_str:
            cmd.extend(["-headers", t_hdr_str])
        cmd.extend([
            "-user_agent", t_headers.get("User-Agent", DEFAULT_USER_AGENT),
            "-timeout", "5000000",
            "-i", thumbnail_url,
        ])
        cmd.extend([
            "-map", "0:a:0",
            "-map", "1:v:0?",
            "-c:a", "aac" if output_format == "m4a" else "libmp3lame",
            "-b:a", clean_bitrate,
            "-c:v", "mjpeg",
            "-disposition:v:0", "attached_pic",
        ])
    else:
        cmd.extend([
            "-vn",
            "-map", "0:a:0",
            "-c:a", "aac" if output_format == "m4a" else "libmp3lame",
            "-b:a", clean_bitrate,
        ])

    # ID3v2 metadata injection
    if output_format == "mp3":
        cmd.extend(["-id3v2_version", "3"])
    cmd.extend(["-metadata", "album=SnapDrop Audio"])
    if title:
        clean_title = re.sub(r'[\r\n\t]+', ' ', title).strip()[:200]
        cmd.extend(["-metadata", f"title={clean_title}"])
    if artist:
        clean_artist = re.sub(r'[\r\n\t]+', ' ', artist).strip()[:200]
        cmd.extend(["-metadata", f"artist={clean_artist}", "-metadata", f"album_artist={clean_artist}"])

    if output_format == "m4a":
        cmd.extend(["-movflags", "frag_keyframe+empty_moov+default_base_moof"])
    cmd.extend(["-f", "mp4" if output_format == "m4a" else "mp3", "pipe:1"])

    def stream_generator():
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            bufsize=CHUNK_SIZE
        )
        try:
            while True:
                data = proc.stdout.read(CHUNK_SIZE)
                if not data:
                    break
                yield data
        finally:
            try:
                proc.kill()
            except Exception:
                pass
            try:
                if proc.stdout:
                    proc.stdout.close()
            except Exception:
                pass
            try:
                if proc.stderr:
                    proc.stderr.close()
            except Exception:
                pass
            try:
                proc.wait(timeout=2)
            except Exception:
                pass

    return stream_generator()

def stream_hls_to_mp4(hls_url: str, custom_headers: Optional[Dict[str, str]] = None):
    """
    Downloads and streams an HLS (.m3u8) video playlist as a standard fragmented MP4 stream on the fly.
    Fixes empty 0 KB files for Pinterest, Reddit, Twitter HLS streams.
    """
    if not is_safe_url(hls_url):
        raise ValueError("Invalid or restricted media stream URL.")

    ffmpeg_bin = get_ffmpeg_path()
    if not ffmpeg_bin:
        raise RuntimeError("FFmpeg is not installed on this server to stream HLS playlists.")

    headers = get_headers_for_url(hls_url, custom_headers)
    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-hide_banner",
        "-loglevel", "error",
        "-protocol_whitelist", "http,https,tcp,tls,crypto",
    ]

    hdr_str = build_ffmpeg_headers_arg(headers)
    if hdr_str:
        cmd.extend(["-headers", hdr_str])

    cmd.extend([
        "-user_agent", headers.get("User-Agent", DEFAULT_USER_AGENT),
        "-timeout", "15000000",
        "-reconnect", "1",
        "-reconnect_streamed", "1",
        "-reconnect_delay_max", "5",
        "-i", hls_url,
        "-c:v", "copy",
        "-c:a", "aac",
        "-f", "mp4",
        "-movflags", "frag_keyframe+empty_moov",
        "pipe:1"
    ])

    def stream_generator():
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            bufsize=CHUNK_SIZE
        )
        try:
            while True:
                data = proc.stdout.read(CHUNK_SIZE)
                if not data:
                    break
                yield data
        finally:
            try:
                proc.kill()
            except Exception:
                pass
            try:
                if proc.stdout:
                    proc.stdout.close()
            except Exception:
                pass
            try:
                if proc.stderr:
                    proc.stderr.close()
            except Exception:
                pass
            try:
                proc.wait(timeout=2)
            except Exception:
                pass

    return stream_generator()

