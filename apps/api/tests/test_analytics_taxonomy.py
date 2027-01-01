"""Analytics taxonomy (docs/analytics/EVENTS.md): allow-list, client limits, DNT/GPC, attribution,
opaque PostHog ids, once-only events, billing gating and the staff Growth view on fixture data."""

from __future__ import annotations

import ast
import asyncio
import hashlib
import hmac
import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock

from pydantic import SecretStr

from acf.config import get_settings
from acf.domains.analytics import posthog
from acf.domains.analytics import service as analytics
from acf.domains.analytics.context import attribution, parse_attribution, signals_opt_out
from tests.test_reviews_api import setup_project, wait_review

SRC = Path(__file__).resolve().parents[1] / "src" / "acf"
WEB_TAXONOMY = Path(__file__).resolve().parents[2] / "web" / "src" / "lib" / "analytics-taxonomy.json"
EMITTERS = {"emit", "emit_untenanted", "emit_once"}


def _calls() -> list[tuple[str, ast.Call]]:
    out = []
    for path in SRC.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if not isinstance(node, ast.Call):
                continue
            func = node.func
            name = func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else ""
            if name in EMITTERS:
                out.append((str(path.relative_to(SRC)), node))
    return out


def test_every_call_site_uses_a_known_event_and_allow_listed_properties():
    seen = 0
    for path, call in _calls():
        if len(call.args) < 2 or not isinstance(call.args[1], ast.Constant):
            continue  # the emitters themselves forward a variable name
        name = call.args[1].value
        assert name in analytics.NAMES, f"{path}: unknown event {name}"
        for kw in call.keywords:
            if kw.arg == "props" and isinstance(kw.value, ast.Dict):
                keys = {k.value for k in kw.value.keys if isinstance(k, ast.Constant)}
                assert keys <= analytics.EVENT_PROPERTIES[name], f"{path}: {name} sends {keys}"
        seen += 1
    assert seen >= 6
    for action, (name, keys, fixed) in analytics._FROM_AUDIT.items():
        props = set(keys.values()) | set(fixed) | {"via"}
        assert props <= analytics.EVENT_PROPERTIES[name] | {"via"}, action
        assert "via" in analytics.EVENT_PROPERTIES[name], action


def test_web_copy_of_the_taxonomy_matches_the_server():
    web = json.loads(WEB_TAXONOMY.read_text())
    assert set(web["client_events"]) == set(analytics.CLIENT_EVENTS)
    assert set(web["anonymous_events"]) == set(analytics.ANONYMOUS_EVENTS)
    for name in analytics.CLIENT_EVENTS:
        assert set(web["properties"][name]) == set(analytics.EVENT_PROPERTIES[name]), name
    assert {k: set(v) for k, v in web["vocabulary"].items()} == {
        k: set(v) for k, v in analytics.VOCABULARY.items() if k in web["vocabulary"]
    }


def test_snake_case_object_action_names():
    assert all(re.fullmatch(r"[a-z]+(_[a-z]+)+", n) for n in analytics.NAMES)


def test_sanitizer_keeps_tokens_only():
    assert analytics.allowed("search_performed", {"area": "projects", "results": 3, "query": "acme payroll"}) == {
        "area": "projects",
        "results": 3,
    }
    # A value outside the closed vocabulary (typed text) is dropped, also when it looks like a token.
    assert analytics.allowed("feature_used", {"feature": "my secret project"}) == {}
    assert analytics.allowed("feature_used", {"feature": "reviews"}) == {"feature": "reviews"}
    assert analytics.allowed("signup_completed", {"utm_campaign": "Spring Launch", "email": "a@b.c"}) == {
        "utm_campaign": "spring_launch"
    }
    assert analytics.allowed("signup_completed", {"utm_source": "a@b.c"}) == {}
    assert analytics.allowed("search_performed", {"results": -1}) == {}


def test_attribution_parsing_drops_search_terms_and_free_text():
    raw = "utm_source=Newsletter&utm_medium=email&utm_term=legacy+cobol&utm_campaign=Jan%202027&ref=partner-1&x=1"
    assert parse_attribution(raw) == {
        "utm_source": "newsletter",
        "utm_medium": "email",
        "utm_campaign": "jan_2027",
        "ref": "partner-1",
    }
    assert parse_attribution("utm_source=" + "a" * 50) == {}
    assert parse_attribution("x" * 700) == {}
    assert signals_opt_out({"dnt": "1"}) and signals_opt_out({"sec-gpc": "1"}) and not signals_opt_out({})


