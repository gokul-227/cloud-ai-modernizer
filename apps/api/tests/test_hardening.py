"""Security hardening: secret validation, rate-limit buckets and redirect checks in the repository fetcher."""

from __future__ import annotations

import secrets

import httpx
import pytest
from pydantic import SecretStr, ValidationError
from starlette.requests import Request

from acf.config import Settings
from acf.domains.review import fetch
from acf.ratelimit import RateLimiter

DB = {
    "database_url": "postgresql+asyncpg://u:p@127.0.0.1:1/x",
    "migration_database_url": "postgresql+asyncpg://u:p@127.0.0.1:1/x",
}


def _demo(**kw: object) -> Settings:
    base: dict[str, object] = {
        **DB,
        "environment": "staging",
        "auth_mode": "demo",
        "demo_passcode": SecretStr(secrets.token_urlsafe(16)),
        "dev_token_secret": SecretStr(secrets.token_urlsafe(32)),
        "state_secret": SecretStr(secrets.token_urlsafe(32)),
    }
    base.update(kw)
    return Settings(**base)  # type: ignore[arg-type]


@pytest.mark.parametrize("value", ["", "short", "dev-only-state-secret-change-me-32-bytes"])
def test_state_secret_must_be_strong_outside_dev(value: str) -> None:
    with pytest.raises(ValidationError, match="ACF_STATE_SECRET"):
        _demo(state_secret=SecretStr(value))


def test_state_secret_default_still_fine_for_local_development() -> None:
    assert Settings(**DB, environment="test").state_secret.get_secret_value()  # type: ignore[arg-type]


def test_empty_secrets_from_compose_mean_unset() -> None:
    s = _demo(encryption_key="", slack_signing_secret="  ", github_webhook_secret="", workos_api_key="")
    assert s.encryption_key is None and s.slack_signing_secret is None
    assert s.github_webhook_secret is None and s.workos_api_key is None


def test_empty_demo_passcode_is_refused() -> None:
    with pytest.raises(ValidationError, match="ACF_DEMO_PASSCODE"):
        _demo(demo_passcode="")


def test_dev_auth_only_on_loopback() -> None:
    with pytest.raises(ValidationError, match="loopback"):
        Settings(**DB, environment="development", auth_mode="dev", public_base_url="https://example.com")  # type: ignore[arg-type]
    Settings(**DB, environment="development", auth_mode="dev", public_base_url="http://127.0.0.1:3000")  # type: ignore[arg-type]


def _request(path: str, method: str = "POST", auth: str | None = None, ip: str = "203.0.113.7") -> Request:
    headers = [(b"authorization", auth.encode())] if auth else []
    return Request({"type": "http", "method": method, "path": path, "headers": headers, "client": (ip, 1234)})


def test_random_authorization_headers_share_the_ip_bucket() -> None:
    limiter = RateLimiter("redis://127.0.0.1:1/0", 600, auth_per_minute=20)
    a = limiter._keys(_request("/api/v1/projects", "GET", auth="Bearer " + secrets.token_hex(8)))
    b = limiter._keys(_request("/api/v1/projects", "GET", auth="Bearer " + secrets.token_hex(8)))
    assert a[0] == b[0] and a[0][0].startswith("acf:rl:ip:")
    assert a[1] != b[1]  # per-token buckets apply as well


def test_sign_in_posts_get_a_strict_per_ip_budget() -> None:
    limiter = RateLimiter("redis://127.0.0.1:1/0", 600, auth_per_minute=20)
    keys = limiter._keys(_request("/api/v1/auth/demo-token"))
    assert ("auth" in keys[-1][0], keys[-1][1]) == (True, 20)
    assert all(":auth:" not in k for k, _ in limiter._keys(_request("/api/v1/auth/workos/config", "GET")))


async def test_fetch_refuses_a_redirect_hop_to_another_host() -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url.host))
        return httpx.Response(302, headers={"location": "http://169.254.169.254/latest/meta-data/"})

    fetch.transport = httpx.MockTransport(handler)
    try:
        ref = fetch.parse_url("https://github.com/acme/app")
        assert ref is not None
        with pytest.raises(fetch.FetchError):
            await fetch.download_archive(ref, 1_000_000, deadline=5)
    finally:
        fetch.transport = None
    assert seen == ["codeload.github.com"]  # the metadata address was never requested
