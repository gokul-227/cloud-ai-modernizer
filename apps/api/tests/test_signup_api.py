"""Coordinator suite: exercise the real RLS role and verified-subject lookup."""

import secrets
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from pydantic import SecretStr

from acf import auth
from acf.api.routers import workos
from acf.config import get_settings


@pytest.mark.parametrize("domain", ["gmail.com", "example.org"])
async def test_signup_owner_and_return(client, app, monkeypatch, domain):
    settings = get_settings().model_copy(
        update={
            "auth_mode": "workos",
            "workos_client_id": "client_test",
            "workos_api_key": SecretStr(secrets.token_hex()),
        }
    )
    monkeypatch.setitem(app.dependency_overrides, get_settings, lambda: settings)
    subject = "user_" + uuid4().hex
    email = f"{uuid4().hex}@{domain}"
    result = dict(
        user=dict(id=subject, email=email, first_name="Test", email_verified=True),
        access_token=secrets.token_urlsafe(),
        refresh_token=secrets.token_urlsafe(),
    )
    monkeypatch.setattr(workos, "post", AsyncMock(return_value=result))
    monkeypatch.setattr(auth, "_decode_workos", lambda *_: {"sub": subject})
    path = "/api/v1/auth/workos/callback"
    ids = []
    for _ in range(2):
        response = await client.post(
            path, json=dict(code=secrets.token_urlsafe(), code_verifier=secrets.token_urlsafe())
        )
        assert response.status_code == 200
        headers = {"Authorization": "Bearer " + response.json()["access_token"]}
        me = (await client.get("/api/v1/me", headers=headers)).json()
        (membership,) = me["memberships"]
        assert membership["role_key"] == "org_owner"
        org = membership["organization"]
        assert org["name"] == ("Test's workspace" if domain == "gmail.com" else domain)
        assert response.json()["new_org"] == (None if ids else org["id"])
        ids.append((me["id"], org["id"]))
    assert ids[0] == ids[1]


async def test_trial_counts_only_completed_assisted_reviews(client, make_user, monkeypatch):
    from uuid import UUID

    from acf.api.deps import _bind
    from acf.db import sessionmaker
    from acf.domains.review.models import Review
    from tests.test_reviews_api import setup_project

    monkeypatch.setattr(get_settings(), "trial_ai_reviews", 1)
    monkeypatch.setattr(get_settings(), "platform_ai_fallback", True)
    user = await make_user()
    other = await make_user()
    await other.create_org()
    project = UUID(await setup_project(user))
    org = UUID(user.org)

    async def add(status, used):
        async with sessionmaker()() as session, session.begin():
            await _bind(session, org=org, user=None, principal="system:review")
            session.add(Review(organization_id=org, project_id=project, status=status, coverage={"ai": {"used": used}}))

    async def exhausted(actor):
        result = await client.get("/api/v1/review-capabilities", headers=actor.h())
        assert result.status_code == 200
        return result.json()["trial_exhausted"]

    await add("failed", True)
    await add("completed", False)
    assert not await exhausted(user)
    await add("completed", True)
    assert await exhausted(user)
    assert not await exhausted(other)
