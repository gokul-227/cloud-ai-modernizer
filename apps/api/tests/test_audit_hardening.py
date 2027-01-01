"""Regression tests for the audit-2026 hardening pass (API key lifecycle, MCP, uploads, reports)."""

from __future__ import annotations

import pytest

from tests.test_github import github_app  # noqa: F401  (fixture)
from tests.test_integrations_mcp import api_key, rpc
from tests.test_reviews_api import setup_project


async def join(client, owner, member, role: str) -> None:
    inv = await client.post("/api/v1/invitations", json={"email": member.email, "role_key": role}, headers=owner.h())
    assert inv.status_code == 201, inv.text
    r = await client.post("/api/v1/invitations/accept", json={"token": inv.json()["accept_token"]}, headers=member.h())
    assert r.status_code == 200, r.text
    member.org = owner.org


async def test_api_key_stops_when_its_creator_is_removed(client, make_user):
    owner, admin = await make_user("kown"), await make_user("kadm")
    await setup_project(owner)
    await join(client, owner, admin, "org_admin")
    key = await api_key(client, admin, "org_admin")
    kh = {"Authorization": f"Bearer {key}"}
    assert (await client.get("/api/v1/projects", headers=kh)).status_code == 200
    assert (await client.delete(f"/api/v1/members/{(await _me(client, admin))}", headers=owner.h())).status_code == 204
    assert (await client.get("/api/v1/projects", headers=kh)).status_code == 401
    r = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers=kh)
    assert r.status_code == 401


async def test_api_key_never_exceeds_its_creators_current_role(client, make_user):
    owner, admin = await make_user("kown2"), await make_user("kadm2")
    pid = await setup_project(owner)
    await join(client, owner, admin, "org_admin")
    await client.post(
        f"/api/v1/projects/{pid}/sources/requirements",
        json={"name": "PRD", "content": "A fast booking app for clinics, etc."},
        headers=owner.h(),
    )
    key = await api_key(client, admin, "developer")
    started = await rpc(client, key, "tools/call", {"name": "start_review", "arguments": {"project_id": pid}})
    assert "isError" not in started["result"], started
    uid = await _me(client, admin)
    r = await client.patch(f"/api/v1/members/{uid}", json={"role_key": "read_only"}, headers=owner.h())
    assert r.status_code == 200, r.text
    again = await rpc(client, key, "tools/call", {"name": "start_review", "arguments": {"project_id": pid}})
    assert again["result"]["isError"] is True and "Forbidden" in again["result"]["content"][0]["text"]
    # reads still work: read_only ∩ developer
    listed = await rpc(client, key, "tools/call", {"name": "list_projects", "arguments": {}})
    assert listed["result"]["structuredContent"]["items"][0]["id"] == pid


async def test_api_key_records_last_use(client, make_user):
    u = await make_user("klast")
    await setup_project(u)
    await api_key(client, u, "read_only")
    keys = (await client.get("/api/v1/api-keys", headers=u.h())).json()
    assert keys[0]["last_used_at"] is None
    key = await api_key(client, u, "read_only")
    await client.get("/api/v1/projects", headers={"Authorization": f"Bearer {key}"})
    keys = (await client.get("/api/v1/api-keys", headers=u.h())).json()
    assert keys[0]["last_used_at"] is not None


async def _me(client, u) -> str:
    members = (await client.get("/api/v1/members", headers=u.h())).json()
    return next(m["user_id"] for m in members if m["email"] == u.email)


def test_report_csp_pins_the_diagram_library():
    import json
    from pathlib import Path

    from acf.domains.review import report

    policy = report.csp(True)
    assert "https://cdn.jsdelivr.net " not in policy + " "
    assert f"https://cdn.jsdelivr.net/npm/mermaid@{report.MERMAID_VERSION}/dist/" in policy
    assert report.MERMAID_SRC.startswith(report.MERMAID_BASE)
    lock = json.loads((Path(__file__).resolve().parents[2] / "web" / "package-lock.json").read_text())
    assert lock["packages"]["node_modules/mermaid"]["version"] == report.MERMAID_VERSION


def _bomb(levels: int = 9, width: int = 10) -> str:
    lines = [
        "AWSTemplateFormatVersion: '2010-09-09'",
        "Resources:",
        "  Fn:",
        "    Type: AWS::Lambda::Function",
        "    Properties:",
        "      a0: &a0 [x, x, x, x, x, x, x, x, x, x]",
    ]
    lines += [f"      a{i}: &a{i} [" + ", ".join([f"*a{i - 1}"] * width) + "]" for i in range(1, levels)]
    return "\n".join(lines) + "\n"


