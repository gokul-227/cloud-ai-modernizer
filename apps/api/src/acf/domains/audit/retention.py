"""Scheduled clean-up of records past their retention period (owner decision 2026-12-25).

Periods live in the database function `acf.purge_expired` (migration 0019): staff audit log 3 years,
security log (organization audit events, which hold IP addresses) 1 year. Each call removes at most one
batch per kind, so a run never holds long locks; running it again removes nothing new (idempotent).
Account deletion (immediate pseudonymization) is unchanged and is not part of this job. Only those two
tables (and the audit anchors that keep shortened chains verifiable) are touched.
"""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import text

from acf.db import sessionmaker

log = logging.getLogger("acf.retention")

LOCK_KEY = "acf:retention"
MAX_BATCHES = 1000  # per run: at most MAX_BATCHES x batch rows per kind; the next run continues


async def purge_once(batch: int = 1000) -> dict[str, int]:
    """Remove expired rows in batches until none are left (or the per-run cap is reached).

    Returns rows removed per kind. Only one process runs it at a time; a concurrent call returns {}."""
    removed: dict[str, int] = {}
    for _ in range(MAX_BATCHES):
        async with sessionmaker()() as session, session.begin():
            got = await session.scalar(
                text("SELECT pg_try_advisory_xact_lock(hashtextextended(:k,0))"), {"k": LOCK_KEY}
            )
            if not got:
                return removed
            rows = (await session.execute(text("SELECT kind, removed FROM acf.purge_expired(:b)"), {"b": batch})).all()
        for kind, count in rows:
            removed[kind] = removed.get(kind, 0) + int(count)
        if all(int(count) < batch for _, count in rows):
            break
    return removed


async def run_forever(interval_hours: float, first_delay_seconds: float = 300) -> None:
    """Background loop started by the API process. Failures are logged and retried at the next interval."""
    await asyncio.sleep(first_delay_seconds)
    while True:
        try:
            removed = await purge_once()
            log.info("retention run finished", extra={"removed": removed})
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("retention run failed")
        await asyncio.sleep(interval_hours * 3600)
