"""Fixed-window rate limiting backed by Redis: per client IP always, per bearer token as well, and a
stricter per-IP budget for the sign-in endpoints.

If Redis is unavailable the limiter fails open and logs a warning, so an outage of the cache
does not take the API down (architecture review 12.3: Redis is optional on the interim host).
"""

from __future__ import annotations

import hashlib
import logging
import time
from typing import cast

import redis.asyncio as redis
from fastapi import Request
from fastapi.responses import JSONResponse
from redis.asyncio.client import Pipeline

log = logging.getLogger(__name__)


# Sign-in endpoints (demo passcode, magic code, OAuth callback, refresh) get a much smaller per-IP budget.
AUTH_PATH_PREFIX = "/api/v1/auth/"


class RateLimiter:
    def __init__(self, url: str, per_minute: int, *, auth_per_minute: int = 20) -> None:
        self._redis = redis.from_url(url, socket_connect_timeout=0.5, socket_timeout=0.5)
        self._limit = per_minute
        self._auth_limit = auth_per_minute
        self._warned_at = 0.0

    def _keys(self, request: Request) -> list[tuple[str, int]]:
        """Every bucket the request counts against. The per-IP bucket always applies: keying only on the
        Authorization header let a caller send a fresh random header per request and never be limited.
        The client IP is the real visitor address on the VM (Caddy overwrites X-Forwarded-For from
        Cf-Connecting-Ip and uvicorn runs with --proxy-headers)."""
        window = int(time.time() // 60)
        ip = hashlib.sha256((request.client.host if request.client else "?").encode()).hexdigest()[:24]
        keys = [(f"acf:rl:ip:{ip}:{window}", self._limit)]
        auth = request.headers.get("authorization")
        if auth:
            keys.append((f"acf:rl:tok:{hashlib.sha256(auth.encode()).hexdigest()[:24]}:{window}", self._limit))
        if request.url.path.startswith(AUTH_PATH_PREFIX) and request.method != "GET":
            keys.append((f"acf:rl:auth:{ip}:{window}", self._auth_limit))
        return keys

    async def check(self, request: Request) -> JSONResponse | None:
        if request.url.path.startswith("/health"):
            return None
        required = request.method == "POST" and request.url.path.startswith(AUTH_PATH_PREFIX)
        for key, limit in self._keys(request):
            limited = await self.window(key, limit, required=required)
            if limited is not None:
                return limited
        return None

    async def window(self, key: str, limit: int, *, required: bool = False) -> JSONResponse | None:
        try:
            async with self._redis.pipeline(transaction=True) as pipe:
                # Redis queues these commands synchronously until execute().
                queued = cast(Pipeline, pipe.incr(key))
                count, _ = await cast(Pipeline, queued.expire(key, 70)).execute()
        except (redis.RedisError, OSError):
            if required:
                from acf.errors import ProblemError

                raise ProblemError(503, "unavailable", "Please try again later") from None
            if time.time() - self._warned_at > 60:
                log.warning("rate limiter unavailable; failing open")
                self._warned_at = time.time()
            return None
        if int(count) > limit:
            retry = 60 - int(time.time() % 60)
            return JSONResponse(
                {
                    "type": "https://ai-software-modernizer.com/errors/rate_limited",
                    "title": "Too many requests",
                    "status": 429,
                    "code": "rate_limited",
                    "detail": f"Limit is {limit} requests per minute",
                },
                status_code=429,
                media_type="application/problem+json",
                headers={"Retry-After": str(retry)},
            )
        return None

    async def healthy(self) -> bool:
        try:
            return bool(await self._redis.ping())
        except (redis.RedisError, OSError):
            return False

    async def close(self) -> None:
        await self._redis.aclose()
