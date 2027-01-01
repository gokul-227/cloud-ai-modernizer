"""Integrations hub: connector catalogue and installed connectors for the organization."""

from __future__ import annotations

import uuid
from dataclasses import asdict
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from acf.api.common import ListLimit, Offset
from acf.api.deps import OrgDep, SettingsDep
from acf.config import Settings
from acf.domains.audit.service import record
from acf.domains.integrations.models import Integration
from acf.domains.integrations.registry import BY_KEY, CATALOGUE
from acf.errors import NotFound
from acf.rbac import P

router = APIRouter(prefix="/api/v1", tags=["integrations"])


def _effective_status(key: str, status: str, settings: Settings) -> str:
    c = BY_KEY[key]
    if status == "needs_platform_setup" and all(
        getattr(settings, s.removeprefix("ACF_").lower(), None) for s in c.platform_settings
    ):
        return "available"
    return status


@router.get("/integrations/catalogue")
async def catalogue(ctx: OrgDep, settings: SettingsDep) -> list[dict[str, object]]:
    ctx.require(P.INTEGRATION_READ)
    out = [{**asdict(c), "status": _effective_status(c.key, c.status, settings)} for c in CATALOGUE]
    if settings.github_pull_requests:
        for c in out:
            if c["key"] == "github":
                c["description"] = (
                    "Install the GitHub App on the repositories you choose: private-code reviews and, "
                    "where you switch it on, one review comment per pull request."
                )
                c["reads"], c["actions"] = ("source code of chosen repositories", "pull requests"), ("comment",)
    return out


class IntegrationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    provider: str
    external_id: str
    display_name: str
    status: str
    config: dict[str, object]
    created_at: datetime
    last_event_at: datetime | None


@router.get("/integrations", response_model=list[IntegrationOut])
async def installed(ctx: OrgDep, offset: Offset = 0, limit: ListLimit = 200) -> list[IntegrationOut]:
    ctx.require(P.INTEGRATION_READ)
    rows = (
        await ctx.session.execute(
            select(Integration)
            .where(Integration.organization_id == ctx.org_id)
            .order_by(Integration.created_at.desc(), Integration.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).scalars()
    return [IntegrationOut.model_validate(r) for r in rows]


@router.delete("/integrations/{integration_id}", status_code=204)
async def disconnect(integration_id: uuid.UUID, ctx: OrgDep) -> None:
    ctx.require(P.INTEGRATION_MANAGE)
    i = (await ctx.session.execute(select(Integration).where(Integration.id == integration_id))).scalar_one_or_none()
    if i is None:
        raise NotFound("Integration")
    if i.provider == "slack" and i.status == "active" and i.credential_ref:
        from acf.config import get_settings
        from acf.domains.integrations import secrets_box
        from acf.domains.integrations import slack as sl

        settings = get_settings()
        try:
            token = secrets_box.open_token(settings, i.credential_ref, "bot_token")
        except Exception:  # an unreadable credential cannot be revoked; deleting it is still right
            token = None
        if token:
            await sl.revoke(settings, token)  # the workspace stops trusting the token too
    await ctx.session.delete(i)
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="integration.disconnected",
        resource_type="integration",
        resource_id=integration_id,
        details={"provider": i.provider},
        ip_address=ctx.ip,
    )
