"""Resolve once per request and connect to a checked address, preserving TLS SNI."""

import asyncio
import socket
from ipaddress import ip_address

import httpx


async def target(base: str, allow_private: bool) -> tuple[httpx.URL, str, str]:
    url = httpx.URL(base + "/chat/completions")
    if (
        url.scheme not in ({"https", "http"} if allow_private else {"https"})
        or not url.host
        or url.userinfo
        or any(c in base for c in "?#\\@")
        or "%" in url.host
        or url.port == 0
    ):
        raise ValueError("Invalid endpoint")
    host = url.raw_host.decode("ascii")
    async with asyncio.timeout(10):
        records = await asyncio.get_running_loop().getaddrinfo(
            host, url.port or (443 if url.scheme == "https" else 80), type=socket.SOCK_STREAM
        )
    addresses = [ip_address(str(record[4][0])) for record in records]
    if not addresses or (
        not allow_private
        and any(
            not ip.is_global
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_loopback
            or ip.is_link_local
            or int(ip) == 0xA83F8110  # Azure platform virtual address is classified as global.
            for ip in addresses
        )
    ):
        raise ValueError("Unsafe endpoint")
    return url.copy_with(host=str(addresses[0])), url.netloc.decode("ascii"), host
