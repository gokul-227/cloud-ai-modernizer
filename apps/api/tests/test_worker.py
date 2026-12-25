"""ASM-F-004: durable review queue and worker, behind ACF_REVIEW_WORKER (off keeps the in-process path)."""

from __future__ import annotations

import asyncio
from uuid import UUID

import pytest

from acf import worker
from acf.config import get_settings
from acf.domains.review import engine
from tests.test_reviews_api import setup_project, wait_review


@pytest.fixture
async def worker_mode(monkeypatch, owner_db):
    monkeypatch.setattr(get_settings(), "review_worker", True)
    # Jobs left by earlier tests must not be claimed by this one.
    await owner_db.execute("UPDATE review_jobs SET status='done' WHERE status IN ('queued','running')")


async def _start(client, u, pid) -> str:
    await client.post(
        f"/api/v1/projects/{pid}/sources/requirements",
        headers=u.h(),
        json={"name": "Spec", "content": "Users can sign up and buy products."},
    )
    r = await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=u.h())
    assert r.status_code in (200, 201, 202), r.text
    return r.json()["id"]


async def _job(owner_db, rid):
    for _ in range(50):
        row = await owner_db.fetchrow("SELECT * FROM review_jobs WHERE review_id=$1", UUID(rid))
        if row is not None:
            return row
        await asyncio.sleep(0.05)
    return None


async def _drain(w: worker.Worker) -> None:
    await w.tick()
    while w.running:
        await asyncio.gather(*list(w.running), return_exceptions=True)


async def test_flag_off_keeps_the_in_process_path(client, make_user, owner_db):
    u = await make_user("wkoff")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    assert (await wait_review(u, rid))["status"] == "completed"
    assert await owner_db.fetchval("SELECT count(*) FROM review_jobs WHERE review_id=$1", UUID(rid)) == 0


async def test_worker_runs_queued_reviews(client, make_user, owner_db, worker_mode):
    u = await make_user("wkon")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    job = await _job(owner_db, rid)
    assert job is not None and job["status"] == "queued" and job["organization_id"] == UUID(u.org)
    await asyncio.sleep(0.3)  # the API does not run it itself
    assert (await client.get(f"/api/v1/reviews/{rid}", headers=u.h())).json()["status"] == "queued"
    await _drain(worker.Worker(get_settings()))
    assert (await wait_review(u, rid))["status"] == "completed"
    job = await _job(owner_db, rid)
    assert job["status"] == "done" and job["attempts"] == 1 and job["lease_until"] is None


async def test_a_crashed_workers_review_is_picked_up_again(client, make_user, owner_db, worker_mode):
    u = await make_user("wkcrash")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    await _job(owner_db, rid)
    # A worker claimed it, marked the review running, then died: its lease ran out.
    await owner_db.execute(
        "UPDATE review_jobs SET status='running', attempts=1, worker='dead:1', lease_until=now()-interval '1 second'"
        " WHERE review_id=$1",
        UUID(rid),
    )
    await owner_db.execute("UPDATE reviews SET status='running', stage='static analysis' WHERE id=$1", UUID(rid))
    await _drain(worker.Worker(get_settings()))
    assert (await wait_review(u, rid))["status"] == "completed"
    job = await _job(owner_db, rid)
    assert job["status"] == "done" and job["attempts"] == 2


async def test_live_leases_are_not_stolen_and_give_up_after_three(client, make_user, owner_db, worker_mode):
    u = await make_user("wkreap")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    await _job(owner_db, rid)
    await owner_db.execute(
        "UPDATE review_jobs SET status='running', attempts=1, worker='alive:1', lease_until=now()+interval '1 minute'"
        " WHERE review_id=$1",
        UUID(rid),
    )
    assert await worker.claim("other", 60) is None
    await owner_db.execute(
        "UPDATE review_jobs SET attempts=3, lease_until=now()-interval '1 second' WHERE review_id=$1", UUID(rid)
    )
    await owner_db.execute("UPDATE reviews SET status='running' WHERE id=$1", UUID(rid))
    assert await worker.claim("other", 60) is None
    await worker.housekeeping()
    r = (await client.get(f"/api/v1/reviews/{rid}", headers=u.h())).json()
    assert r["status"] == "failed" and "interrupted repeatedly" in r["error"]
    assert (await _job(owner_db, rid))["status"] == "failed"


async def test_shutdown_hands_the_job_back(client, make_user, owner_db, worker_mode, monkeypatch):
    u = await make_user("wkstop")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    await _job(owner_db, rid)
    started = asyncio.Event()

    async def slow(org, review):
        started.set()
        await asyncio.sleep(3600)

    monkeypatch.setattr(engine, "run_review", slow)
    w = worker.Worker(get_settings())
    assert await w.tick() == 1
    await asyncio.wait_for(started.wait(), 5)
    await w.shutdown()
    job = await _job(owner_db, rid)
    assert job["status"] == "queued" and job["attempts"] == 0 and job["worker"] is None


async def test_concurrent_claims_never_share_a_job(client, make_user, owner_db, worker_mode):
    u = await make_user("wkskip")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    await _job(owner_db, rid)
    got = await asyncio.gather(*(worker.claim(f"w{i}", 60) for i in range(5)))
    claimed = [g for g in got if g is not None]
    assert len(claimed) == 1 and claimed[0][2] == UUID(rid)


async def test_lost_enqueue_is_adopted(client, make_user, owner_db, worker_mode):
    u = await make_user("wkadopt")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    await _job(owner_db, rid)
    await owner_db.execute("DELETE FROM review_jobs WHERE review_id=$1", UUID(rid))
    await worker.housekeeping()
    assert await owner_db.fetchval("SELECT count(*) FROM review_jobs WHERE review_id=$1", UUID(rid)) == 0
    await owner_db.execute("UPDATE reviews SET created_at=now()-interval '11 minutes' WHERE id=$1", UUID(rid))
    await worker.housekeeping()
    assert (await _job(owner_db, rid))["status"] == "queued"


async def test_a_queued_review_with_a_live_job_is_not_marked_interrupted(client, make_user, owner_db, worker_mode):
    u = await make_user("wkstale")
    pid = await setup_project(u)
    rid = await _start(client, u, pid)
    await _job(owner_db, rid)
    await owner_db.execute("UPDATE reviews SET created_at=now()-interval '40 minutes' WHERE id=$1", UUID(rid))
    r = await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=u.h())
    assert r.status_code == 409 and r.json()["code"] == "review_in_progress"
    assert (await client.get(f"/api/v1/reviews/{rid}", headers=u.h())).json()["status"] == "queued"


async def test_jobs_are_tenant_isolated(client, make_user, owner_db, app_db, worker_mode):
    a, b = await make_user("wkrlsa"), await make_user("wkrlsb")
    pid = await setup_project(a)
    await b.create_org()
    rid = await _start(client, a, pid)
    await _job(owner_db, rid)
    async with app_db.transaction():
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", b.org)
        assert await app_db.fetch("SELECT * FROM review_jobs") == []
    with pytest.raises(Exception, match="row-level security"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", b.org)
            await app_db.execute(
                "INSERT INTO review_jobs(organization_id, review_id) VALUES($1, gen_random_uuid())", UUID(a.org)
            )
    with pytest.raises(Exception, match="permission denied"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", a.org)
            await app_db.execute("UPDATE review_jobs SET status='done'")
