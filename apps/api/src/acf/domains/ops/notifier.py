"""Owner operations alerts to the internal Slack workspace (not the customer Slack app).

    notify("ai.provider_failure", "Every model provider failed", fields={...})   # request paths
    await post("queue.backlog", "...", dedup_key="backlog:2026123110")            # worker and tasks

Every message names an event from EVENTS. The event decides the channel (one of five
portfolio channels, ids from ACF_OPS_SLACK_CHANNEL_*), the severity in the Block Kit header
and, for some events, a threshold (a Settings attribute). Platform staff switch events
on or off and override thresholds (acf.staff_slack_policy, written to platform_audit);
the effective policy is read through acf.slack_policies() and cached for 60 seconds.

Never raises. A missing token or channel, the kill switch (ACF_OPS_SLACK_ENABLED=false),
dry run (ACF_OPS_SLACK_DRY_RUN=true), a switched-off event, a duplicate inside the dedup
window or the per-channel rate limit all return False. Transient Slack failures (network,
5xx, 429 with Retry-After <= 30 s) are retried twice with backoff. Every outcome is logged
with the event and channel. Messages carry ids and counts, never customer code, findings
text, names or email addresses. Dedup and rate limits are per process."""

from __future__ import annotations

import asyncio
import logging
import time
from collections import deque
from dataclasses import dataclass
from typing import Any

import httpx

from acf.config import Settings, get_settings

log = logging.getLogger(__name__)

POST_URL = "https://slack.com/api/chat.postMessage"
SEVERITIES = ("critical", "error", "warning", "info")
CHANNELS = {
    "incidents": "ops_slack_channel_incidents",
    "deployments": "ops_slack_channel_deployments",
    "security": "ops_slack_channel_security",
    "growth": "ops_slack_channel_growth",
    "support": "ops_slack_channel_support",
}


@dataclass(frozen=True)
class Event:
    channel: str
    severity: str
    label: str
    threshold_setting: str | None = None
    billing: bool = False  # quiet while ACF_BILLING_ENABLED is false


EVENTS: dict[str, Event] = {
    "health.degraded": Event("incidents", "critical", "Readiness check failed (database or dependency)"),
    "errors.burst": Event("incidents", "error", "Failed reviews burst", "ops_review_failure_burst"),
    "queue.backlog": Event("incidents", "error", "Review jobs waiting too long", "ops_queue_backlog"),
    "queue.dead": Event("incidents", "error", "Review job gave up after every attempt"),
    "ai.provider_failure": Event("incidents", "error", "Every model provider failed", "ops_ai_failure_burst"),
    "ai.spend_threshold": Event(
        "incidents", "warning", "Platform AI tokens today near the free-tier budget", "ops_ai_spend_percent"
    ),
    "backup.failed": Event("incidents", "critical", "Backup or restore drill failed"),
    "integration.failure": Event("incidents", "warning", "Customer integration failed or was revoked"),
    "payment.provider_failure": Event("incidents", "error", "Payment provider failure", billing=True),
    "payment.event": Event("growth", "info", "Payment event", billing=True),
    "security.auth_failures": Event(
        "security", "warning", "Repeated rejected sign-in tokens", "ops_auth_failure_burst"
    ),
    "security.staff_new_device": Event("security", "warning", "Staff sign-in from a new device"),
    "security.staff_change": Event("security", "warning", "Platform staff, suspension or flag change"),
    "security.permission_change": Event("security", "info", "Organization role or ownership change"),
    "support.critical": Event("support", "critical", "Urgent support request"),
    "growth.inquiry": Event("support", "info", "Enterprise or sales inquiry"),
    "growth.milestone": Event("growth", "info", "Organization count milestone", "ops_org_milestone_step"),
    "digest.daily": Event("growth", "info", "Daily business summary"),
    "digest.weekly": Event("growth", "info", "Weekly growth summary"),
    "deploy.workflow": Event("deployments", "info", "Deploy and CI results"),
}

_seen: dict[str, float] = {}
_sent: dict[str, deque[float]] = {}
_pending: set[asyncio.Task[bool]] = set()
_policies: dict[str, tuple[bool | None, int | None]] = {}
_policies_at = 0.0
transport: httpx.AsyncBaseTransport | None = None  # tests inject httpx.MockTransport
POLICY_SECONDS = 60


def reset() -> None:
    """Forget dedup, rate and policy state (tests)."""
    global _policies_at
    _seen.clear()
    _sent.clear()
    _bursts.clear()
    _policies.clear()
    _policies_at = 0.0


def channel_id(settings: Settings, channel: str) -> str:
    return str(getattr(settings, CHANNELS.get(channel, ""), "") or "")


def enabled(settings: Settings) -> bool:
    return settings.ops_slack_enabled and (settings.ops_slack_bot_token is not None or settings.ops_slack_dry_run)


def default_threshold(event: str, settings: Settings | None = None) -> int | None:
    spec = EVENTS.get(event)
    if spec is None or spec.threshold_setting is None:
        return None
    return int(getattr(settings or get_settings(), spec.threshold_setting))


def threshold(event: str, settings: Settings | None = None) -> int | None:
    override = _policies.get(event, (None, None))[1]
    return override if override is not None else default_threshold(event, settings)


def is_enabled(event: str, settings: Settings | None = None) -> bool:
    spec = EVENTS.get(event)
    if spec is None:
        return True  # unregistered names are caught by tests; never drop an alert for one
    if spec.billing and not (settings or get_settings()).billing_enabled:
        return False
    override = _policies.get(event, (None, None))[0]
    return True if override is None else override


