"""Where owner alerts come from (domains/ops/notifier.py). Each helper never raises.

on_auth_failure()          auth.py, rejected bearer token (burst -> #portfolio-security)
on_models_exhausted()      review gateway, every model provider failed (burst -> incidents)
on_review_failed()         review engine, a review failed (burst -> incidents)
on_audit(...)              audit.record: role/ownership changes, integrations revoked or failing
on_staff_change(...)       staff console changes (suspensions, operators, flags, policies)
staff_device(...)          staff sign-in from a new device
run_forever()              API lifespan: queue backlog and dead jobs, platform AI tokens, daily and
                           weekly digests and milestones (each claimed once across processes)
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import text

from acf.config import get_settings
from acf.domains.ops import notifier

log = logging.getLogger(__name__)

PERMISSION_ACTIONS = {
    "member.role_changed",
    "member.removed",
    "role.created",
    "role_assignment.created",
    "role_assignment.deleted",
    "organization.mfa_required",
    "organization.deleted",
    "api_key.created",
    "api_key.revoked",
}
INTEGRATION_ACTIONS = {"integration.needs_reconnect", "slack.app_uninstalled", "slack.tokens_revoked"}


def on_auth_failure() -> None:
    n = notifier.count_burst("security.auth_failures", 600)
    if n:
        notifier.notify(
            "security.auth_failures",
            f":rotating_light: {n} rejected sign-in tokens in 10 minutes",
            dedup_key="auth-failure-burst",
        )


def on_models_exhausted(providers: list[str]) -> None:
    n = notifier.count_burst("ai.provider_failure", 600)
    if n:
        notifier.notify(
            "ai.provider_failure",
            f":robot_face: Every model provider failed {n} times in 10 minutes",
            dedup_key="ai-exhausted",
            fields={"providers": ", ".join(providers)[:300]},
        )


def on_review_failed(org_id: uuid.UUID, review_id: uuid.UUID) -> None:
    n = notifier.count_burst("errors.burst", 3600)
    if n:
        notifier.notify(
            "errors.burst",
            f":warning: {n} reviews failed in the last hour",
            dedup_key="review-failures",
            fields={"latest review": str(review_id), "organization": str(org_id)},
        )


def on_audit(action: str, org_id: uuid.UUID, resource_type: str, resource_id: str | None) -> None:
    """Ids and action names only: never details, names or emails."""
    if action in PERMISSION_ACTIONS:
        notifier.notify(
            "security.permission_change",
            f":closed_lock_with_key: {action}",
            fields={"organization": str(org_id), resource_type: resource_id},
        )
    elif action in INTEGRATION_ACTIONS:
        notifier.notify(
            "integration.failure",
            f":electric_plug: {action}",
            dedup_key=f"{action}:{org_id}",
            fields={"organization": str(org_id), resource_type: resource_id},
        )


def on_staff_change(kind: str, value: str, target: str | None, actor: uuid.UUID) -> None:
    notifier.notify(
        "security.staff_change",
        f":closed_lock_with_key: Staff change: {kind} {value}",
        fields={"target": target, "by": str(actor)},
    )


_BROWSERS = (("Edg/", "Edge"), ("Firefox/", "Firefox"), ("Chrome/", "Chrome"), ("Safari/", "Safari"))
_SYSTEMS = (
    ("iPhone", "iOS"),
    ("iPad", "iPadOS"),
    ("Android", "Android"),
    ("Mac OS X", "macOS"),
    ("Windows", "Windows"),
    ("Linux", "Linux"),
)
_known: set[tuple[uuid.UUID, str]] = set()


def device_label(ua: str) -> str:
    browser = next((n for k, n in _BROWSERS if k in ua), "Other browser")
    system = next((n for k, n in _SYSTEMS if k in ua), "other system")
    return f"{browser} on {system}"


def device_fingerprint(user_id: uuid.UUID, ua: str) -> str:
    stable = re.sub(r"[\d._]+", "", ua.strip().lower())[:400]  # browser updates are the same device
    return hashlib.sha256(f"{user_id}|{stable}".encode()).hexdigest()


async def staff_device(session: Any, user_id: uuid.UUID, ua: str) -> str:
    """Record the staff member's device; announce a new one (never the IP address)."""
    fp = device_fingerprint(user_id, ua)
    if (user_id, fp) in _known:
        return "known"
    try:
        async with session.begin_nested():
            seen = str(
                await session.scalar(text("SELECT acf.staff_device_seen(:f, :l)"), {"f": fp, "l": device_label(ua)})
            )
    except Exception as exc:
        log.warning("staff device check failed (%s)", type(exc).__name__)
        return "error"
    if seen in ("known", "first", "new"):
        _known.add((user_id, fp))
    if seen == "new":
        notifier.notify(
            "security.staff_new_device",
            ":desktop_computer: Staff sign-in from a new device",
            dedup_key=f"device:{fp[:16]}",
            fields={
                "staff": str(user_id),
                "device": device_label(ua),
                "if this was not you": "disable the operator now",
            },
        )
    return seen


