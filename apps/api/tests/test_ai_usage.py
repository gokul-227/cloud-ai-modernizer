"""ASM-F-007: AI usage ledger (counts only) and the organization usage endpoint."""

from __future__ import annotations

import json
import uuid

import httpx
import pytest
from pydantic import SecretStr

from acf.config import get_settings
from acf.domains.review import gateway, usage
from tests.test_rbac import _invite


async def test_note_parses_reported_usage_and_estimates_otherwise(monkeypatch):
    written: list[usage.Meter] = []

    async def fake_write(meter, session=None):
        written.append(meter)

    monkeypatch.setattr(usage, "write", fake_write)
    usage.note(
        provider="groq", model="m", platform=True, usage={"prompt_tokens": 1}, prompt_chars=8, completion_chars=8
    )
    async with usage.metered(uuid.uuid4()) as meter:
        with usage.stage("review"):
            usage.note(
                provider="groq",
                model="m",
                platform=True,
                usage={"prompt_tokens": 120, "completion_tokens": 30},
                prompt_chars=999,
                completion_chars=999,
            )
        usage.note(provider="custom", model="x", platform=False, usage=None, prompt_chars=400, completion_chars=41)
        usage.note(
            provider="custom",
            model="x",
            platform=False,
            usage={"prompt_tokens": True, "completion_tokens": -5},
            prompt_chars=4,
            completion_chars=4,
        )
    usage.note(provider="late", model="m", platform=True, usage=None, prompt_chars=1, completion_chars=1)
    assert written == [meter] and meter.closed
    first, second, third = meter.calls
    assert (first.stage, first.tokens_in, first.tokens_out, first.estimated) == ("review", 120, 30, False)
    assert (second.stage, second.tokens_in, second.tokens_out, second.estimated) == ("other", 100, 11, True)
    assert third.estimated and third.tokens_in == 1 and third.tokens_out == 0  # bools/negatives never trusted
    assert len(meter.calls) == 3  # nothing recorded outside the scope or after it closed


@pytest.fixture
def platform_ai(monkeypatch):
    """A platform provider whose HTTP calls are answered locally, reporting token usage."""
    from tests.test_review_multicloud import GOOD

    real = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        system = body["messages"][0]["content"]
        content = GOOD if "THREE" in system else {"summary": "A shop for things.", "findings": []}
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": json.dumps(content)}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 1000, "completion_tokens": 200},
            },
        )

    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return real(*args, **kwargs)

    monkeypatch.setattr(gateway.httpx, "AsyncClient", factory)
    monkeypatch.setattr(get_settings(), "groq_api_key", SecretStr("test-only"))
    monkeypatch.setattr(get_settings(), "platform_ai_fallback", True)
    gateway.reset_rate_limits()


async def test_review_records_usage_and_admins_see_it(client, make_user, app_db, platform_ai):
    from tests.test_reviews_api import setup_project, wait_review

    owner, developer, other = [await make_user(p) for p in ("usage", "usagedev", "usageother")]
    pid = await setup_project(owner)
    await other.create_org()
    await _invite(client, owner, developer, "developer")
    src = await client.post(
        f"/api/v1/projects/{pid}/sources/requirements",
        headers=owner.h(),
        json={"name": "Spec", "content": "Users can sign up, log in and buy products from the shop."},
    )
    assert src.status_code == 201, src.text
    rv = (await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=owner.h())).json()
    rv = await wait_review(owner, rv["id"])
    assert rv["status"] == "completed" and rv["coverage"]["ai"]["used"] is True, rv["coverage"]

    r = await client.get("/api/v1/usage", headers=owner.h())
    assert r.status_code == 200, r.text
    data = r.json()
    stages = {s["stage"]: s for s in data["by_stage"]}
    assert stages["review"]["calls"] >= 1 and stages["review"]["tokens_in"] >= 1000
    assert data["totals"]["calls"] == sum(s["calls"] for s in data["by_stage"]) == data["totals"]["platform_calls"]
    assert data["totals"]["tokens_out"] == 200 * data["totals"]["calls"]
    prov = data["by_provider"][0]
    assert prov["provider"] == "groq" and prov["platform"] is True and prov["estimated_calls"] == 0
    assert data["trial"] == {"limit": 3, "used": 1, "remaining": 2, "applies": True}
    assert "Users can sign up" not in r.text  # counts only

    assert (await client.get("/api/v1/usage", headers=developer.h(owner.org))).status_code == 403
    assert (await client.get("/api/v1/usage", headers=other.h())).json()["totals"]["calls"] == 0
    past = (await client.get("/api/v1/usage?month=2020-01", headers=owner.h())).json()
    assert past["totals"]["calls"] == 0 and past["period"]["start"].startswith("2020-01-01")
    assert (await client.get("/api/v1/usage?month=2020-13", headers=owner.h())).status_code == 422

    # Row-level security: the ledger is invisible from another organization and append-only for the app.
    async with app_db.transaction():
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", other.org)
        assert await app_db.fetchval("SELECT count(*) FROM ai_usage") == 0
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", owner.org)
        assert await app_db.fetchval("SELECT count(*) FROM ai_usage") >= 1
        assert "Users can sign up" not in str(await app_db.fetch("SELECT * FROM ai_usage"))
    with pytest.raises(Exception, match=r"permission denied|row-level security"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", owner.org)
            await app_db.execute("DELETE FROM ai_usage")
    with pytest.raises(Exception, match="row-level security"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", other.org)
            await app_db.execute(
                "INSERT INTO ai_usage(organization_id,stage,provider,model,platform) VALUES($1,'x','x','x',true)",
                uuid.UUID(owner.org),
            )


async def test_staff_usage_shows_this_months_ledger_per_org(client, make_user, owner_db):
    """ASM-F-091: the staff usage directory reports real counts from the ledger (no prompt text)."""
    tenant, staff = await make_user("stusage"), await make_user("stusagestaff")
    org = await tenant.create_org("Usage Counted Org")
    staff_id = uuid.UUID((await client.get("/api/v1/me", headers=staff.h())).json()["id"])
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'support',$1)", staff_id)
    for tin, tout, platform, when in [(100, 20, True, "now()"), (50, 5, False, "now()"), (999, 1, True, "old")]:
        await owner_db.execute(
            f"""INSERT INTO ai_usage(organization_id,stage,provider,model,tokens_in,tokens_out,platform,created_at)
            VALUES($1,'review','groq','m',$2,$3,$4,{"now()" if when == "now()" else "now()-interval '40 days'"})""",
            uuid.UUID(org),
            tin,
            tout,
            platform,
        )
    r = await client.get("/api/v1/staff/usage", params={"q": org}, headers=staff.h())
    assert r.status_code == 200, r.text
    row = r.json()["items"][0]
    assert (row["model_calls"], row["model_tokens"], row["platform_calls"]) == (2, 175, 1)
