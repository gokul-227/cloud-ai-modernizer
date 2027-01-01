"""ASM-F-100..102: plans file, entitlements at limit points, Stripe test-mode billing behind a flag."""

from __future__ import annotations

import json
import time
from uuid import UUID

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from acf.config import Settings, get_settings
from acf.domains.billing import plans as plans_mod
from acf.domains.billing import stripe
from acf.errors import ProblemError
from tests.test_reviews_api import setup_project

WHSEC = "whsec_test_only"  # not a real secret: a fixture value for local signatures

TEST_PLANS = """
default: launch
currency: EUR
plans:
  launch:
    name: Launch
    limits: {trial_ai_reviews: 3, platform_explore_per_day: 50, max_upload_mb: 50, ai_providers: 1,
             projects: 1, members: 1, api_keys: 1}
  pro:
    name: Pro
    price_monthly: 10
    stripe_price_id: price_TestPro1
    limits: {trial_ai_reviews: 3, platform_explore_per_day: 50, max_upload_mb: 50, ai_providers: 3}
"""


def _settings(**kw: object) -> Settings:
    db = "postgresql+asyncpg://u@127.0.0.1:1/x"
    return Settings(database_url=db, migration_database_url=db, **kw)  # type: ignore[arg-type]


def test_bundled_launch_plan_equals_current_behaviour():
    p = plans_mod.parse(plans_mod.BUNDLED.read_text())
    launch = p.plans[p.default]
    assert p.default == "launch" and launch.price_monthly is None and launch.stripe_price_id is None
    s = _settings()
    assert launch.limits.trial_ai_reviews == s.trial_ai_reviews
    assert launch.limits.max_upload_mb * 1_000_000 == s.max_upload_bytes
    assert launch.limits.platform_explore_per_day == 50 and launch.limits.ai_providers == 3
    assert (launch.limits.projects, launch.limits.members, launch.limits.api_keys) == (None, None, None)
    # Prices are owner decisions: none is set in the repository.
    assert all(v.price_monthly is None and v.stripe_price_id is None for v in p.plans.values())


@pytest.mark.parametrize(
    "bad",
    [
        TEST_PLANS.replace("default: launch", "default: missing"),
        TEST_PLANS.replace("name: Pro", "name: Pro\n    secret_field: 1"),
        TEST_PLANS.replace("ai_providers: 3}", "ai_providers: 3, unknown_limit: 1}"),
        TEST_PLANS.replace("price_TestPro1", "not-a-price"),
        TEST_PLANS + "  other:\n    name: O\n    stripe_price_id: price_TestPro1\n    limits: {trial_ai_reviews: 1,"
        " platform_explore_per_day: 1, max_upload_mb: 1, ai_providers: 1}\n",
        TEST_PLANS.replace("max_upload_mb: 50, ai_providers: 1", "max_upload_mb: 0, ai_providers: 1"),
    ],
)
def test_invalid_plan_files_are_refused(bad):
    with pytest.raises(ValidationError):
        plans_mod.parse(bad)


def test_invalid_plans_file_refuses_to_start(tmp_path, monkeypatch):
    from acf.main import create_app

    f = tmp_path / "plans.yaml"
    f.write_text(TEST_PLANS.replace("default: launch", "default: nope"))
    monkeypatch.setattr(get_settings(), "plans_file", str(f))
    plans_mod.load.cache_clear()
    try:
        with pytest.raises(ValidationError):
            create_app()
    finally:
        plans_mod.load.cache_clear()


def test_live_stripe_keys_are_refused():
    with pytest.raises(ValidationError, match="test"):
        _settings(stripe_secret_key="sk_live_abc")
    assert _settings(stripe_secret_key="sk_test_abc").stripe_secret_key is not None


def test_signature_verification():
    body = json.dumps({"id": "evt_1", "type": "x"}).encode()
    now = int(time.time())
    assert stripe.verify(body, stripe.sign(body, WHSEC, now), WHSEC)["id"] == "evt_1"
    for header in (
        None,
        "",
        stripe.sign(body, "whsec_other", now),
        stripe.sign(body, WHSEC, now - 3600),
        f"t={now}",
        "v1=abc",
        "t=notanumber,v1=abc",
    ):
        with pytest.raises(ProblemError):
            stripe.verify(body, header, WHSEC)
    with pytest.raises(ProblemError):
        stripe.verify(body + b" ", stripe.sign(body, WHSEC, now), WHSEC)
    # A rotated secret: Stripe may send several v1 signatures; one valid is enough.
    good = stripe.sign(body, WHSEC, now).split(",")[1]
    assert stripe.verify(body, f"t={now},v1=deadbeef,{good}", WHSEC)["type"] == "x"