# ── scheduled checks ───────────────────────────────────────────────────────


async def _system(sql: str, params: dict[str, Any] | None = None) -> Any:
    from acf.api.deps import _bind
    from acf.db import sessionmaker

    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=None, user=None, principal="system:ops")
        return (await s.execute(text(sql), params or {})).first()


async def _claim(key: str) -> bool:
    row = await _system("SELECT acf.ops_claim(:k)", {"k": key})
    return bool(row and row[0])


async def check_queue(now: datetime | None = None) -> dict[str, int]:
    settings = get_settings()
    now = now or datetime.now(UTC)
    row = await _system("SELECT * FROM acf.ops_queue(:m)", {"m": settings.ops_queue_backlog_minutes})
    waiting, dead = (int(row[0]), int(row[1])) if row else (0, 0)
    limit = notifier.threshold("queue.backlog", settings) or 0
    if limit and waiting >= limit:
        await notifier.post(
            "queue.backlog",
            f":hourglass: {waiting} review jobs have waited over {settings.ops_queue_backlog_minutes} minutes",
            dedup_key=f"backlog:{now:%Y%m%d%H}",
            fields={"threshold": limit},
        )
    if dead:
        await notifier.post(
            "queue.dead",
            f":skull: {dead} review jobs gave up after every attempt in the last hour",
            dedup_key=f"dead:{now:%Y%m%d%H}",
        )
    return {"waiting": waiting, "dead_last_hour": dead}


async def check_ai_tokens(now: datetime | None = None) -> int | None:
    settings = get_settings()
    now = now or datetime.now(UTC)
    budget = settings.ops_ai_daily_platform_tokens
    if budget <= 0:
        return None
    row = await _system("SELECT acf.ops_platform_tokens_today()")
    used = int(row[0]) if row else 0
    pct = 100 * used / budget
    limit = notifier.threshold("ai.spend_threshold", settings) or 0
    if limit and pct >= limit and await _claim(f"ai-tokens:{now:%Y%m%d}:{limit}"):
        await notifier.post(
            "ai.spend_threshold",
            f":money_with_wings: Platform AI tokens today at {pct:.0f}% of the daily budget",
            fields={"used": f"{used:,}", "budget": f"{budget:,}", "threshold": f"{limit}%"},
        )
    return used


LABELS = {
    "support": "support requests",
    "feedback": "feedback",
    "inquiries": "enterprise inquiries",
    "new_users": "new users",
    "new_organizations": "new organizations",
    "activated_organizations": "organizations with a first completed review",
    "new_projects": "new projects",
    "reviews_completed": "reviews completed",
    "reviews_failed": "reviews failed",
    "organizations": "organizations (total)",
    "users": "users (total)",
}


async def digest(now: datetime | None = None) -> dict[str, Any] | None:
    """Daily summary at 07:10 UTC, weekly growth on Mondays, organization milestones. Real counts only."""
    now = now or datetime.now(UTC)
    if now.hour < 7 or (now.hour == 7 and now.minute < 10):
        return None
    if not await _claim(f"digest:{now:%Y%m%d}"):
        return None
    row = await _system("SELECT acf.ops_digest(:s)", {"s": now - timedelta(days=1)})
    counts: dict[str, int] = dict(row[0]) if row else {}
    fields: dict[str, object] = {
        LABELS[k] + ("" if k in ("organizations", "users") else " (24 h)"): int(counts.get(k, 0)) for k in LABELS
    }
    await notifier.post("digest.daily", f":sunrise: Daily summary, {now:%a %d %b}", fields=fields)
    if now.weekday() == 0:
        week = await _system("SELECT acf.ops_digest(:s)", {"s": now - timedelta(days=7)})
        w: dict[str, int] = dict(week[0]) if week else {}
        await notifier.post(
            "digest.weekly",
            ":chart_with_upwards_trend: Weekly growth",
            fields={
                LABELS[k] + ("" if k in ("organizations", "users") else " (7 d)"): int(w.get(k, 0)) for k in LABELS
            },
        )
    step = notifier.threshold("growth.milestone") or 0
    total, before = int(counts.get("organizations", 0)), int(counts.get("organizations_before", 0))
    if step and total // step > before // step and await _claim(f"milestone:{(total // step) * step}"):
        await notifier.post(
            "growth.milestone",
            f":tada: {(total // step) * step:,} organizations reached",
            fields={"organizations now": total},
        )
    return counts


async def run_forever(interval: float = 300.0) -> None:
    """API lifespan loop. Every instance runs it; claims keep each message single."""
    while True:
        await asyncio.sleep(interval)
        settings = get_settings()
        if not notifier.enabled(settings):
            continue
        for check in (check_queue, check_ai_tokens, digest):
            try:
                await check()
            except Exception as exc:
                log.warning("ops check %s failed (%s)", check.__name__, type(exc).__name__)
