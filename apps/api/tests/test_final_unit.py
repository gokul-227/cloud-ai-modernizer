"""Offline regression checks for the final API audit."""

import base64
import secrets
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy.dialects.postgresql import dialect

from acf.api.common import decode_cursor, idempotent
from acf.api.routers import access, integrations, mcp, organizations, reviews, workspaces
from acf.config import Settings
from acf.domains.review import engine, gateway
from acf.domains.review.provider_settings import AIProvider, finish_trial, scoped_settings
from acf.errors import ProblemError


@pytest.mark.parametrize(
    ("schema", "data"),
    [
        (access.RoleCreate, dict(key="custom_ok", name="Test", permissions=[])),
        (access.ApiKeyCreate, dict(name="  ", role_key="developer")),
        (organizations.OrgUpdate, dict(name=None)),
        (organizations.OrgCreate, dict(name="   ")),
        (workspaces.WorkspacePatch, dict(name=None)),
        (workspaces.ProjectPatch, dict(archived=None)),
        (workspaces.WorkspaceIn, dict(name="  ", slug="team")),
        (workspaces.ProjectIn, dict(name="  ", workspace_id=uuid4(), slug="team")),
        (workspaces.EnvironmentIn, dict(name="  ", key="qa", tier="production")),
        (reviews.ReviewIn, dict(source_ids=[])),
        (reviews.RequirementsIn, dict(name="Notes", content=" " * 25)),
        (Settings, dict(database_url="unused", migration_database_url="unused", trial_ai_reviews=4)),
    ],
)
def test_invalid_inputs(schema, data):
    with pytest.raises(ValidationError):
        schema(**data)


def test_cursor_needs_timezone():
    with pytest.raises(ProblemError, match="Invalid cursor"):
        decode_cursor(base64.urlsafe_b64encode(f"2026-01-01|{uuid4()}".encode()).decode())


async def test_replay_lock_and_org_predicate():
    org = uuid4()
    request = SimpleNamespace(
        headers={"idempotency-key": "example"}, method="POST", url=SimpleNamespace(path="/workspaces")
    )
    db = AsyncMock()
    row = Mock()
    row.scalar_one_or_none.return_value = None
    db.add = Mock()
    db.execute.side_effect = [None, row]
    await idempotent(request, db, principal="one", org_id=org, body=None, handler=AsyncMock(return_value=(201, {})))
    lock, query = db.execute.await_args_list
    assert "pg_advisory_xact_lock" in str(lock.args[0])
    assert org in query.args[0].compile().params.values()


def context():
    ctx = Mock(org_id=uuid4(), session=AsyncMock(), require_scoped=AsyncMock())
    result = Mock()
    result.scalars.return_value = []
    result.all.return_value = []
    ctx.session.execute.return_value = result
    return ctx


@pytest.mark.parametrize(
    "route",
    [
        access.list_members,
        access.list_roles,
        access.list_api_keys,
        integrations.installed,
        workspaces.list_assignments,
        workspaces.list_environments,
        reviews.list_sources,
        reviews.list_findings,
    ],
)
async def test_stable_bounded_pages(route, monkeypatch):
    ctx = context()
    args = {}
    if route in (reviews.list_sources, workspaces.list_environments):
        args["project_id"] = uuid4()
        monkeypatch.setattr(reviews, "_project", AsyncMock(return_value=Mock(id=args["project_id"])))
        monkeypatch.setattr(workspaces, "_project", AsyncMock())
    if route == reviews.list_findings:
        args["review_id"] = uuid4()
        monkeypatch.setattr(reviews, "get_review", AsyncMock(return_value=Mock(id=args["review_id"])))
    await route(ctx=ctx, offset=200, limit=5, **args)
    sql = str(ctx.session.execute.await_args.args[0].compile(dialect=dialect(), compile_kwargs={"literal_binds": True}))
    assert "ORDER BY" in sql and "LIMIT 5 OFFSET" in sql


@pytest.mark.parametrize("param", ["severity", "status"])
async def test_bad_filter(param, monkeypatch):
    monkeypatch.setattr(reviews, "get_review", AsyncMock())
    with pytest.raises(ProblemError):
        await reviews.list_findings(uuid4(), context(), **{param: "invalid"})


