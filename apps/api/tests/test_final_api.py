"""Integration regressions requiring the real migrated, RLS-enforced database."""

import asyncio
from uuid import UUID, uuid4

from acf.api.deps import _bind
from acf.config import get_settings
from acf.db import sessionmaker
from acf.domains.review.provider_settings import finish_trial, scoped_settings
from tests.test_rbac import _invite
from tests.test_report_export import reviewed


async def test_trial_atomic_last_slot_and_isolation(make_user):
    a, b = await make_user(), await make_user()
    org, other = UUID(await a.create_org()), UUID(await b.create_org())
    settings = get_settings().model_copy(update={"trial_ai_reviews": 1, "platform_ai_fallback": True})

    async def consume(team):
        rid = uuid4()
        async with sessionmaker()() as db, db.begin():
            await _bind(db, org=team, user=None, principal="system:review")
            scoped = await scoped_settings(db, team, settings, review_id=rid)
            if scoped.platform_ai_fallback:
                await finish_trial(db, team, rid, True)
            return scoped.platform_ai_fallback

    results = await asyncio.gather(consume(org), consume(org))
    assert sum(results) == 1 and await consume(other)
    from sqlalchemy import text

    async with sessionmaker()() as db, db.begin():
        await _bind(db, org=other, user=None, principal="system:review")
        assert list(await db.scalars(text("SELECT organization_id FROM review_trial"))) == [other]


async def test_delete_organization_invalidates_share(client, make_user):
    u = await make_user()
    rid = await reviewed(client, u)
    share = await client.post(f"/api/v1/reviews/{rid}/share", json={}, headers=u.h())
    assert share.status_code == 201
    assert (await client.delete("/api/v1/organizations/current", headers=u.h())).status_code == 204
    assert (await client.get(share.json()["path"])).status_code == 404


async def test_concurrent_departures_keep_an_owner(client, make_user):
    a, b = await make_user(), await make_user()
    await a.create_org()
    await _invite(client, a, b, "org_owner")
    responses = await asyncio.gather(*(client.delete("/api/v1/members/me", headers=u.h()) for u in [a, b]))
    assert sorted(r.status_code for r in responses) == [204, 409]


async def test_same_idempotency_key_separate_organizations(client, make_user):
    u = await make_user()
    orgs = [await u.create_org(), await u.create_org()]
    key = str(uuid4())
    ids = set()
    for org in orgs:
        response = await client.post(
            "/api/v1/workspaces",
            json={"name": "Shared", "slug": "shared"},
            headers=u.h(org, **{"Idempotency-Key": key}),
        )
        assert response.status_code == 201
        ids.add(response.json()["id"])
    assert len(ids) == 2
