"""Item 6: a new organization can open a complete, clearly labelled sample review without uploading."""

from __future__ import annotations

import uuid

from acf.domains.review import engine
from tests.test_rbac import _invite
from tests.test_reviews_api import wait_review


async def test_new_organization_opens_a_labelled_sample_review(client, make_user, owner_db):  # type: ignore[no-untyped-def]
    u = await make_user("sample")
    await u.create_org()
    r = await client.post("/api/v1/sample-review", headers=u.h())
    assert r.status_code == 200, r.text
    rv = await wait_review(u, r.json()["id"])
    assert rv["status"] == "completed", rv
    project = (await client.get(f"/api/v1/projects/{rv['project_id']}", headers=u.h())).json()
    assert project["name"].startswith("Sample:") and project["settings"]["sample"] is True
    findings = (await client.get(f"/api/v1/reviews/{rv['id']}/findings", headers=u.h())).json()
    assert len(findings) >= 3
    assert any(e.get("path") == "app.py" and e.get("line") for f in findings for e in f["evidence"])
    # No AI, so the organization's free AI reviews are untouched.
    assert rv["coverage"]["ai"]["used"] is False and rv["coverage"]["ai"]["reason"] == engine.SAMPLE_NO_AI
    assert await owner_db.fetchval("SELECT count(*) FROM review_trial WHERE organization_id=$1", uuid.UUID(u.org)) == 0
    # Asking again opens the same review instead of creating another project.
    again = await client.post("/api/v1/sample-review", headers=u.h())
    assert again.json()["id"] == rv["id"]
    assert await owner_db.fetchval("SELECT count(*) FROM projects WHERE organization_id=$1", uuid.UUID(u.org)) == 1
    html = await client.get(f"/api/v1/reviews/{rv['id']}/export?format=html", headers=u.h())
    assert "This is a sample review of a small made-up project" in html.text


async def test_sample_respects_roles_and_tenants(client, make_user):  # type: ignore[no-untyped-def]
    owner, viewer, other = await make_user("s-own"), await make_user("s-view"), await make_user("s-other")
    await owner.create_org()
    await _invite(client, owner, viewer, "read_only")
    denied = await client.post("/api/v1/sample-review", headers=viewer.h(owner.org))
    assert denied.status_code == 403
    mine = (await client.post("/api/v1/sample-review", headers=owner.h())).json()
    await other.create_org()
    theirs = (await client.post("/api/v1/sample-review", headers=other.h())).json()
    assert theirs["id"] != mine["id"] and theirs["project_id"] != mine["project_id"]
    assert (await client.get(f"/api/v1/reviews/{mine['id']}", headers=other.h())).status_code == 404
    assert (await client.post("/api/v1/sample-review")).status_code == 401
