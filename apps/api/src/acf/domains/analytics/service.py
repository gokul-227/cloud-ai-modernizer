"""First-party product analytics (ASM-F-010): which steps people reach, never what they put in.

One taxonomy (`object_action`, docs/analytics/EVENTS.md) with a per-event property allow-list enforced
here: a property outside the list, or a value that is not a boolean, a small number or a short token, is
dropped before anything is stored or forwarded. State changes are recorded by the API in the same
transaction as the action (mostly by mapping audit events), so an action that rolls back leaves no event;
the web app may only send interaction events (CLIENT_EVENTS). A failure to record never fails the action."""

from __future__ import annotations

import json
import logging
import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from acf.domains.analytics import posthog
from acf.domains.analytics.context import token

log = logging.getLogger("acf.analytics")

_VIA = frozenset({"via"})
EVENT_PROPERTIES: dict[str, frozenset[str]] = {
    # interactions, sent by the web app
    "landing_viewed": frozenset({"page", "referrer"}),
    "signup_started": frozenset({"method"}),
    "onboarding_started": frozenset({"step"}),
    "feature_used": frozenset({"feature", "via"}),
    "search_performed": frozenset({"area", "results", "filters"}),
    "support_requested": frozenset({"channel"}),
    # state changes, recorded by the API
    "signup_completed": frozenset({"method", "referred", "utm_source", "utm_medium", "utm_campaign", "utm_content"}),
    "email_verified": frozenset({"method"}),
    "organization_created": _VIA,
    "onboarding_completed": frozenset(),
    "source_added": frozenset({"kind", "via"}),
    "review_started": _VIA,
    "review_completed": frozenset({"ai", "platform"}),
    "first_value_reached": frozenset({"value"}),
    "report_exported": frozenset({"format", "via"}),
    "share_created": _VIA,
    "plan_created": _VIA,
    "integration_used": frozenset({"integration", "action", "via"}),
    "returning_session": frozenset({"days_since_signup"}),
    "referral_attributed": frozenset({"code"}),
    "subscription_started": frozenset({"plan", "via"}),
    "subscription_converted": frozenset({"plan"}),
    "subscription_cancelled": frozenset({"plan"}),
}
NAMES = frozenset(EVENT_PROPERTIES)
CLIENT_EVENTS = frozenset(
    {"landing_viewed", "signup_started", "onboarding_started", "feature_used", "search_performed", "support_requested"}
)
ANONYMOUS_EVENTS = frozenset({"landing_viewed", "signup_started", "support_requested"})
# Closed vocabularies for values the browser chooses, so a property can never carry typed text.
VOCABULARY: dict[str, frozenset[str]] = {
    "page": frozenset({"home", "pricing", "product", "guides", "faq", "security", "quick_scan", "legal", "other"}),
    "referrer": frozenset({"direct", "search", "social", "internal", "other"}),
    "method": frozenset({"email_code", "google", "microsoft", "github", "oauth"}),
    "step": frozenset({"organization", "workspace", "ai_provider", "first_review"}),
    "feature": frozenset(
        {
            "dashboard",
            "projects",
            "reviews",
            "review_report",
            "migration_plan",
            "repository",
            "repository_ask",
            "repository_wiki",
            "integrations",
            "members",
            "workspaces",
            "audit",
            "api_keys",
            "settings",
            "get_started",
            "mcp",
        }
    ),
    "area": frozenset({"projects", "reviews", "findings", "members", "audit", "other"}),
    "channel": frozenset({"email", "faq", "security", "slack", "other"}),
    "days_since_signup": frozenset({"d1", "d2_7", "d8_30", "d31_plus"}),
}
FUNNEL = (
    "signup_completed",
    "organization_created",
    "onboarding_completed",
    "review_started",
    "review_completed",
    "report_exported",
    "share_created",
)

