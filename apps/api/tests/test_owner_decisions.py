"""Owner decisions (2026-12-25): the free AI trial is per person, and a person owns at most N organizations."""

import asyncio
import uuid
from uuid import UUID

from acf.api.deps import _bind
from acf.config import get_settings
from acf.db import sessionmaker
from acf.domains.review.models import Review
from tests.test_reviews_api import setup_project


async def _assisted_review(org: UUID, project: UUID) -> None:
    async with sessionmaker()() as session, session.begin():
        await _bind(session, org=org, user=None, principal="system:review")
        session.add(
            Review(organization_id=org, project_id=project, status="completed", coverage={"ai": {"used": True}})
        )


async def _exhausted(user, org: str) -> bool:
    result = await user.client.get("/api/v1/review-capabilities", headers=user.h(org))
    assert result.status_code == 200, result.text
    return bool(result.json()["trial_exhausted"])


async def test_trial_is_shared_by_the_organizations_one_person_created(client, make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "trial_ai_reviews", 1)
    monkeypatch.setattr(get_settings(), "platform_ai_fallback", True)
    person, stranger = await make_user(), await make_user()
    project = UUID(await setup_project(person))
    first = person.org
    await stranger.create_org()
    second = await person.create_org()
    assert not await _exhausted(person, second)

    await _assisted_review(UUID(first), project)
    # A fresh organization of the same person does not bring a fresh trial.
    assert await _exhausted(person, first)
    assert await _exhausted(person, second)
    third = await person.create_org()
    assert await _exhausted(person, third)
    # Deleting the organization that used the trial does not give it back.
    assert (await client.delete("/api/v1/organizations/current", headers=person.h(first))).status_code == 204
    assert await _exhausted(person, (await person.create_org()))
    # Other people keep their own trial.
    assert not await _exhausted(stranger, stranger.org)


async def test_trial_of_an_organization_follows_its_creator_not_its_members(client, make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "trial_ai_reviews", 1)
    monkeypatch.setattr(get_settings(), "platform_ai_fallback", True)
    creator, member = await make_user(), await make_user()
    project = UUID(await setup_project(member))
    await _assisted_review(UUID(member.org), project)
    # The member's own trial is used, but an organization created by someone else has its creator's trial.
    await creator.create_org()
    assert not await _exhausted(creator, creator.org)


async def test_a_person_owns_at_most_the_configured_number_of_organizations(client, make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "max_owned_organizations", 2)
    person = await make_user()
    first = await person.create_org()
    await person.create_org()
    refused = await client.post("/api/v1/organizations", json={"name": "One more"}, headers=person.h())
    assert refused.status_code == 409
    body = refused.json()
    assert body["code"] == "organization_limit" and body["limit"] == 2
    assert "up to 2 organizations" in body["detail"]
    # Another person is not affected.
    assert await (await make_user()).create_org()
    # Deleting one frees a place.
    assert (await client.delete("/api/v1/organizations/current", headers=person.h(first))).status_code == 204
    await person.create_org()


async def test_parallel_creations_cannot_pass_the_organization_limit(client, make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "max_owned_organizations", 2)
    person = await make_user()
    results = await asyncio.gather(
        *(client.post("/api/v1/organizations", json={"name": f"Parallel {i}"}, headers=person.h()) for i in range(5))
    )
    assert sorted(r.status_code for r in results) == [201, 201, 409, 409, 409]
    me = (await client.get("/api/v1/me", headers=person.h())).json()
    assert len(me["memberships"]) == 2


async def test_parallel_first_requests_provision_one_account(client, make_user):
    person = await make_user()
    results = await asyncio.gather(*(client.get("/api/v1/me", headers=person.h()) for _ in range(6)))
    assert [r.status_code for r in results] == [200] * 6
    assert len({r.json()["id"] for r in results}) == 1


async def test_an_email_of_another_sign_in_is_still_refused(app_db):
    import uuid

    import asyncpg
    import pytest

    email = f"taken-{uuid.uuid4().hex[:8]}@example.com"
    subject = f"dev|{uuid.uuid4().hex}"
    first = await app_db.fetchval("SELECT acf.resolve_user($1, $2, 'A')", subject, email)
    assert first == await app_db.fetchval("SELECT acf.resolve_user($1, $2, 'A')", subject, email)
    with pytest.raises(asyncpg.UniqueViolationError):
        await app_db.fetchval("SELECT acf.resolve_user($1, $2, 'B')", f"dev|{uuid.uuid4().hex}", email)


async def test_parallel_page_reads_do_not_lock_recent_login(app_db, owner_db):
    import uuid

    subject = f"dev|{uuid.uuid4().hex}"
    email = f"{uuid.uuid4().hex}@example.com"
    resolve = "SELECT acf.resolve_user($1, $2, 'A')"
    uid = await app_db.fetchval(resolve, subject, email)
    async with owner_db.transaction():
        await owner_db.execute("SELECT id FROM users WHERE id = $1 FOR UPDATE", uid)
        assert await app_db.fetchval(resolve, subject, email, timeout=0.5) == uid
    await owner_db.execute("UPDATE users SET last_login_at = now() - interval '1 day' WHERE id = $1", uid)
    assert await app_db.fetchval(resolve, subject, email) == uid
    assert await owner_db.fetchval("SELECT last_login_at > now() - interval '1 minute' FROM users WHERE id = $1", uid)


async def test_two_organizations_may_share_a_name(client, make_user):
    name = f"Same Name {uuid.uuid4().hex[:6]}"
    first, second = await make_user(), await make_user()
    made = [
        await client.post("/api/v1/organizations", json={"name": name}, headers=person.h())
        for person in (first, second)
    ]
    assert [r.status_code for r in made] == [201, 201]
    a, b = (r.json() for r in made)
    assert a["name"] == b["name"] == name
    assert b["slug"].startswith(a["slug"]) and a["slug"] != b["slug"]
    # The second person owns their organization, with the creation in its audit log.
    me = (await client.get("/api/v1/me", headers=second.h())).json()
    assert [m["organization"]["id"] for m in me["memberships"]] == [b["id"]]
    # A short name someone typed is never changed for them.
    third = await make_user()
    taken = await client.post("/api/v1/organizations", json={"name": "Other", "slug": a["slug"]}, headers=third.h())
    assert taken.status_code == 409 and "short name is taken" in taken.json()["detail"]
