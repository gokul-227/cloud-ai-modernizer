"""Plan progress tracking (ASM-F-073): status per component, % per wave, history, RBAC and isolation."""

from __future__ import annotations

import asyncpg
import pytest

from tests.test_review_analyzers import make_zip
from tests.test_reviews_api import setup_project


async def _join(client, owner, person, role: str) -> None:
    inv = await client.post("/api/v1/invitations", json={"email": person.email, "role_key": role}, headers=owner.h())
    await client.post("/api/v1/invitations/accept", json={"token": inv.json()["accept_token"]}, headers=person.h())


async def _plan(client, owner) -> tuple[str, dict]:
    pid = await setup_project(owner)
    files = {"compose.yaml": "services:\n  web:\n    build: .\n    depends_on: [db]\n  db:\n    image: postgres:16\n"}
    up = await client.post(
        f"/api/v1/projects/{pid}/sources/archive",
        headers=owner.h(),
        files={"file": ("s.zip", make_zip(files), "application/zip")},
    )
    assert up.status_code == 201
    assert (await client.get(f"/api/v1/projects/{pid}/repository/files", headers=owner.h())).status_code == 200
    plan = (await client.post(f"/api/v1/projects/{pid}/plans", headers=owner.h(), json={"cloud": "aws"})).json()
    return pid, plan


async def test_progress_per_wave_with_history(client, make_user):
    owner, devops, dev = await make_user("pp-own"), await make_user("pp-ops"), await make_user("pp-dev")
    pid, plan = await _plan(client, owner)
    root = f"/api/v1/projects/{pid}/plans/1"
    first = plan["components"][0]["id"]

    draft = await client.patch(f"{root}/items/{first}", json={"status": "done"}, headers=owner.h())
    assert draft.status_code == 409  # only an approved plan is tracked
    assert (await client.get(f"{root}/progress", headers=owner.h())).json()["tracking"] is False
    await client.post(f"{root}/approve", headers=owner.h(), json={"revision": 1, "reason": "Reviewed"})

    await _join(client, owner, devops, "devops_engineer")
    await _join(client, owner, dev, "developer")
    denied = await client.patch(f"{root}/items/{first}", json={"status": "done"}, headers=dev.h(org=owner.org))
    assert denied.status_code == 403  # developers have no migration:manage
    missing = await client.patch(f"{root}/items/nope", json={"status": "done"}, headers=owner.h())
    assert missing.status_code == 404
    bad = await client.patch(f"{root}/items/{first}", json={"status": "finished"}, headers=owner.h())
    assert bad.status_code == 422
    long = await client.patch(
        f"{root}/items/{first}", json={"status": "blocked", "note": "x" * 1001}, headers=owner.h()
    )
    assert long.status_code == 422

    h = devops.h(org=owner.org)
    r = await client.patch(f"{root}/items/{first}", json={"status": "in_progress"}, headers=h)
    assert r.status_code == 200, r.text
    r = await client.patch(f"{root}/items/{first}", json={"status": "done", "note": "Cut over"}, headers=h)
    body = r.json()
    assert body["tracking"] is True and body["items"][first]["status"] == "done"
    assert body["items"][first]["note"] == "Cut over" and body["items"][first]["actor"]
    wave = next(c["wave"] for c in plan["components"] if c["id"] == first)
    row = next(w for w in body["waves"] if w["wave"] == wave)
    assert row["done"] == 1 and row["percent"] == round(100 / row["total"])
    assert body["percent"] == round(100 / len(plan["components"]))
    assert [e["status"] for e in body["history"] if e["component"] == first] == ["done", "in_progress"]

    assert (await client.get(f"/api/v1/projects/{pid}/plans", headers=h)).json()["can_track"] is True
    assert (await client.get(f"/api/v1/projects/{pid}/plans", headers=dev.h(org=owner.org))).json()[
        "can_track"
    ] is False
    viewer = (await client.get(f"{root}/progress", headers=dev.h(org=owner.org))).json()  # read is enough
    assert viewer["items"][first]["status"] == "done"
    actions = [e["action"] for e in (await client.get("/api/v1/audit-events", headers=owner.h())).json()["items"]]
    assert actions.count("plan.progress") == 2


async def test_progress_is_tenant_isolated(client, make_user, app_db):
    a, b = await make_user("pp-a"), await make_user("pp-b")
    pid, plan = await _plan(client, a)
    await b.create_org()
    root = f"/api/v1/projects/{pid}/plans/1"
    await client.post(f"{root}/approve", headers=a.h(), json={"revision": 1, "reason": "ok"})
    item = plan["components"][0]["id"]
    assert (await client.patch(f"{root}/items/{item}", json={"status": "done"}, headers=a.h())).status_code == 200
    assert (await client.get(f"{root}/progress", headers=b.h())).status_code == 404
    assert (await client.patch(f"{root}/items/{item}", json={"status": "blocked"}, headers=b.h())).status_code == 404
    async with app_db.transaction():
        assert await app_db.fetchval("SELECT count(*) FROM plan_item_progress") == 0
        await app_db.execute("SELECT set_config('app.org_id', $1, true)", b.org)
        assert await app_db.fetchval("SELECT count(*) FROM plan_item_progress") == 0
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await app_db.execute(
                "INSERT INTO plan_item_progress (organization_id, project_id, plan_version, component_id, status) "
                "VALUES ($1::uuid, $2::uuid, 1, 'x', 'done')",
                a.org,
                pid,
            )