def _snap(files: dict[str, str]):
    from acf.domains.review.analyzers.base import FileEntry, Snapshot

    return Snapshot(files={p: FileEntry(p, len(t), t) for p, t in files.items()})


def test_yaml_alias_expansion_is_refused_quickly():
    import time

    from acf.domains.review.analyzers import arch_helm, arch_iac, architecture

    started = time.monotonic()
    assert arch_iac.parse(_snap({"template.yaml": _bomb()})) == []
    k8s = _bomb().replace("AWSTemplateFormatVersion: '2010-09-09'", "apiVersion: v1\nkind: ConfigMap")
    architecture.extract(_snap({"k8s/cm.yaml": k8s}))
    assert arch_helm._load(_bomb()) is None
    cyclic = "Resources: &r\n  Fn:\n    Type: AWS::Lambda::Function\n    Properties: {Self: *r}\n"
    assert arch_iac.parse(_snap({"template.yaml": cyclic})) == []
    deep = "Resources: {Fn: {Type: AWS::Lambda::Function, P: " + "[" * 5000 + "]" * 5000 + "}}\n"
    assert arch_iac.parse(_snap({"template.yaml": deep})) == []
    assert (
        arch_iac.parse(_snap({"template.json": '{"Resources": {"AWS::": ' + "[" * 100000 + "]" * 100000 + "}}"})) == []
    )
    assert time.monotonic() - started < 10


def test_yaml_ordinary_anchors_still_parse():
    from acf.domains.review.analyzers import arch_iac, yamlsafe

    text = (
        "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n    Properties: &p {VisibilityTimeout: 30}\n"
        "  Q2:\n    Type: AWS::SQS::Queue\n    Properties: *p\n"
    )
    assert {r.name for r in arch_iac.parse(_snap({"template.yaml": text}))} >= {"Q", "Q2"}
    assert list(yamlsafe.load_all("")) == []
    assert list(yamlsafe.load_all("---\n---\na: 1")) == [None, {"a": 1}]
    assert list(yamlsafe.load_all("a: 1\n---\nb: &x [1]\nc: *x\n")) == [{"a": 1}, {"b": [1], "c": [1]}]


async def test_repository_answers_on_shared_ai_keys_are_capped_per_day(client, make_user, monkeypatch):
    import io
    import zipfile

    from acf.api.routers import repository
    from acf.domains.review import explore

    calls = []

    async def complete(settings, system, user, max_tokens, question):
        calls.append(1)
        return {"claims": [{"id": 0, "text": "It serves the API."}]}, "platform:test"

    monkeypatch.setattr(explore.gateway, "providers", lambda settings: [True])
    monkeypatch.setattr(explore.gateway, "complete_json", complete)
    from acf.domains.billing import entitlements

    real_limit = entitlements.limit

    async def small(session, org, key):
        return 2 if key == "platform_explore_per_day" else await real_limit(session, org, key)

    monkeypatch.setattr(entitlements, "limit", small)
    u = await make_user("explore")
    pid = await setup_project(u)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("app.py", "def main():\n    return 1\n")
    up = await client.post(
        f"/api/v1/projects/{pid}/sources/archive", files={"file": ("a.zip", buf.getvalue())}, headers=u.h()
    )
    assert up.status_code == 201, up.text
    statuses = []
    for _ in range(3):
        r = await client.post(f"/api/v1/projects/{pid}/repository/ask", json={"question": "main"}, headers=u.h())
        assert r.status_code == 200, r.text
        statuses.append(r.json()["status"])
    assert statuses[:2] == ["AI summary", "AI summary"]
    assert statuses[2] == repository.PLATFORM_LIMIT_STATUS
    assert len(calls) == 2


async def test_reviews_across_organizations_share_a_process_wide_limit(monkeypatch):
    import asyncio
    import uuid

    from acf.domains.review import engine

    running, peak = 0, 0

    async def fake_run(settings, org_id, review_id):
        nonlocal running, peak
        running += 1
        peak = max(peak, running)
        await asyncio.sleep(0.05)
        running -= 1
        return False

    monkeypatch.setattr(engine, "_run", fake_run)
    monkeypatch.setattr(engine, "_review_slots", asyncio.Semaphore(2))
    await asyncio.gather(*(engine.run_review(uuid.uuid4(), uuid.uuid4()) for _ in range(6)))
    assert peak == 2


