"""Finding assignee, due date and comments (ASM-F-019): RBAC, membership check, tenant isolation."""

from __future__ import annotations

import uuid

import asyncpg
import pytest

from tests.test_reviews_api import setup_project


async def _finding(u, pid: str) -> str:
    from acf.api.deps import _bind
    from acf.db import sessionmaker
    from acf.domains.review.models import Finding, Review

    org = uuid.UUID(u.org)
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=org, user=None, principal="system:test")
        rv = Review(
            organization_id=org, project_id=uuid.UUID(pid), status="completed", product_stage="early", source_ids=[]
        )
        s.add(rv)
        await s.flush()
        f = Finding(
            organization_id=org,
            review_id=rv.id,
            area="security",
            severity="high",
            title="Hard-coded secret",
            description="",
            recommendation="",
            rule_id="sec.secret",
            origin="analyzer",
            confidence=1.0,
            evidence=[],
        )
        s.add(f)
        await s.flush()
        return str(f.id)


async def _invite(client, owner, person, role: str) -> str:
    inv = (
        await client.post("/api/v1/invitations", json={"email": person.email, "role_key": role}, headers=owner.h())
    ).json()
    await client.post("/api/v1/invitations/accept", json={"token": inv["accept_token"]}, headers=person.h())
    me = (await client.get("/api/v1/me", headers=person.h(org=owner.org))).json()
    return me["id"]


async def test_assign_due_date_comment_and_filter(client, make_user):
    owner, dev, outsider = await make_user("fw-own"), await make_user("fw-dev"), await make_user("fw-out")
    pid = await setup_project(owner)
    await outsider.create_org()
    fid = await _finding(owner, pid)
    dev_id = await _invite(client, owner, dev, "developer")
    outsider_id = (await client.get("/api/v1/me", headers=outsider.h())).json()["id"]

    nothing = await client.patch(f"/api/v1/findings/{fid}", json={}, headers=owner.h())
    assert nothing.status_code == 422 and nothing.json()["code"] == "nothing_to_change"
    stranger = await client.patch(f"/api/v1/findings/{fid}", json={"assignee_id": outsider_id}, headers=owner.h())
    assert stranger.status_code == 422 and stranger.json()["code"] == "assignee_not_member"
    ghost = await client.patch(f"/api/v1/findings/{fid}", json={"assignee_id": str(uuid.uuid4())}, headers=owner.h())
    assert ghost.status_code == 422

    r = await client.patch(
        f"/api/v1/findings/{fid}", json={"assignee_id": dev_id, "due_date": "2027-01-31"}, headers=owner.h()
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["assignee_id"] == dev_id and body["due_date"] == "2027-01-31" and body["status"] == "open"

    # Status-only change keeps assignee and due date.
    kept = (await client.patch(f"/api/v1/findings/{fid}", json={"status": "accepted"}, headers=owner.h())).json()
    assert kept["assignee_id"] == dev_id and kept["due_date"] == "2027-01-31" and kept["status"] == "accepted"

    rid = body["review_id"]
    mine = (await client.get(f"/api/v1/reviews/{rid}/findings?assigned=me", headers=dev.h(org=owner.org))).json()
    assert [f["id"] for f in mine] == [fid]
    assert (await client.get(f"/api/v1/reviews/{rid}/findings?assigned=me", headers=owner.h())).json() == []
    bad = await client.get(f"/api/v1/reviews/{rid}/findings?assigned=bob", headers=owner.h())
    assert bad.status_code == 422

    markup = "<script>alert(1)</script> please rotate"
    c = await client.post(f"/api/v1/findings/{fid}/comments", json={"body": markup}, headers=dev.h(org=owner.org))
    assert c.status_code == 201, c.text
    assert c.json()["body"] == markup and c.json()["author_id"] == dev_id  # stored as text; the UI renders it escaped
    empty = await client.post(f"/api/v1/findings/{fid}/comments", json={"body": "   "}, headers=owner.h())
    assert empty.status_code == 422
    long = await client.post(f"/api/v1/findings/{fid}/comments", json={"body": "x" * 4001}, headers=owner.h())
    assert long.status_code == 422
    listed = (await client.get(f"/api/v1/findings/{fid}/comments", headers=owner.h())).json()
    assert [x["body"] for x in listed] == [markup] and listed[0]["author_name"]

    cleared = (
        await client.patch(f"/api/v1/findings/{fid}", json={"assignee_id": None, "due_date": None}, headers=owner.h())
    ).json()
    assert cleared["assignee_id"] is None and cleared["due_date"] is None
    unassigned = (await client.get(f"/api/v1/reviews/{rid}/findings?assigned=unassigned", headers=owner.h())).json()
    assert [f["id"] for f in unassigned] == [fid]

    actions = {e["action"] for e in (await client.get("/api/v1/audit-events", headers=owner.h())).json()["items"]}
    assert {"finding.assigned", "finding.unassigned", "finding.due_date_set", "finding.commented"} <= actions


async def test_read_only_can_read_but_not_assign_or_comment(client, make_user):
    owner, viewer = await make_user("fw-own2"), await make_user("fw-view")
    pid = await setup_project(owner)
    fid = await _finding(owner, pid)
    viewer_id = await _invite(client, owner, viewer, "read_only")
    h = viewer.h(org=owner.org)
    assert (
        await client.patch(f"/api/v1/findings/{fid}", json={"assignee_id": viewer_id}, headers=h)
    ).status_code == 403
    assert (await client.post(f"/api/v1/findings/{fid}/comments", json={"body": "hi"}, headers=h)).status_code == 403
    assert (await client.get(f"/api/v1/findings/{fid}/comments", headers=h)).status_code == 200
    # A read-only member can still be the assignee.
    ok = await client.patch(f"/api/v1/findings/{fid}", json={"assignee_id": viewer_id}, headers=owner.h())
    assert ok.status_code == 200


async def test_comments_are_tenant_isolated(client, make_user, app_db):
    a, b = await make_user("fw-a"), await make_user("fw-b")
    pid = await setup_project(a)
    await b.create_org()
    fid = await _finding(a, pid)
    await client.post(f"/api/v1/findings/{fid}/comments", json={"body": "internal note"}, headers=a.h())
    assert (await client.get(f"/api/v1/findings/{fid}/comments", headers=b.h())).status_code == 404
    assert (await client.post(f"/api/v1/findings/{fid}/comments", json={"body": "x"}, headers=b.h())).status_code == 404
    assert (
        await client.patch(f"/api/v1/findings/{fid}", json={"due_date": "2027-01-01"}, headers=b.h())
    ).status_code == 404
    assert (await client.get(f"/api/v1/findings/{fid}/comments", headers=b.h(org=a.org))).status_code == 404

    async with app_db.transaction():
        assert await app_db.fetchval("SELECT count(*) FROM finding_comments") == 0  # no org bound
        await app_db.execute("SELECT set_config('app.org_id', $1, true)", b.org)
        assert await app_db.fetchval("SELECT count(*) FROM finding_comments") == 0
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await app_db.execute(
                "INSERT INTO finding_comments (organization_id, finding_id, body) VALUES ($1, $2, 'x')",
                uuid.UUID(a.org),
                uuid.UUID(fid),
            )