async def _named(owner_db, name: str, **where: Any) -> list[dict[str, Any]]:
    clause = "".join(f" AND {k}=${i + 2}" for i, k in enumerate(where))
    rows = await owner_db.fetch(
        f"SELECT name, user_id, organization_id, props FROM product_events WHERE name=$1{clause} ORDER BY id",
        name,
        *where.values(),
    )
    return [{**dict(r), "props": json.loads(r["props"])} for r in rows]


async def test_client_events_interactions_only_and_dnt_gpc_store_nothing(client, make_user, owner_db):
    before = await owner_db.fetchval("SELECT count(*) FROM product_events WHERE name='landing_viewed'")
    ok = await client.post(
        "/api/v1/analytics/visit", json={"name": "landing_viewed", "props": {"page": "pricing", "referrer": "search"}}
    )
    assert ok.status_code == 204
    row = (await owner_db.fetch("SELECT * FROM product_events WHERE name='landing_viewed' ORDER BY id DESC LIMIT 1"))[0]
    assert row["user_id"] is None and row["organization_id"] is None
    assert json.loads(row["props"]) == {"page": "pricing", "referrer": "search"}

    # State changes cannot be posted by a browser, signed in or not.
    for name in ("signup_completed", "review_completed", "subscription_converted", "first_value_reached"):
        assert (await client.post("/api/v1/analytics/visit", json={"name": name})).status_code == 422
    # Signed-in-only interactions are refused without a session.
    assert (await client.post("/api/v1/analytics/visit", json={"name": "feature_used"})).status_code == 422
    assert (await client.post("/api/v1/analytics/events", json={"name": "feature_used"})).status_code == 401

    for header in ({"DNT": "1"}, {"Sec-GPC": "1"}):
        r = await client.post("/api/v1/analytics/visit", json={"name": "landing_viewed"}, headers=header)
        assert r.status_code == 204
    assert await owner_db.fetchval("SELECT count(*) FROM product_events WHERE name='landing_viewed'") == before + 1

    u = await make_user("anclient")
    await u.create_org()
    me = uuid.UUID((await client.get("/api/v1/me", headers=u.h())).json()["id"])
    r = await client.post(
        "/api/v1/analytics/events",
        json={"name": "search_performed", "props": {"area": "projects", "results": 2, "q": "payroll system"}},
        headers=u.h(),
    )
    assert r.status_code == 204
    r = await client.post(
        "/api/v1/analytics/events", json={"name": "feature_used", "props": {"feature": "reviews"}}, headers=u.h()
    )
    assert r.status_code == 204
    assert [e["props"] for e in await _named(owner_db, "search_performed", user_id=me)] == [
        {"area": "projects", "results": 2}
    ]
    r = await client.post(
        "/api/v1/analytics/events", json={"name": "feature_used", "props": {"feature": "reviews"}}, headers=u.h(DNT="1")
    )
    assert r.status_code == 204 and len(await _named(owner_db, "feature_used", user_id=me)) == 1


async def test_signup_records_attribution_verification_and_referral(owner_db):
    from acf.api.routers import workos
    from acf.db import sessionmaker

    subject = "user_" + uuid.uuid4().hex
    token = attribution.set(parse_attribution("utm_source=Partner&utm_campaign=launch&utm_term=secret+words&ref=acme"))
    try:
        async with sessionmaker()() as s, s.begin():
            org = await workos.provision(
                s, {"id": subject, "email": f"{uuid.uuid4().hex[:8]}@example.com", "first_name": "Ann"}, "email_code"
            )
    finally:
        attribution.reset(token)
    assert org is not None
    signup = await _named(owner_db, "signup_completed", organization_id=org)
    assert len(signup) == 1 and signup[0]["user_id"] is not None
    assert signup[0]["props"] == {
        "method": "email_code",
        "referred": True,
        "utm_source": "partner",
        "utm_campaign": "launch",
    }
    assert [e["props"] for e in await _named(owner_db, "email_verified", organization_id=org)] == [
        {"method": "email_code"}
    ]
    assert [e["props"] for e in await _named(owner_db, "referral_attributed", organization_id=org)] == [
        {"code": "acme"}
    ]
    # Attribution belongs to the sign-up only: the organization event carries none.
    created = await _named(owner_db, "organization_created", organization_id=org)
    assert created and all("utm_source" not in e["props"] for e in created)


