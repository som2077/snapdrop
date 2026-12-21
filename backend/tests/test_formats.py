import unittest
from unittest.mock import patch
import json
import extractor
from snapchat import parse_spotlight_page
from fastapi.testclient import TestClient
import main

class FormatRegressionTests(unittest.TestCase):
    def extract(self, info, domain='youtube.com'):
        extractor.METADATA_CACHE.cache.clear()
        with patch.object(extractor, 'is_safe_url', return_value=True), patch.object(extractor.yt_dlp, 'YoutubeDL') as ydl:
            ydl.return_value.__enter__.return_value.extract_info.return_value = info
            return extractor.extract_media_info('https://' + domain + '/test')

    def test_audio_only_has_no_video(self):
        result=self.extract({'url':'https://media.example/audio.m4a','ext':'m4a','vcodec':'none','acodec':'aac'})
        self.assertTrue(result['formats'])
        self.assertTrue(all(f['type']=='audio' for f in result['formats']))
        self.assertTrue(all(f['requires_proxy'] for f in result['formats']))

    def test_direct_video_and_photo(self):
        self.assertEqual(self.extract({'url':'https://media.example/v.mp4','ext':'mp4','vcodec':'h264','acodec':'aac'})['type'],'video')
        self.assertEqual(self.extract({'url':'https://media.example/a.jpg','ext':'jpg'})['type'],'image')

    def test_instagram_carousel_video_without_codec_metadata(self):
        result = self.extract({'entries': [
            {'url': 'https://media.example/clip?token=1', 'ext': 'mp4'},
            {'url': 'https://media.example/photo.jpg', 'ext': 'jpg'},
            {'url': 'https://media.example/silent.mp4', 'ext': 'mp4', 'vcodec': 'none'},
        ]}, 'instagram.com')
        self.assertEqual([item['type'] for item in result['items']], ['video', 'image', 'image'])

    def test_twitch_missing_codec_metadata(self):
        result=self.extract({'formats':[{'url':'https://media.example/v.mp4','ext':'mp4','height':1080}]},'clips.twitch.tv')
        self.assertEqual(result['platform'],'twitch')
        self.assertTrue(any(f['type']=='audio' and f['ext']=='mp3' for f in result['formats']))
        self.assertTrue(any(f['type']=='video' for f in result['formats']))

    def test_explicit_silent_twitch_has_no_audio(self):
        result=self.extract({'formats':[{'url':'https://media.example/v.mp4','ext':'mp4','height':1080,'acodec':'none'}]},'clips.twitch.tv')
        self.assertFalse(any(f['type']=='audio' for f in result['formats']))

    def test_snapchat_matches_requested_post_not_recommendations(self):
        items=[{'rawSnapId':'other','videoUrl':'https://media.example/wrong.mp4'}, {'rawSnapId':'target','videoUrl':'https://media.example/right.mp4'}]
        flight='5:'+json.dumps(items)+'\n'
        page='<script>self.__next_f.push('+json.dumps([1,flight])+')</script>'
        self.assertEqual(parse_spotlight_page(page,'target')['videoUrl'],items[1]['videoUrl'])
        self.assertIsNone(parse_spotlight_page(page,'missing'))

    def test_audio_container_routing(self):
        client=TestClient(main.app)
        with patch.object(main,'is_safe_url',return_value=True), patch.object(main,'transcode_audio_to_mp3',return_value=iter([b'test'])) as transcode:
            for ext,mime in [('m4a','audio/mp4'),('mp3','audio/mpeg')]:
                response=client.get('/api/stream',params={'url':'https://media.example/input','type':'audio','filename':'audio.'+ext})
                self.assertEqual(response.status_code,200)
                self.assertEqual(response.headers['content-type'],mime)
                self.assertEqual(transcode.call_args.kwargs['output_format'],ext)
                self.assertNotIn('accept-ranges',response.headers)

    def test_youtube_download_waits_for_completed_file(self):
        import tempfile
        from pathlib import Path

        client = TestClient(main.app)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'video.mp4'
            payload = b'\0\0\0\x18ftypisom' + b'0' * 600
            path.write_bytes(payload)
            with patch.object(main, 'download_youtube_video', return_value=(directory, str(path))):
                response = client.get('/api/youtube/download', params={
                    'source_url': 'https://www.youtube.com/shorts/test',
                    'format_id': '18',
                })
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.content, payload)
        with patch.object(main, 'download_youtube_video', side_effect=RuntimeError('source unavailable')):
            response = client.get('/api/youtube/download', params={
                'source_url': 'https://www.youtube.com/watch?v=test',
                'format_id': '18',
            })
            self.assertEqual(response.status_code, 502)

    def test_youtube_download_rejects_non_youtube_source(self):
        from youtube_download import download_youtube_video
        with self.assertRaises(ValueError):
            download_youtube_video('https://youtube.com.evil.example/watch?v=1', '18')
        with self.assertRaises(ValueError):
            download_youtube_video('https://www.youtube.com/watch?v=1', '../18')

    def test_youtube_download_rejects_oversized_completed_file(self):
        from pathlib import Path
        import youtube_download

        output_paths = []

        class FakeYoutubeDL:
            def __init__(self, options):
                self.options = options

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def download(self, _urls):
                path = self.options['outtmpl'].replace('%(ext)s', 'mp4')
                output_paths.append(path)
                Path(path).write_bytes(b'x' * 32)

        with patch.object(youtube_download, 'is_safe_url', return_value=True), \
             patch.object(youtube_download, 'get_ydl_opts', return_value={}), \
             patch.object(youtube_download.yt_dlp, 'YoutubeDL', FakeYoutubeDL), \
             patch.object(youtube_download, 'MAX_DOWNLOAD_BYTES', 16):
            with self.assertRaisesRegex(RuntimeError, 'did not provide a downloadable video'):
                youtube_download.download_youtube_video('https://www.youtube.com/watch?v=test', '18')

        self.assertEqual(len(output_paths), 3)
        self.assertTrue(all(not Path(path).exists() for path in output_paths))

if __name__=='__main__':unittest.main()
