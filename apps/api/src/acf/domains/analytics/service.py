"""First-party product analytics (ASM-F-010): which steps people reach, never what they put in.

Events carry ids and a few small, fixed properties (booleans, kinds, counts). They are written in
the same transaction as the action they describe, mostly by mapping audit events, so an action that
rolls back leaves no event. A failure to write an event never fails the action."""

from __future__ import annotations

import json
import logging
import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from acf.domains.analytics import posthog

log = logging.getLogger("acf.analytics")

NAMES = frozenset(
    {
        "signup",
        "org_created",
        "source_added",
        "review_started",
        "review_completed",
        "report_exported",
        "share_created",
        "plan_created",
        "connector_connected",
    }
)
FUNNEL = (
    "signup",
    "org_created",
    "source_added",
    "review_started",
    "review_completed",
    "report_exported",
    "share_created",
)

# audit action -> (event name, detail keys that may be copied when they are short scalars)
_FROM_AUDIT: dict[str, tuple[str, tuple[str, ...]]] = {
    "user.signed_up": ("signup", ()),
    "organization.created": ("org_created", ()),
    "source.added": ("source_added", ("kind",)),
    "review.started": ("review_started", ()),
    "review.exported": ("report_exported", ("format",)),
    "review.share_created": ("share_created", ()),
    "plan.created": ("plan_created", ()),
    "integration.connected": ("connector_connected", ("provider",)),
}


def _small(props: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in props.items():
        if isinstance(value, bool | int | float) or (isinstance(value, str) and len(value) <= 40):
            out[str(key)[:40]] = value
    return out


async def emit(
    session: AsyncSession,
    name: str,
    *,
    org_id: uuid.UUID | None,
    user_id: uuid.UUID | None = None,
    props: dict[str, Any] | None = None,
) -> None:
    if name not in NAMES:
        raise ValueError(f"unknown product event {name!r}")
    small = _small(props or {})
    try:
        async with session.begin_nested():
            await session.execute(
                text("""INSERT INTO product_events(organization_id, user_id, name, props)
                    VALUES (:org, :usr, :name, CAST(:props AS jsonb))"""),
                {"org": org_id, "usr": user_id, "name": name, "props": _json(small)},
            )
        posthog.queue(session, name, org_id=org_id, user_id=user_id, props=small)
    except Exception:
        log.exception("could not record product event %s", name)


def _json(value: dict[str, Any]) -> str:
    return json.dumps(value, separators=(",", ":"))


def _uuid(value: object) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value)) if value is not None else None
    except ValueError:
        return None


async def from_audit(
    session: AsyncSession,
    *,
    org_id: uuid.UUID,
    actor_type: str,
    actor_id: str,
    on_behalf_of: uuid.UUID | None,
    action: str,
    details: dict[str, Any],
) -> None:
    """Called by the audit service for every audit event; most actions are not product events."""
    mapped = _FROM_AUDIT.get(action)
    if mapped is None:
        return
    name, keys = mapped
    user = _uuid(actor_id) if actor_type == "user" else on_behalf_of
    props = {k: details[k] for k in keys if k in details}
    if actor_type != "user":
        props["via"] = actor_type
    await emit(session, name, org_id=org_id, user_id=user, props=props)


async def forget_user(session: AsyncSession) -> None:
    """Account deletion: keep the person's events only as anonymous counts."""
    await session.execute(text("SELECT acf.forget_product_events()"))