async def test_returning_session_once_a_day_and_never_on_signup_day(client, make_user, owner_db):
    u = await make_user("anreturn")
    me = uuid.UUID((await client.get("/api/v1/me", headers=u.h())).json()["id"])
    assert not await _named(owner_db, "returning_session", user_id=me)  # same day as sign-up
    await owner_db.execute("UPDATE users SET created_at = now() - interval '3 days' WHERE id=$1", me)
    for _ in range(3):
        assert (await client.get("/api/v1/me", headers=u.h())).status_code == 200
    events = await _named(owner_db, "returning_session", user_id=me)
    assert [e["props"] for e in events] == [{"days_since_signup": "d2_7"}]

    # Parallel requests on a new day still record one.
    await owner_db.execute("UPDATE product_events SET occurred_at = now() - interval '1 day' WHERE user_id=$1", me)
    await asyncio.gather(*[client.get("/api/v1/me", headers=u.h()) for _ in range(5)])
    assert len(await _named(owner_db, "returning_session", user_id=me)) == 2


async def test_onboarding_and_first_value_once_per_person(client, make_user, owner_db):
    u = await make_user("anfirst")
    pid = await setup_project(u)
    me = uuid.UUID((await client.get("/api/v1/me", headers=u.h())).json()["id"])
    for i in range(2):
        r = await client.post(
            f"/api/v1/projects/{pid}/sources/requirements",
            headers=u.h(),
            json={"name": f"Req {i}", "content": "Users can sign up and buy products."},
        )
        assert r.status_code == 201, r.text
        rv = (await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=u.h())).json()
        assert (await wait_review(u, rv["id"]))["status"] == "completed"
    assert len(await _named(owner_db, "onboarding_completed", user_id=me)) == 1
    first = await _named(owner_db, "first_value_reached", user_id=me)
    assert [e["props"] for e in first] == [{"value": "review_completed"}]
    completed = await _named(owner_db, "review_completed", user_id=me)
    assert len(completed) == 2  # the requester is attributed, not only the organization


async def test_posthog_gets_an_opaque_id_and_nothing_under_dnt(client, make_user, monkeypatch):
    sent: list[list[dict[str, Any]]] = []

    async def capture(batch, transport=None):
        sent.append(batch)
        return True

    monkeypatch.setattr(posthog, "send", capture)
    monkeypatch.setattr(get_settings(), "posthog_key", SecretStr("phc_test_only"))
    monkeypatch.setattr(get_settings(), "analytics_id_salt", SecretStr("salt-for-tests"))
    u = await make_user("anph")
    org = await u.create_org("Private Org")
    for _ in range(50):
        if sent:
            break
        await asyncio.sleep(0.01)
    me = (await client.get("/api/v1/me", headers=u.h())).json()["id"]
    events = [e for batch in sent for e in batch]
    expected = hmac.new(b"salt-for-tests", f"user:{me}".encode(), hashlib.sha256).hexdigest()[:32]
    assert events and all(e["distinct_id"] == expected for e in events)
    assert events[0]["properties"]["$process_person_profile"] is True
    assert events[0]["properties"]["$geoip_disable"] is True
    blob = json.dumps(events)
    assert me not in blob and org not in blob and u.email not in blob and "Private Org" not in blob

    sent.clear()
    v = await make_user("anphdnt")
    r = await client.post("/api/v1/organizations", json={"name": "Quiet Org"}, headers=v.h(DNT="1"))
    assert r.status_code == 201, r.text
    await asyncio.sleep(0.05)
    assert sent == []


async def test_no_key_means_nothing_is_forwarded(make_user, monkeypatch):
    called = AsyncMock()
    monkeypatch.setattr(posthog, "send", called)
    assert not posthog.enabled()
    u = await make_user("annokey")
    await u.create_org()
    await asyncio.sleep(0.02)
    called.assert_not_called()


