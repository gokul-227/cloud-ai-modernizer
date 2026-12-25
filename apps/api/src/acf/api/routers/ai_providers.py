"""Organisation AI credentials. Responses and audit events never include credentials."""

import uuid
from typing import Literal

import httpx
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import text

from acf.api.deps import OrgDep, SettingsDep
from acf.domains.audit.service import record
from acf.domains.billing import entitlements
from acf.domains.integrations.secrets_box import SecretsBoxError, seal
from acf.domains.review.ai_url import target
from acf.domains.review.gateway import probe
from acf.domains.review.provider_settings import AIProvider, entries
from acf.errors import Forbidden, NotFound, ProblemError
from acf.rbac import P

router = APIRouter(prefix="/api/v1/ai-providers", tags=["AI providers"])


class ProviderInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    kind: Literal["openai", "groq", "openrouter", "together", "mistral", "azure", "gemini", "custom", "ollama"]
    base_url: str = Field(min_length=1, max_length=512)
    model: str = Field(min_length=1, max_length=200)
    api_key: SecretStr | None = None


def authorize(ctx: OrgDep) -> None:
    ctx.require(P.ORG_UPDATE)
    if ctx.identity.kind != "user" or ctx.role_key not in {"org_owner", "org_admin"}:
        raise Forbidden("org_admin")


async def locked(ctx: OrgDep) -> list[AIProvider]:
    authorize(ctx)
    await ctx.session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:scope))"), {"scope": f"ai:{ctx.org_id}"})
    return await entries(ctx.session, ctx.org_id)


def find(rows: list[AIProvider], entry_id: uuid.UUID) -> AIProvider:
    for row in rows:
        if row.id == entry_id:
            return row
    raise NotFound("AI provider")


def masked(row: AIProvider) -> dict[str, object]:
    return {
        "id": row.id,
        "kind": row.kind,
        "base_url": row.base_url,
        "model": row.model,
        "priority": row.priority,
        "key_set": bool(row.sealed_key),
        "last_four": row.last_four,
    }


async def audit(ctx: OrgDep, row: AIProvider, action: str) -> None:
    await ctx.session.flush()
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action=f"ai_provider.{action}",
        resource_type="ai_provider",
        resource_id=row.id,
        details={"kind": row.kind, "priority": row.priority},
    )


@router.get("")
async def listing(ctx: OrgDep, settings: SettingsDep) -> dict[str, object]:
    authorize(ctx)
    rows = await entries(ctx.session, ctx.org_id)
    return {
        "items": [masked(row) for row in rows],
        # Platform providers serve only the trial of organizations without a provider of their own.
        "platform_fallback": settings.platform_ai_fallback and not rows,
        "policy": "own_provider_only",
    }


async def apply(row: AIProvider, body: ProviderInput, settings: SettingsDep) -> None:
    base = body.base_url.rstrip("/")
    key = body.api_key.get_secret_value().strip() if body.api_key else ""
    if body.api_key is not None:
        if not 5 <= len(key) <= 4096 or not key.isascii() or not key.isprintable() or key in base or key in body.model:
            raise ProblemError(422, "invalid_key", "Check the key. Keep it out of the URL and model name.")
    try:
        await target(base, settings.allow_private_ai_urls)
    except (ValueError, OSError, httpx.InvalidURL) as exc:
        raise ProblemError(
            422, "unsafe_url", "Enter a reachable public HTTPS base URL without credentials or a query."
        ) from exc
    if key:
        try:
            row.sealed_key = seal(settings, {"api_key": key})
        except SecretsBoxError as exc:
            raise ProblemError(
                503, "encryption_unavailable", "Key storage is unavailable. Contact the platform admin."
            ) from exc
        row.last_four = key[-4:]
    elif row.base_url != base or row.kind != body.kind or not row.sealed_key:
        if body.kind != "ollama":
            raise ProblemError(422, "key_required", "Enter a new API key for this provider and URL.")
        row.sealed_key = row.last_four = None
    row.kind, row.base_url, row.model = body.kind, base, body.model


@router.post("", status_code=201)
async def create(ctx: OrgDep, settings: SettingsDep, body: ProviderInput) -> dict[str, object]:
    rows = await locked(ctx)
    cap = await entitlements.limit(ctx.session, ctx.org_id, "ai_providers") or 0
    if len(rows) >= cap:
        raise ProblemError(409, "limit", f"You can save up to {cap} providers.")
    row = AIProvider(organization_id=ctx.org_id, priority=len(rows) + 1)
    await apply(row, body, settings)
    ctx.session.add(row)
    await audit(ctx, row, "created")
    return masked(row)


@router.put("/{entry_id}")
async def edit(ctx: OrgDep, settings: SettingsDep, entry_id: uuid.UUID, body: ProviderInput) -> dict[str, object]:
    row = find(await locked(ctx), entry_id)
    await apply(row, body, settings)
    await audit(ctx, row, "updated")
    return masked(row)


@router.delete("/{entry_id}", status_code=204)
async def remove(ctx: OrgDep, entry_id: uuid.UUID) -> None:
    rows = await locked(ctx)
    row = find(rows, entry_id)
    for other in rows:
        if other.priority > row.priority:
            other.priority -= 1
    await ctx.session.delete(row)
    await audit(ctx, row, "deleted")


@router.post("/{entry_id}/move")
async def move(ctx: OrgDep, entry_id: uuid.UUID, direction: Literal["up", "down"]) -> dict[str, object]:
    rows = await locked(ctx)
    row = find(rows, entry_id)
    index = row.priority - 1 + (-1 if direction == "up" else 1)
    if not 0 <= index < len(rows):
        raise ProblemError(409, "order", "Refresh the list and try again.")
    other = rows[index]
    row.priority, other.priority = other.priority, row.priority
    await audit(ctx, row, "moved")
    return masked(row)


@router.post("/{entry_id}/test")
async def test_connection(ctx: OrgDep, settings: SettingsDep, entry_id: uuid.UUID) -> dict[str, object]:
    authorize(ctx)
    row = find(await entries(ctx.session, ctx.org_id), entry_id)
    try:
        result = await probe(row.provider(settings))
    except SecretsBoxError:
        result = "auth failed"
    await audit(ctx, row, "tested")
    return {"result": result}
