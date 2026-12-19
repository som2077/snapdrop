"""Read metadata for public Reddit posts using the public JSON listing."""
import re
from urllib.parse import urlparse
import html
import requests


def post_id(url: str):
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if host == "v.redd.it":
        return None
    if host == "redd.it":
        match = re.fullmatch(r"/([a-z0-9]+)/?", parsed.path, re.I)
    elif host == "reddit.com" or host.endswith(".reddit.com"):
        match = re.search(r"/comments/([a-z0-9]+)(?:/|$)", parsed.path, re.I)
    else:
        return None
    return match.group(1).lower() if match else None


def public_post_result(listing):
    try:
        post = listing[0]["data"]["children"][0]["data"]
        if post.get("subreddit_type") in ("private", "restricted") or post.get("removed_by_category"):
            return None
        parent = (post.get("crosspost_parent_list") or [post])[0]
        title = post.get("title") or "Reddit Media"
        uploader = post.get("author") or "Reddit"
        def media_url(value, hosts):
            if not isinstance(value, str):
                return None
            value = html.unescape(value)
            p = urlparse(value)
            return value if p.scheme == "https" and p.hostname in hosts and not p.username and not p.password else None
        thumb = media_url((parent.get("preview", {}).get("images") or [{}])[0].get("source", {}).get("url"),
                          {"preview.redd.it", "i.redd.it"})
        video = (parent.get("secure_media") or {}).get("reddit_video") or (parent.get("media") or {}).get("reddit_video") or {}
        hls = media_url(video.get("hls_url"), {"v.redd.it"})
        mp4 = media_url(video.get("fallback_url"), {"v.redd.it"})
        headers = {"Referer": "https://www.reddit.com/"}
        if hls or mp4:
            formats = []
            if hls:
                formats.append({"format_id": "reddit_hls", "label": "Original HLS", "quality": "Original",
                    "ext": "mp4", "filesize": "", "type": "video", "url": hls, "direct": False,
                    "requires_proxy": True, "headers": headers})
            if mp4:
                formats.append({"format_id": "reddit_mp4", "label": "Video stream (audio may be separate)",
                    "quality": str(video.get("height") or "Original") + ("p" if video.get("height") else ""),
                    "ext": "mp4", "filesize": "", "type": "video", "url": mp4, "direct": True,
                    "requires_proxy": False, "headers": headers})
            return {"type": "video", "platform": "reddit", "title": title, "uploader": uploader,
                    "thumbnail": thumb, "formats": formats}
        image = media_url(parent.get("url_overridden_by_dest") or parent.get("url"), {"i.redd.it"})
        if image:
            ext = urlparse(image).path.rsplit(".", 1)[-1].lower()
            if ext not in ("jpg", "jpeg", "png", "webp"):
                return None
            return {"type": "image", "platform": "reddit", "title": title, "thumbnail": image,
                    "formats": [{"format_id": "reddit_image", "label": "Original Image", "quality": "Original",
                      "ext": ext, "filesize": "", "type": "image", "url": image, "direct": True,
                      "requires_proxy": False, "headers": headers}]}
    except (KeyError, IndexError, TypeError, AttributeError, ValueError):
        return None
    return None


def extract_public_reddit(url: str):
    ident = post_id(url)
    if not ident:
        return None
    try:
        response = requests.get(f"https://www.reddit.com/comments/{ident}.json",
            params={"raw_json": "1"}, headers={"User-Agent": "SnapDrop/1.0 (public metadata)"},
            timeout=6, allow_redirects=False)
        if response.status_code != 200:
            return None
        return public_post_result(response.json())
    except (requests.RequestException, ValueError):
        return None
