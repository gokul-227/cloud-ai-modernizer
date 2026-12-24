"""Request body size limit (pure ASGI, outermost), so no endpoint reads, parses or spools an unbounded body.

Multipart uploads may be as large as an archive (plus form overhead); everything else, JSON and webhook
payloads included, is limited to ``default`` bytes. A declared Content-Length over the limit is refused
before anything is read; a body without one is read up to the limit and then replayed to the app.
"""

from __future__ import annotations

import json
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

DEFAULT_LIMIT = 2_000_000
MULTIPART_OVERHEAD = 1_000_000
# GitHub sends webhook payloads of up to 25 MB.
LARGER_PATHS = {"/webhooks/github": 26_000_000}


class BodyLimit:
    def __init__(self, app: ASGIApp, *, upload_limit: int, default: int = DEFAULT_LIMIT) -> None:
        self.app, self.upload_limit, self.default = app, upload_limit + MULTIPART_OVERHEAD, default

    def _limit(self, scope: Scope) -> int:
        if scope.get("path") in LARGER_PATHS:
            return LARGER_PATHS[scope["path"]]
        ctype = dict(scope.get("headers") or []).get(b"content-type", b"")
        return self.upload_limit if ctype.lower().startswith(b"multipart/form-data") else self.default

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        limit = self._limit(scope)
        declared = dict(scope.get("headers") or []).get(b"content-length")
        if declared is not None:
            try:
                too_large = int(declared) > limit
            except ValueError:
                too_large = True
            if too_large:
                await _refuse(send, limit)
                return
            await self.app(scope, receive, send)
            return
        if scope.get("method") in ("GET", "HEAD", "OPTIONS"):
            await self.app(scope, receive, send)
            return
        chunks: list[bytes] = []
        size = 0
        while True:
            message = await receive()
            if message["type"] != "http.request":
                await self.app(scope, _replay([message], receive), send)
                return
            body = message.get("body", b"")
            size += len(body)
            if size > limit:
                await _refuse(send, limit)
                return
            chunks.append(body)
            if not message.get("more_body", False):
                break
        whole: Message = {"type": "http.request", "body": b"".join(chunks), "more_body": False}
        await self.app(scope, _replay([whole], receive), send)


def _replay(messages: list[Message], receive: Receive) -> Receive:
    async def replay() -> Message:
        return messages.pop(0) if messages else await receive()

    return replay


async def _refuse(send: Send, limit: int) -> None:
    problem: dict[str, Any] = {
        "type": "https://ai-software-modernizer.com/errors/too_large",
        "title": "Request too large",
        "status": 413,
        "code": "too_large",
        "detail": f"Requests are limited to {limit // 1_000_000} MB",
    }
    body = json.dumps(problem).encode()
    await send(
        {
            "type": "http.response.start",
            "status": 413,
            "headers": [(b"content-type", b"application/problem+json"), (b"content-length", str(len(body)).encode())],
        }
    )
    await send({"type": "http.response.body", "body": body})
