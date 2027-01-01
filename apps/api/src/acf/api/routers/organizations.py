from __future__ import annotations

import hmac
import logging
import re
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from acf.api.common import idempotent
from acf.api.deps import IdentityDep, OrgDep, SessionDep, SettingsDep, _bind
from acf.auth import issue_dev_token
from acf.config import Settings, get_settings
from acf.domains.analytics import service as analytics
from acf.domains.audit.service import Actor, record
from acf.domains.identity import mfa
from acf.domains.identity.models import User
from acf.domains.platform import service as platform
from acf.domains.tenancy.models import Membership, Organization
from acf.errors import Conflict, Forbidden, ProblemError
from acf.rbac import BUILTIN_ROLES, P

router = APIRouter(prefix="/api/v1", tags=["organizations"])

Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$")]


def slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:63].strip("-")
    return s if len(s) >= 3 else f"{s or 'org'}-{uuid.uuid4().hex[:6]}"


class DevTokenIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=200)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"  # noqa: S105 - OAuth token type, not a secret


@router.post("/auth/dev-token", response_model=TokenOut, tags=["auth"])
async def dev_token(body: DevTokenIn, settings: SettingsDep) -> TokenOut:
    """Development-only sign-in. Disabled unless ACF_AUTH_MODE=dev (refused in production)."""
    if settings.auth_mode != "dev" or settings.environment not in ("development", "test"):
        raise ProblemError(404, "not_found", "Not found")
    return TokenOut(
        access_token=issue_dev_token(
            settings, subject=f"dev|{body.email.lower()}", email=str(body.email), name=body.name
        )
    )


class DemoTokenIn(DevTokenIn):
    passcode: str = Field(min_length=1, max_length=500)


class AuthConfigOut(BaseModel):
    mode: str


_log = logging.getLogger("acf.auth")


@router.get("/auth/config", response_model=AuthConfigOut, tags=["auth"])
async def auth_config(settings: SettingsDep) -> AuthConfigOut:
    """Public: which sign-in flow the web app should show."""
    return AuthConfigOut(mode=settings.auth_mode)


@router.post("/auth/demo-token", response_model=TokenOut, tags=["auth"])
async def demo_token(body: DemoTokenIn, settings: SettingsDep) -> TokenOut:
    """Passcode sign-in for public demo deployments. 404 unless ACF_AUTH_MODE=demo."""
    if settings.auth_mode != "demo" or settings.demo_passcode is None:
        raise ProblemError(404, "not_found", "Not found")
    expected = settings.demo_passcode.get_secret_value().encode()
    if not hmac.compare_digest(body.passcode.encode(), expected):
        _log.warning("demo sign-in rejected: wrong passcode")
        raise ProblemError(401, "unauthorized", "Invalid passcode")
    email = str(body.email).lower()
    return TokenOut(access_token=issue_dev_token(settings, subject=f"demo|{email}", email=email, name=body.name))


class OrgOut(BaseModel):
    archive_days: int = 0
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    slug: str
    created_at: datetime


class MembershipOut(BaseModel):
    organization: OrgOut
    role_key: str
    role_name: str


class MeOut(BaseModel):
    is_staff: bool
    id: uuid.UUID
    email: str
    display_name: str
    memberships: list[MembershipOut]


@router.get("/me", response_model=MeOut, tags=["auth"])
async def me(session: SessionDep, identity: IdentityDep, settings: SettingsDep) -> MeOut:
    if identity.kind != "user":
        raise Forbidden("user_session")
    user = (await session.execute(select(User).where(User.id == identity.user_id))).scalar_one()
    # The app loads /me when it opens: a visit on a later UTC day than sign-up is a returning session.
    days = (datetime.now(UTC).date() - user.created_at.astimezone(UTC).date()).days
    if days >= 1:
        await analytics.emit_once(
            session, "returning_session", user_id=user.id, props={"days_since_signup": analytics.days_bucket(days)}
        )
    rows = (
        await session.execute(
            select(Membership, Organization)
            .join(Organization, Organization.id == Membership.organization_id)
            .where(Membership.user_id == identity.user_id, Organization.deleted_at.is_(None))
            .order_by(Organization.name)
        )
    ).all()
    return MeOut(
        is_staff=platform.eligible(settings, identity.claims.get("sub")) and bool(await platform.role(session)),
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        memberships=[
            MembershipOut(
                organization=OrgOut.model_validate(o),
                role_key=m.role_key,
                role_name=BUILTIN_ROLES[m.role_key].name if m.role_key in BUILTIN_ROLES else m.role_key,
            )
            for m, o in rows
        ],
    )


class OrgCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=200)
    slug: Slug | None = None