async def test_blank_dismissal_reason():
    ctx = context()
    ctx.session.execute.return_value.scalar_one_or_none.return_value = Mock()
    with pytest.raises(ProblemError, match="Give a reason"):
        await reviews.update_finding(uuid4(), reviews.FindingPatch(status="dismissed", reason="   "), ctx)


async def test_missing_source_and_project_lock(monkeypatch):
    ctx = context()
    monkeypatch.setattr(reviews, "_project", AsyncMock(return_value=Mock(id=uuid4())))
    with pytest.raises(ProblemError, match="distinct sources"):
        await reviews.start_review(uuid4(), reviews.ReviewIn(source_ids=[uuid4()]), ctx)
    assert "FOR UPDATE" in str(ctx.session.execute.await_args_list[0].args[0])


async def test_pending_import_removed(monkeypatch):
    ctx = context()
    ctx.session.execute.return_value.scalars.return_value = Mock(all=lambda: [])
    monkeypatch.setattr(reviews, "_system_session", AsyncMock(return_value=ctx.session))
    ctx.session.__aenter__.return_value = ctx.session
    monkeypatch.setattr(reviews, "IMPORT_POLL_SECONDS", 0)
    fail = AsyncMock()
    monkeypatch.setattr(reviews, "_fail_review", fail)
    await reviews._schedule_when_ready(ctx.org_id, uuid4(), [uuid4()])
    assert "removed" in fail.await_args.args[2]


async def test_duplicate_runner_and_internal_error(monkeypatch):
    monkeypatch.setattr(engine, "_wait_committed", AsyncMock(return_value=True))
    update = AsyncMock(return_value=False)
    monkeypatch.setattr(engine, "_set", update)
    settings = Settings(database_url="unused", migration_database_url="unused")
    org, rid = uuid4(), uuid4()
    assert not await engine._run(settings, org, rid)
    monkeypatch.setattr(engine, "get_settings", lambda: settings)
    monkeypatch.setattr(engine, "_run", AsyncMock(side_effect=RuntimeError("private diagnostic")))
    await engine.run_review(org, rid)
    assert "private" not in update.await_args.kwargs["error"]


async def test_scoped_role_cleanup_and_lock():
    ctx = context()
    user = uuid4()
    await access._lock_members(ctx)
    assert "FOR UPDATE" in str(ctx.session.execute.await_args.args[0])
    await access._drop_membership(ctx, Mock(user_id=user))
    stmt = ctx.session.execute.await_args.args[0]
    assert "DELETE FROM role_assignments" in str(stmt)
    assert set(stmt.compile().params.values()) == {user, ctx.org_id}


@pytest.mark.parametrize("kind", ["invitation", "key"])
async def test_cannot_revoke_higher_role(kind, monkeypatch):
    ctx = context()
    ctx.permissions = frozenset()
    item = Mock(role_key="org_owner")
    ctx.session.execute.return_value.scalar_one_or_none.return_value = item
    monkeypatch.setattr(access, "_pending_invitation", AsyncMock(return_value=item))
    with pytest.raises(ProblemError, match="grant_higher"):
        await (access.revoke_api_key if kind == "key" else access.revoke_invitation)(uuid4(), ctx)


async def test_trial_reserve_release_and_finalize():
    db = AsyncMock()
    db.scalars.return_value = []
    org, rid = uuid4(), uuid4()
    db.scalar.side_effect = [uuid4(), None, 2, uuid4()]  # trial holder, consumed?, used, finalize
    settings = Settings(database_url="unused", migration_database_url="unused")
    scoped = await scoped_settings(db, org, settings, review_id=rid)
    assert scoped.platform_ai_fallback
    assert "pg_advisory" in str(db.execute.await_args_list[0].args[0])
    assert "INSERT INTO review_trial" in str(db.execute.await_args.args[0])
    await finish_trial(db, org, rid, True)
    assert "expires_at=NULL" in str(db.scalar.await_args.args[0])
    await finish_trial(db, org, rid, False)
    assert "expires_at IS NOT NULL" in str(db.execute.await_args.args[0])


