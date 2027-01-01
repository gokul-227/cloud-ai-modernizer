"""Archive retention is prospective. Unmarked legacy archives remain untouched."""

from __future__ import annotations

import io
import zipfile
from uuid import UUID

from acf.config import get_settings
from acf.domains.review import archive_retention, engine
from tests.test_reviews_api import setup_project, wait_review


def _zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("app.py", "def main():\n    return 1\n")
    return buf.getvalue()


async def _upload(client, u, pid) -> str:
    r = await client.post(f"/api/v1/projects/{pid}/sources/archive", files={"file": ("a.zip", _zip())}, headers=u.h())
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_unmarked_legacy_archive_is_never_removed(client, make_user, owner_db):
    assert get_settings().archive_retention_days == 0
    u = await make_user("arcoff")
    pid = await setup_project(u)
    sid = await _upload(client, u, pid)
    await owner_db.execute(
        "UPDATE product_sources SET stats=stats - 'retention_days', created_at=now()-interval '5 years' WHERE id=$1",
        UUID(sid),
    )
    assert await archive_retention.dry_run() >= 1
    assert await archive_retention.run_once() == 0
    assert await owner_db.fetchval("SELECT storage_key FROM product_sources WHERE id=$1", UUID(sid))


async def test_old_archives_are_removed_audited_and_labelled(client, make_user, owner_db):
    u = await make_user("arcon")
    pid = await setup_project(u)
    url = "/api/v1/organizations/current"
    name = (await client.get(url, headers=u.h())).json()["name"]
    await client.patch(url, headers=u.h(), json={"name": name, "archive_days": 30})
    old, fresh = await _upload(client, u, pid), await _upload(client, u, pid)
    key = await owner_db.fetchval("SELECT storage_key FROM product_sources WHERE id=$1", UUID(old))
    path = engine.blob_path(get_settings(), UUID(u.org), key)
    assert path.exists()
    rv = (await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=u.h())).json()
    await wait_review(u, rv["id"])
    await owner_db.execute(
        "INSERT INTO source_indexes(organization_id,source_id,payload) VALUES ($1,$2,'{}') ON CONFLICT DO NOTHING",
        UUID(u.org),
        UUID(old),
    )
    await owner_db.execute("UPDATE product_sources SET created_at=now()-interval '31 days' WHERE id=$1", UUID(old))
    assert await archive_retention.run_once() >= 1
    row = await owner_db.fetchrow("SELECT storage_key, stats FROM product_sources WHERE id=$1", UUID(old))
    assert row["storage_key"] is None and not path.exists()
    assert not await owner_db.fetchval("SELECT 1 FROM source_indexes WHERE source_id=$1", UUID(old))
    assert (await client.get(f"/api/v1/reviews/{rv['id']}/export?format=html", headers=u.h())).status_code == 200
    sources = (await client.get(f"/api/v1/projects/{pid}/sources", headers=u.h())).json()
    items = sources["items"] if isinstance(sources, dict) else sources
    by_id = {s["id"]: s for s in items}
    assert by_id[old]["status"] == "failed" and by_id[fresh]["status"] == "ready"
    assert await owner_db.fetchval("SELECT storage_key FROM product_sources WHERE id=$1", UUID(fresh))
    audit = await owner_db.fetchval(
        "SELECT count(*) FROM audit_events WHERE organization_id=$1 AND action='source.archive_expired'", UUID(u.org)
    )
    assert audit == 1
    assert await archive_retention.run_once() == 0  # nothing left past the period


async def test_retention_snapshots_policy(client, make_user, owner_db):
    u = await make_user("policy")
    pid = await setup_project(u)
    original = await _upload(client, u, pid)
    url = "/api/v1/organizations/current"
    name = (await client.get(url, headers=u.h())).json()["name"]
    for days in (0, 7, 90, 8):
        result = await client.patch(url, headers=u.h(), json={"name": name, "archive_days": days})
        if days == 8:
            assert result.status_code == 422
            continue
        assert result.json()["archive_days"] == days
        sid = await _upload(client, u, pid)
        assert await owner_db.fetchval(
            "SELECT stats->>'retention_days' FROM product_sources WHERE id=$1", UUID(sid)
        ) == str(days)
    assert (
        await owner_db.fetchval("SELECT stats->>'retention_days' FROM product_sources WHERE id=$1", UUID(original))
        == "0"  # kept until deleted unless the organization chooses a period
    )
