"""Source archive retention (ASM-F-012): remove uploaded or imported archives after N days. OFF by default.

ACF_ARCHIVE_RETENTION_DAYS = 0 (default) never removes anything; the owner chooses a period. When on, an
archive past the period is deleted from storage, its repository index is dropped and the source is marked
failed with a plain reason, so reviews skip it and the user can upload it again. Each removal is audited."""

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
        if src is None or not src.storage_key:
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
    days = settings.archive_retention_days
    if days <= 0:
        return 0
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=None, user=None, principal="system:retention")
        rows = (
            await s.execute(
                text("SELECT organization_id, id FROM acf.expired_archives(:d, :n)"), {"d": days, "n": BATCH}
            )
        ).all()
    removed = 0
    for org, source_id in rows:
        try:
            path = await _expire(settings, org, source_id, days)
        except Exception:
            log.exception("could not expire archive %s", source_id)
            continue
        if path is not None:
            await asyncio.to_thread(path.unlink, missing_ok=True)  # after the commit: the row no longer points here
            removed += 1
    if removed:
        log.info("archive retention removed %d archives older than %d days", removed, days)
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
    if get_settings().archive_retention_days > 0 and _task is None:
        _task = asyncio.get_running_loop().create_task(_loop())


async def stop() -> None:
    global _task
    if _task is not None:
        _task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await _task
        _task = None
