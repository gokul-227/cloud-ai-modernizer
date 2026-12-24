"""A person's own account: download their personal data and delete their account (GDPR Art. 15, 17, 20).

Organizations are the customer's data and are exported/deleted by their owners; this module covers the
person. Deleting an account is refused while the person is the only owner of an active organization
(transfer ownership or delete the organization first), so a deletion never orphans a customer's data.
On deletion the person leaves every organization exactly like `DELETE /members/me` (role assignments,
Slack links, audit event per organization), then the user row is pseudonymized: email, name and the
sign-in subject are replaced, so the person can no longer be identified or sign in to this account.
Audit events keep the opaque user id (tamper-evident chain; legitimate interest in security records).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from acf.api.deps import IdentityDep, SessionDep, member_context
from acf.auth import Identity
from acf.db import set_tenant_context
from acf.domains.audit.models import AuditEvent
from acf.domains.audit.service import record
from acf.domains.identity.models import ApiKey, User
from acf.domains.integrations import slack_links
from acf.domains.tenancy.models import Invitation, Membership, Organization, RoleAssignment
from acf.errors import Conflict, ProblemError

router = APIRouter(prefix="/api/v1", tags=["account"])

EXPORT_AUDIT_LIMIT = 5000
CONFIRM_PHRASE = "DELETE"


def _user_id(identity: Identity) -> uuid.UUID:
    if identity.kind != "user" or identity.user_id is None:
        raise ProblemError(403, "user_required", "Forbidden", "Only a signed-in person can manage their account")
    return identity.user_id


async def _active_memberships(session: AsyncSession, user_id: uuid.UUID) -> list[tuple[Membership, Organization]]:
    rows = (
        await session.execute(
            select(Membership, Organization)
            .join(Organization, Organization.id == Membership.organization_id)
            .where(Membership.user_id == user_id, Organization.deleted_at.is_(None))
            .order_by(Organization.name)
        )
    ).all()
    return [(m, o) for m, o in rows]


@router.get("/me/export")
async def export_my_data(session: SessionDep, identity: IdentityDep) -> JSONResponse:
    """Everything this service holds about the signed-in person, as a JSON download."""
    user_id = _user_id(identity)
    user = (await session.execute(select(User).where(User.id == user_id))).scalar_one()
    organizations: list[dict[str, Any]] = []
    for m, org in await _active_memberships(session, user_id):
        await set_tenant_context(session, org_id=org.id, user_id=user_id)
        keys = (
            await session.execute(select(ApiKey).where(ApiKey.organization_id == org.id, ApiKey.created_by == user_id))
        ).scalars()
        invites = (
            await session.execute(
                select(Invitation).where(Invitation.organization_id == org.id, Invitation.invited_by == user_id)
            )
        ).scalars()
        events = (
            await session.execute(
                select(AuditEvent)
                .where(AuditEvent.organization_id == org.id, AuditEvent.actor_type == "user")
                .where(AuditEvent.actor_id == str(user_id))
                .order_by(AuditEvent.occurred_at.desc())
                .limit(EXPORT_AUDIT_LIMIT)
            )
        ).scalars()
        organizations.append(
            {
                "organization": {"id": str(org.id), "name": org.name, "slug": org.slug},
                "role": m.role_key,
                "joined_at": m.created_at.isoformat(),
                "api_keys_created": [
                    {
                        "name": k.name,
                        "prefix": k.prefix,
                        "role": k.role_key,
                        "scopes": list(k.scopes or []),
                        "expires_at": k.expires_at.isoformat() if k.expires_at else None,
                        "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
                        "revoked_at": k.revoked_at.isoformat() if k.revoked_at else None,
                    }
                    for k in keys
                ],
                "invitations_sent": [
                    {"email": i.email, "role": i.role_key, "created_at": i.created_at.isoformat()} for i in invites
                ],
                "activity": [
                    {
                        "at": e.occurred_at.isoformat(),
                        "action": e.action,
                        "resource_type": e.resource_type,
                        "resource_id": e.resource_id,
                        "ip_address": str(e.ip_address) if e.ip_address else None,
                    }
                    for e in events
                ],
            }
        )
    body = {
        "exported_at": datetime.now(UTC).isoformat(),
        "account": {
            "id": str(user.id),
            "email": user.email,
            "display_name": user.display_name,
            "created_at": user.created_at.isoformat(),
            "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
            "mfa_enabled": user.mfa_enabled,
        },
        "organizations": organizations,
        "notes": (
            "Organization content (projects, reviews, reports) belongs to each organization; its owners can "
            f"export it. Activity lists at most {EXPORT_AUDIT_LIMIT} recent events per organization."
        ),
    }
    return JSONResponse(
        body, headers={"Content-Disposition": 'attachment; filename="ai-software-modernizer-my-data.json"'}
    )


class DeleteAccountIn(BaseModel):
    confirmation: str


class SoleOwnerOut(BaseModel):
    id: uuid.UUID
    name: str


@router.delete("/me", status_code=204)
async def delete_my_account(
    body: DeleteAccountIn, request: Request, session: SessionDep, identity: IdentityDep
) -> None:
    user_id = _user_id(identity)
    if body.confirmation != CONFIRM_PHRASE:
        raise ProblemError(
            422, "confirmation_required", "Confirmation required", f'Send {{"confirmation": "{CONFIRM_PHRASE}"}}'
        )
    ip = request.client.host if request.client else None
    memberships = await _active_memberships(session, user_id)
    # Refuse before changing anything if the person is the only owner anywhere.
    blocking: list[dict[str, str]] = []
    for m, org in memberships:
        if m.role_key != "org_owner":
            continue
        await set_tenant_context(session, org_id=org.id, user_id=user_id)
        await session.execute(select(Organization.id).where(Organization.id == org.id).with_for_update())
        owners = (
            await session.execute(
                select(func.count())
                .select_from(Membership)
                .where(Membership.organization_id == org.id, Membership.role_key == "org_owner")
            )
        ).scalar_one()
        if owners <= 1:
            blocking.append({"id": str(org.id), "name": org.name})
    if blocking:
        raise Conflict(
            "You are the only owner of "
            + ", ".join(o["name"] for o in blocking)
            + ". Make someone else an owner or delete the organization first."
        )
    for m, org in memberships:
        await set_tenant_context(session, org_id=org.id, user_id=user_id)
        ctx = await member_context(session, org_id=org.id, user_id=user_id, ip=ip)
        if ctx is None:
            continue
        await session.execute(
            delete(RoleAssignment).where(RoleAssignment.organization_id == org.id, RoleAssignment.user_id == user_id)
        )
        await session.delete(m)
        await slack_links.remove_user_links(
            session, org_id=org.id, user_id=user_id, actor=ctx.actor, ip=ip, reason="account_deleted"
        )
        await record(
            session,
            org_id=org.id,
            actor=ctx.actor,
            action="member.left",
            resource_type="membership",
            resource_id=user_id,
            details={"reason": "account_deleted"},
            ip_address=ip,
        )
    await set_tenant_context(session, org_id=None, user_id=user_id)
    user = (await session.execute(select(User).where(User.id == user_id))).scalar_one()
    tag = uuid.uuid4().hex
    user.email = f"deleted-{tag}@deleted.invalid"
    user.display_name = "Deleted user"
    user.external_subject = f"deleted:{tag}"
    user.mfa_enabled = False
    user.is_platform_admin = False
    user.last_login_at = None
