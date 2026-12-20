"""Roles, invitations, scoped assignments and API keys."""

from __future__ import annotations

import asyncio


async def _invite(client, owner, invitee, role: str) -> None:
    r = await client.post("/api/v1/invitations", json={"email": invitee.email, "role_key": role}, headers=owner.h())
    assert r.status_code == 201, r.text
    acc = await client.post("/api/v1/invitations/accept", json={"token": r.json()["accept_token"]}, headers=invitee.h())
    assert acc.status_code == 200, acc.text
    invitee.org = owner.org


async def test_read_only_cannot_write(client, make_user):
    owner, viewer = await make_user("owner"), await make_user("viewer")
    await owner.create_org()
    await _invite(client, owner, viewer, "read_only")
    r = await client.post("/api/v1/workspaces", json={"name": "Nope", "slug": "nope"}, headers=viewer.h())
    assert r.status_code == 403 and r.json()["permission"] == "workspace:create"
    assert (await client.get("/api/v1/workspaces", headers=viewer.h())).status_code == 200
    assert (await client.get("/api/v1/audit-events", headers=viewer.h())).status_code == 403


async def test_invitation_email_must_match(client, make_user):
    owner, intended, other = await make_user(), await make_user(), await make_user()
    await owner.create_org()
    r = await client.post(
        "/api/v1/invitations", json={"email": intended.email, "role_key": "developer"}, headers=owner.h()
    )
    token = r.json()["accept_token"]
    assert (
        await client.post("/api/v1/invitations/accept", json={"token": token}, headers=other.h())
    ).status_code == 403
    assert (
        await client.post("/api/v1/invitations/accept", json={"token": token}, headers=intended.h())
    ).status_code == 200
    # single use
    assert (
        await client.post("/api/v1/invitations/accept", json={"token": token}, headers=intended.h())
    ).status_code == 404


async def test_no_privilege_escalation(client, make_user):
    owner, admin = await make_user(), await make_user()
    await owner.create_org()
    await _invite(client, owner, admin, "org_admin")
    # org_admin lacks org:delete and billing:manage, so cannot create an owner or a role holding them.
    r = await client.post(
        "/api/v1/invitations", json={"email": "x@example.com", "role_key": "org_owner"}, headers=admin.h()
    )
    assert r.status_code == 403
    r = await client.post(
        "/api/v1/roles", json={"key": "custom_boss", "name": "Boss", "permissions": ["org:delete"]}, headers=admin.h()
    )
    assert r.status_code == 403
    me = (await client.get("/api/v1/me", headers=owner.h())).json()
    owner_id = me["id"]
    r = await client.patch(f"/api/v1/members/{owner_id}", json={"role_key": "read_only"}, headers=admin.h())
    assert r.status_code == 403


async def test_last_owner_is_protected(client, make_user):
    owner = await make_user()
    await owner.create_org()
    me = (await client.get("/api/v1/me", headers=owner.h())).json()
    r = await client.patch(f"/api/v1/members/{me['id']}", json={"role_key": "developer"}, headers=owner.h())
    assert r.status_code == 409


async def test_custom_role_and_scoped_assignment(client, make_user):
    owner, dev = await make_user(), await make_user()
    await owner.create_org()
    await _invite(client, owner, dev, "read_only")
    ws = (await client.post("/api/v1/workspaces", json={"name": "Team", "slug": "team"}, headers=owner.h())).json()
    r = await client.post(
        "/api/v1/roles",
        json={"key": "custom_ws_lead", "name": "Workspace lead", "permissions": ["project:create", "workspace:update"]},
        headers=owner.h(),
    )
    assert r.status_code == 201
    dev_id = next(
        m["user_id"] for m in (await client.get("/api/v1/members", headers=owner.h())).json() if m["email"] == dev.email
    )
    body = {"workspace_id": ws["id"], "name": "Svc", "slug": "svc"}
    assert (await client.post("/api/v1/projects", json=body, headers=dev.h())).status_code == 403
    r = await client.post(
        f"/api/v1/workspaces/{ws['id']}/role-assignments",
        json={"user_id": dev_id, "role_key": "custom_ws_lead"},
        headers=owner.h(),
    )
    assert r.status_code == 201, r.text
    assert (await client.post("/api/v1/projects", json=body, headers=dev.h())).status_code == 201
    # The scoped grant does not reach other workspaces.
    other = (await client.post("/api/v1/workspaces", json={"name": "Other", "slug": "other"}, headers=owner.h())).json()
    r = await client.post(
        "/api/v1/projects", json={**body, "workspace_id": other["id"], "slug": "svc2"}, headers=dev.h()
    )
    assert r.status_code == 403


