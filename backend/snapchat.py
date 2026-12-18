"""Public Spotlight metadata fallback for Snapchat's Next.js Flight pages."""
import json
import re
from urllib.parse import urlparse, unquote
from curl_cffi import requests
from security import is_safe_url


def parse_spotlight_page(page: str, snap_id: str):
    # Flight data is JSON inside script tags, not executable code.
    chunks = []
    for match in re.finditer(r'self\.__next_f\.push\((\[.*?\])\)</script>', page, re.S):
        try:
            chunk = json.loads(match[1])
            if len(chunk) > 1 and isinstance(chunk[1], str):
                chunks.append(chunk[1])
        except (ValueError, TypeError):
            continue

    def find(value):
        if isinstance(value, dict):
            # Never return another post from the recommendations on this page.
            if value.get('rawSnapId', value.get('id')) == snap_id:
                media_url = value.get('videoUrl')
                if isinstance(media_url, str) and media_url.startswith('https://'):
                    return value
            for child in value.values():
                result = find(child)
                if result:
                    return result
        elif isinstance(value, list):
            for child in value:
                result = find(child)
                if result:
                    return result
        return None

    for line in ''.join(chunks).splitlines():
        try:
            data = json.loads(line.split(':', 1)[1])
        except (ValueError, IndexError):
            continue
        result = find(data)
        if result:
            return result
    return None


def extract_spotlight(url: str):
    path = unquote(urlparse(url).path)
    match = re.fullmatch(r'/(?:@[^/]+/)?spotlight/([A-Za-z0-9_-]+)/?', path)
    if not match:
        raise RuntimeError('Use a public Snapchat Spotlight video link.')
    snap_id = match[1]
    response = requests.get(f'https://www.snapchat.com/spotlight/{snap_id}',
                            impersonate='chrome', timeout=25)
    if response.status_code in (403, 404):
        raise RuntimeError('This Spotlight post is unavailable or Snapchat is blocking this connection. Try a current public Spotlight link.')
    response.raise_for_status()
    item = parse_spotlight_page(response.text, snap_id)
    if not item:
        raise RuntimeError('Snapchat did not provide a public video for this Spotlight post. It may be removed or require login.')
    media_url = item['videoUrl']
    if not is_safe_url(media_url):
        raise ValueError('Invalid Snapchat media URL.')
    title = item.get('caption')
    if not title or title == '$undefined':
        title = 'Snapchat Spotlight'
    return {'title': title, 'uploader': item.get('creatorName'),
            'thumbnail': item.get('posterUrl'), 'url': media_url,
            'ext': 'mp4', 'vcodec': 'h264', 'acodec': 'aac'}