async def create_owned_org(
    session: SessionDep, identity: IdentityDep, body: OrgCreate, settings: Settings | None = None
) -> Organization:
    limit = (settings or get_settings()).max_owned_organizations
    org_id = uuid.uuid4()
    await _bind(session, org=org_id, user=identity.user_id, principal=identity.principal)
    # Serialise creations by the same person so two parallel requests cannot pass the limit together.
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"), {"key": f"owned-orgs:{identity.user_id}"}
    )
    owned = await session.scalar(
        select(func.count())
        .select_from(Membership)
        .join(Organization, Organization.id == Membership.organization_id)
        .where(
            Membership.user_id == identity.user_id,
            Membership.role_key == "org_owner",
            Organization.deleted_at.is_(None),
        )
    )
    if (owned or 0) >= limit:
        raise ProblemError(
            409,
            "organization_limit",
            "Organization limit reached",
            f"You can own up to {limit} organizations. Delete one you no longer need, "
            "or ask another owner to take it over, before creating a new one.",
            limit=limit,
        )
    derived = slugify(body.name)
    # Two organizations may share a name. A short name we derived gets a suffix when it is taken; one the
    # person chose is theirs to change.
    tries = [body.slug] if body.slug else [derived, f"{derived[:56].rstrip('-')}-{org_id.hex[:6]}"]
    for n, slug in enumerate(tries, start=1):
        org = Organization(id=org_id, name=body.name, slug=slug, settings={}, created_by=identity.user_id)
        try:
            async with session.begin_nested():
                session.add(org)
            break
        except IntegrityError as exc:
            if n == len(tries):
                raise Conflict("This short name is taken. Choose another one.") from exc
    session.add(Membership(organization_id=org_id, user_id=identity.user_id, role_key="org_owner"))
    await record(
        session,
        org_id=org_id,
        actor=Actor("user", str(identity.user_id)),
        action="organization.created",
        resource_type="organization",
        resource_id=org_id,
        details={"name": org.name, "slug": org.slug},
    )
    await session.flush()
    await session.refresh(org)
    return org


@router.post("/organizations", status_code=201, response_model=OrgOut)
async def create_organization(
    body: OrgCreate, request: Request, session: SessionDep, identity: IdentityDep, settings: SettingsDep
) -> JSONResponse:
    if identity.kind != "user":
        raise Forbidden("user_session")

    async def handler() -> tuple[int, OrgOut]:
        org = await create_owned_org(session, identity, body, settings)
        return 201, OrgOut.model_validate(org)

    return await idempotent(request, session, principal=identity.principal, org_id=None, body=body, handler=handler)


@router.get("/organizations/current", response_model=OrgOut)
async def get_current(ctx: OrgDep) -> OrgOut:
    ctx.require(P.ORG_READ)
    org = (await ctx.session.execute(select(Organization).where(Organization.id == ctx.org_id))).scalar_one()
    return OrgOut.model_validate(org)


class OrgUpdate(BaseModel):
    archive_days: Literal[0, 7, 30, 90] = 0
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=200)


@router.patch("/organizations/current", response_model=OrgOut)
async def update_current(body: OrgUpdate, ctx: OrgDep) -> OrgOut:
    ctx.require(P.ORG_UPDATE)
    org = (await ctx.session.execute(select(Organization).where(Organization.id == ctx.org_id))).scalar_one()
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(org, k, v)
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="organization.updated",
        resource_type="organization",
        resource_id=ctx.org_id,
        details=changes,
        ip_address=ctx.ip,
    )
    await ctx.session.flush()
    await ctx.session.refresh(org)
    return OrgOut.model_validate(org)


class SecurityOut(BaseModel):
    require_mfa: bool
    available: bool  # false: ACF_MFA_CLAIM is not configured, the requirement needs setup
    session_has_mfa: bool


class SecurityIn(BaseModel):
    require_mfa: bool


async def _security(ctx: OrgDep, settings: SettingsDep, org: Organization) -> SecurityOut:
    return SecurityOut(
        require_mfa=mfa.required(org.settings),
        available=mfa.available(settings),
        session_has_mfa=ctx.identity.kind == "user" and mfa.session_has_mfa(settings, ctx.identity.claims),
    )


@router.get("/organizations/current/security", response_model=SecurityOut)
async def get_security(ctx: OrgDep, settings: SettingsDep) -> SecurityOut:
    ctx.require(P.ORG_READ)
    org = (await ctx.session.execute(select(Organization).where(Organization.id == ctx.org_id))).scalar_one()
    return await _security(ctx, settings, org)


@router.put("/organizations/current/security", response_model=SecurityOut)
async def set_security(body: SecurityIn, ctx: OrgDep, settings: SettingsDep) -> SecurityOut:
    """Require multi-factor sign-in for every member (ASM-F-014)."""
    ctx.require(P.SECURITY_MANAGE)
    if ctx.identity.kind != "user":
        raise Forbidden("user_session")
    org = (await ctx.session.execute(select(Organization).where(Organization.id == ctx.org_id))).scalar_one()
    if body.require_mfa and not mfa.available(settings):
        raise ProblemError(409, "mfa_not_configured", "Multi-factor sign-in is not set up on this service yet")
    if body.require_mfa and not mfa.session_has_mfa(settings, ctx.identity.claims):
        # Prevents locking out the person who turns it on.
        raise ProblemError(409, "mfa_session_required", "Sign in with your second factor before requiring it")
    if mfa.required(org.settings) != body.require_mfa:
        org.settings = {**(org.settings or {}), "require_mfa": body.require_mfa}
        await record(
            ctx.session,
            org_id=ctx.org_id,
            actor=ctx.actor,
            action="organization.mfa_required" if body.require_mfa else "organization.mfa_optional",
            resource_type="organization",
            resource_id=ctx.org_id,
            ip_address=ctx.ip,
        )
        await ctx.session.flush()
    return await _security(ctx, settings, org)


@router.delete("/organizations/current", status_code=204)
async def delete_current(ctx: OrgDep) -> None:
    """Soft delete. Data is purged by the retention workflow (Phase 13)."""
    ctx.require(P.ORG_DELETE)
    org = (await ctx.session.execute(select(Organization).where(Organization.id == ctx.org_id))).scalar_one()
    org.deleted_at = datetime.now().astimezone()
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="organization.deleted",
        resource_type="organization",
        resource_id=ctx.org_id,
        ip_address=ctx.ip,
    )