# audit action -> (event name, {detail key: property}, fixed properties)
_FROM_AUDIT: dict[str, tuple[str, dict[str, str], dict[str, Any]]] = {
    "organization.created": ("organization_created", {}, {}),
    "source.added": ("source_added", {"kind": "kind"}, {}),
    "review.started": ("review_started", {}, {}),
    "review.exported": ("report_exported", {"format": "format"}, {}),
    "review.share_created": ("share_created", {}, {}),
    "plan.created": ("plan_created", {}, {}),
    "billing.checkout_started": ("subscription_started", {"plan": "plan"}, {}),
    "integration.connected": ("integration_used", {"provider": "integration"}, {"action": "connected"}),
    "slack.user_linked": ("integration_used", {}, {"integration": "slack", "action": "linked"}),
    "repository.ask": ("feature_used", {}, {"feature": "repository_ask"}),
    "repository.wiki": ("feature_used", {}, {"feature": "repository_wiki"}),
}


def _value(key: str, value: Any) -> Any:
    if isinstance(value, bool):
        return value
    if isinstance(value, int | float):
        return value if 0 <= value <= 1_000_000 else None
    clean = token(value)
    if clean is None:
        return None
    vocab = VOCABULARY.get(key)
    return clean if vocab is None or clean in vocab else None


def allowed(name: str, props: dict[str, Any] | None) -> dict[str, Any]:
    """Only the properties on the event's allow-list, with token-like values."""
    keys = EVENT_PROPERTIES.get(name, frozenset())
    out: dict[str, Any] = {}
    for key, value in (props or {}).items():
        if key in keys and (clean := _value(key, value)) is not None:
            out[key] = clean
    return out


def _json(value: dict[str, Any]) -> str:
    return json.dumps(value, separators=(",", ":"))


async def emit(
    session: AsyncSession,
    name: str,
    *,
    org_id: uuid.UUID | None,
    user_id: uuid.UUID | None = None,
    props: dict[str, Any] | None = None,
) -> None:
    """Record a state-change event in the caller's tenant transaction (RLS applies)."""
    if name not in NAMES:
        raise ValueError(f"unknown product event {name!r}")
    small = allowed(name, props)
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


async def emit_untenanted(
    session: AsyncSession,
    name: str,
    *,
    org_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    props: dict[str, Any] | None = None,
) -> None:
    """Events that belong to no tenant session: anonymous visits, a person's interactions, billing webhooks."""
    if name not in NAMES:
        raise ValueError(f"unknown product event {name!r}")
    small = allowed(name, props)
    try:
        async with session.begin_nested():
            await session.execute(
                text("SELECT acf.record_product_event(:name, :org, :usr, CAST(:props AS jsonb))"),
                {"org": org_id, "usr": user_id, "name": name, "props": _json(small)},
            )
        posthog.queue(session, name, org_id=org_id, user_id=user_id, props=small)
    except Exception:
        log.exception("could not record product event %s", name)


async def emit_once(
    session: AsyncSession,
    name: str,
    *,
    user_id: uuid.UUID | None,
    org_id: uuid.UUID | None = None,
    props: dict[str, Any] | None = None,
) -> bool:
    """returning_session (once a UTC day, not on the sign-up day), first_value_reached and
    onboarding_completed (once per person). Returns whether the event was recorded now."""
    if user_id is None:
        return False
    small = allowed(name, props)
    try:
        async with session.begin_nested():
            recorded = bool(
                await session.scalar(
                    text("SELECT acf.record_product_event_once(:name, :org, :usr, CAST(:props AS jsonb))"),
                    {"org": org_id, "usr": user_id, "name": name, "props": _json(small)},
                )
            )
    except Exception:
        log.exception("could not record product event %s", name)
        return False
    if recorded:
        posthog.queue(session, name, org_id=org_id, user_id=user_id, props=small)
    return recorded


def days_bucket(days: int) -> str:
    return "d1" if days <= 1 else "d2_7" if days <= 7 else "d8_30" if days <= 30 else "d31_plus"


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
    name, keys, fixed = mapped
    user = _uuid(actor_id) if actor_type == "user" else on_behalf_of
    props = {prop: details[key] for key, prop in keys.items() if key in details} | fixed
    if actor_type != "user":
        props["via"] = actor_type
    await emit(session, name, org_id=org_id, user_id=user, props=props)
    if name == "source_added":
        # A person's first source: their project is ready to review.
        await emit_once(session, "onboarding_completed", user_id=user, org_id=org_id)


async def forget_user(session: AsyncSession) -> None:
    """Account deletion: keep the person's events only as anonymous counts."""
    await session.execute(text("SELECT acf.forget_product_events()"))
