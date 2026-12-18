"""Offline format tests. Mocked metadata is NOT evidence of live site support."""
import copy
import json
from pathlib import Path
import socket
import sys
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
import extractor

OUT = Path(__file__).parent
results = []
video = {'format_id': '720', 'url': 'https://media.example/video.mp4',
         'vcodec': 'h264', 'acodec': 'aac', 'width': 1280, 'height': 720, 'ext': 'mp4'}
audio = {'format_id': 'audio', 'url': 'https://media.example/audio.m4a',
         'vcodec': 'none', 'acodec': 'aac', 'abr': 128, 'ext': 'm4a'}

def extract(url, info):
    extractor.METADATA_CACHE.cache.clear()
    with patch.object(extractor, 'is_safe_url', return_value=True), \
         patch.object(extractor, 'extract_tiktok_fast_path', return_value=None), \
         patch.object(extractor, 'extract_reddit_fast_path', return_value=None), \
         patch.object(extractor.yt_dlp, 'YoutubeDL') as ydl:
        ydl.return_value.__enter__.return_value.extract_info.return_value = copy.deepcopy(info)
        return extractor.extract_media_info(url)

for domain in ['youtube.com', 'instagram.com', 'facebook.com', 'tiktok.com',
               'x.com', 'pinterest.com', 'reddit.com', 'threads.net', 'linkedin.com']:
    result = extract('https://' + domain + '/offline-fixture',
                     {'title': 'Offline fixture', 'duration': 2, 'formats': [video, audio]})
    formats = result['formats']
    results.append({'case': domain + ' combined video/audio metadata',
                    'pass': any(f['type'] == 'video' for f in formats)
                            and any(f['type'] == 'audio' and f['ext'] == 'mp3' for f in formats),
                    'detected_platform': result['platform'],
                    'types': [f['type'] for f in formats],
                    'scope': 'Mocked yt-dlp metadata; fast paths skipped; no download'})

separate_video = dict(video, acodec='none')
result = extract('https://youtube.com/offline-fixture',
                 {'duration': 2, 'formats': [separate_video, audio]})
results.append({'case': 'Separate video/audio tracks produce mux option',
                'pass': any(f['type'] == 'video_mux' and f.get('audio_url') for f in result['formats'])})

result = extract('https://youtube.com/offline-fixture',
                 {'duration': 2, 'formats': [audio], 'url': audio['url'], 'vcodec': 'none', 'ext': 'm4a'})
results.append({'case': 'Audio-only metadata must not offer fake MP4 video',
                'pass': not any(f['type'].startswith('video') for f in result['formats']),
                'observed': result})

result = extract('https://youtube.com/offline-fixture',
                 {'duration': 2, 'url': video['url'], 'vcodec': 'h264', 'acodec': 'aac', 'ext': 'mp4'})
results.append({'case': 'Direct video metadata without formats must remain video',
                'pass': result['type'] == 'video', 'observed': result})

for label, extra in [('Live stream', {'is_live': True}), ('Over 4 hours', {'duration': 14401})]:
    try:
        extract('https://youtube.com/offline-fixture', {'formats': [video], **extra})
        outcome = False
    except ValueError:
        outcome = True
    results.append({'case': label + ' explicitly rejected', 'pass': outcome})

try:
    socket.getaddrinfo('www.youtube.com', 443)
    network = {'dns': 'available', 'live_download': 'not attempted by this offline script'}
except OSError as e:
    network = {'dns': 'blocked', 'error': str(e), 'live_download': 'not tested'}

report = {'scope': 'Offline backend tests, with mocked metadata and mocked URL validation',
          'network': network, 'results': results}
(OUT / 'backend-results.json').write_text(json.dumps(report, indent=2))
print(json.dumps({'passed': sum(r['pass'] for r in results), 'total': len(results),
                  'failed': [r['case'] for r in results if not r['pass']], 'network': network}, indent=2))
