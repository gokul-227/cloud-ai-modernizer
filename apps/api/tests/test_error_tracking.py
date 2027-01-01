"""ASM-F-003: error events go to GlitchTip only when a DSN is set, and carry no secrets, bodies or code."""

from __future__ import annotations

from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from acf.config import Settings
from acf.errortracking import MAX_MESSAGE, init_error_tracking, scrub
from acf.logging import org_id_var, request_id_var


def _settings(**kw: Any) -> Settings:
    return Settings(database_url="postgresql+asyncpg://x/y", migration_database_url="postgresql+asyncpg://x/y", **kw)


def test_disabled_without_dsn() -> None:
    assert init_error_tracking(_settings()) is False
    assert init_error_tracking(_settings(sentry_dsn="")) is False  # compose passes '' when unset


def test_scrub_removes_secrets_bodies_and_locals() -> None:
    token = "acf_ABCDEFGH" + "x" * 30
    event: dict[str, Any] = {
        "request": {
            "method": "POST",
            "url": "https://example.test/api/v1/reviews?token=abc",
            "headers": {"Authorization": f"Bearer {token}", "Cookie": "s=1", "User-Agent": "ua", "X-Api-Key": "k"},
            "cookies": {"s": "1"},
            "data": {"code": "print('customer code')"},
            "query_string": "token=abc",
            "env": {"REMOTE_ADDR": "203.0.113.9"},
        },
        "user": {"email": "someone@example.test", "ip_address": "203.0.113.9"},
        "extra": {"prompt": "secret prompt"},
        "server_name": "vm-host",
        "contexts": {"runtime": {"name": "CPython"}, "request_body": {"x": 1}},
        "exception": {
            "values": [
                {
                    "type": "ValueError",
                    "value": f"failed with password=hunter2 and {token} " + "y" * 1000,
                    "stacktrace": {
                        "frames": [
                            {"module": "acf.x", "vars": {"source": "customer code"}, "context_line": "x"},
                            {"module": "lib", "vars": {"a": 1}, "context_line": "secret", "pre_context": ["p"]},
                        ]
                    },
                }
            ]
        },
        "breadcrumbs": {"values": [{"message": f"token={token}", "data": {"url": "https://x/?key=1"}}]},
    }
    rid = request_id_var.set("req-123")
    oid = org_id_var.set("org-1")
    try:
        out = scrub(event)
    finally:
        request_id_var.reset(rid)
        org_id_var.reset(oid)
    assert out is not None
    text = repr(out)
    for leaked in ("hunter2", "customer code", "secret prompt", "someone@example", "203.0.113.9", "vm-host", "s=1"):
        assert leaked not in text, leaked
    assert token not in text
    frames = out["exception"]["values"][0]["stacktrace"]["frames"]
    assert all("vars" not in f for f in frames)
    assert all("context_line" not in f for f in frames)
    assert len(out["exception"]["values"][0]["value"]) <= MAX_MESSAGE + 1
    assert "breadcrumbs" not in out
    assert out["tags"] == {"request_id": "req-123", "org_id": "org-1"}


@pytest.fixture
def captured() -> Any:
    import sentry_sdk
    from sentry_sdk.transport import Transport

    events: list[dict[str, Any]] = []

    class Recorder(Transport):
        def capture_envelope(self, envelope: Any) -> None:
            for item in envelope.items:
                if item.type == "event":
                    events.append(item.payload.json)

    started = init_error_tracking(
        _settings(sentry_dsn="https://public@glitchtip.example.test/1", environment="test"), transport=Recorder
    )
    assert started
    yield events
    sentry_sdk.get_client().close()
    sentry_sdk.init()  # back to a disabled client for the rest of the suite


async def test_unhandled_route_error_is_captured_without_secrets(captured: list[dict[str, Any]]) -> None:
    import sentry_sdk

    from acf.main import create_app

    app = create_app()

    async def boom() -> None:
        raise RuntimeError("boom password=hunter2")

    app.add_api_route("/api/v1/_boom", boom, methods=["POST"])
    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://t") as c:
        r = await c.post(
            "/api/v1/_boom",
            json={"code": "customer code"},
            headers={"Authorization": "Bearer " + "z" * 40, "X-Request-ID": "rid-boom"},
        )
    assert r.status_code == 500
    sentry_sdk.flush()
    assert captured, "no event captured"
    text = repr(captured)
    assert "hunter2" not in text and "customer code" not in text and "z" * 40 not in text
    assert any(e.get("tags", {}).get("request_id") == "rid-boom" for e in captured)


def test_free_text_discarded() -> None:
    raw = "private@example.test def customer(): return opaque_token"
    assert raw not in repr(
        scrub(
            {
                "message": raw,
                "tags": {"x": raw},
                "transaction": raw,
                "exception": {"values": [{"value": raw}]},
                "logentry": {"message": raw},
            }
        )
    )


async def test_browser_relay(captured: list[dict[str, Any]], monkeypatch: pytest.MonkeyPatch) -> None:
    import sentry_sdk
    from pydantic import SecretStr

    from acf.main import create_app, get_settings

    app = create_app()
    monkeypatch.setattr(get_settings(), "sentry_dsn", SecretStr("enabled"))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as client:
        response = await client.post("/api/v1/browser-error?rejection=true", content="private@example.test")
    assert response.status_code == 204
    sentry_sdk.flush()
    assert any(e.get("message") == "Unhandled browser rejection" for e in captured)
    assert "private@example.test" not in repr(captured)
