"""Members, invitations, roles and API keys of the current organization."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from acf.api.common import ListLimit, Offset, Page, count, paginate
from acf.api.deps import IdentityDep, OrgDep, SessionDep, _bind
from acf.auth import generate_api_key, hash_secret
from acf.config import get_settings
from acf.domains.audit.service import Actor, record
from acf.domains.billing import entitlements
from acf.domains.identity.models import ApiKey, User
from acf.domains.integrations import slack_links
from acf.domains.notifications import email
from acf.domains.tenancy.models import Invitation, Membership, Organization, Role, RoleAssignment
from acf.errors import Conflict, Forbidden, NotFound, ProblemError
from acf.rbac import ALL, BUILTIN_ROLES, P, can_grant, role_permissions

router = APIRouter(prefix="/api/v1", tags=["access"])
INVITE_TTL = timedelta(days=7)


def _check_grant(ctx: OrgDep, role_key: str) -> None:
    target = role_permissions(role_key, ctx._custom_roles)
    if not target:
        raise ProblemError(422, "unknown_role", f"Unknown role: {role_key}")
    if not can_grant(ctx.permissions, target):
        raise Forbidden("roles:grant_higher_privilege")


# ------------------------------------------------------------------ the caller's own access
class EffectiveAccess(BaseModel):
    """What the caller may do, so a client can hide actions the API would refuse. Never an authorization
    input: every endpoint still checks for itself."""

    organization: list[str]
    scopes: dict[uuid.UUID, list[str]]  # workspace or project id -> permissions added by a scoped role


@router.get("/access/effective", response_model=EffectiveAccess)
async def effective_access(ctx: OrgDep) -> EffectiveAccess:
    scopes: dict[uuid.UUID, list[str]] = {}
    if ctx.identity.kind == "user":  # scoped roles never apply to API keys, see OrgContext.require_scoped
        rows = await ctx.session.execute(
            select(RoleAssignment.scope_id, RoleAssignment.role_key).where(
                RoleAssignment.organization_id == ctx.org_id, RoleAssignment.user_id == ctx.identity.user_id
            )
        )
        scopes = {scope: sorted(role_permissions(role, ctx._custom_roles)) for scope, role in rows}
    return EffectiveAccess(organization=sorted(ctx.permissions), scopes=scopes)


# ------------------------------------------------------------------ roles
class RoleOut(BaseModel):
    key: str
    name: str
    builtin: bool
    permissions: list[str]


class RoleCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    key: str = Field(pattern=r"^custom_[a-z0-9_]{2,50}$")
    name: str = Field(min_length=2, max_length=120)
    permissions: list[str] = Field(min_length=1, max_length=len(ALL))


@router.get("/roles", response_model=list[RoleOut])
async def list_roles(ctx: OrgDep, offset: Offset = 0, limit: ListLimit = 200) -> list[RoleOut]:
    ctx.require(P.MEMBERS_READ)
    out = [
        RoleOut(key=r.key, name=r.name, builtin=True, permissions=sorted(r.permissions)) for r in BUILTIN_ROLES.values()
    ]
    skip = max(offset - len(out), 0)
    out = out[offset : offset + limit]
    if len(out) == limit:
        return out
    customs = (
        await ctx.session.execute(
            select(Role)
            .where(Role.organization_id == ctx.org_id)
            .order_by(Role.name, Role.id)
            .offset(skip)
            .limit(limit - len(out))
        )
    ).scalars()
    out += [RoleOut(key=r.key, name=r.name, builtin=False, permissions=sorted(r.permissions)) for r in customs]
    return out


@router.get("/permissions", response_model=list[str])
async def list_permissions(ctx: OrgDep) -> list[str]:
    ctx.require(P.MEMBERS_READ)
    return sorted(ALL)


@router.post("/roles", status_code=201, response_model=RoleOut)
async def create_role(body: RoleCreate, ctx: OrgDep) -> RoleOut:
    ctx.require(P.ROLES_MANAGE)
    unknown = set(body.permissions) - ALL
    if unknown:
        raise ProblemError(422, "unknown_permission", f"Unknown permissions: {sorted(unknown)}")
    if not can_grant(ctx.permissions, frozenset(body.permissions)):
        raise Forbidden("roles:grant_higher_privilege")
    ctx.session.add(
        Role(organization_id=ctx.org_id, key=body.key, name=body.name, permissions=sorted(body.permissions))
    )
    try:
        await ctx.session.flush()
    except IntegrityError as exc:
        raise Conflict("Role key already exists") from exc
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="role.created",
        resource_type="role",
        resource_id=body.key,
        details={"name": body.name, "permissions": sorted(body.permissions)},
        ip_address=ctx.ip,
    )
    return RoleOut(key=body.key, name=body.name, builtin=False, permissions=sorted(body.permissions))


# ------------------------------------------------------------------ members
class MemberOut(BaseModel):
    user_id: uuid.UUID
    email: str
    display_name: str
    role_key: str
    joined_at: datetime


class MemberUpdate(BaseModel):
    role_key: str


@router.get("/members", response_model=list[MemberOut])
async def list_members(ctx: OrgDep, offset: Offset = 0, limit: ListLimit = 200) -> list[MemberOut]:
    ctx.require(P.MEMBERS_READ)
    rows = (
        await ctx.session.execute(
            select(Membership, User)
            .join(User, User.id == Membership.user_id)
            .where(Membership.organization_id == ctx.org_id)
            .order_by(User.email, Membership.user_id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
    return [
        MemberOut(user_id=u.id, email=u.email, display_name=u.display_name, role_key=m.role_key, joined_at=m.created_at)
        for m, u in rows
    ]


async def _lock_members(ctx: OrgDep) -> None:
    # Serialize owner changes and membership removals before reading the current role.
    await ctx.session.execute(select(Organization.id).where(Organization.id == ctx.org_id).with_for_update())


async def _drop_membership(ctx: OrgDep, m: Membership) -> None:
    await ctx.session.execute(
        delete(RoleAssignment).where(RoleAssignment.organization_id == ctx.org_id, RoleAssignment.user_id == m.user_id)
    )
    await ctx.session.delete(m)


async def _owner_count(ctx: OrgDep) -> int:
    return (
        await ctx.session.execute(
            select(func.count())
            .select_from(Membership)
            .where(Membership.organization_id == ctx.org_id, Membership.role_key == "org_owner")
        )
    ).scalar_one()


@router.patch("/members/{user_id}", response_model=MemberOut)
async def update_member(user_id: uuid.UUID, body: MemberUpdate, ctx: OrgDep) -> MemberOut:
    ctx.require(P.MEMBERS_MANAGE)
    _check_grant(ctx, body.role_key)
    await _lock_members(ctx)
    row = (
        await ctx.session.execute(
            select(Membership, User)
            .join(User, User.id == Membership.user_id)
            .where(Membership.organization_id == ctx.org_id, Membership.user_id == user_id)
        )
    ).first()
    if row is None:
        raise NotFound("Member")
    m, u = row
    _check_grant(ctx, m.role_key)  # cannot demote someone more privileged than yourself
    if m.role_key == "org_owner" and body.role_key != "org_owner" and await _owner_count(ctx) <= 1:
        raise Conflict("An organization must keep at least one owner")
    old = m.role_key
    m.role_key = body.role_key
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="member.role_changed",
        resource_type="membership",
        resource_id=user_id,
        details={"from": old, "to": body.role_key},
        ip_address=ctx.ip,
    )
    return MemberOut(
        user_id=u.id, email=u.email, display_name=u.display_name, role_key=m.role_key, joined_at=m.created_at
    )


@router.delete("/members/me", status_code=204)
async def leave_organization(ctx: OrgDep) -> None:
    """A member leaves the organization on their own (no members:manage needed)."""
    if ctx.identity.kind != "user" or ctx.identity.user_id is None:
        raise ProblemError(403, "user_required", "Forbidden", "Only a signed-in user can leave an organization")
    user_id = ctx.identity.user_id
    await _lock_members(ctx)
    m = (
        await ctx.session.execute(
            select(Membership).where(Membership.organization_id == ctx.org_id, Membership.user_id == user_id)
        )
    ).scalar_one_or_none()
    if m is None:
        raise NotFound("Member")
    if m.role_key == "org_owner" and await _owner_count(ctx) <= 1:
        raise Conflict("An organization must keep at least one owner")
    await _drop_membership(ctx, m)
    await slack_links.remove_user_links(
        ctx.session, org_id=ctx.org_id, user_id=user_id, actor=ctx.actor, ip=ctx.ip, reason="member_left"
    )
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="member.left",
        resource_type="membership",
        resource_id=user_id,
        ip_address=ctx.ip,
    )


@router.delete("/members/{user_id}", status_code=204)
async def remove_member(user_id: uuid.UUID, ctx: OrgDep) -> None:
    ctx.require(P.MEMBERS_MANAGE)
    await _lock_members(ctx)
    m = (
        await ctx.session.execute(
            select(Membership).where(Membership.organization_id == ctx.org_id, Membership.user_id == user_id)
        )
    ).scalar_one_or_none()
    if m is None:
        raise NotFound("Member")
    _check_grant(ctx, m.role_key)
    if m.role_key == "org_owner" and await _owner_count(ctx) <= 1:
        raise Conflict("An organization must keep at least one owner")
    await _drop_membership(ctx, m)
    # A removed member must not keep acting through Slack: drop their Slack links in this org.
    await slack_links.remove_user_links(
        ctx.session, org_id=ctx.org_id, user_id=user_id, actor=ctx.actor, ip=ctx.ip, reason="member_removed"
    )
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="member.removed",
        resource_type="membership",
        resource_id=user_id,
        ip_address=ctx.ip,
    )


# ------------------------------------------------------------------ invitations
class InvitationCreate(BaseModel):
    email: EmailStr
    role_key: str


class InvitationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    email: str
    role_key: str
    expires_at: datetime
    accepted_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class InvitationCreated(InvitationOut):
    accept_token: str  # shown once, so the inviter can always copy the link themselves
    emailed: bool = False  # True when the invitation was also queued for email delivery


@router.post("/invitations", status_code=201, response_model=InvitationCreated)
async def create_invitation(body: InvitationCreate, ctx: OrgDep) -> InvitationCreated:
    ctx.require(P.MEMBERS_MANAGE)
    _check_grant(ctx, body.role_key)
    if ctx.identity.kind != "user":
        raise Forbidden("user_session")
    members = await ctx.session.scalar(select(func.count()).select_from(Membership)) or 0
    pending = await ctx.session.scalar(
        select(func.count())
        .select_from(Invitation)
        .where(Invitation.accepted_at.is_(None), Invitation.revoked_at.is_(None), Invitation.expires_at > func.now())
    )
    await entitlements.require(ctx.session, ctx.org_id, "members", members + (pending or 0))
    token = secrets.token_urlsafe(32)
    inv = Invitation(
        organization_id=ctx.org_id,
        email=str(body.email).lower(),
        role_key=body.role_key,
        token_hash=hash_secret(token),
        invited_by=ctx.identity.user_id,
        expires_at=datetime.now(UTC) + INVITE_TTL,
    )
    ctx.session.add(inv)
    await ctx.session.flush()
    await ctx.session.refresh(inv)
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="invitation.created",
        resource_type="invitation",
        resource_id=inv.id,
        details={"email": inv.email, "role": inv.role_key},
        ip_address=ctx.ip,
    )
    emailed = await _email_invitation(ctx, inv, token)
    return InvitationCreated(**InvitationOut.model_validate(inv).model_dump(), accept_token=token, emailed=emailed)


async def _email_invitation(ctx: OrgDep, inv: Invitation, token: str) -> bool:
    settings = get_settings()
    if not email.enabled(settings):
        return False
    org_name = await ctx.session.scalar(select(Organization.name).where(Organization.id == ctx.org_id))
    inviter = await ctx.session.scalar(select(User.display_name).where(User.id == ctx.identity.user_id))
    link = f"{settings.public_base_url.rstrip('/')}/accept/#token={token}"
    role = BUILTIN_ROLES[inv.role_key].name if inv.role_key in BUILTIN_ROLES else inv.role_key
    return await email.enqueue(
        ctx.session,
        org_id=ctx.org_id,
        kind="invitation",
        to=inv.email,
        subject=f"You are invited to {org_name} on {settings.brand_name}"[:200],
        body=(
            f"{inviter or 'A teammate'} invited you to join {org_name} as {role}.\n\n"
            f"Accept the invitation (sign in with {inv.email}):\n{link}\n\n"
            f"The link works once and expires on {inv.expires_at:%d %B %Y}. "
            "If you did not expect this, you can ignore this email."
        ),
    )


@router.get("/invitations", response_model=Page[InvitationOut])
async def list_invitations(
    ctx: OrgDep,
    cursor: str | None = None,
    limit: int = Query(50, ge=1, le=200),
    status: Literal["pending", "accepted"] | None = None,
) -> Page[InvitationOut]:
    ctx.require(P.MEMBERS_READ)
    stmt = select(Invitation)
    if status == "accepted":
        stmt = stmt.where(Invitation.accepted_at.is_not(None))
    elif status == "pending":
        stmt = stmt.where(
            Invitation.accepted_at.is_(None), Invitation.revoked_at.is_(None), Invitation.expires_at > func.now()
        )
    total = await count(ctx.session, stmt)
    items, nxt = await paginate(ctx.session, stmt, Invitation, cursor=cursor, limit=limit)
    return Page[InvitationOut](items=[InvitationOut.model_validate(i) for i in items], next_cursor=nxt, total=total)


async def _pending_invitation(session: SessionDep, invitation_id: uuid.UUID, org_id: uuid.UUID) -> Invitation:
    # Both transitions must recheck the same tenant row after acquiring the lock.
    # find_invitation is an earlier, unlocked lookup used only to establish tenant context.
    inv = await session.scalar(
        # Lock both rows so a concurrent soft delete cannot slip between this check and the grant.
        select(Invitation)
        .join(Organization, Organization.id == Invitation.organization_id)
        .where(
            Invitation.id == invitation_id,
            Invitation.organization_id == org_id,
            Organization.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if inv is None or inv.revoked_at or inv.accepted_at or inv.expires_at <= datetime.now(UTC):
        raise NotFound("Invitation")
    return inv


@router.delete("/invitations/{invitation_id}", status_code=204)
async def revoke_invitation(invitation_id: uuid.UUID, ctx: OrgDep) -> None:
    ctx.require(P.MEMBERS_MANAGE)
    inv = await _pending_invitation(ctx.session, invitation_id, ctx.org_id)
    _check_grant(ctx, inv.role_key)
    inv.revoked_at = datetime.now(UTC)
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="invitation.revoked",
        resource_type="invitation",
        resource_id=inv.id,
        details={"email": inv.email},
        ip_address=ctx.ip,
    )


class AcceptIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class AcceptOut(BaseModel):
    organization_id: uuid.UUID
    role_key: str


@router.post("/invitations/accept", response_model=AcceptOut)
async def accept_invitation(body: AcceptIn, session: SessionDep, identity: IdentityDep) -> AcceptOut:
    if identity.kind != "user":
        raise Forbidden("user_session")
    row = (
        (await session.execute(text("SELECT * FROM acf.find_invitation(:h)"), {"h": hash_secret(body.token)}))
        .mappings()
        .first()
    )
    now = datetime.now(UTC)
    if row is None or row["revoked_at"] or row["accepted_at"] or row["expires_at"] < now:
        raise NotFound("Invitation")
    if row["email"] != (identity.email or ""):
        raise Forbidden("invitation:email_mismatch")
    org_id = row["organization_id"]
    await _bind(session, org=org_id, user=identity.user_id, principal=identity.principal)
    inv = await _pending_invitation(session, row["id"], org_id)
    inv.accepted_at = datetime.now(UTC)
    # Separate valid links for one address must never overwrite an existing role.
    await session.execute(
        insert(Membership)
        .values(organization_id=org_id, user_id=identity.user_id, role_key=inv.role_key)
        .on_conflict_do_nothing(index_elements=[Membership.organization_id, Membership.user_id])
    )
    role = (
        await session.execute(
            select(Membership.role_key).where(
                Membership.organization_id == org_id, Membership.user_id == identity.user_id
            )
        )
    ).scalar_one()
    await record(
        session,
        org_id=org_id,
        actor=Actor("user", str(identity.user_id)),
        action="invitation.accepted",
        resource_type="invitation",
        resource_id=inv.id,
        details={"role": role},
    )
    return AcceptOut(organization_id=org_id, role_key=role)


# ------------------------------------------------------------------ API keys
class ApiKeyCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=120)
    role_key: str
    expires_in_days: int | None = Field(default=90, ge=1, le=365)


class ApiKeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    prefix: str
    role_key: str
    created_at: datetime
    expires_at: datetime | None
    last_used_at: datetime | None
    revoked_at: datetime | None


class ApiKeyCreated(ApiKeyOut):
    key: str  # returned once, never stored


@router.post("/api-keys", status_code=201, response_model=ApiKeyCreated)
async def create_api_key(body: ApiKeyCreate, ctx: OrgDep) -> ApiKeyCreated:
    ctx.require(P.APIKEYS_MANAGE)
    _check_grant(ctx, body.role_key)
    if ctx.identity.kind != "user":
        raise Forbidden("user_session")  # keys cannot mint keys
    active = await ctx.session.scalar(select(func.count()).select_from(ApiKey).where(ApiKey.revoked_at.is_(None)))
    await entitlements.require(ctx.session, ctx.org_id, "api_keys", active or 0)
    full, prefix, digest = generate_api_key()
    key = ApiKey(
        organization_id=ctx.org_id,
        name=body.name,
        prefix=prefix,
        secret_hash=digest,
        role_key=body.role_key,
        scopes=[],
        created_by=ctx.identity.user_id,
        expires_at=datetime.now(UTC) + timedelta(days=body.expires_in_days) if body.expires_in_days else None,
    )
    ctx.session.add(key)
    await ctx.session.flush()
    await ctx.session.refresh(key)
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="api_key.created",
        resource_type="api_key",
        resource_id=key.id,
        details={"name": key.name, "role": key.role_key, "prefix": prefix},
        ip_address=ctx.ip,
    )
    return ApiKeyCreated(**ApiKeyOut.model_validate(key).model_dump(), key=full)


@router.get("/api-keys", response_model=list[ApiKeyOut])
async def list_api_keys(ctx: OrgDep, offset: Offset = 0, limit: ListLimit = 200) -> list[ApiKeyOut]:
    ctx.require(P.APIKEYS_MANAGE)
    keys = (
        await ctx.session.execute(
            select(ApiKey)
            .where(ApiKey.organization_id == ctx.org_id)
            .order_by(ApiKey.created_at.desc(), ApiKey.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).scalars()
    return [ApiKeyOut.model_validate(k) for k in keys]


@router.delete("/api-keys/{key_id}", status_code=204)
async def revoke_api_key(key_id: uuid.UUID, ctx: OrgDep) -> None:
    ctx.require(P.APIKEYS_MANAGE)
    key = (
        await ctx.session.execute(
            select(ApiKey).where(ApiKey.organization_id == ctx.org_id, ApiKey.id == key_id).with_for_update()
        )
    ).scalar_one_or_none()
    if key is None:
        raise NotFound("API key")
    _check_grant(ctx, key.role_key)
    if key.revoked_at is not None:
        return
    key.revoked_at = datetime.now(UTC)
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="api_key.revoked",
        resource_type="api_key",
        resource_id=key.id,
        details={"name": key.name},
        ip_address=ctx.ip,
    )
