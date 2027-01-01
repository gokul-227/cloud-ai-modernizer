"""F064: no API response may ever be stored by a shared cache (Cloudflare caches public pages only)."""

from __future__ import annotations

import pytest
from fastapi import Response
from httpx import AsyncClient

from acf.main import _private_cache_control, create_app


def _shared_cacheable(value: str) -> bool:
    v = value.lower()
    return "no-store" not in v or any(d in v for d in ("public", "s-maxage", "immutable"))


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        (None, "no-store"),
        ("", "no-store"),
        ("no-store", "no-store"),
        ("private, no-store", "private, no-store"),
        ("public, max-age=3600", "private, no-store"),
        ("max-age=3600", "private, no-store"),
        ("no-cache", "private, no-store"),
        ("private, max-age=60, s-maxage=600", "private, no-store"),
        ("no-store, public", "private, no-store"),
        ("public, max-age=31536000, immutable", "private, no-store"),
    ],
)
def test_route_values_can_only_make_caching_stricter(given: str | None, expected: str) -> None:
    assert _private_cache_control(given) == expected


async def test_a_route_asking_for_a_public_cache_is_overridden() -> None:
    from httpx import ASGITransport

    app = create_app()

    @app.get("/api/v1/_probe-public")
    async def probe(response: Response) -> dict[str, bool]:
        response.headers["Cache-Control"] = "public, s-maxage=600, stale-while-revalidate=60"
        return {"ok": True}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        r = await c.get("/api/v1/_probe-public")
    assert r.headers["cache-control"] == "private, no-store"


@pytest.mark.parametrize(
    "path",
    ["/health/live", "/api/v1/openapi.json", "/api/v1/auth/config", "/api/v1/projects", "/api/v1/me", "/missing"],
)
async def test_signed_out_api_answers_are_never_public(client: AsyncClient, path: str) -> None:
    r = await client.get(path)
    assert not _shared_cacheable(r.headers["cache-control"]), (path, r.headers["cache-control"])


async def test_signed_in_api_answers_are_never_public(client: AsyncClient, make_user) -> None:  # type: ignore[no-untyped-def]
    user = await make_user("cache")
    org = await user.create_org()
    for path in ("/api/v1/me", "/api/v1/projects", "/api/v1/organizations/current"):
        r = await client.get(path, headers=user.h(org))
        assert r.status_code < 500, path
        assert not _shared_cacheable(r.headers["cache-control"]), (path, r.headers["cache-control"])
