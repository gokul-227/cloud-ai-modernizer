"""Route-wide authorization guard: every API route refuses anonymous callers and organization outsiders.

The tests walk the live route table, so a new endpoint is covered the day it is added. A route that is
meant to be reachable without a session must be listed in PUBLIC, with the reason, after review.
"""

from __future__ import annotations

import os
import re
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest

DISCOVER = bool(os.environ.get("ACF_ROUTE_AUTHZ_DISCOVER_OUT"))


def _routes(app) -> Iterator[tuple[str, str]]:  # type: ignore[no-untyped-def]
    """Every documented API operation (the OpenAPI schema is FastAPI's public route listing)."""
    for path, ops in sorted(app.openapi()["paths"].items()):
        if path.startswith("/api/"):
            for method in sorted(ops):
                if method in {"get", "post", "put", "patch", "delete"}:
                    yield method.upper(), path


def _url(path: str) -> str:
    return re.sub(r"\{[^}]+\}", lambda _: str(uuid.uuid4()), path)


async def _send(client, method: str, path: str, headers: dict[str, str] | None = None):  # type: ignore[no-untyped-def]
    kwargs: dict[str, object] = {"headers": headers or {}}
    if method in {"POST", "PUT", "PATCH"}:
        kwargs["json"] = {}
    return await client.request(method, _url(path), **kwargs)


async def test_discover(app, client, make_user):  # type: ignore[no-untyped-def]
    if not DISCOVER:
        pytest.skip("set ACF_ROUTE_AUTHZ_DISCOVER_OUT=<file> to write the route table")
    a, b = await make_user("a"), await make_user("b")
    await a.create_org()
    await b.create_org()
    lines = []
    for method, path in _routes(app):
        anon = (await _send(client, method, path)).status_code
        outsider = (await _send(client, method, path, b.h(org=a.org))).status_code
        lines.append(f"anon={anon} outsider={outsider} {method} {path}")
    Path(os.environ["ACF_ROUTE_AUTHZ_DISCOVER_OUT"]).write_text("\n".join(lines) + "\n")  # noqa: ASYNC240


# Reachable without a session, each reviewed in the 2026-12 audit.
PUBLIC = {
    ("GET", "/api/v1/auth/config"),  # which sign-in methods are on; no account data
    ("POST", "/api/v1/auth/demo-token"),  # sign-in endpoints validate their own input and are rate limited
    ("POST", "/api/v1/auth/dev-token"),
    ("POST", "/api/v1/auth/workos/authorize"),
    ("POST", "/api/v1/auth/workos/callback"),
    ("GET", "/api/v1/auth/workos/config"),
    ("POST", "/api/v1/auth/workos/magic-auth/send"),
    ("POST", "/api/v1/auth/workos/magic-auth/verify"),
    ("POST", "/api/v1/auth/workos/refresh"),
    ("GET", "/api/v1/integrations/aws/template.yaml"),  # generic CloudFormation template, no tenant data
    ("GET", "/api/v1/shared/{token}"),  # the unguessable, expiring, revocable token is the grant
    ("POST", "/api/v1/analytics/visit"),  # anonymous page-view counts: closed names and values, nothing returned
}
# The caller's own account: answering a signed-in user is correct whatever X-Organization-Id says.
SELF = {
    ("POST", "/api/v1/analytics/events"),
    ("GET", "/api/v1/me"),
    ("GET", "/api/v1/me/export"),
    ("GET", "/api/v1/me/preferences"),
}


async def test_every_route_refuses_anonymous_callers(app, client):  # type: ignore[no-untyped-def]
    routes = list(_routes(app))
    assert len(routes) > 100, "the route listing is empty: the guard would pass without checking anything"
    assert not PUBLIC - set(routes), f"PUBLIC lists routes that no longer exist: {PUBLIC - set(routes)}"
    leaks = []
    for method, path in routes:
        if (method, path) in PUBLIC:
            continue
        status = (await _send(client, method, path)).status_code
        hidden = path.startswith("/api/v1/staff/")  # the staff console answers 404 to anyone who is not staff
        if status != (404 if hidden else 401):
            leaks.append(f"{method} {path} -> {status}")
    assert not leaks, "routes reachable without a session:\n" + "\n".join(leaks)


async def test_every_route_refuses_organization_outsiders(app, client, make_user):  # type: ignore[no-untyped-def]
    a, b = await make_user("a"), await make_user("b")
    await a.create_org()
    await b.create_org()
    leaks = []
    for method, path in _routes(app):
        if (method, path) in PUBLIC | SELF:
            continue
        status = (await _send(client, method, path, b.h(org=a.org))).status_code
        if 200 <= status < 300:
            leaks.append(f"{method} {path} -> {status}")
    assert not leaks, "routes that answered a member of another organization:\n" + "\n".join(leaks)


async def test_mcp_endpoint_requires_a_key(client):  # type: ignore[no-untyped-def]
    # Not in the OpenAPI listing, so it is checked by name.
    r = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r.status_code == 401
