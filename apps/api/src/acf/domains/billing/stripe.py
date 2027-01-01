"""Stripe test-mode billing (ASM-F-102): checkout, customer portal and signed webhooks.

Only used when ACF_BILLING_ENABLED=true and TEST keys are configured (config refuses live keys). The
organization's plan changes only through a webhook whose signature verifies; the subscription state is
re-read from Stripe so out-of-order or replayed events cannot move a plan backwards."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from acf.config import Settings
from acf.domains.analytics import service as analytics
from acf.domains.billing.plans import PlanFile
from acf.errors import ProblemError

TOLERANCE_SECONDS = 300
SUBSCRIPTION_EVENTS = (
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
)
HANDLED = ("checkout.session.completed", *SUBSCRIPTION_EVENTS)
STATUSES = ("incomplete", "incomplete_expired", "trialing", "active", "past_due", "canceled", "unpaid", "paused")

# Tests replace this with an httpx.MockTransport; production uses the network.
transport: httpx.AsyncBaseTransport | None = None


def configured(settings: Settings) -> bool:
    return bool(settings.billing_enabled and settings.stripe_secret_key and settings.stripe_webhook_secret)


def verify(payload: bytes, header: str | None, secret: str, now: float | None = None) -> dict[str, Any]:
    """Check the Stripe-Signature header (t=..., v1=...) and return the event. Raises 400 otherwise."""
    bad = ProblemError(400, "invalid_signature", "Invalid webhook signature")
    if not header or len(header) > 2000:
        raise bad
    parts: dict[str, list[str]] = {}
    for item in header.split(","):
        key, _, value = item.strip().partition("=")
        parts.setdefault(key, []).append(value)
    try:
        stamp = int(parts["t"][0])
    except (KeyError, ValueError):
        raise bad from None
    if abs((now if now is not None else time.time()) - stamp) > TOLERANCE_SECONDS:
        raise bad
    expected = hmac.new(secret.encode(), f"{stamp}.".encode() + payload, hashlib.sha256).hexdigest()
    if not any(hmac.compare_digest(expected, sig) for sig in parts.get("v1", [])):
        raise bad
    try:
        event = json.loads(payload)
    except ValueError:
        raise bad from None
    if not isinstance(event, dict) or not isinstance(event.get("id"), str) or not isinstance(event.get("type"), str):
        raise bad
    return event


def sign(payload: bytes, secret: str, stamp: int | None = None) -> str:
    """Build a Stripe-Signature header (used by tests and local replay)."""
    stamp = int(time.time()) if stamp is None else stamp
    digest = hmac.new(secret.encode(), f"{stamp}.".encode() + payload, hashlib.sha256).hexdigest()
    return f"t={stamp},v1={digest}"


async def request(settings: Settings, method: str, path: str, form: dict[str, str] | None = None) -> dict[str, Any]:
    assert settings.stripe_secret_key is not None
    async with httpx.AsyncClient(base_url=settings.stripe_api_url, timeout=20, transport=transport) as client:
        r = await client.request(
            method,
            path,
            data=form,
            headers={"Authorization": f"Bearer {settings.stripe_secret_key.get_secret_value()}"},
        )
    if r.status_code >= 400:
        # Stripe's message can name ids but never card data; keep only the type for the client.
        kind = (r.json().get("error") or {}).get("type", "api_error") if r.content else "api_error"
        raise ProblemError(502, "billing_provider_error", "The billing provider refused the request", kind)
    data: dict[str, Any] = r.json()
    return data


async def checkout_url(
    settings: Settings, org_id: uuid.UUID, plan_key: str, price_id: str, customer: str | None
) -> str:
    base = settings.public_base_url.rstrip("/")
    form = {
        "mode": "subscription",
        "line_items[0][price]": price_id,
        "line_items[0][quantity]": "1",
        "client_reference_id": str(org_id),
        "metadata[org_id]": str(org_id),
        "metadata[plan_key]": plan_key,
        "subscription_data[metadata][org_id]": str(org_id),
        "subscription_data[metadata][plan_key]": plan_key,
        "success_url": f"{base}/app/settings/plan/?checkout=done",
        "cancel_url": f"{base}/app/settings/plan/?checkout=cancelled",
    }
    if customer:
        form["customer"] = customer
    data = await request(settings, "POST", "/v1/checkout/sessions", form)
    return str(data["url"])


async def portal_url(settings: Settings, customer: str) -> str:
    base = settings.public_base_url.rstrip("/")
    data = await request(
        settings,
        "POST",
        "/v1/billing_portal/sessions",
        {"customer": customer, "return_url": f"{base}/app/settings/plan/"},
    )
    return str(data["url"])


def _org(value: object) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value)) if value else None
    except ValueError:
        return None


def _str(value: object) -> str | None:
    return value if isinstance(value, str) and 0 < len(value) <= 255 else None


def _period_end(sub: dict[str, Any]) -> datetime | None:
    end = sub.get("current_period_end")
    if end is None:
        items = ((sub.get("items") or {}).get("data") or [{}])[0]
        end = items.get("current_period_end") if isinstance(items, dict) else None
    return datetime.fromtimestamp(end, UTC) if isinstance(end, int) and not isinstance(end, bool) else None


def _price(sub: dict[str, Any]) -> str | None:
    items = (sub.get("items") or {}).get("data") or []
    first = items[0] if items and isinstance(items[0], dict) else {}
    return _str((first.get("price") or {}).get("id"))


async def _plan_of(session: AsyncSession, org: uuid.UUID) -> str | None:
    value = await session.scalar(text("SELECT acf.billing_plan_of(:o)"), {"o": org})
    return str(value) if value is not None else None


async def apply(session: AsyncSession, settings: Settings, plans: PlanFile, event: dict[str, Any]) -> str:
    """Apply one verified event through acf.billing_apply. Returns applied, duplicate, unmatched or ignored."""
    kind, obj = event["type"], (event.get("data") or {}).get("object") or {}
    if kind not in HANDLED or not isinstance(obj, dict):
        return "ignored"
    org = customer = subscription = plan_key = status = None
    period_end = None
    if kind == "checkout.session.completed":
        org = _org(obj.get("client_reference_id"))
        customer, subscription = _str(obj.get("customer")), _str(obj.get("subscription"))
    else:
        sub_id = _str(obj.get("id"))
        if sub_id is None:
            return "ignored"
        # Re-read the subscription: its current state wins over the (possibly stale) event body.
        sub = await request(settings, "GET", f"/v1/subscriptions/{sub_id}")
        org = _org((sub.get("metadata") or {}).get("org_id"))
        customer, subscription = _str(sub.get("customer")), sub_id
        plan_key = plans.by_price(_price(sub))
        status = sub.get("status") if sub.get("status") in STATUSES else "incomplete"
        if plan_key is None and status in ("active", "trialing", "past_due"):
            status = "incomplete"  # a price this configuration does not know grants nothing
        period_end = _period_end(sub)
    before = await _plan_of(session, org) if org is not None and settings.billing_enabled else None
    result = await session.scalar(
        text(
            "SELECT acf.billing_apply(CAST(:id AS varchar), CAST(:type AS varchar), CAST(:org AS uuid), "
            "CAST(:customer AS varchar), CAST(:sub AS varchar), CAST(:plan AS varchar), CAST(:status AS varchar), "
            "CAST(:default AS varchar), CAST(:end AS timestamptz))"
        ),
        {
            "id": event["id"][:255],
            "type": kind,
            "org": org,
            "customer": customer,
            "sub": subscription,
            "plan": plan_key,
            "status": status,
            "default": plans.default,
            "end": period_end,
        },
    )
    if result == "applied" and settings.billing_enabled and org is not None:
        after = await _plan_of(session, org)
        name = (
            "subscription_converted"
            if before == plans.default and after not in (None, plans.default)
            else "subscription_cancelled"
            if before not in (None, plans.default) and after == plans.default
            else None
        )
        if name:
            plan = after if name == "subscription_converted" else before
            await analytics.emit_untenanted(session, name, org_id=org, props={"plan": plan})
    return str(result)