@pytest.mark.usefixtures("github_app")
async def test_github_webhooks_are_ignored_for_deleted_organizations(client, make_user, owner_db):
    import json

    from tests.test_github import INSTALL, connect, sign

    u = await make_user("ghdel")
    await setup_project(u)
    integ = await connect(client, u)
    try:
        assert (await client.delete("/api/v1/organizations/current", headers=u.h())).status_code == 204
        body = json.dumps(
            {"action": "opened", "installation": {"id": INSTALL}, "repository": {"full_name": "acme/shop"},
             "pull_request": {"number": 9}}
        ).encode()  # fmt: skip
        r = await client.post(
            "/webhooks/github",
            content=body,
            headers={"X-GitHub-Event": "pull_request", "X-Hub-Signature-256": sign(body)},
        )
        assert r.status_code == 204
        events = await owner_db.fetchval(
            "SELECT count(*) FROM audit_events WHERE organization_id=$1 AND action='github.pull_request'",
            __import__("uuid").UUID(u.org),
        )
        assert events == 0
    finally:
        await owner_db.execute("DELETE FROM integrations WHERE id=$1", __import__("uuid").UUID(integ["id"]))


def test_report_pages_run_in_an_opaque_origin():
    from acf.domains.review import report

    assert report.csp(True).endswith("; sandbox allow-scripts")
    assert report.csp(False).endswith("; sandbox")
    assert "allow-same-origin" not in report.csp(True)


def test_analyzers_stay_linear_on_pathological_files():
    import time

    from acf.domains.review.analyzers import architecture, infra, inventory, quality, security, security_flow

    blank = "\n" * 60_000
    cases = {
        "docker-compose.yml": blank,
        "template.yaml": blank,
        "pom.xml": blank,
        "package.json": blank,
        "Dockerfile": blank,
        "main.tf": blank,
        "app.py": blank,
        "go.mod": "a." * 40_000,
    }
    started = time.monotonic()
    for name, body in cases.items():
        snap = _snap({name: body})
        for analyze in (inventory.profile, architecture.extract, security.scan, security_flow.scan, infra.scan):
            analyze(snap)
    assert time.monotonic() - started < 15
    # Python too complex for the parser is skipped, not a failed review.
    deep = _snap({"app.py": "- " * 20_000})
    architecture.extract(deep)
    quality.scan(deep)


async def test_request_bodies_are_bounded(client, make_user):
    u = await make_user("big")
    await u.create_org()
    huge = b'{"name": "x", "content": "' + b"a" * 3_000_000 + b'"}'
    r = await client.post("/api/v1/workspaces", content=huge, headers={**u.h(), "Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["code"] == "too_large"
    unsigned = await client.post("/webhooks/slack/events", content=huge, headers={"Content-Type": "application/json"})
    assert unsigned.status_code == 413

    async def chunked():
        for _ in range(30):
            yield b"a" * 100_000

    streamed = await client.post("/mcp", content=chunked(), headers={**u.h(), "Content-Type": "application/json"})
    assert streamed.status_code == 413
    small = await client.post("/api/v1/workspaces", json={"name": "Main", "slug": "main"}, headers=u.h())
    assert small.status_code == 201, small.text

    async def small_chunks():
        yield b'{"jsonrpc": "2.0", "id": 1, '
        yield b'"method": "ping"}'

    ok = await client.post("/mcp", content=small_chunks(), headers={**u.h(), "Content-Type": "application/json"})
    assert ok.status_code == 200 and ok.json()["result"] == {}


def test_app_role_password_cannot_break_out_of_the_migration_block(monkeypatch):
    import importlib.util
    from pathlib import Path
    from types import SimpleNamespace

    path = Path(__file__).parents[1] / "migrations/versions/20261205_0002_phase1_rls_and_grants.py"
    spec = importlib.util.spec_from_file_location("acf_migration_0002", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    def env(value: str) -> None:
        monkeypatch.setattr(mod, "os", SimpleNamespace(environ={"ACF_APP_DB_PASSWORD": value}))

    env("it's-ok")
    assert mod._app_password() == "it''s-ok"
    for bad in ("a$$b", "nul\x00byte"):
        env(bad)
        with pytest.raises(RuntimeError):
            mod._app_password()
