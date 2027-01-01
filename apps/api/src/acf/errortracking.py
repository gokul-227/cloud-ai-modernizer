"""Error tracking to a Sentry-compatible endpoint (the self-hosted GlitchTip), off unless ACF_SENTRY_DSN is set.

Events never carry request bodies, cookies, auth headers, query strings, local variables, user details,
customer code or AI prompts: `scrub` keeps an allow-list of fields and discards free text.
Only request_id / org_id tags tie an event back to the structured logs."""

from __future__ import annotations

import logging
import re
from typing import TYPE_CHECKING, Any

from acf.logging import org_id_var, request_id_var

if TYPE_CHECKING:
    from acf.config import Settings

log = logging.getLogger("acf.errortracking")

MAX_MESSAGE = 300
WEB_ERRORS = {"Browser error", "Unhandled browser rejection"}


def scrub(event: dict[str, Any], _hint: dict[str, Any] | None = None) -> dict[str, Any]:
    clean: dict[str, Any] = {
        k: event[k] for k in ("event_id", "timestamp", "level", "environment", "release", "platform") if k in event
    }
    method = (event.get("request") or {}).get("method")
    if method in ("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"):
        clean["request"] = {"method": method}
    errors = []
    for exc in (event.get("exception") or {}).get("values") or []:
        frames = []
        for frame in (exc.get("stacktrace") or {}).get("frames") or []:
            safe = {}
            if re.fullmatch(r"acf(?:[.]\w+)+", str(frame.get("module"))):
                safe["module"] = frame["module"]
                if isinstance(frame.get("lineno"), int):
                    safe["lineno"] = frame["lineno"]
            frames.append(safe)
        name = str(exc.get("type"))
        errors.append(
            {
                "type": name if re.fullmatch(r"\w{1,80}Error", name) else "Exception",
                "value": "[redacted]",
                "stacktrace": {"frames": frames},
            }
        )
    if errors:
        clean["exception"] = {"values": errors}
    else:
        message = str(event.get("message"))
        clean["message"] = message if message in WEB_ERRORS else "Application error"
    clean["tags"] = {
        key: value
        for key, value in (("request_id", request_id_var.get()), ("org_id", org_id_var.get()))
        if value and re.fullmatch(r"[a-fA-F0-9-]{32,36}|[a-z]{2,6}-[a-z0-9]{1,8}", str(value))
    }
    return clean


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
        include_source_context=False,
        traces_sample_rate=0.0,
        auto_session_tracking=False,
        before_send=scrub,  # type: ignore[arg-type]
        **overrides,
    )
    log.info("error tracking enabled")
    return True