async def test_own_provider_never_uses_platform_or_trial():
    """ASM-F-005: an org with its own provider gets no platform fallback, even with trial reviews left."""
    db = AsyncMock()
    db.scalars.return_value = [AIProvider(kind="ollama", base_url="https://example.org", id=uuid4(), model="local")]
    db.scalar.return_value = 0
    settings = Settings(database_url="unused", migration_database_url="unused", ollama_url="https://platform.example")
    scoped = await scoped_settings(db, uuid4(), settings, review_id=uuid4())
    assert not scoped.platform_ai_fallback and not scoped._trial_exhausted
    assert [p.base_url for p in gateway.providers(scoped)] == ["https://example.org"]
    db.execute.assert_not_awaited()  # no trial slot reserved
    assert settings.platform_ai_fallback  # the shared settings object is untouched


async def test_exhaustion_preserves_saved_provider_only():
    db = AsyncMock()
    db.scalars.return_value = [AIProvider(kind="ollama", base_url="https://example.org", id=uuid4(), model="local")]
    db.scalar.return_value = 3
    settings = Settings(database_url="unused", migration_database_url="unused", ollama_url="https://platform.example")
    scoped = await scoped_settings(db, uuid4(), settings)
    assert len(gateway.providers(scoped)) == 1 and not scoped._trial_exhausted
    assert not scoped.platform_ai_fallback


@pytest.mark.parametrize("tenant", [True, False])
async def test_provider_usage_and_decoded_echo(monkeypatch, tenant):
    settings = Settings(database_url="unused", migration_database_url="unused")
    key = secrets.token_urlsafe()
    provider = gateway.Provider("custom", "https://example.org", key, "model", "entry" if tenant else None)
    monkeypatch.setattr(gateway, "providers", lambda _: [provider])
    monkeypatch.setattr(gateway, "_call", AsyncMock(return_value={"items": ["ok"]}))
    await gateway.complete_json(settings, "", "")
    assert settings._platform_used is not tenant
    if tenant:
        monkeypatch.setattr(gateway, "_call", AsyncMock(return_value={"items": [{"echo": key}]}))
        with pytest.raises(gateway.NoModelAvailable) as err:
            await gateway.complete_json(settings, "", "")
        assert key not in str(err.value)


async def test_mcp_invalid_arguments():
    request = AsyncMock()
    request.json.return_value = {"id": 1, "method": "tools/call", "params": [1]}
    assert b"-32602" in (await mcp.mcp(request, context(), None)).body


async def test_shared_report_rechecks_after_binding(monkeypatch):
    from acf.api.routers import reports

    db = AsyncMock()
    row = Mock()
    row.first.return_value = (uuid4(), uuid4(), uuid4())
    db.execute.return_value = row
    db.scalar.return_value = None
    monkeypatch.setattr(reports, "_bind", AsyncMock())
    with pytest.raises(ProblemError, match="Share link"):
        await reports.view_shared("rsh_" + secrets.token_urlsafe(), Mock(), db)
    query = str(db.scalar.await_args.args[0])
    assert "FOR UPDATE" in query and "deleted_at IS NULL" in query and "revoked_at IS NULL" in query
    assert "expires_at >" in query


async def test_provider_rejects_automation_and_key_in_host_before_dns(monkeypatch):
    from acf.api.routers import ai_providers

    ctx = context()
    ctx.role_key = "org_admin"
    ctx.identity.kind = "api_key"
    with pytest.raises(ProblemError):
        ai_providers.authorize(ctx)
    target = AsyncMock()
    monkeypatch.setattr(ai_providers, "target", target)
    value = secrets.token_hex()
    for key in [value, "     "]:
        body = ai_providers.ProviderInput(
            kind="custom", base_url=f"https://{value}.example", model="model", api_key=key
        )
        with pytest.raises(ProblemError, match="Check the key"):
            await ai_providers.apply(AIProvider(), body, Mock())
    target.assert_not_called()


async def test_search_escapes_wildcards(monkeypatch):
    ctx = context()
    page = AsyncMock(return_value=([], None))
    monkeypatch.setattr(workspaces, "paginate", page)
    monkeypatch.setattr(workspaces, "count", AsyncMock(return_value=0))
    await workspaces.list_projects(ctx, q="100%_")
    sql = str(page.await_args.args[1].compile(compile_kwargs={"literal_binds": True}))
    assert "ESCAPE" in sql and "100/%/_" in sql


def test_export_filename_cors():
    from acf.main import create_app

    middleware = next(m for m in create_app().user_middleware if m.cls.__name__ == "CORSMiddleware")
    assert "Content-Disposition" in middleware.kwargs["expose_headers"]
