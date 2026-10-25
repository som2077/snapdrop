import sys
import os
import unittest
from fastapi.testclient import TestClient

# Ensure backend dir is on path
backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

import security
import streamer
import extractor
import main

class BackendAuditTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)

    # 1. Edge cases in extractor.py
    def test_get_ydl_opts_clients(self):
        # Default clients
        opts_default = extractor.get_ydl_opts()
        self.assertIn('extractor_args', opts_default)
        self.assertIn('player_client', opts_default['extractor_args']['youtube'])
        self.assertEqual(
            opts_default['extractor_args']['youtube']['player_client'],
            ['ios', 'android', 'tv_embedded', 'mweb', 'web']
        )

        # Custom clients
        opts_custom = extractor.get_ydl_opts(player_clients=['tv_embedded', 'ios'])
        self.assertEqual(
            opts_custom['extractor_args']['youtube']['player_client'],
            ['tv_embedded', 'ios']
        )

        # Empty clients list
        # Note: if [] is passed, does player_clients or ['ios', ...] evaluate?
        # In Python: player_clients or default -> if player_clients is [], [] is falsy so it uses default!
        opts_empty = extractor.get_ydl_opts(player_clients=[])
        self.assertIsNotNone(opts_empty['extractor_args']['youtube']['player_client'])

    def test_detect_platform(self):
        self.assertEqual(extractor.detect_platform("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "youtube")
        self.assertEqual(extractor.detect_platform("https://youtu.be/dQw4w9WgXcQ"), "youtube")
        self.assertEqual(extractor.detect_platform("https://www.instagram.com/reel/C123/"), "instagram")
        self.assertEqual(extractor.detect_platform("https://www.tiktok.com/@user/video/123"), "tiktok")
        self.assertEqual(extractor.detect_platform("https://x.com/user/status/123"), "twitter")
        self.assertEqual(extractor.detect_platform("https://twitter.com/user/status/123"), "twitter")
        self.assertEqual(extractor.detect_platform("https://pin.it/abc"), "pinterest")
        self.assertEqual(extractor.detect_platform("https://reddit.com/r/test/comments/123"), "reddit")
        self.assertEqual(extractor.detect_platform("https://example.com/video.mp4"), "generic")

    def test_tiktok_fast_path_edge_cases(self):
        # Non-tiktok URL
        self.assertIsNone(extractor.extract_tiktok_fast_path("https://example.com"))
        # Invalid tiktok URL format (no video ID)
        self.assertIsNone(extractor.extract_tiktok_fast_path("https://tiktok.com/@user"))
        # Malformed URL
        self.assertIsNone(extractor.extract_tiktok_fast_path("not a url"))
        # Unreachable ID should return None without crashing
        self.assertIsNone(extractor.extract_tiktok_fast_path("https://www.tiktok.com/@user/video/0000000000000000000"))

    def test_format_helpers(self):
        self.assertEqual(extractor.format_duration(None), "00:00")
        self.assertEqual(extractor.format_duration(0), "00:00")
        self.assertEqual(extractor.format_duration(45), "00:45")
        self.assertEqual(extractor.format_duration(125), "02:05")
        self.assertEqual(extractor.format_duration(3665), "01:01:05")

        self.assertEqual(extractor.format_filesize(None), "Unknown size")
        self.assertEqual(extractor.format_filesize(0), "Unknown size")
        self.assertEqual(extractor.format_filesize(-10), "Unknown size")
        self.assertEqual(extractor.format_filesize(500), "0 KB")
        self.assertEqual(extractor.format_filesize(1024 * 1024 * 5), "5.0 MB")
        self.assertEqual(extractor.format_filesize(1024 * 1024 * 1024 * 2), "2.00 GB")

    def test_get_quality_label(self):
        lbl, q, res = extractor.get_quality_label(1920, 1080)
        self.assertEqual(q, "1080p")
        self.assertEqual(res, 1080)

        # Vertical video (1080 x 1920)
        lbl_v, q_v, res_v = extractor.get_quality_label(1080, 1920)
        self.assertEqual(q_v, "1080p")
        self.assertEqual(res_v, 1080)

        # 4K
        _, q_4k, res_4k = extractor.get_quality_label(3840, 2160)
        self.assertEqual(q_4k, "2160p")
        self.assertEqual(res_4k, 2160)

        # Zero or missing
        lbl_0, q_0, res_0 = extractor.get_quality_label(0, 0)
        self.assertIn("HD", lbl_0)

    def test_youtube_failover_mechanism(self):
        from unittest.mock import patch, MagicMock

        mock_info = {
            "title": "Fallback Video",
            "formats": [
                {"format_id": "18", "url": "https://googlevideo.com/videoplayback", "width": 640, "height": 360, "vcodec": "avc1", "acodec": "mp4a"}
            ]
        }

        call_count = 0
        def fake_extract(url, download=False):
            nonlocal call_count
            call_count += 1
            if call_count == 1:
                raise Exception("Sign in to confirm you’re not a bot (bot check failure)")
            return mock_info

        with patch("yt_dlp.YoutubeDL") as MockYDL:
            instance = MagicMock()
            instance.__enter__.return_value.extract_info.side_effect = fake_extract
            MockYDL.return_value = instance

            # Clear cache to guarantee extractor run
            extractor.METADATA_CACHE.cache.clear()
            res = extractor.extract_media_info("https://www.youtube.com/watch?v=mockfallback123")
            self.assertEqual(call_count, 2)
            self.assertEqual(res["title"], "Fallback Video")
            self.assertEqual(res["platform"], "youtube")

    def test_metadata_cache(self):
        cache = extractor.MetadataTTLCache(maxsize=2, ttl_seconds=1)
        cache.set("a", 1)
        cache.set("b", 2)
        self.assertEqual(cache.get("a"), 1)
        self.assertEqual(cache.get("b"), 2)
        # Eviction of LRU
        cache.set("c", 3)
        self.assertIsNone(cache.get("a"))
        self.assertEqual(cache.get("b"), 2)
        self.assertEqual(cache.get("c"), 3)

    # 2. Test streamer.py
    def test_streamer_headers_and_ffmpeg(self):
        self.assertTrue(streamer.is_ffmpeg_available())
        headers = streamer.get_headers_for_url("https://v16-webapp-prime.tiktok.com/video")
        self.assertEqual(headers.get("Referer"), "https://www.tiktok.com/")

        hdr_str = streamer.build_ffmpeg_headers_arg({"Referer": "https://tiktok.com", "Test\nHeader": "Value\r\n"})
        self.assertNotIn("\n\n", hdr_str)

    def test_streamer_transcode_audio_params(self):
        # 1. Unsafe URL check
        with self.assertRaises(ValueError):
            streamer.transcode_audio_to_mp3("http://127.0.0.1/evil.mp3")

        # 2. None parameters (no title, artist, thumbnail)
        gen = streamer.transcode_audio_to_mp3(
            "https://httpbin.org/bytes/1024",
            title=None,
            artist=None,
            thumbnail_url=None,
            bitrate="128k"
        )
        self.assertIsNotNone(gen)

        # 3. With all parameters populated
        gen2 = streamer.transcode_audio_to_mp3(
            "https://httpbin.org/bytes/1024",
            title="Test Track with 'quotes' and \"double\"",
            artist="Test Artist",
            thumbnail_url="https://httpbin.org/image/jpeg",
            bitrate="320k"
        )
        self.assertIsNotNone(gen2)

    def test_streamer_mux_and_stream(self):
        # Unsafe URLs
        with self.assertRaises(ValueError):
            streamer.mux_and_stream("http://192.168.1.1/video.mp4", "https://httpbin.org/audio.mp4")

        with self.assertRaises(ValueError):
            streamer.mux_and_stream("https://httpbin.org/video.mp4", "http://10.0.0.1/audio.mp4")

        # Safe URLs returns generator
        gen = streamer.mux_and_stream(
            "https://httpbin.org/bytes/1024",
            "https://httpbin.org/bytes/1024"
        )
        self.assertIsNotNone(gen)

    # 3. Automated API Endpoint Tests
    def test_api_health(self):
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["service"], "snapdrop-api")
        self.assertIn("ffmpeg", data)
        self.assertTrue(data["ffmpeg"])

    def test_api_extract_validation(self):
        # Empty URL
        resp = self.client.post("/api/extract", json={"url": "   "})
        self.assertEqual(resp.status_code, 400)

        # Local / SSRF URL
        resp = self.client.post("/api/extract", json={"url": "http://127.0.0.1:8000/api/health"})
        self.assertEqual(resp.status_code, 400)

        # Private IP URL
        resp = self.client.post("/api/extract", json={"url": "http://192.168.1.5/test"})
        self.assertEqual(resp.status_code, 400)

        # Metadata IP
        resp = self.client.post("/api/extract", json={"url": "http://169.254.169.254/latest/meta-data/"})
        self.assertEqual(resp.status_code, 400)

        # Non-existent or invalid public domain
        resp = self.client.post("/api/extract", json={"url": "https://nonexistent-domain-123456789.org/video"})
        self.assertIn(resp.status_code, [400, 422, 500])

    def test_api_stream_endpoints(self):
        # Missing all parameters
        resp = self.client.get("/api/stream")
        self.assertEqual(resp.status_code, 400)

        # Restricted/SSRF URL
        resp = self.client.get("/api/stream?url=http://127.0.0.1:8000/secret")
        self.assertEqual(resp.status_code, 400)

        resp = self.client.get("/api/stream?video_url=http://127.0.0.1/v&audio_url=https://example.com/a")
        self.assertEqual(resp.status_code, 400)

        # Audio stream with transcode params on unsafe URL
        resp = self.client.get("/api/stream?type=audio&url=http://localhost/audio.m4a&bitrate=192k")
        self.assertEqual(resp.status_code, 400)

    def test_reddit_extraction(self):
        # Verify Reddit extraction with Snooserv bypass
        url = "https://www.reddit.com/r/TwentiesIndia/s/hhPzbmZGAA"
        data = extractor.extract_media_info(url)
        self.assertIsNotNone(data)
        self.assertEqual(data.get("platform"), "reddit")
        self.assertEqual(data.get("type"), "video")
        self.assertIn("Hard times", data.get("title", ""))
        self.assertGreater(len(data.get("formats", [])), 0)

if __name__ == "__main__":
    unittest.main()
