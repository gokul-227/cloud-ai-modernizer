"""Data retention: staff audit log 3 years, organization audit events (security log) 1 year."""

import uuid

from acf.domains.audit import retention


async def _age(owner_db, org: str, action_prefix: str, interval: str) -> int:
    status = await owner_db.execute(
        f"UPDATE audit_events SET occurred_at = now() - interval '{interval}' "
        "WHERE organization_id = $1 AND action LIKE $2",
        uuid.UUID(org),
        action_prefix + "%",
    )
    return int(status.split()[-1])


async def _events(owner_db, org: str) -> list[str]:
    rows = await owner_db.fetch(
        "SELECT action FROM audit_events WHERE organization_id = $1 ORDER BY id", uuid.UUID(org)
    )
    return [r["action"] for r in rows]


async def _verify(user) -> dict:
    result = await user.client.get("/api/v1/audit-events/verify", headers=user.h())
    assert result.status_code == 200, result.text
    return result.json()


async def _workspace(user, slug: str) -> None:
    r = await user.client.post("/api/v1/workspaces", json={"name": slug.title(), "slug": slug}, headers=user.h())
    assert r.status_code == 201, r.text


async def test_old_audit_events_go_and_the_remaining_chain_still_verifies(client, make_user, owner_db):
    user, other = await make_user(), await make_user()
    await user.create_org()
    await other.create_org()
    await _workspace(user, "old")
    await _workspace(other, "kept")
    # The organization's first events are 13 months old; the rest is recent.
    assert await _age(owner_db, user.org, "organization.created", "13 months") == 1
    assert await _age(owner_db, user.org, "workspace.created", "13 months") == 1
    await _workspace(user, "recent")
    await _age(owner_db, other.org, "", "11 months")  # under a year: kept
    before = await _events(owner_db, user.org)
    assert before[:2] == ["organization.created", "workspace.created"]

    removed = await retention.purge_once(batch=1)
    assert removed["security_log"] == 2
    assert await _events(owner_db, user.org) == before[2:]
    assert len(await _events(owner_db, other.org)) == 2
    assert (await _verify(user))["valid"] is True
    assert (await _verify(other))["valid"] is True

    # Idempotent: a second run removes nothing more.
    assert (await retention.purge_once())["security_log"] == 0
    # Tampering with what remains is still detected after the chain was shortened.
    await owner_db.execute(
        "UPDATE audit_events SET details = '{\"x\": 1}' WHERE organization_id = $1", uuid.UUID(user.org)
    )
    assert (await _verify(user))["valid"] is False


async def test_events_in_the_middle_of_a_chain_are_never_removed_alone(client, make_user, owner_db):
    """If an older event is newer than a year (clock skew), it goes with the expired events after it,
    so the remaining events are always the tail of the chain."""
    user = await make_user()
    await user.create_org()
    await _workspace(user, "middle")
    await _workspace(user, "last")
    ids = [
        r["id"]
        for r in await owner_db.fetch(
            "SELECT id FROM audit_events WHERE organization_id=$1 ORDER BY id", uuid.UUID(user.org)
        )
    ]
    await owner_db.execute("UPDATE audit_events SET occurred_at = now() - interval '2 years' WHERE id = $1", ids[1])
    await retention.purge_once()
    remaining = await owner_db.fetch("SELECT id FROM audit_events WHERE organization_id=$1", uuid.UUID(user.org))
    assert [r["id"] for r in remaining] == ids[2:]
    assert (await _verify(user))["valid"] is True


async def test_staff_audit_kept_three_years(owner_db):
    actor = uuid.uuid4()
    await owner_db.execute(
        "INSERT INTO acf.platform_audit(actor, action, target, reason, occurred_at) VALUES "
        "($1,'retention-test','old','r', now() - interval '37 months'),"
        "($1,'retention-test','recent','r', now() - interval '35 months')",
        actor,
    )
    await retention.purge_once()
    rows = await owner_db.fetch("SELECT target FROM acf.platform_audit WHERE actor=$1", actor)
    assert [r["target"] for r in rows] == ["recent"]


async def test_only_one_run_at_a_time(owner_db):
    await owner_db.execute("SELECT pg_advisory_lock(hashtextextended($1, 0))", retention.LOCK_KEY)
    try:
        assert await retention.purge_once() == {}
    finally:
        await owner_db.execute("SELECT pg_advisory_unlock(hashtextextended($1, 0))", retention.LOCK_KEY)


async def test_the_app_role_cannot_delete_audit_rows_directly(app_db):
    import asyncpg
    import pytest

    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await app_db.execute("DELETE FROM audit_events")
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await app_db.execute("DELETE FROM audit_anchors")


async def test_audit_anchors_are_tenant_isolated(client, make_user, owner_db, app_db):
    user, other = await make_user(), await make_user()
    await user.create_org()
    await other.create_org()
    await _age(owner_db, user.org, "organization.created", "2 years")
    await retention.purge_once()

    async def visible(org: str | None) -> int:
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id', $1, true)", org or "")
            return int(await app_db.fetchval("SELECT count(*) FROM audit_anchors"))

    assert await visible(user.org) == 1
    assert await visible(other.org) == 0
    assert await visible(None) == 0
