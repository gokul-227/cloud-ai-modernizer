"""Error tracking to a Sentry-compatible endpoint (the self-hosted GlitchTip), off unless ACF_SENTRY_DSN is set.

Events never carry request bodies, cookies, auth headers, query strings, local variables, user details,
customer code or AI prompts: `scrub` keeps an allow-list of fields and redacts and truncates every
message that is kept. Only request_id / org_id tags tie an event back to the structured logs."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from acf.logging import org_id_var, redact, request_id_var

if TYPE_CHECKING:
    from acf.config import Settings

log = logging.getLogger("acf.errortracking")

MAX_MESSAGE = 300
_SAFE_HEADERS = {"user-agent", "content-type", "content-length", "x-request-id", "host"}
_SAFE_REQUEST_KEYS = {"method", "url"}


def _clip(value: object) -> str:
    text = redact(str(value))
    return text if len(text) <= MAX_MESSAGE else text[:MAX_MESSAGE] + "…"


def _scrub_frames(frames: list[dict[str, Any]]) -> None:
    for frame in frames:
        frame.pop("vars", None)
        # Source context comes from our own installed modules, never from customer files; keep the
        # line numbers but drop the text for anything outside the acf package to be safe.
        if not str(frame.get("module") or "").startswith("acf"):
            for key in ("context_line", "pre_context", "post_context"):
                frame.pop(key, None)


def scrub(event: dict[str, Any], _hint: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """before_send hook: reduce an event to what is needed to find the failing code."""
    request = event.get("request")
    if isinstance(request, dict):
        kept: dict[str, Any] = {k: request[k] for k in _SAFE_REQUEST_KEYS if k in request}
        if "url" in kept:
            kept["url"] = str(kept["url"]).split("?", 1)[0]
        headers = request.get("headers")
        if isinstance(headers, dict):
            kept["headers"] = {k: _clip(v) for k, v in headers.items() if k.lower() in _SAFE_HEADERS}
        event["request"] = kept
    for key in ("user", "extra", "server_name"):
        event.pop(key, None)
    contexts = event.get("contexts")
    if isinstance(contexts, dict):
        event["contexts"] = {k: v for k, v in contexts.items() if k in {"runtime", "os", "trace"}}
    if "message" in event:
        event["message"] = _clip(event["message"])
    logentry = event.get("logentry")
    if isinstance(logentry, dict):
        event["logentry"] = {"message": _clip(logentry.get("message", ""))}
    for exc in (event.get("exception") or {}).get("values") or []:
        if "value" in exc:
            exc["value"] = _clip(exc["value"])
        _scrub_frames((exc.get("stacktrace") or {}).get("frames") or [])
    for thread in (event.get("threads") or {}).get("values") or []:
        _scrub_frames((thread.get("stacktrace") or {}).get("frames") or [])
    crumbs = event.get("breadcrumbs")
    values = crumbs.get("values") if isinstance(crumbs, dict) else crumbs
    if isinstance(values, list):
        for crumb in values:
            crumb.pop("data", None)
            if "message" in crumb:
                crumb["message"] = _clip(crumb["message"])
    tags = event.setdefault("tags", {})
    if isinstance(tags, dict):
        if (rid := request_id_var.get()) is not None:
            tags["request_id"] = rid
        if (oid := org_id_var.get()) is not None:
            tags["org_id"] = oid
    return event


def init_error_tracking(settings: Settings, **overrides: Any) -> bool:
    """Start the SDK when a DSN is configured. Returns whether it was started."""
    dsn = settings.sentry_dsn.get_secret_value() if settings.sentry_dsn else ""
    if not dsn:
        return False
    import sentry_sdk

    sentry_sdk.init(
        dsn=dsn,
        environment=settings.environment,
        release=settings.release or None,
        max_request_body_size="never",
        include_local_variables=False,
        include_source_context=True,
        traces_sample_rate=0.0,
        auto_session_tracking=False,
        before_send=scrub,  # type: ignore[arg-type]
        **overrides,
    )
    log.info("error tracking enabled")
    return True