async def test_api_keys(client, make_user):
    owner = await make_user()
    await owner.create_org()
    r = await client.post("/api/v1/api-keys", json={"name": "CI", "role_key": "developer"}, headers=owner.h())
    assert r.status_code == 201
    key, key_id = r.json()["key"], r.json()["id"]
    listed = (await client.get("/api/v1/api-keys", headers=owner.h())).json()
    assert "key" not in listed[0] and "secret_hash" not in listed[0]

    kh = {"Authorization": f"Bearer {key}"}
    assert (await client.get("/api/v1/workspaces", headers=kh)).status_code == 200
    # developer role cannot create workspaces; keys cannot mint keys
    assert (
        await client.post("/api/v1/workspaces", json={"name": "Key WS", "slug": "kkk"}, headers=kh)
    ).status_code == 403
    assert (
        await client.post("/api/v1/api-keys", json={"name": "x2", "role_key": "read_only"}, headers=kh)
    ).status_code == 403
    # a key is bound to its org
    other = await make_user()
    await other.create_org()
    assert (await client.get("/api/v1/workspaces", headers={**kh, "X-Organization-Id": other.org})).status_code == 403

    assert (await client.delete(f"/api/v1/api-keys/{key_id}", headers=owner.h())).status_code == 204
    assert (await client.get("/api/v1/workspaces", headers=kh)).status_code == 401
    bogus = key[:-4] + "AAAA"
    assert (await client.get("/api/v1/workspaces", headers={"Authorization": f"Bearer {bogus}"})).status_code == 401


async def test_invitation_history_tracks_acceptance_only_in_issuing_org(client, make_user):
    owner, teammate, outsider = await make_user(), await make_user(), await make_user()
    await owner.create_org()
    await outsider.create_org()
    await _invite(client, owner, teammate, "read_only")
    history = await client.get("/api/v1/invitations", headers=owner.h())
    assert history.status_code == 200
    (item,) = history.json()["items"]
    assert item["email"] == teammate.email and item["accepted_at"]
    assert "accept_token" not in item and "token_hash" not in item
    assert (await client.get("/api/v1/invitations", headers=outsider.h())).json()["items"] == []


async def test_invitation_has_one_terminal_transition(client, make_user):
    owner, teammate = await make_user(), await make_user()
    await owner.create_org()
    invitation = await client.post(
        "/api/v1/invitations", json={"email": teammate.email, "role_key": "read_only"}, headers=owner.h()
    )
    item = invitation.json()
    accept, revoke = await asyncio.gather(
        client.post("/api/v1/invitations/accept", json={"token": item["accept_token"]}, headers=teammate.h()),
        client.delete(f"/api/v1/invitations/{item['id']}", headers=owner.h()),
    )
    assert (accept.status_code, revoke.status_code) in {(200, 404), (404, 204)}
    (saved,) = (await client.get("/api/v1/invitations", headers=owner.h())).json()["items"]
    assert bool(saved["accepted_at"]) == (accept.status_code == 200)
    assert bool(saved["revoked_at"]) == (revoke.status_code == 204)


async def test_second_invitation_preserves_actual_membership_role(client, make_user):
    owner, teammate = await make_user(), await make_user()
    await owner.create_org()
    await _invite(client, owner, teammate, "read_only")
    invitation = await client.post(
        "/api/v1/invitations", json={"email": teammate.email, "role_key": "developer"}, headers=owner.h()
    )
    response = await client.post(
        "/api/v1/invitations/accept", json={"token": invitation.json()["accept_token"]}, headers=teammate.h()
    )
    assert response.status_code == 200
    assert response.json()["role_key"] == "read_only"


async def test_invitation_cannot_grant_membership_after_organization_deletion(client, make_user):
    owner, teammate = await make_user(), await make_user()
    await owner.create_org()
    invitation = await client.post(
        "/api/v1/invitations", json={"email": teammate.email, "role_key": "read_only"}, headers=owner.h()
    )
    assert invitation.status_code == 201
    assert (await client.delete("/api/v1/organizations/current", headers=owner.h())).status_code == 204
    accepted = await client.post(
        "/api/v1/invitations/accept", json={"token": invitation.json()["accept_token"]}, headers=teammate.h()
    )
    assert accepted.status_code == 404
    assert (await client.get("/api/v1/me", headers=teammate.h())).json()["memberships"] == []