async def test_billing_off_is_invisible_and_launch_applies(client, make_user):
    u = await make_user("billoff")
    await u.create_org()
    e = (await client.get("/api/v1/entitlements", headers=u.h())).json()
    assert e["billing_enabled"] is False and e["plan"] == {"key": "launch", "name": "Launch"}
    assert "price" not in json.dumps(e)
    for method, path in (
        ("GET", "/api/v1/billing/plans"),
        ("POST", "/api/v1/billing/checkout"),
        ("POST", "/api/v1/billing/portal"),
        ("POST", "/webhooks/stripe"),
    ):
        r = await client.request(method, path, json={"plan": "launch"}, headers=u.h())
        assert r.status_code == 404, (path, r.text)
    for i in range(3):
        r = await client.post("/api/v1/api-keys", json={"name": f"k{i}", "role_key": "developer"}, headers=u.h())
        assert r.status_code == 201, r.text


@pytest.fixture
def billing(monkeypatch, tmp_path):
    f = tmp_path / "plans.yaml"
    f.write_text(TEST_PLANS)
    s = get_settings()
    monkeypatch.setattr(s, "plans_file", str(f))
    monkeypatch.setattr(s, "billing_enabled", True)
    monkeypatch.setattr(s, "stripe_secret_key", SecretStr("sk_test_fixture"))
    monkeypatch.setattr(s, "stripe_webhook_secret", SecretStr(WHSEC))
    plans_mod.load.cache_clear()
    calls: list[httpx.Request] = []
    subs: dict[str, dict] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.headers["authorization"] == "Bearer sk_test_fixture"
        if request.url.path == "/v1/checkout/sessions":
            return httpx.Response(200, json={"url": "https://checkout.stripe.test/c/1"})
        if request.url.path == "/v1/billing_portal/sessions":
            return httpx.Response(200, json={"url": "https://billing.stripe.test/p/1"})
        sub = subs.get(request.url.path.rsplit("/", 1)[-1])
        return httpx.Response(200, json=sub) if sub else httpx.Response(404, json={"error": {"type": "invalid"}})

    monkeypatch.setattr(stripe, "transport", httpx.MockTransport(handler))
    yield {"calls": calls, "subs": subs}
    plans_mod.load.cache_clear()


async def test_limits_are_enforced_when_billing_is_on(client, make_user, billing):
    u, other = await make_user("billlim"), await make_user("billliminv")
    pid = await setup_project(u)
    assert pid
    ws = (await client.get("/api/v1/workspaces", headers=u.h())).json()
    wid = (ws["items"] if isinstance(ws, dict) else ws)[0]["id"]
    r = await client.post("/api/v1/projects", json={"workspace_id": wid, "name": "Two", "slug": "two"}, headers=u.h())
    assert r.status_code == 402 and r.json()["code"] == "plan_limit" and r.json()["limit"] == "projects"
    r = await client.post("/api/v1/invitations", json={"email": other.email, "role_key": "developer"}, headers=u.h())
    assert r.status_code == 402 and r.json()["limit"] == "members"  # the owner is the one member allowed
    assert (
        await client.post("/api/v1/api-keys", json={"name": "key-a", "role_key": "developer"}, headers=u.h())
    ).is_success
    r = await client.post("/api/v1/api-keys", json={"name": "key-b", "role_key": "developer"}, headers=u.h())
    assert r.status_code == 402 and r.json()["allowed"] == 1
    e = (await client.get("/api/v1/entitlements", headers=u.h())).json()
    assert e["billing_enabled"] is True and e["limits"]["projects"] == 1


async def _send(client, event: dict, secret: str = WHSEC):
    body = json.dumps(event).encode()
    return await client.post(
        "/webhooks/stripe",
        content=body,
        headers={"Stripe-Signature": stripe.sign(body, secret), "Content-Type": "application/json"},
    )


