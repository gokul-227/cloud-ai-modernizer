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


async def test_export_lists_slack_links_and_staff_role(client, make_user):
    u = await make_user()
    await u.create_org()
    body = (await client.get("/api/v1/me/export", headers=u.h())).json()
    assert body["account"]["platform_staff_role"] is None
    assert body["organizations"][0]["slack_accounts_linked"] == []


async def test_deletion_scrubs_invitation_email_and_deleted_org_memberships(client, make_user, owner_db):
    owner, member = await make_user("own"), await make_user("mem")
    org = await owner.create_org()
    await _invite(client, owner, member, "read_only")
    second = await owner.create_org("Second Co")
    r = await client.post(
        "/api/v1/invitations", json={"email": member.email, "role_key": "read_only"}, headers=owner.h(second)
    )
    acc = await client.post("/api/v1/invitations/accept", json={"token": r.json()["accept_token"]}, headers=member.h())
    assert acc.status_code == 200, acc.text
    assert (await client.delete("/api/v1/organizations/current", headers=owner.h(second))).status_code == 204
    uid = await owner_db.fetchval("SELECT id FROM users WHERE email = $1", member.email)
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=member.h(org))
    assert r.status_code == 204, r.text
    assert (
        await owner_db.fetchval(
            "SELECT count(*) FROM invitations WHERE lower(email) = lower($1) AND organization_id = $2",
            member.email,
            org,
        )
        == 0
    )
    assert await owner_db.fetchval("SELECT count(*) FROM memberships WHERE user_id = $1", uid) == 0


async def test_staff_must_close_staff_role_first(client, make_user, owner_db):
    u = await make_user("staffer")
    await u.create_org()
    uid = await owner_db.fetchval("SELECT id FROM users WHERE email = $1", u.email)
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'support',$1)", uid)
    try:
        r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=u.h())
        assert r.status_code == 409, r.text
        assert "staff" in r.json()["detail"]
        assert await owner_db.fetchval("SELECT email FROM users WHERE id = $1", uid) == u.email
    finally:
        await owner_db.execute("DELETE FROM acf.staff WHERE user_id = $1", uid)


async def test_identity_provider_is_told_and_its_failure_rolls_back(client, make_user, monkeypatch, owner_db):
    from acf.api.routers import account
    from acf.errors import ProblemError

    owner, member = await make_user("o"), await make_user("m")
    org = await owner.create_org()
    await _invite(client, owner, member, "read_only")

    async def unavailable(settings, identity):
        raise ProblemError(502, "identity_provider_unavailable", "Sign-in provider unavailable")

    monkeypatch.setattr(account, "forget_at_identity_provider", unavailable)
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=member.h(org))
    assert r.status_code == 502
    assert await owner_db.fetchval("SELECT count(*) FROM users WHERE email = $1", member.email) == 1
    members = (await client.get("/api/v1/members", headers=owner.h(org))).json()
    assert member.email in str(members)

    told: list[str] = []

    async def record_call(settings, identity):
        told.append(str(identity.user_id))

    monkeypatch.setattr(account, "forget_at_identity_provider", record_call)
    r = await client.request("DELETE", "/api/v1/me", json={"confirmation": "DELETE"}, headers=member.h(org))
    assert r.status_code == 204, r.text
    assert len(told) == 1
