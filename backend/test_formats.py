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

if __name__=='__main__':unittest.main()
