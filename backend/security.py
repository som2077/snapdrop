import os
import re
import socket
import ipaddress
import urllib.parse
import time
from collections import defaultdict
from typing import Optional

ALLOW_LOCAL_URLS = os.getenv("ALLOW_LOCAL_URLS", "false").lower() in ("true", "1", "yes")

def sanitize_filename(name: str, default: str = "download.mp4") -> str:
    """
    Sanitizes user-provided filename to prevent path traversal and header injection.
    """
    if not name or not isinstance(name, str):
        return default
    base = os.path.basename(name.strip())
    # Keep only alphanumeric, dots, underscores, dashes
    clean = re.sub(r'[^\w\.\-]', '_', base)
    clean = clean.strip('._')
    return clean[:120] if clean else default

def is_safe_url(url: str) -> bool:
    """
    Validates URL against SSRF attacks.
    Blocks: private subnets, loopbacks, link-local, unspecified, cloud metadata IPs.
    Allows: all legitimate public IPs (including CDN ranges used by Instagram/TikTok/YouTube).
    """
    if not url or not isinstance(url, str):
        return False
    try:
        url = url.strip()
        if len(url) > 2048:
            return False
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in ('http', 'https'):
            return False
        hostname = parsed.hostname
        if not hostname:
            return False

        hostname_lower = hostname.lower()

        # Explicitly block known dangerous hostnames
        if hostname_lower in ('localhost', '0.0.0.0', '127.0.0.1', '[::1]', 'metadata.google.internal'):
            if not ALLOW_LOCAL_URLS:
                return False

        if not ALLOW_LOCAL_URLS:
            try:
                addr_info = socket.getaddrinfo(hostname, None)
            except socket.gaierror:
                return False

            for item in addr_info:
                ip_str = item[4][0]
                try:
                    ip = ipaddress.ip_address(ip_str)
                except ValueError:
                    return False

                # Block only truly dangerous ranges (NOT ip.is_reserved — too broad for CDNs)
                if (
                    ip.is_private        # 10.x, 172.16.x, 192.168.x
                    or ip.is_loopback    # 127.x, ::1
                    or ip.is_link_local  # 169.254.x (cloud metadata)
                    or ip.is_unspecified # 0.0.0.0, ::
                ):
                    return False

                # Explicitly block AWS/GCP/Azure metadata endpoints
                metadata_ranges = [
                    ipaddress.ip_network("169.254.169.254/32"),  # AWS/GCP metadata
                    ipaddress.ip_network("fd00::/8"),             # Private IPv6
                    ipaddress.ip_network("fc00::/7"),             # Unique local IPv6
                ]
                if any(ip in net for net in metadata_ranges):
                    return False

        return True
    except Exception:
        return False

class InMemoryRateLimiter:
    """
    Sliding window rate limiter to protect backend from DoS / abusive bot requests on Render.
    """
    def __init__(self, requests_per_minute: int = 60):
        self.rpm = requests_per_minute
        self.requests = defaultdict(list)
        self.last_cleanup = time.time()

    def is_allowed(self, client_ip: str) -> bool:
        now = time.time()
        window = now - 60

        # Periodic cleanup of inactive IPs every 5 minutes
        if now - self.last_cleanup > 300:
            active_ips = {}
            for ip, timestamps in self.requests.items():
                valid = [t for t in timestamps if t > window]
                if valid:
                    active_ips[ip] = valid
            self.requests = defaultdict(list, active_ips)
            self.last_cleanup = now

        self.requests[client_ip] = [t for t in self.requests[client_ip] if t > window]
        if len(self.requests[client_ip]) >= self.rpm:
            return False
        self.requests[client_ip].append(now)
        return True
