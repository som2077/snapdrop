import os
import sys
import logging
import shutil
from yt_dlp.version import __version__ as extractor_version
import urllib.parse
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.background import BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from extractor import extract_media_info, METADATA_CACHE
from music_search import search_music
from streamer import proxy_stream, mux_and_stream, transcode_audio_to_mp3, stream_hls_to_mp4, is_ffmpeg_available
from security import is_safe_url, sanitize_filename, InMemoryRateLimiter
from youtube_download import download_youtube_video

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("snapdrop-api")

app = FastAPI(
    title="SnapDrop Social Media Downloader API",
    version="1.2.0",
    description="High-performance backend extractor and streaming engine for SnapDrop."
)

# Enable CORS for mobile apps, web preview, and cloud frontends
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# Protect against DoS on Render free tier (60 requests per minute per IP)
rate_limiter = InMemoryRateLimiter(requests_per_minute=60)

def get_client_ip(request: Request) -> str:
    # Request headers are client-controlled. Uvicorn may replace request.client
    # with a trusted proxy value; never trust X-Forwarded-For here directly.
    return request.client.host if request.client else "127.0.0.1"

class ExtractRequest(BaseModel):
    url: str

@app.get("/api/music/search")
def music_search(request: Request, q: str = Query(default="Hindi songs", min_length=1, max_length=100)):
    if not rate_limiter.is_allowed(get_client_ip(request)):
        raise HTTPException(status_code=429, detail="Please wait before searching again.")
    query = " ".join(q.split())
    if not query:
        raise HTTPException(status_code=400, detail="Enter a search term.")
    try:
        return {"songs": search_music(query)}
    except Exception:
        logger.exception("Music search failed")
        raise HTTPException(status_code=502, detail="Music search is temporarily unavailable.")

@app.get("/api/health")
async def health_check():
    """
    Health check endpoint for Render monitoring and client status checks.
    """
    return {
        "status": "ok",
        "service": "snapdrop-api",
        "ffmpeg": is_ffmpeg_available(),
        "cached_queries": METADATA_CACHE.size(),
        "extractor_version": extractor_version
    }

