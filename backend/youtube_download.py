"""Build a YouTube MP4 from a fresh source URL before responding to the app."""

import os
import re
import shutil
import tempfile
from urllib.parse import urlparse

import yt_dlp

from extractor import get_ydl_opts
from security import is_safe_url

MAX_DOWNLOAD_BYTES = 2 * 1024 * 1024 * 1024


def download_youtube_video(source_url: str, format_id: str) -> tuple[str, str]:
    host = (urlparse(source_url).hostname or "").lower()
    is_youtube_host = host in ("youtube.com", "youtu.be") or host.endswith(".youtube.com")
    if not is_safe_url(source_url) or not is_youtube_host:
        raise ValueError("A public YouTube video URL is required.")
    if not re.fullmatch(r"[a-zA-Z0-9_.+-]{1,100}", format_id):
        raise ValueError("Invalid video format.")

    directory = tempfile.mkdtemp(prefix="snapdrop-youtube-")
    selectors = [
        format_id,
        "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]",
        "bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360][ext=mp4]",
    ]
    try:
        for selector in dict.fromkeys(selectors):
            opts = get_ydl_opts(source_url)
            opts.update({
                "skip_download": False,
                "format": selector,
                "outtmpl": os.path.join(directory, "video.%(ext)s"),
                "merge_output_format": "mp4",
                "max_filesize": MAX_DOWNLOAD_BYTES,
                "restrictfilenames": True,
                "quiet": True,
                "no_warnings": True,
            })
            try:
                with yt_dlp.YoutubeDL(opts) as ydl:
                    ydl.download([source_url])
                candidates = [os.path.join(directory, name) for name in os.listdir(directory)
                              if name.endswith(".mp4")]
                if candidates:
                    path = max(candidates, key=os.path.getsize)
                    size = os.path.getsize(path)
                    if size > MAX_DOWNLOAD_BYTES:
                        for name in os.listdir(directory):
                            os.remove(os.path.join(directory, name))
                        continue
                    if size >= 512:
                        return directory, path
            except yt_dlp.utils.DownloadError:
                pass
            for name in os.listdir(directory):
                os.remove(os.path.join(directory, name))
        raise RuntimeError("YouTube did not provide a downloadable video. Try a public link or a lower quality.")
    except Exception:
        shutil.rmtree(directory, ignore_errors=True)
        raise
