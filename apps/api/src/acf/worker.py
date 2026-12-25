"""Review worker (ASM-F-004): runs reviews from the durable review_jobs queue, outside the API process.

Start with ``python -m acf.worker`` (compose profile ``worker``) and set ACF_REVIEW_WORKER=true on both the API
and the worker. Each job is claimed with SKIP LOCKED and a lease the worker renews while the review runs; a
worker that dies leaves its lease to expire and another (or the restarted) worker picks the review up again,
at most three times. On SIGTERM the worker stops claiming, cancels running reviews and hands their jobs back
to the queue without using up an attempt. The review itself runs exactly as in the API (engine.run_review),
under the organization's row-level security binding."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import os
import signal
import socket
import uuid
from datetime import UTC, datetime

from sqlalchemy import text

from acf.api.deps import _bind
from acf.config import Settings, get_settings
from acf.db import dispose_engine, sessionmaker
from acf.domains.billing.plans import load as load_plans
from acf.domains.review import engine
from acf.domains.review.effort import load as load_effort
from acf.errortracking import init_error_tracking
from acf.logging import configure_logging

log = logging.getLogger("acf.worker")
POLL_SECONDS = 2.0
ADOPT_EVERY_SECONDS = 30.0


def worker_id() -> str:
    return f"{socket.gethostname()[:60]}:{os.getpid()}:{uuid.uuid4().hex[:8]}"


async def _system(sql: str, params: dict[str, object]) -> list[tuple[object, ...]]:
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=None, user=None, principal="system:worker")
        return [tuple(r) for r in (await s.execute(text(sql), params)).all()]


async def claim(worker: str, lease: int) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID, int] | None:
    rows = await _system(
        "SELECT id, organization_id, review_id, attempts FROM acf.review_job_claim(:w, :l)", {"w": worker, "l": lease}
    )
    if not rows:
        return None
    job, org, review, attempts = rows[0]
    assert isinstance(job, uuid.UUID) and isinstance(org, uuid.UUID) and isinstance(review, uuid.UUID)
    return job, org, review, int(attempts)  # type: ignore[call-overload]


async def renew(job: uuid.UUID, worker: str, lease: int) -> bool:
    return bool(await _system("SELECT acf.review_job_renew(:j, :w, :l)", {"j": job, "w": worker, "l": lease}))


async def finish(job: uuid.UUID, worker: str, done: bool) -> None:
    await _system("SELECT acf.review_job_finish(:j, :w, :d)", {"j": job, "w": worker, "d": done})


async def housekeeping() -> None:
    """Adopt queued reviews whose enqueue was lost, and fail reviews whose job ran out of attempts."""
    adopted = await _system("SELECT acf.review_job_adopt()", {})
    if adopted and adopted[0][0]:
        log.warning("adopted %s queued reviews without a job", adopted[0][0])
    for org, review in await _system("SELECT organization_id, review_id FROM acf.review_job_reap()", {}):
        assert isinstance(org, uuid.UUID) and isinstance(review, uuid.UUID)
        log.error("review %s gave up after repeated interruptions", review)
        await engine._set(
            org,
            review,
            status="failed",
            stage=None,
            error="Review interrupted repeatedly; start a new review",
            finished_at=datetime.now(UTC),
        )


async def run_job(job: uuid.UUID, org: uuid.UUID, review: uuid.UUID, worker: str, lease: int) -> None:
    async def keep_lease() -> None:
        while True:
            await asyncio.sleep(lease / 3)
            if not await renew(job, worker, lease):
                log.error("lost the lease on review job %s", job)
                return

    keeper = asyncio.create_task(keep_lease())
    try:
        await engine.run_review(org, review)
    except asyncio.CancelledError:
        keeper.cancel()
        with contextlib.suppress(Exception):
            await asyncio.shield(finish(job, worker, False))  # back to the queue, attempt not used
        raise
    finally:
        keeper.cancel()
    await finish(job, worker, True)


class Worker:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.id = worker_id()
        self.stopping = asyncio.Event()
        self.running: set[asyncio.Task[None]] = set()

    async def tick(self) -> int:
        """Claim jobs up to the free slots. Returns how many were started."""
        started = 0
        while len(self.running) < self.settings.max_concurrent_reviews and not self.stopping.is_set():
            got = await claim(self.id, self.settings.review_job_lease_seconds)
            if got is None:
                break
            job, org, review, attempts = got
            log.info("claimed review %s (attempt %d)", review, attempts)
            task = asyncio.create_task(run_job(job, org, review, self.id, self.settings.review_job_lease_seconds))
            self.running.add(task)
            task.add_done_callback(self.running.discard)
            started += 1
        return started

    async def run(self) -> None:
        last_housekeeping = 0.0
        loop = asyncio.get_running_loop()
        while not self.stopping.is_set():
            try:
                if loop.time() - last_housekeeping >= ADOPT_EVERY_SECONDS:
                    await housekeeping()
                    last_housekeeping = loop.time()
                await self.tick()
            except Exception:
                log.exception("worker loop error")
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self.stopping.wait(), POLL_SECONDS)
        await self.shutdown()

    async def shutdown(self) -> None:
        pending = list(self.running)
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        await engine.cancel_background_tasks()


async def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    init_error_tracking(settings)
    load_plans()
    load_effort()  # an invalid effort file refuses to start
    w = Worker(settings)
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, w.stopping.set)
    if not settings.review_worker:
        # The API runs reviews itself; claiming or adopting here would run them twice.
        log.warning("ACF_REVIEW_WORKER is false: reviews run in the API process; the worker stays idle")
        await w.stopping.wait()
        return
    log.info("review worker %s started", w.id)
    try:
        await w.run()
    finally:
        await dispose_engine()


if __name__ == "__main__":
    asyncio.run(main())
