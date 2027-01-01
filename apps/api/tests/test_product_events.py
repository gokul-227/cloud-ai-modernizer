"""ASM-F-010: first-party product analytics (ids and small properties only), staff funnel, deletion."""

from __future__ import annotations

from uuid import UUID

import pytest

from acf.domains.analytics import service as analytics
from tests.test_rbac import _invite
from tests.test_reviews_api import setup_project, wait_review


async def _events(owner_db, org):
    return await owner_db.fetch(
        "SELECT name, user_id, props FROM product_events WHERE organization_id=$1 ORDER BY id", UUID(org)
    )


async def test_actions_emit_events_and_staff_sees_the_funnel(client, make_user, owner_db, app_db):
    owner, member, other, staff = [await make_user(p) for p in ("pe", "pemember", "peother", "pestaff")]
    pid = await setup_project(owner)
    await other.create_org()
    await _invite(client, owner, member, "developer")
    src = await client.post(
        f"/api/v1/projects/{pid}/sources/requirements",
        headers=member.h(owner.org),
        json={"name": "Secret product name", "content": "Users can sign up and buy products."},
    )
    assert src.status_code == 201, src.text
    rv = (await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=owner.h())).json()
    await wait_review(owner, rv["id"])
    exported = await client.get(f"/api/v1/reviews/{rv['id']}/export?format=md", headers=owner.h())
    assert exported.status_code == 200, exported.text

    events = await _events(owner_db, owner.org)
    names = [e["name"] for e in events]
    assert names[0] == "organization_created"
    assert {"source_added", "review_started", "review_completed", "report_exported"} <= set(names)
    source = next(e for e in events if e["name"] == "source_added")
    member_id = UUID((await client.get("/api/v1/me", headers=member.h())).json()["id"])
    assert source["user_id"] == member_id and source["props"] == '{"kind": "requirements"}'
    assert "Secret product name" not in str(events) and "buy products" not in str(events)

    # Tenants see only their own organization's events; nobody can write into another one.
    async with app_db.transaction():
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", other.org)
        assert all(r["organization_id"] == UUID(other.org) for r in await app_db.fetch("SELECT * FROM product_events"))
    with pytest.raises(Exception, match="row-level security"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", other.org)
            await app_db.execute(
                "INSERT INTO product_events(organization_id,name) VALUES($1,'signup_completed')", UUID(owner.org)
            )

    staff_id = UUID((await client.get("/api/v1/me", headers=staff.h())).json()["id"])
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'support',$1)", staff_id)
    assert (await client.get("/api/v1/staff/funnel", headers=owner.h())).status_code == 404
    funnel = (await client.get("/api/v1/staff/funnel", headers=staff.h())).json()
    assert funnel["steps"][0] == "signup_completed" and len(funnel["weeks"]) == 8
    this_week = funnel["weeks"][0]["counts"]
    assert this_week["review_started"] >= 1 and this_week["source_added"] >= 1

    # Account deletion keeps the member's events only as anonymous counts.
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=member.h(owner.org))
    assert r.status_code == 204, r.text
    assert not await owner_db.fetchval("SELECT count(*) FROM product_events WHERE user_id=$1", member_id)
    assert any(e["name"] == "source_added" and e["user_id"] is None for e in await _events(owner_db, owner.org))


def test_only_allow_listed_token_properties_are_kept():
    assert analytics.allowed(
        "source_added", {"kind": "zip", "n": 3, "via": "api_key", "name": "x" * 41, "nested": {"a": 1}}
    ) == {"kind": "zip", "via": "api_key"}


async def test_unknown_event_is_refused():
    with pytest.raises(ValueError, match="unknown product event"):
        await analytics.emit(None, "page_view", org_id=None)  # type: ignore[arg-type]


async def test_posthog_forwarding_is_off_without_a_key_and_sends_after_commit(client, make_user, monkeypatch):
    import asyncio
    import json

    import httpx
    from pydantic import SecretStr

    from acf.config import get_settings
    from acf.domains.analytics import posthog

    sent: list[list[dict]] = []

    async def capture(batch, transport=None):
        sent.append(batch)
        return True

    monkeypatch.setattr(posthog, "send", capture)
    u = await make_user("phoff")
    await u.create_org()
    await asyncio.sleep(0)
    assert sent == []  # no key -> nothing leaves the platform

    monkeypatch.setattr(get_settings(), "posthog_key", SecretStr("phc_test_only"))
    v = await make_user("phon")
    await v.create_org("Very Private Org Name")
    for _ in range(20):
        if sent:
            break
        await asyncio.sleep(0.01)
    events = [e for batch in sent for e in batch]
    assert [e["event"] for e in events] == ["organization_created"]
    me = (await client.get("/api/v1/me", headers=v.h())).json()
    # Without ACF_ANALYTICS_ID_SALT: no person profile and a random id, never the user id.
    assert events[0]["distinct_id"] != me["id"] and me["id"] not in str(events)
    assert events[0]["properties"]["$process_person_profile"] is False
    assert "Very Private" not in str(events) and v.email not in str(events)

    # Wire format, against a local transport.
    bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append({"url": str(request.url), **json.loads(request.content)})
        return httpx.Response(200, json={"status": 1})

    monkeypatch.undo()
    monkeypatch.setattr(get_settings(), "posthog_key", SecretStr("phc_test_only"))
    assert await posthog.send([{"event": "signup", "distinct_id": "x"}], transport=httpx.MockTransport(handler))
    assert bodies[0]["url"] == "https://eu.i.posthog.com/batch/" and bodies[0]["api_key"] == "phc_test_only"
