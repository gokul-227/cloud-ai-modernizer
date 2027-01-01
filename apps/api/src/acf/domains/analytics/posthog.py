"""Optional forwarding of product events to PostHog (EU), off unless ACF_POSTHOG_KEY is set.

Server-side only: no browser script, no cookies, no session replay, GeoIP off. Each event carries the
event name, the same allow-listed properties as the first-party table and an opaque id: an HMAC of the
user id keyed with ACF_ANALYTICS_ID_SALT (without the salt, or for events without a person, no person
profile is made and the id is random). The organization is sent only as an HMAC too. Nothing is sent for
a request that carries DNT: 1 or Sec-GPC: 1. Events are sent only after the transaction that recorded
them commits, fire-and-forget with a short timeout; failures are logged and dropped (the first-party
table stays the record)."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession

from acf.config import get_settings
from acf.domains.analytics.context import opted_out

log = logging.getLogger("acf.analytics.posthog")

_PENDING = "acf_posthog_pending"
_tasks: set[asyncio.Task[bool]] = set()


def enabled() -> bool:
    key = get_settings().posthog_key
    return bool(key and key.get_secret_value())


def opaque(kind: str, value: uuid.UUID | None) -> str | None:
    """A stable, non-reversible id for PostHog; None without a salt or a value."""
    salt = get_settings().analytics_id_salt
    if value is None or salt is None or not salt.get_secret_value():
        return None
    digest = hmac.new(salt.get_secret_value().encode(), f"{kind}:{value}".encode(), hashlib.sha256).hexdigest()
    return digest[:32]


def queue(
    session: AsyncSession, name: str, *, org_id: uuid.UUID | None, user_id: uuid.UUID | None, props: dict[str, Any]
) -> None:
    if not enabled() or opted_out.get():
        return
    sync = session.sync_session
    pending: list[dict[str, Any]] | None = sync.info.get(_PENDING)
    if pending is None:
        pending = sync.info[_PENDING] = []
        event.listen(sync, "after_commit", _after_commit, once=True)
        event.listen(sync, "after_rollback", _after_rollback, once=True)
    person = opaque("user", user_id)
    org = opaque("org", org_id)
    pending.append(
        {
            "event": name,
            "distinct_id": person or uuid.uuid4().hex,
            "timestamp": datetime.now(UTC).isoformat(),
            "properties": {
                **props,
                **({"organization": org} if org else {}),
                "$process_person_profile": person is not None,
                "$geoip_disable": True,
            },
        }
    )


def _take(sync: Any) -> list[dict[str, Any]]:
    return sync.info.pop(_PENDING, None) or []


def _after_rollback(sync: Any) -> None:
    sync.info.pop(_PENDING, None)
    if event.contains(sync, "after_commit", _after_commit):
        event.remove(sync, "after_commit", _after_commit)


def _after_commit(sync: Any) -> None:
    batch = _take(sync)
    if event.contains(sync, "after_rollback", _after_rollback):
        event.remove(sync, "after_rollback", _after_rollback)
    if not batch:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    task = loop.create_task(send(batch))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def send(batch: list[dict[str, Any]], transport: httpx.AsyncBaseTransport | None = None) -> bool:
    settings = get_settings()
    if not settings.posthog_key:
        return False
    body = {"api_key": settings.posthog_key.get_secret_value(), "batch": batch}
    try:
        async with httpx.AsyncClient(timeout=settings.posthog_timeout_seconds, transport=transport) as client:
            r = await client.post(f"{settings.posthog_host.rstrip('/')}/batch/", json=body)
        if r.is_success:
            return True
        log.warning("posthog rejected %d events (HTTP %d)", len(batch), r.status_code)
    except httpx.HTTPError as exc:
        log.warning("posthog unreachable (%s); %d events dropped", type(exc).__name__, len(batch))
    return False
