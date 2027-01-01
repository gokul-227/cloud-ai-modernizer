"""F078: the WorkOS refresh token lives only in a Secure HttpOnly SameSite=Strict cookie, never in a body."""

from __future__ import annotations

import secrets
from typing import Any
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from pydantic import SecretStr

from acf import auth
from acf.api.routers import workos
from acf.config import get_settings

BASE = "/api/v1/auth/workos"


@pytest.fixture
def settings(app, monkeypatch):  # type: ignore[no-untyped-def]
    s = get_settings().model_copy(
        update={
            "auth_mode": "workos",
            "workos_client_id": "client_test",
            "workos_api_key": SecretStr(secrets.token_hex()),
            "public_base_url": "https://app.example.test",
            "cors_origins": ["https://app.example.test"],
        }
    )
    monkeypatch.setitem(app.dependency_overrides, get_settings, lambda: s)
    return s


OURS = {"Origin": "https://app.example.test"}


def _pair(subject: str | None = None) -> dict[str, Any]:
    subject = subject or "user_" + uuid4().hex
    return {
        "user": {"id": subject, "email": f"{uuid4().hex}@example.org", "first_name": "T", "email_verified": True},
        "access_token": secrets.token_urlsafe(),
        "refresh_token": "rt_" + secrets.token_urlsafe(24),
    }


def _cookie(response) -> str:  # type: ignore[no-untyped-def]
    return response.headers.get("set-cookie", "")


async def test_sign_in_puts_the_refresh_token_only_in_a_locked_cookie(client, settings, monkeypatch):  # type: ignore[no-untyped-def]
    pair = _pair()
    monkeypatch.setattr(workos, "post", AsyncMock(return_value=pair))
    r = await client.post(BASE + "/callback", json={"code": "c" * 20, "code_verifier": "v" * 43})
    assert r.status_code == 200
    assert r.json()["refresh_token"] is None and pair["refresh_token"] not in r.text
    cookie = _cookie(r)
    assert cookie.startswith(f"acf_refresh={pair['refresh_token']};")
    for part in ("HttpOnly", "Secure", "SameSite=strict", f"Path={BASE}", "Max-Age=2592000"):
        assert part in cookie, part
    assert r.headers["cache-control"] == "no-store"


async def test_http_base_url_drops_only_the_secure_flag(client, settings, app, monkeypatch):  # type: ignore[no-untyped-def]
    local = settings.model_copy(update={"public_base_url": "http://127.0.0.1:3100"})
    monkeypatch.setitem(app.dependency_overrides, get_settings, lambda: local)
    monkeypatch.setattr(workos, "post", AsyncMock(return_value=_pair()))
    r = await client.post(BASE + "/callback", json={"code": "c" * 20, "code_verifier": "v" * 43})
    assert "HttpOnly" in _cookie(r) and "Secure" not in _cookie(r)


async def test_renewal_reads_the_cookie_and_rotates_it(client, settings, monkeypatch):  # type: ignore[no-untyped-def]
    new = _pair()
    post = AsyncMock(return_value=new)
    monkeypatch.setattr(workos, "post", post)
    client.cookies.set("acf_refresh", "rt_old_" + "x" * 20, path=BASE)
    try:
        r = await client.post(BASE + "/refresh", json={}, headers=OURS)
    finally:
        client.cookies.clear()
    assert r.status_code == 200, r.text
    assert post.await_args.args[2] == {"grant_type": "refresh_token", "refresh_token": "rt_old_" + "x" * 20}
    assert r.json() == {"access_token": new["access_token"], "refresh_token": None, "new_org": None}
    assert _cookie(r).startswith(f"acf_refresh={new['refresh_token']};")


async def test_a_token_kept_by_an_older_release_moves_into_the_cookie(client, settings, monkeypatch):  # type: ignore[no-untyped-def]
    new = _pair()
    monkeypatch.setattr(workos, "post", AsyncMock(return_value=new))
    r = await client.post(BASE + "/refresh", json={"refresh_token": "rt_legacy_" + "y" * 20}, headers=OURS)
    assert r.status_code == 200 and r.json()["refresh_token"] is None
    assert _cookie(r).startswith(f"acf_refresh={new['refresh_token']};")


@pytest.mark.parametrize("origin", [None, "https://evil.example", "null"])
async def test_renewal_from_another_site_is_refused(client, settings, monkeypatch, origin):  # type: ignore[no-untyped-def]
    post = AsyncMock(return_value=_pair())
    monkeypatch.setattr(workos, "post", post)
    client.cookies.set("acf_refresh", "rt_" + "z" * 20, path=BASE)
    try:
        r = await client.post(BASE + "/refresh", json={}, headers={"Origin": origin} if origin else {})
    finally:
        client.cookies.clear()
    assert r.status_code == 403 and r.headers["content-type"].startswith("application/problem+json")
    post.assert_not_awaited()
    assert "acf_refresh" not in _cookie(r)


async def test_no_or_dead_refresh_token_ends_the_session_and_clears_the_cookie(client, settings, monkeypatch):  # type: ignore[no-untyped-def]
    r = await client.post(BASE + "/refresh", json={}, headers=OURS)
    assert r.status_code == 401 and 'acf_refresh=""' in _cookie(r) and "Max-Age=0" in _cookie(r)
    monkeypatch.setattr(workos, "post", AsyncMock(side_effect=workos.Unauthorized("Sign-in failed.")))
    r = await client.post(BASE + "/refresh", json={"refresh_token": "null"}, headers=OURS)
    assert r.status_code == 401 and "Max-Age=0" in _cookie(r)
    r = await client.post(BASE + "/refresh", json={"refresh_token": "rt_" + "d" * 20}, headers=OURS)
    assert r.status_code == 401 and "Max-Age=0" in _cookie(r)


async def test_sign_out_clears_the_cookie_even_with_an_expired_access_token(client, settings):  # type: ignore[no-untyped-def]
    r = await client.post(BASE + "/logout", headers=OURS)
    assert r.status_code == 401 and "Max-Age=0" in _cookie(r) and f"Path={BASE}" in _cookie(r)
    foreign = await client.post(BASE + "/logout", headers={"Origin": "https://evil.example"})
    assert foreign.status_code == 401 and "acf_refresh" not in _cookie(foreign)


async def test_sign_out_revokes_the_session_and_clears_the_cookie(client, settings, monkeypatch):  # type: ignore[no-untyped-def]
    pair = _pair()
    subject = pair["user"]["id"]
    post = AsyncMock(return_value=pair)
    monkeypatch.setattr(workos, "post", post)
    monkeypatch.setattr(auth, "_decode_workos", lambda *_: {"sub": subject, "sid": "session_01"})
    signed_in = await client.post(BASE + "/callback", json={"code": "c" * 20, "code_verifier": "v" * 43})
    token = signed_in.json()["access_token"]
    r = await client.post(BASE + "/logout", headers={**OURS, "Authorization": "Bearer " + token})
    assert r.status_code == 204, r.text
    assert post.await_args.args[1:] == ("sessions/revoke", {"session_id": "session_01"})
    assert "Max-Age=0" in _cookie(r)
