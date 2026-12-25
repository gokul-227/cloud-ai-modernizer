"""Optional forwarding of product events to PostHog (EU), off unless ACF_POSTHOG_KEY is set.

Server-side only: no browser script, no cookies, no session replay. Each event carries the event
name, a pseudonymous distinct id (user id, else organization id) and the same small scalar
properties as the first-party table. Events are sent only after the transaction that recorded
them commits; delivery failures are logged and dropped (the first-party table stays the record)."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession

from acf.config import get_settings

log = logging.getLogger("acf.analytics.posthog")

_PENDING = "acf_posthog_pending"
_tasks: set[asyncio.Task[bool]] = set()


def enabled() -> bool:
    key = get_settings().posthog_key
    return bool(key and key.get_secret_value())


def queue(
    session: AsyncSession, name: str, *, org_id: uuid.UUID | None, user_id: uuid.UUID | None, props: dict[str, Any]
) -> None:
    if not enabled():
        return
    sync = session.sync_session
    pending: list[dict[str, Any]] | None = sync.info.get(_PENDING)
    if pending is None:
        pending = sync.info[_PENDING] = []
        event.listen(sync, "after_commit", _after_commit, once=True)
        event.listen(sync, "after_rollback", _after_rollback, once=True)
    distinct = str(user_id or org_id or "anonymous")
    pending.append(
        {
            "event": name,
            "distinct_id": distinct,
            "timestamp": datetime.now(UTC).isoformat(),
            "properties": {
                **props,
                **({"organization": str(org_id)} if org_id else {}),
                "$process_person_profile": False,  # no person profiles, only event counts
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
        async with httpx.AsyncClient(timeout=10, transport=transport) as client:
            r = await client.post(f"{settings.posthog_host.rstrip('/')}/batch/", json=body)
        if r.is_success:
            return True
        log.warning("posthog rejected %d events (HTTP %d)", len(batch), r.status_code)
    except httpx.HTTPError as exc:
        log.warning("posthog unreachable (%s); %d events dropped", type(exc).__name__, len(batch))
    return False
