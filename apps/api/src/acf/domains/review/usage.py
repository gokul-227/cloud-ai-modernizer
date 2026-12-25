"""AI usage ledger (ASM-F-007): token counts per model call, never prompt, code or answer text.

Callers open a ``metered`` scope naming the organization (and review); AI entry points name their
``stage``. The gateway reports every successful model response with ``note``; the scope writes the
collected rows when it closes, in the caller's transaction when one is given, else in its own
transaction bound to the organization (RLS applies either way). A failure to write the ledger is
logged and never fails the review itself."""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager, contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

log = logging.getLogger("acf.usage")

MAX_TOKENS = 10_000_000  # a single call never reports more; guards against nonsense provider values


@dataclass
class Call:
    stage: str
    provider: str
    model: str
    platform: bool
    tokens_in: int
    tokens_out: int
    estimated: bool


@dataclass
class Meter:
    org_id: uuid.UUID
    review_id: uuid.UUID | None
    calls: list[Call] = field(default_factory=list)
    closed: bool = False


_meter: ContextVar[Meter | None] = ContextVar("acf_ai_meter", default=None)
_stage: ContextVar[str] = ContextVar("acf_ai_stage", default="other")


@contextmanager
def stage(name: str) -> Iterator[None]:
    token = _stage.set(name[:40])
    try:
        yield
    finally:
        _stage.reset(token)


def _count(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return max(0, min(int(value), MAX_TOKENS))


def estimate(chars: int) -> int:
    """Rough token count for providers that do not report usage (about four characters per token)."""
    return max(0, min((chars + 3) // 4, MAX_TOKENS))


def note(*, provider: str, model: str, platform: bool, usage: Any, prompt_chars: int, completion_chars: int) -> None:
    """Record one successful model call in the open scope (no scope -> nothing is recorded)."""
    meter = _meter.get()
    if meter is None or meter.closed:  # e.g. a background task that inherited a finished scope
        return
    tokens_in = tokens_out = None
    if isinstance(usage, dict):
        tokens_in = _count(usage.get("prompt_tokens", usage.get("input_tokens")))
        tokens_out = _count(usage.get("completion_tokens", usage.get("output_tokens")))
    estimated = tokens_in is None or tokens_out is None
    meter.calls.append(
        Call(
            stage=_stage.get(),
            provider=provider[:40],
            model=model[:200],
            platform=platform,
            tokens_in=tokens_in if tokens_in is not None else estimate(prompt_chars),
            tokens_out=tokens_out if tokens_out is not None else estimate(completion_chars),
            estimated=estimated,
        )
    )


async def _insert(session: AsyncSession, meter: Meter) -> None:
    await session.execute(
        text("""INSERT INTO ai_usage(organization_id, review_id, stage, provider, model, tokens_in, tokens_out,
            estimated, platform) VALUES (:org, :rid, :stage, :provider, :model, :tin, :tout, :est, :platform)"""),
        [
            {
                "org": meter.org_id,
                "rid": meter.review_id,
                "stage": c.stage,
                "provider": c.provider,
                "model": c.model,
                "tin": c.tokens_in,
                "tout": c.tokens_out,
                "est": c.estimated,
                "platform": c.platform,
            }
            for c in meter.calls
        ],
    )


async def write(meter: Meter, session: AsyncSession | None = None) -> None:
    if not meter.calls:
        return
    try:
        if session is not None:
            async with session.begin_nested():
                await _insert(session, meter)
            return
        from acf.api.deps import _bind
        from acf.db import sessionmaker

        async with sessionmaker()() as s, s.begin():
            await _bind(s, org=meter.org_id, user=None, principal="system:usage")
            await _insert(s, meter)
    except Exception:
        log.exception("could not record AI usage (%d calls)", len(meter.calls))


@asynccontextmanager
async def metered(
    org_id: uuid.UUID, review_id: uuid.UUID | None = None, session: AsyncSession | None = None
) -> AsyncIterator[Meter]:
    meter = Meter(org_id, review_id)
    token = _meter.set(meter)
    try:
        yield meter
    finally:
        _meter.reset(token)
        meter.closed = True
        await write(meter, session)
