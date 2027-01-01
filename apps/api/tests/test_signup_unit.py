import json
import secrets
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI
from pydantic import SecretStr

from acf.api.deps import get_session
from acf.api.routers import workos
from acf.config import Settings, get_settings
from acf.domains.review.provider_settings import scoped_settings
from acf.errors import install_error_handlers
from acf.ratelimit import RateLimiter


def config():
    return Settings(
        _env_file=None,
        database_url="unused",
        migration_database_url="unused",
        auth_mode="workos",
        workos_api_key=SecretStr(secrets.token_hex()),
        workos_client_id="client_test",
        workos_providers="google, microsoft,github",
    )


@pytest.mark.parametrize(("used", "allowed"), [(2, True), (3, False), (4, False)])
async def test_trial(used, allowed):
    session = AsyncMock()
    session.scalars.return_value = []
    session.scalar.return_value = used
    settings = config()
    scoped = await scoped_settings(session, uuid4(), settings)
    assert scoped.platform_ai_fallback is allowed
    assert settings.platform_ai_fallback


async def test_exchanges(monkeypatch):
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(workos.router)
    app.dependency_overrides[get_settings] = config
    session = AsyncMock()
    app.dependency_overrides[get_session] = lambda: session
    app.state.limiter = RateLimiter("redis://localhost", 100)
    pipe = MagicMock()
    pipe.__aenter__.return_value = pipe
    execute = AsyncMock(side_effect=[(1, True), (1, True), (2, True), (2, True), (11, True)])
    pipe.incr.return_value.expire.return_value.execute = execute
    monkeypatch.setattr(app.state.limiter._redis, "pipeline", lambda **kw: pipe)
    org = uuid4()
    uid = uuid4()
    session.scalar.return_value = uid
    monkeypatch.setattr(workos, "workos_user", AsyncMock(side_effect=[None, MagicMock(email="test@example.org")]))
    create = AsyncMock()
    create.return_value.id = org
    monkeypatch.setattr(workos, "create_owned_org", create)
    monkeypatch.setattr(workos, "record", AsyncMock())
    monkeypatch.setattr(workos.analytics, "emit", AsyncMock())
    email = "test@example.org"

    def handler(request):
        data = json.loads(request.content)
        if request.url.path.endswith("/magic_auth"):
            assert data == {"email": email}
            return httpx.Response(201)
        assert data["client_id"] == "client_test"
        return httpx.Response(
            200,
            json=dict(
                user=dict(id="user_test", email=email, email_verified=True),
                access_token=secrets.token_urlsafe(),
                refresh_token=secrets.token_urlsafe(),
            ),
        )

    client = httpx.AsyncClient
    monkeypatch.setattr(workos.httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(handler)))
    async with client(transport=httpx.ASGITransport(app=app), base_url="https://example.org/api/v1/auth/workos/") as c:
        for expected in [204, 429, 429]:
            assert (await c.post("magic-auth/send", json={"email": email})).status_code == expected
        params = dict(
            provider="google",
            redirect_uri="https://example.org/login/",
            state=secrets.token_hex(),
            code_challenge=secrets.token_urlsafe(32),
        )
        assert (await c.post("authorize", json=params)).status_code == 400
        params["redirect_uri"] = (await c.get("config")).json()["redirect_uri"]
        assert "GoogleOAuth" in (await c.post("authorize", json=params)).json()["url"]
        first = await c.post("magic-auth/verify", json=dict(email=email, code=str(secrets.randbelow(900000) + 100000)))
        assert first.json()["new_org"] == str(org)
        second = await c.post(
            "callback", json=dict(code=secrets.token_urlsafe(), code_verifier=secrets.token_urlsafe())
        )
        assert second.json()["new_org"] is None
        create.assert_awaited_once()
        assert create.await_args.args[1].user_id == uid
        assert create.await_args.args[2].name == "example.org"
        # F078: the refresh token is only in the HttpOnly cookie, used from our own origin.
        assert second.json()["refresh_token"] is None and c.cookies.get("acf_refresh")
        origin = {"Origin": "http://localhost:3000"}
        assert (await c.post("refresh", json={}, headers=origin)).status_code == 200
        assert (await c.post("refresh", json={})).status_code == 403


async def test_disabled_provider_is_hidden_and_refused():
    from acf.api.routers import workos

    settings = config().model_copy(update={"workos_providers": "github"})
    assert (await workos.config(settings))["providers"] == ["github"]
    body = workos.Authorization(
        provider="google",
        redirect_uri=(await workos.config(settings))["redirect_uri"],
        state="s" * 32,
        code_challenge="a" * 43,
    )
    with pytest.raises(workos.ProblemError):
        await workos.authorize(body, settings)


async def test_sign_in_may_return_to_the_staff_address_and_nowhere_else():
    from acf.api.routers import workos

    settings = config().model_copy(update={"workos_providers": "google", "admin_base_url": "https://admin.example.com"})
    fields = dict(provider="google", state="s" * 32, code_challenge="a" * 43)
    ok = workos.Authorization(redirect_uri="https://admin.example.com/login/", **fields)
    assert "admin.example.com" in (await workos.authorize(ok, settings))["url"]
    for bad in ("https://admin.example.com.evil.test/login/", "https://admin.example.com/staff/"):
        with pytest.raises(workos.ProblemError):
            await workos.authorize(workos.Authorization(redirect_uri=bad, **fields), settings)