@app.post("/api/extract")
def extract_url(req: ExtractRequest, request: Request):
    """
    Extracts metadata, thumbnails, duration, resolutions, and formats for any supported URL.
    """
    client_ip = get_client_ip(request)
    if not rate_limiter.is_allowed(client_ip):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded. Please wait a moment before sending another request."
        )

    raw_url = req.url.strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="URL cannot be empty.")

    try:
        data = extract_media_info(raw_url)
        return data
    except ValueError as e:
        logger.warning(f"Validation error for {raw_url[:60]}: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        logger.warning(f"Extraction failed for {raw_url[:60]}: {e}")
        message = str(e)
        lowered = message.lower()
        if "confirm" in lowered and "bot" in lowered:
            message = "YouTube is asking this server to sign in. Try your local backend or configure an authorized server login session."
        elif "no video found" in lowered or "no video could be found" in lowered:
            message = "No public video was available at this link. Check that the post still exists and opens without login."
        elif "403" in lowered or "forbidden" in lowered:
            message = "The platform blocked this server's request. Try a current public link or an authorized local session."
        elif "404" in lowered:
            message = "This post was not found. It may have been removed or the link may have expired."
        raise HTTPException(status_code=422, detail=message)
    except Exception as e:
        logger.exception(f"Unexpected error extracting {raw_url[:60]}")
        raise HTTPException(
            status_code=500,
            detail="Failed to extract media. The link may be private, invalid, or expired."
        )

@app.get("/api/youtube/download")
def youtube_video_download(
    request: Request,
    background_tasks: BackgroundTasks,
    source_url: str = Query(...),
    format_id: str = Query(...),
    filename: str = Query("video.mp4"),
):
    if not rate_limiter.is_allowed(get_client_ip(request)):
        raise HTTPException(status_code=429, detail="Too many download requests.")
    try:
        directory, path = download_youtube_video(source_url, format_id)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    background_tasks.add_task(shutil.rmtree, directory, ignore_errors=True)
    safe_name = sanitize_filename(filename, default="video.mp4")
    if not safe_name.lower().endswith(".mp4"):
        safe_name += ".mp4"
    return FileResponse(path, media_type="video/mp4", filename=safe_name, background=background_tasks)

@app.get("/api/stream")
async def stream_media(
    request: Request,
    video_url: str = Query(None, description="Direct video stream URL"),
    audio_url: str = Query(None, description="Direct audio stream URL for muxing"),
    url: str = Query(None, description="Single direct media URL"),
    filename: str = Query("download.mp4", description="Output filename"),
    type: str = Query("video", description="Media type (video, audio, or image)"),
    bitrate: str = Query("192k", description="Audio bitrate for MP3 transcoding"),
    title: str = Query(None, description="Media title for ID3 tagging"),
    artist: str = Query(None, description="Artist / uploader for ID3 tagging"),
    thumbnail_url: str = Query(None, description="Thumbnail URL for MP3 cover art")
):
    """
    Streams media content to client.
    - If video_url and audio_url are provided: Muxes video + audio via FFmpeg on-the-fly.
    - If type == 'audio': Converts any input audio to genuine standard MP3 via FFmpeg on-the-fly.
    - If type == 'image': Streams image with proper platform CDN headers.
    - Otherwise: Streams progressive video.
    """
    client_ip = get_client_ip(request)
    if not rate_limiter.is_allowed(client_ip):
        raise HTTPException(status_code=429, detail="Too many concurrent stream requests.")

    default_name = "download.mp4"
    if type == "audio":
        default_name = "audio.mp3"
    elif type == "image":
        default_name = "photo.jpg"

    safe_name = sanitize_filename(filename, default=default_name)
    encoded_filename = urllib.parse.quote(safe_name)

    lower_name = safe_name.lower()
    audio_format = "m4a" if lower_name.endswith(".m4a") else "mp3"
    if type == "audio" and audio_format == "m4a":
        content_type = "audio/mp4"
    elif type == "audio" or lower_name.endswith(".mp3"):
        content_type = "audio/mpeg"
    elif type == "image" or lower_name.endswith((".jpg", ".jpeg", ".png", ".webp")):
        if lower_name.endswith(".png"):
            content_type = "image/png"
        elif lower_name.endswith(".webp"):
            content_type = "image/webp"
        else:
            content_type = "image/jpeg"
    else:
        content_type = "video/mp4"

    headers = {
        "Content-Disposition": f'attachment; filename="{safe_name}"; filename*=UTF-8\'\'{encoded_filename}',
        "Content-Type": content_type,
        "Cache-Control": "no-cache",
    }

    try:
        if video_url and audio_url:
            if not is_safe_url(video_url) or not is_safe_url(audio_url):
                raise HTTPException(status_code=400, detail="Invalid or restricted stream URL.")
            generator = mux_and_stream(video_url, audio_url)
            return StreamingResponse(generator, media_type=content_type, headers=headers)

        elif type == "audio" and (url or audio_url):
            target_audio = url or audio_url
            if not is_safe_url(target_audio):
                raise HTTPException(status_code=400, detail="Invalid or restricted audio URL.")
            generator = transcode_audio_to_mp3(
                target_audio,
                bitrate=bitrate,
                title=title,
                artist=artist,
                thumbnail_url=thumbnail_url,
                output_format=audio_format,
            )
            return StreamingResponse(generator, media_type=content_type, headers=headers)

        elif url:
            if not is_safe_url(url):
                raise HTTPException(status_code=400, detail="Invalid or restricted media URL.")
            if ".m3u8" in url.lower() or "hls" in url.lower():
                generator = stream_hls_to_mp4(url)
                return StreamingResponse(generator, media_type=content_type, headers=headers)
            return StreamingResponse(proxy_stream(url), media_type=content_type, headers=headers)

        elif video_url:
            if not is_safe_url(video_url):
                raise HTTPException(status_code=400, detail="Invalid or restricted video URL.")
            if ".m3u8" in video_url.lower() or "hls" in video_url.lower():
                generator = stream_hls_to_mp4(video_url)
                return StreamingResponse(generator, media_type=content_type, headers=headers)
            return StreamingResponse(proxy_stream(video_url), media_type=content_type, headers=headers)

        else:
            raise HTTPException(status_code=400, detail="Missing required media URL parameters.")

    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.exception("Error during media streaming")
        raise HTTPException(status_code=500, detail="Streaming connection terminated unexpectedly.")

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    is_dev = os.environ.get("RENDER") is None
    logger.info(f"Starting server on port {port} (dev_mode={is_dev})...")
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=is_dev)
