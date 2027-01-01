"""Per-request analytics context: privacy signals (DNT / Sec-GPC) and first-touch attribution.

A pure ASGI middleware stores both in context variables, so background work started by the request
(a review run) inherits them. Attribution comes from the web app in the `X-ASM-Attribution` header, a
query string of first-touch utm_* and ref values kept in sessionStorage (never a cookie); it is read only
when an account is created."""

from __future__ import annotations

import re
from contextvars import ContextVar
from typing import Any
from urllib.parse import parse_qsl

ATTRIBUTION_HEADER = "x-asm-attribution"
ATTRIBUTION_KEYS = ("utm_source", "utm_medium", "utm_campaign", "utm_content")
_TOKEN = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,39}$")

opted_out: ContextVar[bool] = ContextVar("acf_analytics_opted_out", default=False)
attribution: ContextVar[dict[str, str] | None] = ContextVar("acf_analytics_attribution", default=None)


def token(value: object) -> str | None:
    """A short lowercase token, or None. Spaces become underscores; anything else free-text is refused."""
    if not isinstance(value, str):
        return None
    cleaned = re.sub(r"[\s+]+", "_", value.strip().lower())
    return cleaned if _TOKEN.match(cleaned) else None


def parse_attribution(raw: str | None) -> dict[str, str]:
    """utm_source/medium/campaign/content and ref from the header; utm_term (search words) is dropped."""
    if not raw or len(raw) > 600:
        return {}
    out: dict[str, str] = {}
    for key, value in parse_qsl(raw, keep_blank_values=False):
        if (key in ATTRIBUTION_KEYS or key == "ref") and key not in out and (clean := token(value)):
            out[key] = clean
    return out


def signals_opt_out(headers: dict[str, str]) -> bool:
    return headers.get("dnt", "").strip() == "1" or headers.get("sec-gpc", "").strip() == "1"


class AnalyticsContext:
    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        out = opted_out.set(signals_opt_out(headers))
        attr = attribution.set(parse_attribution(headers.get(ATTRIBUTION_HEADER)) or None)
        try:
            await self.app(scope, receive, send)
        finally:
            opted_out.reset(out)
            attribution.reset(attr)
