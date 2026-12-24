"""Regression tests for the audit-2026 hardening pass (API key lifecycle, MCP, uploads, reports)."""

from __future__ import annotations

from tests.test_integrations_mcp import api_key, rpc
from tests.test_reviews_api import setup_project


async def join(client, owner, member, role: str) -> None:
    inv = await client.post("/api/v1/invitations", json={"email": member.email, "role_key": role}, headers=owner.h())
    assert inv.status_code == 201, inv.text
    r = await client.post("/api/v1/invitations/accept", json={"token": inv.json()["accept_token"]}, headers=member.h())
    assert r.status_code == 200, r.text
    member.org = owner.org


async def test_api_key_stops_when_its_creator_is_removed(client, make_user):
    owner, admin = await make_user("kown"), await make_user("kadm")
    await setup_project(owner)
    await join(client, owner, admin, "org_admin")
    key = await api_key(client, admin, "org_admin")
    kh = {"Authorization": f"Bearer {key}"}
    assert (await client.get("/api/v1/projects", headers=kh)).status_code == 200
    assert (await client.delete(f"/api/v1/members/{(await _me(client, admin))}", headers=owner.h())).status_code == 204
    assert (await client.get("/api/v1/projects", headers=kh)).status_code == 401
    r = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers=kh)
    assert r.status_code == 401


async def test_api_key_never_exceeds_its_creators_current_role(client, make_user):
    owner, admin = await make_user("kown2"), await make_user("kadm2")
    pid = await setup_project(owner)
    await join(client, owner, admin, "org_admin")
    await client.post(
        f"/api/v1/projects/{pid}/sources/requirements",
        json={"name": "PRD", "content": "A fast booking app for clinics, etc."},
        headers=owner.h(),
    )
    key = await api_key(client, admin, "developer")
    started = await rpc(client, key, "tools/call", {"name": "start_review", "arguments": {"project_id": pid}})
    assert "isError" not in started["result"], started
    uid = await _me(client, admin)
    r = await client.patch(f"/api/v1/members/{uid}", json={"role_key": "read_only"}, headers=owner.h())
    assert r.status_code == 200, r.text
    again = await rpc(client, key, "tools/call", {"name": "start_review", "arguments": {"project_id": pid}})
    assert again["result"]["isError"] is True and "Forbidden" in again["result"]["content"][0]["text"]
    # reads still work: read_only ∩ developer
    listed = await rpc(client, key, "tools/call", {"name": "list_projects", "arguments": {}})
    assert listed["result"]["structuredContent"]["items"][0]["id"] == pid


async def test_api_key_records_last_use(client, make_user):
    u = await make_user("klast")
    await setup_project(u)
    await api_key(client, u, "read_only")
    keys = (await client.get("/api/v1/api-keys", headers=u.h())).json()
    assert keys[0]["last_used_at"] is None
    key = await api_key(client, u, "read_only")
    await client.get("/api/v1/projects", headers={"Authorization": f"Bearer {key}"})
    keys = (await client.get("/api/v1/api-keys", headers=u.h())).json()
    assert keys[0]["last_used_at"] is not None


async def _me(client, u) -> str:
    members = (await client.get("/api/v1/members", headers=u.h())).json()
    return next(m["user_id"] for m in members if m["email"] == u.email)


def test_report_csp_pins_the_diagram_library():
    import json
    from pathlib import Path

    from acf.domains.review import report

    policy = report.csp(True)
    assert "https://cdn.jsdelivr.net " not in policy + " "
    assert f"https://cdn.jsdelivr.net/npm/mermaid@{report.MERMAID_VERSION}/dist/" in policy
    assert report.MERMAID_SRC.startswith(report.MERMAID_BASE)
    lock = json.loads((Path(__file__).resolve().parents[2] / "web" / "package-lock.json").read_text())
    assert lock["packages"]["node_modules/mermaid"]["version"] == report.MERMAID_VERSION
