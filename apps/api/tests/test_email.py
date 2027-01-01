"""ASM-F-011: transactional email outbox, off without a provider; Brevo adapter on a local transport."""

from __future__ import annotations

import asyncio
import json
from uuid import UUID

import httpx
import pytest
from pydantic import SecretStr

from acf.config import get_settings
from acf.domains.notifications import email
from tests.test_reviews_api import setup_project, wait_review


@pytest.fixture
def brevo(monkeypatch):
    monkeypatch.setattr(get_settings(), "email_provider", "brevo")
    monkeypatch.setattr(get_settings(), "brevo_api_key", SecretStr("test-only-key"))
    sent: list[dict] = []
    state = {"status": 201}

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append({"url": str(request.url), "key": request.headers["api-key"], **json.loads(request.content)})
        return httpx.Response(state["status"], json={})

    return {"sent": sent, "state": state, "transport": httpx.MockTransport(handler)}


async def _outbox(owner_db, org):
    return await owner_db.fetch("SELECT * FROM email_outbox WHERE organization_id=$1 ORDER BY created_at", UUID(org))


async def test_without_a_provider_nothing_is_queued(client, make_user, owner_db):
    owner, invitee = await make_user("mailoff"), await make_user("mailoffinv")
    await owner.create_org()
    r = await client.post(
        "/api/v1/invitations", json={"email": invitee.email, "role_key": "developer"}, headers=owner.h()
    )
    assert r.status_code == 201 and r.json()["emailed"] is False and r.json()["accept_token"]
    assert await _outbox(owner_db, owner.org) == []
    assert await email.drain_once() == 0
    prefs = (await client.get("/api/v1/me/preferences", headers=owner.h())).json()
    assert prefs == {"review_ready": False, "email_available": False}


async def test_invitation_is_mailed_then_scrubbed(client, make_user, owner_db, app_db, brevo):
    owner, invitee = await make_user("mailon"), await make_user("mailoninv")
    await owner.create_org("Mail Org")
    r = await client.post(
        "/api/v1/invitations", json={"email": invitee.email, "role_key": "developer"}, headers=owner.h()
    )
    assert r.status_code == 201 and r.json()["emailed"] is True
    token = r.json()["accept_token"]
    (row,) = await _outbox(owner_db, owner.org)
    assert row["kind"] == "invitation" and row["status"] == "pending" and row["to_email"] == invitee.email

    # The application role can enqueue but never read the outbox (it may hold invitation links).
    with pytest.raises(Exception, match="permission denied"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", owner.org)
            await app_db.fetch("SELECT * FROM email_outbox")

    assert await email.drain_once(transport=brevo["transport"]) == 1
    (mail,) = brevo["sent"]
    assert mail["url"] == "https://api.brevo.com/v3/smtp/email" and mail["key"] == "test-only-key"
    assert mail["to"] == [{"email": invitee.email}] and mail["sender"]["email"] == "contact@ai-software-modernizer.com"
    assert "Mail Org" in mail["subject"] and f"/accept/#token={token}" in mail["textContent"]
    assert "Manage email preferences" in mail["textContent"]
    assert f"/accept/#token={token}" in mail["htmlContent"] and "<a href=" in mail["htmlContent"]
    (row,) = await _outbox(owner_db, owner.org)
    assert row["status"] == "sent" and row["to_email"] is None and row["body_text"] == ""
    assert await email.drain_once(transport=brevo["transport"]) == 0  # never sent twice


async def test_failures_retry_with_backoff_then_give_up(client, make_user, owner_db, brevo):
    owner, invitee = await make_user("mailfail"), await make_user("mailfailinv")
    await owner.create_org()
    await client.post("/api/v1/invitations", json={"email": invitee.email, "role_key": "developer"}, headers=owner.h())
    brevo["state"]["status"] = 500
    for attempt in range(1, 6):
        await owner_db.execute(
            "UPDATE email_outbox SET next_attempt_at=now() WHERE organization_id=$1", UUID(owner.org)
        )
        assert await email.drain_once(transport=brevo["transport"]) == 0
        (row,) = await _outbox(owner_db, owner.org)
        assert row["attempts"] == attempt and "HTTP 500" in row["last_error"]
        if attempt < 5:
            assert row["status"] == "pending" and row["next_attempt_at"] > row["created_at"]
    assert row["status"] == "failed" and row["to_email"] is None and row["body_text"] == ""


async def test_review_ready_goes_only_to_members_who_opted_in(client, make_user, owner_db, brevo):
    from tests.test_rbac import _invite

    owner, quiet = await make_user("rrowner"), await make_user("rrquiet")
    pid = await setup_project(owner)
    await _invite(client, owner, quiet, "developer")
    await owner_db.execute("DELETE FROM email_outbox WHERE organization_id=$1", UUID(owner.org))
    r = await client.put("/api/v1/me/preferences", json={"review_ready": True}, headers=owner.h())
    assert r.json() == {"review_ready": True, "email_available": True}
    assert (await client.put("/api/v1/me/preferences", json={"other": 1}, headers=owner.h())).status_code == 422
    await client.post(
        f"/api/v1/projects/{pid}/sources/requirements",
        headers=owner.h(),
        json={"name": "Spec", "content": "Users can sign up and buy products."},
    )
    rv = (await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=owner.h())).json()
    await wait_review(owner, rv["id"])
    rows = []
    for _ in range(50):
        rows = await _outbox(owner_db, owner.org)
        if rows:
            break
        await asyncio.sleep(0.05)
    assert [(r["kind"], r["to_email"]) for r in rows] == [("review_ready", owner.email)]
    assert rv["id"] in rows[0]["body_text"] and "Shop" in rows[0]["subject"]
    assert "Unsubscribe" in rows[0]["body_text"]


async def test_tenants_cannot_queue_mail_for_another_org(make_user, app_db):
    a, b = await make_user("mailrlsa"), await make_user("mailrlsb")
    await a.create_org()
    await b.create_org()
    with pytest.raises(Exception, match="row-level security"):
        async with app_db.transaction():
            await app_db.execute("SELECT set_config('app.org_id',$1,true)", b.org)
            await app_db.execute(
                "INSERT INTO email_outbox(organization_id,kind,to_email,subject,body_text)"
                " VALUES($1,'invitation','x','s','b')",
                UUID(a.org),
            )
