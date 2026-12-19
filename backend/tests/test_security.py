"""Security regressions for request identity and media redirects."""

import asyncio
import unittest
from unittest.mock import patch

import httpx
from starlette.requests import Request

import main
import streamer


class SecurityRegressionTests(unittest.TestCase):
    def test_client_ip_ignores_untrusted_forwarded_header(self):
        request = Request({
            "type": "http",
            "method": "GET",
            "path": "/api/extract",
            "headers": [(b"x-forwarded-for", b"203.0.113.99")],
            "client": ("198.51.100.7", 4321),
            "server": ("127.0.0.1", 8000),
            "scheme": "http",
            "query_string": b"",
        })
        self.assertEqual(main.get_client_ip(request), "198.51.100.7")

    def test_proxy_rejects_redirect_to_loopback(self):
        requests = []

        def respond(request):
            requests.append(str(request.url))
            return httpx.Response(302, headers={"location": "http://127.0.0.1/private"})

        original_client = httpx.AsyncClient
        transport = httpx.MockTransport(respond)

        def client_with_transport(**kwargs):
            return original_client(transport=transport, **kwargs)

        async def collect():
            return [chunk async for chunk in streamer.proxy_stream("https://media.example/video")]

        with patch.object(streamer, "is_safe_url", side_effect=lambda url: not url.startswith("http://127.")), \
                patch.object(streamer.httpx, "AsyncClient", side_effect=client_with_transport):
            with self.assertRaisesRegex(ValueError, "redirect URL"):
                asyncio.run(collect())

        self.assertEqual(requests, ["https://media.example/video"])

    def test_proxy_follows_public_redirect(self):
        requests = []

        def respond(request):
            requests.append(str(request.url))
            if len(requests) == 1:
                return httpx.Response(302, headers={"location": "https://cdn.example/video.mp4"})
            return httpx.Response(200, content=b"valid-media-bytes")

        original_client = httpx.AsyncClient
        transport = httpx.MockTransport(respond)

        def client_with_transport(**kwargs):
            return original_client(transport=transport, **kwargs)

        async def collect():
            return b"".join([chunk async for chunk in streamer.proxy_stream("https://media.example/video")])

        with patch.object(streamer, "is_safe_url", return_value=True), \
                patch.object(streamer.httpx, "AsyncClient", side_effect=client_with_transport):
            self.assertEqual(asyncio.run(collect()), b"valid-media-bytes")

        self.assertEqual(requests, ["https://media.example/video", "https://cdn.example/video.mp4"])
