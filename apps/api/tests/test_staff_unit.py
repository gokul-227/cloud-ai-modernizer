from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from acf.api.deps import get_session
from acf.api.routers import staff
from acf.auth import Identity
from acf.config import Settings, get_settings
from acf.errors import install_error_handlers


def test_reason():
    with pytest.raises(ValidationError):
        staff.Status(reason="   ", value="suspend")
    with pytest.raises(ValidationError):
        staff.Assignment(reason="test", value="org_owner")


@pytest.mark.parametrize("kind", ["guest", "demo", "key", "disabled", "support", "admin", "owner"])
async def test_contract(kind, monkeypatch):
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(staff.router)
    session = AsyncMock()
    session.begin_nested = Mock(return_value=AsyncMock())
    session.execute.return_value = Mock()
    session.execute.return_value.all.return_value = []
    session.scalar.return_value = "ok"
    monkeypatch.setattr(staff.notifier, "notify", Mock())
    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_settings] = lambda: Settings.model_construct(
        auth_mode="demo" if kind == "demo" else "workos"
    )
    target = uuid4()
    privileged = kind in {"support", "admin", "owner"}
    if kind != "guest":
        monkeypatch.setattr(staff, "get_identity", AsyncMock(return_value=Identity("user", user_id=uuid4())))
    monkeypatch.setattr(staff.service, "role", AsyncMock(return_value=None if kind == "disabled" else kind))

    async def projection(session, view, *args, **kwargs):
        if view == "overview":
            return [dict.fromkeys(staff.Overview.model_fields, 0)]
        if view == "growth":
            return [{"generated_at": "2027-01-01T00:00:00Z"}]
        if view == "user":
            return [
                dict(
                    id=target,
                    email="a***@***",
                    suspended=False,
                    last_activity=None,
                    organizations=None,
                    error="private",
                )
            ]
        if view == "users":
            return [dict(id=target, email="a***@***", suspended=False, external_subject="private")]
        return []

    monkeypatch.setattr(staff.service, "read", projection)
    monkeypatch.setattr(staff.service, "change", AsyncMock(return_value="ok"))
    headers = {"Authorization": "Bearer acf_mcp"} if kind == "key" else {}
    paths = app.openapi()["paths"]
    assert len(paths) == 21  # Includes integrations, Slack policies/intake and Growth
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        malformed = await client.post(
            "/api/v1/staff/users/search", content="{", headers={"Content-Type": "application/json"}
        )
        assert malformed.status_code == 404
        for path, methods in paths.items():
            url = path.format(target=target, directory="users", event="digest.daily")
            body = {"q": "test"} if "search" in url else {"reason": "test"}
            if url.endswith("/intake"):
                body.update(kind="support", reference=str(target))
            if "operators" in url:
                body["value"] = "admin"
            if "flags" in url:
                body["value"] = "on"
            if "status" in url:
                body["value"] = "restore"
            if "put" in methods:
                body["enabled"] = "off"
            response = (
                await client.put(url, json=body, headers=headers)
                if "put" in methods
                else await client.post(url, json=body, headers=headers)
                if "post" in methods
                else await client.get(url, headers=headers)
            )
            expected = 200
            if "put" in methods or ("post" in methods and not url.endswith(("search", "reveal"))):
                expected = 403 if kind == "support" or ("operators" in url and kind != "owner") else 204
            assert response.status_code == (expected if privileged else 404), url
            assert "private" not in response.text
