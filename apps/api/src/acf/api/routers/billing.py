"""Plan, entitlements and Stripe test-mode billing (ASM-F-100..102).

GET /api/v1/entitlements always answers (the plan and its limits, never prices). Everything under
/api/v1/billing answers 404 while ACF_BILLING_ENABLED is false, so nothing about payment is reachable
or shown in production until the owner switches it on."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from acf.api.deps import OrgDep, SessionDep, SettingsDep
from acf.api.routers.ai_providers import authorize
from acf.config import Settings
from acf.domains.audit.service import record
from acf.domains.billing import entitlements, stripe
from acf.domains.billing.plans import load
from acf.errors import NotFound, ProblemError

router = APIRouter(tags=["Billing"])


@router.get("/api/v1/entitlements")
async def current(ctx: OrgDep, settings: SettingsDep) -> dict[str, Any]:
    key, plan = await entitlements.plan(ctx.session, ctx.org_id)
    return {
        "billing_enabled": settings.billing_enabled,
        "plan": {"key": key, "name": plan.name},
        "limits": plan.limits.model_dump(),
    }


def _enabled(settings: Settings) -> None:
    if not settings.billing_enabled:
        raise NotFound("Billing")
    if not stripe.configured(settings):
        raise ProblemError(503, "needs_setup", "Billing needs setup", "Stripe test keys are not configured.")


@router.get("/api/v1/billing/plans")
async def plans(ctx: OrgDep, settings: SettingsDep) -> dict[str, Any]:
    if not settings.billing_enabled:
        raise NotFound("Billing")
    authorize(ctx)
    p = load()
    sub = (
        await ctx.session.execute(
            text("SELECT plan_key, status, current_period_end FROM plan_subscriptions WHERE organization_id=:o"),
            {"o": ctx.org_id},
        )
    ).first()
    return {
        "currency": p.currency,
        "test_mode": True,
        "configured": stripe.configured(settings),
        "subscription": dict(sub._mapping) if sub else None,
        "plans": [
            {
                "key": k,
                "name": v.name,
                "price_monthly": str(v.price_monthly) if v.price_monthly is not None else None,
                "purchasable": v.stripe_price_id is not None and v.price_monthly is not None,
                "limits": v.limits.model_dump(),
            }
            for k, v in p.plans.items()
        ],
    }


class CheckoutIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plan: str = Field(min_length=1, max_length=40)


async def _customer(ctx: OrgDep) -> str | None:
    value = await ctx.session.scalar(
        text("SELECT stripe_customer_id FROM plan_subscriptions WHERE organization_id=:o"), {"o": ctx.org_id}
    )
    return str(value) if value else None


@router.post("/api/v1/billing/checkout")
async def checkout(body: CheckoutIn, ctx: OrgDep, settings: SettingsDep) -> dict[str, str]:
    _enabled(settings)
    authorize(ctx)
    plan = load().plans.get(body.plan)
    if plan is None or plan.stripe_price_id is None or plan.price_monthly is None:
        raise ProblemError(422, "not_purchasable", "This plan cannot be bought")
    url = await stripe.checkout_url(settings, ctx.org_id, body.plan, plan.stripe_price_id, await _customer(ctx))
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="billing.checkout_started",
        resource_type="organization",
        resource_id=ctx.org_id,
        details={"plan": body.plan},
    )
    return {"url": url}


@router.post("/api/v1/billing/portal")
async def portal(ctx: OrgDep, settings: SettingsDep) -> dict[str, str]:
    _enabled(settings)
    authorize(ctx)
    customer = await _customer(ctx)
    if customer is None:
        raise ProblemError(409, "no_subscription", "No subscription yet", "Choose a plan first.")
    return {"url": await stripe.portal_url(settings, customer)}


@router.post("/webhooks/stripe", include_in_schema=False)
async def webhook(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    stripe_signature: Annotated[str | None, Header()] = None,
) -> dict[str, str]:
    _enabled(settings)
    assert settings.stripe_webhook_secret is not None
    payload = await request.body()
    event = stripe.verify(payload, stripe_signature, settings.stripe_webhook_secret.get_secret_value())
    if event.get("livemode") is True:
        raise ProblemError(400, "live_mode", "Live-mode events are not accepted")
    try:
        result = await stripe.apply(session, settings, load(), event)
    except Exception:
        from acf.domains.ops import notifier

        notifier.notify(
            "payment.provider_failure",
            ":credit_card: A Stripe webhook could not be applied",
            dedup_key=f"stripe:{event.get('type')}",
            fields={"event type": event.get("type"), "event id": event.get("id")},
        )
        raise
    if event.get("type") in ("invoice.payment_failed", "checkout.session.completed", "customer.subscription.deleted"):
        from acf.domains.ops import notifier

        notifier.notify(
            "payment.event",
            f":credit_card: Stripe {event.get('type')}",
            dedup_key=f"stripe-event:{event.get('id')}",
            fields={"event id": event.get("id")},
        )
    return {"result": result}
