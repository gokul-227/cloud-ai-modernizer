"""Public HTTP contract against migrated Postgres and the non-owner application role."""

from uuid import UUID

import asyncpg
import pytest

from tests.test_rbac import _invite

ROOT = "/api/v1/staff"
WHY = "Access investigation"


async def user_id(client, user):
    return UUID((await client.get("/api/v1/me", headers=user.h())).json()["id"])


def check_safe(data):
    if isinstance(data, dict):
        assert not set(data).intersection(
            {
                "source",
                "code",
                "error",
                "summary",
                "findings",
                "settings",
                "token",
                "access_token",
                "secret_hash",
                "credential_ref",
                "external_subject",
                "details",
                "config",
                "report",
            }
        )
        for value in data.values():
            check_safe(value)
    elif isinstance(data, list):
        for value in data:
            check_safe(value)


async def test_staff_matrix(client, make_user, owner_db, app_db):
    tenant, member, target = await make_user(), await make_user(), await make_user()
    org = await tenant.create_org()
    await _invite(client, tenant, member, "read_only")
    uid = await user_id(client, target)
    key = (
        await client.post("/api/v1/api-keys", headers=tenant.h(), json={"name": "CI", "role_key": "developer"})
    ).json()["key"]
    keyed = {"Authorization": f"Bearer {key}"}
    callers = {"guest": {}, "member": member.h(), "tenant": tenant.h(), "key": keyed}
    ids = {}
    for role in ("owner", "disabled", "support", "admin"):
        person = await make_user()
        ids[role] = await user_id(client, person)
        await owner_db.execute(
            """INSERT INTO acf.staff(user_id,role,created_by,disabled_at)
            VALUES($1,$2,$3,CASE WHEN $4 THEN now() END)""",
            ids[role],
            "owner" if role == "disabled" else role,
            ids["owner"],
            role == "disabled",
        )
        callers[role] = person.h()

    for role, headers in callers.items():
        staff = role in {"owner", "admin", "support"}
        manage = role in {"owner", "admin"}
        if role not in {"guest", "key"}:
            assert (await client.get("/api/v1/me", headers=headers)).json()["is_staff"] is staff
        for path in [
            "me",
            "overview",
            "organizations",
            "jobs",
            "usage",
            "funnel",
            "flags",
            "audit",
            "operators",
            "users",
            f"users/{uid}",
            f"organizations/{org}",
        ]:
            r = await client.get(f"{ROOT}/{path}", headers=headers)
            assert r.status_code == (200 if staff else 404), (role, path, r.text)
            if staff:  # Error bodies are the standard problem document (with its own "code").
                check_safe(r.json())
            assert target.email not in r.text
        r = await client.post(ROOT + "/users/search", headers=headers, json={"q": target.email})
        assert r.status_code == (200 if staff else 404)
        if staff:
            assert r.json()["items"][0]["email"].endswith("***@***")
        for path, value, allowed in [
            (f"users/{uid}/reveal", None, staff),
            (f"organizations/{org}/status", "suspend", manage),
            (f"users/{uid}/status", "suspend", manage),
            ("flags/new_report_links", "off", manage),
            (f"operators/{uid}", "support", role == "owner"),
        ]:
            body = {"reason": WHY}
            if value:
                body["value"] = value
            r = await client.post(f"{ROOT}/{path}", headers=headers, json=body)
            if not allowed:
                assert r.status_code == (403 if staff else 404)
                continue
            assert r.status_code == (204 if value else 200), r.text
            if not value:
                assert r.json() == {"email": target.email}
            elif value == "suspend":
                for h in [tenant.h(), keyed] if path.startswith("organizations") else [target.h()]:
                    url = "/api/v1/organizations/current" if h != target.h() else "/api/v1/me"
                    blocked = await client.get(url, headers=h)
                    assert blocked.status_code == 403 and blocked.json()["code"] == "suspended"
            elif value == "off":
                assert not await app_db.fetchval("SELECT acf.feature_enabled('new_report_links')")
            if value:
                undo = {"suspend": "restore", "off": "on", "support": "disable"}[value]
                assert (
                    await client.post(f"{ROOT}/{path}", headers=headers, json={"reason": WHY, "value": undo})
                ).status_code == 204
            assert await app_db.fetchval("SELECT acf.feature_enabled('new_report_links')")
        if staff:
            audit = (await client.get(ROOT + "/audit", params={"q": str(ids[role])}, headers=headers)).json()["items"]
            assert len(audit) == (9 if role == "owner" else 7 if manage else 1)
            assert all(row["reason"] == WHY and row["target"] and row["action"] for row in audit)
            assert target.email not in str(audit)

    assert (await client.get("/api/v1/organizations/current", headers=tenant.h())).status_code == 200
    assert (await client.get("/api/v1/me", headers=target.h())).status_code == 200
    for value in ["disable", "support"]:
        r = await client.post(
            f"{ROOT}/operators/{ids['owner']}", headers=callers["owner"], json={"reason": WHY, "value": value}
        )
        assert r.status_code == 403
    for actor in ["owner", "admin"]:
        r = await client.post(
            f"{ROOT}/users/{ids['owner']}/status", headers=callers[actor], json={"reason": WHY, "value": "suspend"}
        )
        assert r.status_code == 403
    assert (await client.get(ROOT + "/me", headers=target.h())).status_code == 404
    assert (await client.get(ROOT + "/organizations", headers=callers["support"], params={"q": org})).json()["items"][
        0
    ]["id"] == org
    assert (await client.get(ROOT + "/organizations", headers=callers["support"], params={"q": org, "page": 2})).json()[
        "items"
    ] == []
    assert (
        await client.post(
            ROOT + f"/organizations/{org}/status", headers=callers["owner"], json={"value": "suspend", "reason": "  "}
        )
    ).status_code == 422
    assert not await app_db.fetch("SELECT * FROM acf.staff_users('',NULL,0)")
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await app_db.execute("UPDATE acf.platform_audit SET reason=reason WHERE false")


async def test_staff_reviews_and_sharing(client, make_user, owner_db):
    from tests.test_report_export import reviewed

    staff, customer = await make_user(), await make_user()
    actor = await user_id(client, staff)
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'owner',$1)", actor)
    rid = await reviewed(client, customer)
    base = f"/api/v1/reviews/{rid}"
    url = ROOT + "/flags/new_report_links"
    try:
        assert (await client.post(url, headers=staff.h(), json={"value": "off", "reason": WHY})).status_code == 204
        r = await client.post(base + "/share", headers=customer.h(), json={})
        assert r.status_code == 403 and r.json()["code"] == "sharing_paused"
        assert (await client.get(base + "/export", headers=customer.h())).status_code == 200
    finally:
        assert (await client.post(url, headers=staff.h(), json={"value": "on", "reason": WHY})).status_code == 204

    assert (await client.post(base + "/share", headers=customer.h(), json={})).status_code == 201
    r = await client.get(ROOT + "/usage", headers=staff.h(), params={"q": customer.org})
    usage = r.json()["items"][0]
    # ASM-F-091: counted from the AI usage ledger; no AI provider runs in tests, so a real zero.
    assert usage["reviews"] == 1 and usage["model_calls"] == 0 and usage["model_tokens"] == 0
    r = await client.get(ROOT + "/jobs", headers=staff.h(), params={"q": "completed"})
    job = next(j for j in r.json()["items"] if j["id"] == rid)
    assert job["duration_seconds"] >= 0 and job["error_code"] is None
    assert set(job) == {"id", "name", "status", "duration_seconds", "created_at", "error_code"}
    assert (await client.get(base, headers=staff.h(customer.org))).status_code == 404
