import unittest
from unittest.mock import patch
from reddit_public import post_id, public_post_result, extract_public_reddit


def listing(post):
    return [{"data": {"children": [{"data": post}]}}]


class RedditPublicTests(unittest.TestCase):
    def test_post_ids(self):
        self.assertEqual(post_id("https://www.reddit.com/r/test/comments/1ym1o32/title/"), "1ym1o32")
        self.assertEqual(post_id("https://redd.it/1ym1o32"), "1ym1o32")
        self.assertIsNone(post_id("https://evilreddit.com/comments/abc"))
        self.assertIsNone(post_id("https://v.redd.it/abc"))

    def test_video(self):
        result = public_post_result(listing({"title": "Video", "secure_media": {
            "reddit_video": {"hls_url": "https://v.redd.it/abc/HLS.m3u8?a=1&amp;b=2",
                             "fallback_url": "https://v.redd.it/abc/DASH_720.mp4", "height": 720}}}))
        self.assertEqual(result["type"], "video")
        self.assertEqual(len(result["formats"]), 2)
        self.assertIn("&b=2", result["formats"][0]["url"])

    def test_restricted_and_invalid(self):
        self.assertIsNone(public_post_result(listing({"subreddit_type": "private"})))
        self.assertIsNone(public_post_result([]))
        self.assertIsNone(public_post_result(listing({"url": "https://localhost/a.jpg"})))

    def test_denied(self):
        with patch("reddit_public.requests.get") as get:
            get.return_value.status_code = 403
            self.assertIsNone(extract_public_reddit("https://redd.it/abc"))
