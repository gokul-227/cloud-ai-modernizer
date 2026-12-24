"""A person's own data export and account deletion (GDPR Art. 15, 17, 20)."""

from tests.test_rbac import _invite


async def test_export_contains_account_memberships_and_activity(client, make_user):
    u = await make_user("exporter")
    org = await u.create_org("Export Co")
    r = await client.get("/api/v1/me/export", headers=u.h())
    assert r.status_code == 200, r.text
    assert "attachment" in r.headers["content-disposition"]
    body = r.json()
    assert body["account"]["email"] == u.email
    [entry] = body["organizations"]
    assert entry["organization"]["id"] == org
    assert entry["role"] == "org_owner"
    assert any(a["action"].startswith("organization.") for a in entry["activity"])


async def test_export_never_contains_secret_material(client, make_user):
    u = await make_user()
    await u.create_org()
    created = await client.post("/api/v1/api-keys", json={"name": "ci", "role_key": "read_only"}, headers=u.h())
    assert created.status_code == 201, created.text
    secret = created.json()["key"]
    body = (await client.get("/api/v1/me/export", headers=u.h())).json()
    [key] = body["organizations"][0]["api_keys_created"]
    assert key["name"] == "ci"
    text = str(body)
    assert "secret_hash" not in text
    assert secret not in text


async def test_delete_requires_typed_confirmation(client, make_user):
    u = await make_user()
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "yes"}, headers=u.h())
    assert r.status_code == 422


async def test_sole_owner_cannot_delete_and_nothing_changes(client, make_user):
    u = await make_user()
    org = await u.create_org("Only Owner Ltd")
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=u.h())
    assert r.status_code == 409
    assert "Only Owner Ltd" in r.text
    me = (await client.get("/api/v1/me", headers=u.h())).json()
    assert me["email"] == u.email
    assert [m["organization"]["id"] for m in me["memberships"]] == [org]


async def test_member_deletion_leaves_orgs_and_removes_identity(client, make_user, owner_db):
    owner, member = await make_user("owner"), await make_user("member")
    org = await owner.create_org()
    await _invite(client, owner, member, "read_only")
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=member.h(org))
    assert r.status_code == 204, r.text
    members = (await client.get("/api/v1/members", headers=owner.h(org))).json()
    emails = [m["email"] for m in (members["items"] if isinstance(members, dict) else members)]
    assert member.email not in emails
    audit = await client.get("/api/v1/audit-events", headers=owner.h(org))
    assert audit.status_code == 200, audit.text
    assert "account_deleted" in audit.text
    chain = await client.get("/api/v1/audit-events/verify", headers=owner.h(org))
    assert chain.status_code == 200, chain.text
    assert chain.json()["valid"] is True
    row = await owner_db.fetchrow(
        "SELECT email, display_name, external_subject FROM users WHERE email = $1", member.email
    )
    assert row is None
    gone = await owner_db.fetchval("SELECT count(*) FROM users WHERE display_name = 'Deleted user'")
    assert gone >= 1


async def test_co_owner_can_delete(client, make_user):
    a, b = await make_user("a"), await make_user("b")
    org = await a.create_org()
    await _invite(client, a, b, "org_owner")
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=b.h(org))
    assert r.status_code == 204, r.text
    members = (await client.get("/api/v1/members", headers=a.h(org))).json()
    emails = [m["email"] for m in (members["items"] if isinstance(members, dict) else members)]
    assert emails == [a.email]
