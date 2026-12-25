import asyncio
import secrets
from ipaddress import ip_address

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from acf.config import Settings
from acf.domains.integrations.secrets_box import seal
from acf.domains.review import gateway
from acf.domains.review.ai_url import target
from acf.domains.review.provider_settings import AIProvider, scoped_settings


async def test_order_and_isolation():
    settings = Settings(
        _env_file=None,
        database_url="unused",
        migration_database_url="unused",
        encryption_key=SecretStr(Fernet.generate_key().decode()),
        ollama_url="https://example.org",
    )
    key = secrets.token_urlsafe()

    class Session:
        async def scalar(self, statement, params=None):
            return 0

        async def scalars(self, statement):
            return [
                AIProvider(kind=k, base_url="https://example.org", sealed_key=seal(settings, {"api_key": key}), model=k)
                for k in ("custom", "groq")
            ]

    scoped = await scoped_settings(Session(), None, settings)
    # ASM-F-005: the org's own providers only, in order; the platform's ollama is never appended.
    assert [p.name for p in gateway.providers(scoped)] == ["custom", "groq"]
    assert not scoped.platform_ai_fallback
    assert [p.name for p in gateway.providers(settings)] == ["ollama"]
    scoped.platform_ai_fallback = False
    first, second = gateway.providers(scoped)
    assert first.api_key == key and key not in repr(first) and key not in scoped.model_dump_json()
    assert gateway.bucket(second) is not None
    settings.platform_ai_fallback = False
    assert not gateway.providers(settings)


async def test_private_and_mixed_dns(monkeypatch):
    addresses = [str(ip_address(1))]

    async def resolve(*args, **kwargs):
        return [(None, None, None, None, (ip, 443)) for ip in addresses]

    monkeypatch.setattr(asyncio.get_running_loop(), "getaddrinfo", resolve)
    for base in ("http://example.org", "https://example.org", "https://user@example.org"):
        with pytest.raises(ValueError):
            await target(base, False)
    assert (await target("http://example.org", True))[0].host == addresses[0]
    addresses.insert(0, str(ip_address(2**27 + 1)))
    with pytest.raises(ValueError):
        await target("https://example.org", False)
    addresses.pop()
    url, authority, sni = await target("https://example.org/v1", False)
    assert url.host == addresses[0] and authority == sni == "example.org"


@pytest.mark.parametrize(
    ("status", "result"),
    [(200, "ok"), (401, "auth failed"), (404, "model not found"), (429, "rate limited"), (503, "unreachable")],
)
async def test_probe(monkeypatch, status, result):
    calls = []

    async def send(client, provider, body):
        calls.append(body)
        return httpx.Response(status, json={"choices": [{"message": {"content": "OK"}}]})

    monkeypatch.setattr(gateway, "send", send)
    assert await gateway.probe(gateway.Provider("custom", "https://example.org", "", "example")) == result
    assert len(calls) == 1


async def test_http_permissions_encryption_and_ssrf(monkeypatch):
    import uuid
    from unittest.mock import AsyncMock, MagicMock

    from fastapi import FastAPI
    from sqlalchemy.ext.asyncio import AsyncSession

    from acf.api.deps import OrgContext, get_org_context
    from acf.api.routers import ai_providers
    from acf.auth import Identity
    from acf.config import get_settings
    from acf.errors import install_error_handlers
    from acf.rbac import ALL

    app = FastAPI()
    install_error_handlers(app)
    app.include_router(ai_providers.router)
    session = MagicMock(spec=AsyncSession)
    session.scalars.return_value = []
    ctx = OrgContext(session, Identity("user", uuid.uuid4()), uuid.uuid4(), "developer", ALL, None)
    settings = Settings(
        _env_file=None,
        database_url="unused",
        migration_database_url="unused",
        encryption_key=SecretStr(Fernet.generate_key().decode()),
    )
    app.dependency_overrides[get_org_context] = lambda: ctx
    app.dependency_overrides[get_settings] = lambda: settings
    record = AsyncMock()
    monkeypatch.setattr(ai_providers, "record", record)
    key = secrets.token_urlsafe()
    data = {"kind": "custom", "base_url": "http://example.org", "api_key": key, "model": "example"}
    path = "/api/v1/ai-providers"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://test") as client:
        assert (await client.post(path, json=data)).status_code == 403
        ctx.role_key = "org_admin"
        assert (await client.post(path, json=data)).status_code == 422
        data["base_url"] = "https://example.org"
        monkeypatch.setattr(ai_providers, "target", AsyncMock())
        response = await client.post(path, json=data)
        assert response.status_code == 201
        assert response.json()["last_four"] == key[-4:] and key not in response.text
        row = session.add.call_args.args[0]
        assert key not in row.sealed_key and row.provider(settings).api_key == key
        assert key not in str(record.call_args)


@pytest.mark.parametrize("fallback", [True, False])
async def test_requests_pinned_and_fallback(monkeypatch, fallback):
    key = secrets.token_urlsafe()
    settings = Settings(
        _env_file=None,
        database_url="unused",
        migration_database_url="unused",
        platform_ai_fallback=fallback,
        ollama_url="https://platform.example",
    )
    settings._org_providers = (gateway.Provider("custom", "https://customer.example/v1", key, "example", "entry"),)
    calls = []
    real = httpx.AsyncClient
    address = str(ip_address(2**27 + 1))

    async def resolve(*args, **kwargs):
        return [(None, None, None, None, (address, 443))]

    monkeypatch.setattr(asyncio.get_running_loop(), "getaddrinfo", resolve)

    def handler(request):
        calls.append(request.headers["host"])
        if len(calls) == 1:
            assert request.url.host == address
            assert request.extensions["sni_hostname"] == "customer.example"
            assert request.headers["authorization"] == "Bearer " + key
            return httpx.Response(401, text=key)
        assert key not in request.headers["authorization"]
        return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})

    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: real(**kwargs, transport=httpx.MockTransport(handler)))
    # ASM-F-005: whatever the platform switch says, an org's own failing provider never falls back to
    # the platform's providers, so the customer's code is not sent anywhere else.
    with pytest.raises(gateway.NoModelAvailable) as error:
        await gateway.complete_json(settings, "system", "user")
    assert key not in str(error.value)
    assert calls == ["customer.example"]
