"""Expire only archives marked at upload. Reports and legacy uploads stay intact."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import uuid
from pathlib import Path

from sqlalchemy import select, text

from acf.api.deps import _bind
from acf.config import Settings, get_settings
from acf.db import sessionmaker
from acf.domains.audit.service import Actor, record
from acf.domains.review.models import ProductSource

log = logging.getLogger("acf.retention.archives")
BATCH = 200
INTERVAL_SECONDS = 24 * 3600
_task: asyncio.Task[None] | None = None


async def _expire(settings: Settings, org: uuid.UUID, source_id: uuid.UUID, days: int) -> Path | None:
    from acf.domains.review.engine import blob_path

    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=org, user=None, principal="system:retention")
        src = (await s.execute(select(ProductSource).where(ProductSource.id == source_id))).scalar_one_or_none()
        if src is None or not src.storage_key or src.stats.get("retention_days") != days:
            return None
        path = blob_path(settings, org, src.storage_key)
        await s.execute(text("DELETE FROM source_indexes WHERE source_id=:id"), {"id": source_id})
        src.storage_key = None
        src.stats = {
            **(src.stats or {}),
            "status": "failed",
            "error": f"Archive removed after {days} days (retention). Upload or import it again to review it.",
        }
        await record(
            s,
            org_id=org,
            actor=Actor("system", "retention"),
            action="source.archive_expired",
            resource_type="product_source",
            resource_id=source_id,
            details={"days": days},
        )
    return path


async def run_once(settings: Settings | None = None) -> int:
    settings = settings or get_settings()
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=None, user=None, principal="system:retention")
        rows = (await s.execute(text("SELECT * FROM acf.due_uploads(:n)"), {"n": BATCH})).all()
    removed = 0
    for org, source_id, days in rows:
        try:
            path = await _expire(settings, org, source_id, days)
        except Exception:
            log.exception("could not expire archive %s", source_id)
            continue
        if path is not None:
            await asyncio.to_thread(path.unlink, missing_ok=True)  # after the commit: the row no longer points here
            removed += 1
    if removed:
        log.info("archive retention removed %d archives", removed)
    return removed


async def _loop() -> None:
    await asyncio.sleep(300)
    while True:
        try:
            await run_once()
        except Exception:
            log.exception("archive retention run failed")
        await asyncio.sleep(INTERVAL_SECONDS)


def start() -> None:
    global _task
    if _task is None:
        _task = asyncio.get_running_loop().create_task(_loop())


async def stop() -> None:
    global _task
    if _task is not None:
        _task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await _task
        _task = None


async def dry_run() -> int:
    """Count archives older than 30 days under the hypothetical default, without writes."""
    async with sessionmaker()() as s:
        return int((await s.execute(text("SELECT count(*) FROM acf.expired_archives(30, NULL)"))).scalar_one())


if __name__ == "__main__":
    import argparse
    import sys

    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", required=True)
    parser.parse_args()
    sys.stdout.write(f"Archives older than 30 days (hypothetical): {asyncio.run(dry_run())}\n")
