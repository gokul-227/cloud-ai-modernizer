"""Entitlements (ASM-F-101): what an organization's plan allows, checked server-side at each limit point.

While billing is off every organization gets the default plan (``launch``), which equals today's
behaviour, so this layer changes nothing until the owner switches billing on. With billing on, the
organization's plan comes from ``organizations.plan_key``, written only by verified Stripe webhooks."""

from __future__ import annotations

import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from acf.config import get_settings
from acf.domains.billing.plans import LimitKey, Plan, load
from acf.errors import ProblemError

LABELS: dict[str, str] = {
    "projects": "projects",
    "members": "members (including pending invitations)",
    "api_keys": "active API keys",
    "ai_providers": "AI providers",
}


async def plan_key(session: AsyncSession, org_id: uuid.UUID) -> str:
    plans = load()
    if not get_settings().billing_enabled:
        return plans.default
    key = await session.scalar(text("SELECT plan_key FROM organizations WHERE id=:id"), {"id": org_id})
    return key if key in plans.plans else plans.default


async def plan(session: AsyncSession, org_id: uuid.UUID) -> tuple[str, Plan]:
    key = await plan_key(session, org_id)
    return key, load().plans[key]


async def limit(session: AsyncSession, org_id: uuid.UUID, key: LimitKey) -> int | None:
    _, p = await plan(session, org_id)
    value: int | None = getattr(p.limits, key)
    return value


async def require(session: AsyncSession, org_id: uuid.UUID, key: LimitKey, used: int) -> None:
    """Refuse an action that would go past the plan limit (problem+json, code plan_limit)."""
    cap = await limit(session, org_id, key)
    if cap is not None and used >= cap:
        raise ProblemError(
            402,
            "plan_limit",
            "Plan limit reached",
            f"Your plan allows {cap} {LABELS.get(key, key)}. Remove one or ask an owner about the plan.",
            limit=key,
            allowed=cap,
        )