async def test_checkout_webhooks_and_portal(client, make_user, owner_db, billing):
    u = await make_user("billflow")
    org = await u.create_org()
    listing = (await client.get("/api/v1/billing/plans", headers=u.h())).json()
    assert listing["test_mode"] is True and listing["subscription"] is None
    assert {p["key"]: p["purchasable"] for p in listing["plans"]} == {"launch": False, "pro": True}

    assert (await client.post("/api/v1/billing/checkout", json={"plan": "launch"}, headers=u.h())).status_code == 422
    assert (await client.post("/api/v1/billing/portal", headers=u.h())).status_code == 409
    r = await client.post("/api/v1/billing/checkout", json={"plan": "pro"}, headers=u.h())
    assert r.json() == {"url": "https://checkout.stripe.test/c/1"}
    form = dict(httpx.QueryParams(billing["calls"][-1].content.decode()))
    assert form["client_reference_id"] == org and form["line_items[0][price]"] == "price_TestPro1"
    assert form["subscription_data[metadata][org_id]"] == org and form["mode"] == "subscription"

    # Forged or live-mode events change nothing.
    forged = {"id": "evt_forged", "type": "checkout.session.completed", "data": {"object": {}}}
    assert (await _send(client, forged, secret="whsec_attacker")).status_code == 400
    assert (await _send(client, {**forged, "livemode": True})).status_code == 400

    done = {
        "id": "evt_1",
        "type": "checkout.session.completed",
        "livemode": False,
        "data": {"object": {"client_reference_id": org, "customer": "cus_T1", "subscription": "sub_T1"}},
    }
    assert (await _send(client, done)).json() == {"result": "applied"}
    assert (await _send(client, done)).json() == {"result": "duplicate"}
    plan = await owner_db.fetchval("SELECT plan_key FROM organizations WHERE id=$1", UUID(org))
    assert plan == "launch"  # checkout alone grants nothing until the subscription is active

    sub = {
        "id": "sub_T1",
        "customer": "cus_T1",
        "status": "active",
        "metadata": {"org_id": org},
        "items": {"data": [{"price": {"id": "price_TestPro1"}, "current_period_end": int(time.time()) + 86400}]},
    }
    billing["subs"]["sub_T1"] = sub
    # The event body says "canceled" but Stripe's current state (re-read) is active: the current state wins.
    stale = {
        "id": "evt_2",
        "type": "customer.subscription.updated",
        "data": {"object": {"id": "sub_T1", "status": "x"}},
    }
    assert (await _send(client, stale)).json() == {"result": "applied"}
    assert await owner_db.fetchval("SELECT plan_key FROM organizations WHERE id=$1", UUID(org)) == "pro"
    e = (await client.get("/api/v1/entitlements", headers=u.h())).json()
    assert e["plan"]["key"] == "pro" and e["limits"]["projects"] is None
    assert (await client.post("/api/v1/billing/portal", headers=u.h())).json()["url"].startswith("https://billing")

    # An unknown price never grants a paid plan.
    billing["subs"]["sub_T1"] = {**sub, "items": {"data": [{"price": {"id": "price_Unknown"}}]}}
    await _send(client, {"id": "evt_3", "type": "customer.subscription.updated", "data": {"object": {"id": "sub_T1"}}})
    assert await owner_db.fetchval("SELECT plan_key FROM organizations WHERE id=$1", UUID(org)) == "launch"

    billing["subs"]["sub_T1"] = {**sub, "status": "canceled"}
    await _send(client, {"id": "evt_4", "type": "customer.subscription.deleted", "data": {"object": {"id": "sub_T1"}}})
    assert await owner_db.fetchval("SELECT plan_key FROM organizations WHERE id=$1", UUID(org)) == "launch"
    assert (await _send(client, {"id": "evt_5", "type": "invoice.paid", "data": {"object": {}}})).json() == {
        "result": "ignored"
    }
    orphan = {"id": "evt_6", "type": "checkout.session.completed", "data": {"object": {"customer": "cus_None"}}}
    assert (await _send(client, orphan)).json() == {"result": "unmatched"}

    # Analytics (only while billing is on): checkout opened, paid plan reached once, paid plan lost once.
    events = await owner_db.fetch(
        "SELECT name, props FROM product_events WHERE organization_id=$1 AND name LIKE 'subscription_%' ORDER BY id",
        UUID(org),
    )
    assert [(e["name"], json.loads(e["props"])) for e in events] == [
        ("subscription_started", {"plan": "pro"}),
        ("subscription_converted", {"plan": "pro"}),
        ("subscription_cancelled", {"plan": "pro"}),
    ]


async def test_needs_setup_without_keys(client, make_user, billing, monkeypatch):
    monkeypatch.setattr(get_settings(), "stripe_secret_key", None)
    u = await make_user("billsetup")
    await u.create_org()
    r = await client.post("/api/v1/billing/checkout", json={"plan": "pro"}, headers=u.h())
    assert r.status_code == 503 and r.json()["code"] == "needs_setup"


async def test_subscriptions_are_tenant_isolated(make_user, owner_db, app_db):
    a, b = await make_user("billrlsa"), await make_user("billrlsb")
    await a.create_org()
    await b.create_org()
    await owner_db.execute(
        "INSERT INTO plan_subscriptions(organization_id, stripe_customer_id, plan_key, status)"
        " VALUES($1,'cus_iso','pro','active')",
        UUID(a.org),
    )
    async with app_db.transaction():
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", b.org)
        assert await app_db.fetch("SELECT * FROM plan_subscriptions") == []
        assert await app_db.fetch("SELECT * FROM billing_events") == []
    async with app_db.transaction():
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", a.org)
        assert len(await app_db.fetch("SELECT * FROM plan_subscriptions")) == 1
    # The application role can never write plans directly; only the webhook function does.
    with pytest.raises(Exception, match="permission denied"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", a.org)
            await app_db.execute("UPDATE plan_subscriptions SET plan_key='business'")
    with pytest.raises(Exception, match="permission denied"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", a.org)
            await app_db.execute("UPDATE organizations SET plan_key='business'")