async def test_effective_access_reports_org_and_scoped_permissions(client, make_user):
    owner, dev, outsider = await make_user(), await make_user(), await make_user()
    await owner.create_org()
    await outsider.create_org()
    await _invite(client, owner, dev, "read_only")
    ws = (await client.post("/api/v1/workspaces", json={"name": "Team", "slug": "team"}, headers=owner.h())).json()
    before = (await client.get("/api/v1/access/effective", headers=dev.h())).json()
    assert "project:read" in before["organization"] and "project:create" not in before["organization"]
    assert before["scopes"] == {}

    members = (await client.get("/api/v1/members", headers=owner.h())).json()
    dev_id = next(m["user_id"] for m in members if m["email"] == dev.email)
    r = await client.post(
        f"/api/v1/workspaces/{ws['id']}/role-assignments",
        json={"user_id": dev_id, "role_key": "cloud_architect"},
        headers=owner.h(),
    )
    assert r.status_code == 201, r.text
    after = (await client.get("/api/v1/access/effective", headers=dev.h())).json()
    assert after["organization"] == before["organization"]
    assert list(after["scopes"]) == [ws["id"]] and "project:create" in after["scopes"][ws["id"]]
    # The answer agrees with what the API enforces.
    body = {"workspace_id": ws["id"], "name": "Svc", "slug": "svc"}
    assert (await client.post("/api/v1/projects", json=body, headers=dev.h())).status_code == 201

    # Only the caller's own assignments are listed, and other organizations stay closed.
    assert (await client.get("/api/v1/access/effective", headers=owner.h())).json()["scopes"] == {}
    assert (await client.get("/api/v1/access/effective", headers=outsider.h(org=owner.org))).status_code == 404
    assert (await client.get("/api/v1/access/effective")).status_code == 401


async def test_effective_access_for_an_api_key_is_its_role(client, make_user):
    owner = await make_user()
    await owner.create_org()
    key = await client.post("/api/v1/api-keys", json={"name": "ci", "role_key": "read_only"}, headers=owner.h())
    r = await client.get("/api/v1/access/effective", headers={"Authorization": f"Bearer {key.json()['key']}"})
    assert r.status_code == 200, r.text
    assert "org:read" in r.json()["organization"] and "apikeys:manage" not in r.json()["organization"]
    assert r.json()["scopes"] == {}


async def test_audit_events_name_what_changed(client, make_user):
    owner = await make_user()
    await owner.create_org()
    h = owner.h()
    ws = (await client.post("/api/v1/workspaces", json={"name": "Team one", "slug": "team"}, headers=h)).json()
    project = {"workspace_id": ws["id"], "name": "Shop front", "slug": "shop"}
    pid = (await client.post("/api/v1/projects", json=project, headers=h)).json()["id"]
    body = {"name": "Brief", "content": "A shop that sells shoes online to customers."}
    src = (await client.post(f"/api/v1/projects/{pid}/sources/requirements", json=body, headers=h)).json()
    review = await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=h)
    assert review.status_code == 202, review.text
    await client.delete(f"/api/v1/sources/{src['id']}", headers=h)
    role = {"key": "custom_release", "name": "Release manager", "permissions": ["org:read"]}
    assert (await client.post("/api/v1/roles", json=role, headers=h)).status_code == 201
    key = (await client.post("/api/v1/api-keys", json={"name": "ci", "role_key": "read_only"}, headers=h)).json()
    await client.delete(f"/api/v1/api-keys/{key['id']}", headers=h)
    inv = await client.post("/api/v1/invitations", json={"email": "a@example.com", "role_key": "developer"}, headers=h)
    await client.delete(f"/api/v1/invitations/{inv.json()['id']}", headers=h)

    events = (await client.get("/api/v1/audit-events", headers=h)).json()["items"]
    details = {e["action"]: e["details"] for e in events}
    assert details["workspace.created"]["name"] == "Team one"
    assert details["project.created"]["name"] == "Shop front"
    assert details["review.started"]["name"] == "Shop front" and details["review.started"]["project_id"] == pid
    assert details["source.deleted"] == {"kind": "requirements", "name": "Brief"}
    assert details["role.created"]["name"] == "Release manager"
    assert details["api_key.revoked"] == {"name": "ci"}
    assert details["invitation.revoked"] == {"email": "a@example.com"}
    assert (await client.get("/api/v1/audit-events/verify", headers=h)).json()["valid"] is True