def set_policies(rows: dict[str, tuple[bool | None, int | None]]) -> None:
    global _policies_at
    _policies.clear()
    _policies.update({k: v for k, v in rows.items() if k in EVENTS})
    _policies_at = time.monotonic()


async def refresh_policies(force: bool = False) -> None:
    """Read staff overrides through acf.slack_policies(). Never raises."""
    global _policies_at
    if not force and time.monotonic() - _policies_at < POLICY_SECONDS:
        return
    _policies_at = time.monotonic()
    try:
        from sqlalchemy import text

        from acf.api.deps import _bind
        from acf.db import sessionmaker

        async with sessionmaker()() as s, s.begin():
            await _bind(s, org=None, user=None, principal="system:ops")
            rows = (await s.execute(text("SELECT event, enabled, threshold FROM acf.slack_policies()"))).all()
        set_policies({str(e): (en, th) for e, en, th in rows})
    except Exception as exc:  # before the migration, or the database is the reason for the alert
        log.debug("ops slack policy refresh skipped (%s)", type(exc).__name__)


def _admit(channel: str, dedup_key: str | None, settings: Settings) -> bool:
    now = time.monotonic()
    if dedup_key:
        key = f"{channel}:{dedup_key}"
        if _seen.get(key, 0) > now:
            return False
        if len(_seen) > 5000:
            for k in [k for k, v in _seen.items() if v <= now]:
                _seen.pop(k, None)
        _seen[key] = now + settings.ops_slack_dedup_seconds
    window = _sent.setdefault(channel, deque())
    while window and window[0] <= now - 60:
        window.popleft()
    if len(window) >= settings.ops_slack_max_per_minute:
        return False
    window.append(now)
    return True


def _escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def message(event: str, channel: str, text: str, fields: dict[str, Any] | None, settings: Settings) -> dict[str, Any]:
    spec = EVENTS.get(event)
    severity = spec.severity if spec else "info"
    env = "" if settings.environment == "production" else f"[{settings.environment}] "
    body = _escape(env + text)[:2900]
    if fields:
        body += "\n" + "\n".join(
            f"• *{_escape(str(k))}*: {_escape(str(v))[:300]}" for k, v in fields.items() if v is not None
        )
    return {
        "channel": channel,
        "text": body[:3900],
        "unfurl_links": False,
        "blocks": [{"type": "section", "text": {"type": "mrkdwn", "text": f"*ASM · {severity}*\n{body[:2900]}"}}],
    }


async def post(
    event: str,
    text: str,
    *,
    dedup_key: str | None = None,
    fields: dict[str, Any] | None = None,
    settings: Settings | None = None,
    force: bool = False,
) -> bool:
    """Send one owner alert. True when Slack accepted it. Never raises.

    `force` skips the staff on/off policy (announcements of policy changes themselves)."""
    try:
        settings = settings or get_settings()
        spec = EVENTS.get(event)
        target = channel_id(settings, spec.channel if spec else "incidents")
        if not enabled(settings) or not target:
            return False
        if not force:
            await refresh_policies()
        if not force and not is_enabled(event, settings):
            log.info("ops slack event switched off", extra={"slack_event": event})
            return False
        if not _admit(target, dedup_key, settings):
            return False
        payload = message(event, target, text, fields, settings)
        if settings.ops_slack_dry_run:
            log.info("ops slack dry run", extra={"slack_event": event})
            return False
        assert settings.ops_slack_bot_token is not None
        headers = {"Authorization": f"Bearer {settings.ops_slack_bot_token.get_secret_value()}"}
        async with httpx.AsyncClient(transport=transport, timeout=5.0) as client:
            for attempt in range(3):
                delay = 2**attempt
                try:
                    res = await client.post(POST_URL, json=payload, headers=headers)
                except httpx.TransportError:
                    pass
                else:
                    if res.status_code == 200 and res.json().get("ok") is True:
                        log.info("ops slack delivered", extra={"slack_event": event, "attempts": attempt + 1})
                        return True
                    if res.status_code == 429:
                        delay = max(delay, int(res.headers.get("Retry-After", "1") or 1))
                    elif res.status_code < 500:
                        break
                if attempt == 2 or delay > 30:
                    break
                await asyncio.sleep(delay)
        log.warning("ops slack delivery failed", extra={"slack_event": event, "attempts": attempt + 1})
        return False
    except Exception as exc:
        log.warning("ops slack post failed (%s)", type(exc).__name__)
        return False


def notify(
    event: str,
    text: str,
    *,
    dedup_key: str | None = None,
    fields: dict[str, Any] | None = None,
    force: bool = False,
) -> None:
    """Fire and forget on the running loop (request paths). Never raises."""
    try:
        settings = get_settings()
        spec = EVENTS.get(event)
        if not enabled(settings) or not channel_id(settings, spec.channel if spec else "incidents"):
            return
        if not force and not is_enabled(event, settings):
            return
        loop = asyncio.get_running_loop()
    except Exception:
        return
    task = loop.create_task(post(event, text, dedup_key=dedup_key, fields=fields, force=force))
    _pending.add(task)
    task.add_done_callback(_pending.discard)


async def drain() -> None:
    if _pending:
        await asyncio.gather(*list(_pending), return_exceptions=True)


# ── burst counters (in memory, per process) ────────────────────────────────

_bursts: dict[str, deque[float]] = {}


def count_burst(event: str, window_seconds: int, settings: Settings | None = None) -> int | None:
    """Record one occurrence; returns the count when it reaches the event's threshold."""
    now = time.monotonic()
    q = _bursts.setdefault(event, deque())
    q.append(now)
    while q and q[0] < now - window_seconds:
        q.popleft()
    limit = threshold(event, settings) or 0
    return len(q) if limit and len(q) >= limit else None
