"""Public YouTube music search metadata, using yt-dlp's flat search."""
import re
import yt_dlp


def search_music(query: str) -> list[dict]:
    options = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "extract_flat": True,
        "socket_timeout": 12,
        "retries": 1,
    }
    with yt_dlp.YoutubeDL(options) as ydl:
        result = ydl.extract_info(f"ytsearch12:{query}", download=False)
    songs = []
    for item in (result or {}).get("entries") or []:
        if not item or not re.fullmatch(r"[A-Za-z0-9_-]{11}", item.get("id") or ""):
            continue
        video_id = item["id"]
        songs.append({
            "id": video_id,
            "title": item.get("title") or "Untitled",
            "artist": item.get("channel") or item.get("uploader") or "",
            "thumbnail": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
            "url": f"https://www.youtube.com/watch?v={video_id}",
        })
    return songs