async def test_subscription_events_only_while_billing_is_on(monkeypatch):
    from acf.domains.billing import stripe
    from acf.domains.billing.plans import load

    emitted = AsyncMock()
    monkeypatch.setattr(stripe.analytics, "emit_untenanted", emitted)
    plans_seen = iter(["launch", "pro"])

    class FakeSession:
        async def scalar(self, statement, params=None):
            return "applied" if "billing_apply" in str(statement) else next(plans_seen)

    event = {
        "id": "evt_x",
        "type": "checkout.session.completed",
        "data": {"object": {"client_reference_id": str(uuid.uuid4()), "customer": "cus_x", "subscription": "sub_x"}},
    }
    settings = get_settings()
    assert settings.billing_enabled is False
    assert await stripe.apply(FakeSession(), settings, load(), event) == "applied"  # type: ignore[arg-type]
    emitted.assert_not_called()
    monkeypatch.setattr(settings, "billing_enabled", True)
    assert await stripe.apply(FakeSession(), settings, load(), event) == "applied"  # type: ignore[arg-type]
    assert emitted.await_args.args[1] == "subscription_converted"


async def test_growth_on_fixture_data_excludes_staff(client, make_user, owner_db):
    staff, a, b, c, d = [await make_user(p) for p in ("angrowthstaff", "angrowa", "angrowb", "angrowc", "angrowd")]
    ids = {}
    for name, u in (("staff", staff), ("a", a), ("b", b), ("c", c), ("d", d)):
        ids[name] = uuid.UUID((await client.get("/api/v1/me", headers=u.h())).json()["id"])
    assert (await client.get("/api/v1/staff/growth", headers=a.h())).status_code == 404
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'support',$1)", ids["staff"])

    # Three sign-ups in one cohort week, ten weeks ago (UTC Monday + 1 day), plus staff in the same week.
    week = (datetime.now(UTC) - timedelta(weeks=10)).date()
    week -= timedelta(days=week.weekday())
    start = datetime(week.year, week.month, week.day, 12, tzinfo=UTC) + timedelta(days=1)
    for key in ("staff", "a", "b", "c"):
        await owner_db.execute("UPDATE users SET created_at=$2 WHERE id=$1", ids[key], start)
    await owner_db.execute("DELETE FROM product_events WHERE user_id = ANY($1::uuid[])", list(ids.values()))
    # (d keeps today's sign-up date.)
    rows = [
        ("signup_completed", "a", 0, {"utm_source": "partnerx", "referred": False}),
        ("signup_completed", "b", 0, {"referred": True}),
        ("first_value_reached", "a", 0, {"value": "review_completed"}),
        ("returning_session", "a", 2, {}),  # back on day 2: counts for D1, not D7
        ("returning_session", "b", 8, {}),  # back on day 8: counts for D1 and D7
        ("returning_session", "staff", 40, {}),
        ("first_value_reached", "staff", 0, {}),
    ]
    for name, key, day, props in rows:
        await owner_db.execute(
            "INSERT INTO product_events(user_id,name,props,occurred_at) VALUES($1,$2,$3::jsonb,$4)",
            ids[key],
            name,
            json.dumps(props),
            start + timedelta(days=day),
        )
    await owner_db.execute(
        "INSERT INTO product_events(user_id,name,props) VALUES"
        "($1,'feature_used','{\"feature\":\"migration_plan\"}'),"
        "($2,'feature_used','{\"feature\":\"migration_plan\"}'),"
        "($1,'support_requested','{\"channel\":\"faq\"}')",
        ids["d"],  # signed up today, outside the cohort under test
        ids["staff"],
    )

    g = (await client.get("/api/v1/staff/growth", headers=staff.h())).json()
    cohort = next(c for c in g["cohorts"] if c["week"] == week.isoformat())
    assert cohort == {"week": week.isoformat(), "size": 3, "d1": 2, "d7": 1, "d30": 0}
    weekly = {w["week"]: w["count"] for w in g["signups_weekly"]}
    assert weekly[week.isoformat()] == 3 and len(g["signups_daily"]) == 30
    assert g["activation"]["window_days"] == 90 and g["activation"]["activated"] >= 1
    plan = next(f for f in g["features"] if f["feature"] == "migration_plan")
    assert plan["people"] == 1  # staff use is not counted
    sources = {s["source"]: s["signups"] for s in g["sources"]}
    assert sources.get("partnerx", 0) >= 1 and sources.get("referral", 0) >= 1
    assert g["support"]["requests"] >= 1 and g["support"]["by_channel"]["faq"] >= 1
    assert set(g["subscriptions"]) == {"window_days", "started", "converted", "cancelled"}
    assert set(g["funnel"]) == {"window_days", "visits", "signups", "activated", "returning"}
    # The newest cohort is too young for D30: reported as not yet known, never as zero.
    assert g["cohorts"][0]["d30"] is None
