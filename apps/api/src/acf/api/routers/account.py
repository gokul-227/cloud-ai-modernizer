"""A person's own account: download their personal data and delete their account (GDPR Art. 15, 17, 20).

Organizations are the customer's data and are exported/deleted by their owners; this module covers the
person. Deleting an account is refused while the person is the only owner of an active organization
(transfer ownership or delete the organization first), so a deletion never orphans a customer's data.
On deletion the person leaves every organization exactly like `DELETE /members/me` (role assignments,
Slack links, audit event per organization), then the user row is pseudonymized: email, name and the
sign-in subject are replaced, invitations addressed to the person's email in their organizations get
the placeholder address, memberships in deleted organizations are removed, and (in WorkOS mode) the
person's identity at WorkOS is deleted so every session ends and a later sign-in starts a new account
deliberately. Audit events are append-only (tamper-evident chain; legitimate interest in security records):
they keep the opaque user id, the IP addresses used and, for invitation events, the invited email.
Platform staff close their staff role in the staff console first.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from acf.api.deps import IdentityDep, SessionDep, SettingsDep, member_context
from acf.auth import Identity
from acf.config import Settings
from acf.db import set_tenant_context
from acf.domains.analytics import service as analytics
from acf.domains.audit.models import AuditEvent
from acf.domains.audit.service import record
from acf.domains.identity.models import ApiKey, User
from acf.domains.integrations import slack_links
from acf.domains.integrations.models import SlackUserLink
from acf.domains.notifications import email
from acf.domains.platform import service as platform
from acf.domains.tenancy.models import Invitation, Membership, Organization, RoleAssignment
from acf.errors import Conflict, ProblemError

router = APIRouter(prefix="/api/v1", tags=["account"])
log = logging.getLogger(__name__)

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


async def _memberships_in_deleted_orgs(session: AsyncSession, user_id: uuid.UUID) -> list[Membership]:
    rows = await session.execute(
        select(Membership)
        .join(Organization, Organization.id == Membership.organization_id)
        .where(Membership.user_id == user_id, Organization.deleted_at.is_not(None))
    )
    return list(rows.scalars())


async def forget_at_identity_provider(settings: Settings, identity: Identity) -> None:
    """Delete the person's WorkOS user: ends every session on every device and drops the email there.
    Without it the old session could sign in again and silently provision a fresh account."""
    if settings.auth_mode != "workos" or not settings.workos_api_key:
        return
    subject = str(identity.claims.get("sub") or "")
    if not subject.startswith("user_"):
        return
    url = f"{settings.workos_issuer}/user_management/users/{subject}"
    headers = {"Authorization": "Bearer " + settings.workos_api_key.get_secret_value()}
    async with httpx.AsyncClient(timeout=12) as client:
        response = await client.delete(url, headers=headers)
    if response.status_code not in (200, 202, 204, 404):
        log.error("workos user delete failed", extra={"status": response.status_code})
        raise ProblemError(
            502,
            "identity_provider_unavailable",
            "Sign-in provider unavailable",
            "Your account was not deleted because the sign-in provider did not respond. Try again in a few minutes.",
        )


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid")
    review_ready: bool


class PreferencesOut(Preferences):
    email_available: bool  # False while no email provider is configured: the setting is saved but unused


@router.get("/me/preferences", response_model=PreferencesOut)
async def get_preferences(session: SessionDep, identity: IdentityDep) -> PreferencesOut:
    user_id = _user_id(identity)
    await set_tenant_context(session, org_id=None, user_id=user_id)
    value = await session.scalar(text("SELECT notify_review_ready FROM users WHERE id=:id"), {"id": user_id})
    return PreferencesOut(review_ready=bool(value), email_available=email.enabled())


@router.put("/me/preferences", response_model=PreferencesOut)
async def set_preferences(body: Preferences, session: SessionDep, identity: IdentityDep) -> PreferencesOut:
    """Opt in or out of the "review ready" email. Invitations are always sent when email is available."""
    user_id = _user_id(identity)
    await set_tenant_context(session, org_id=None, user_id=user_id)
    await session.execute(
        text("UPDATE users SET notify_review_ready=:v WHERE id=:id"), {"v": body.review_ready, "id": user_id}
    )
    return PreferencesOut(review_ready=body.review_ready, email_available=email.enabled())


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
        slack = (
            await session.execute(
                select(SlackUserLink).where(SlackUserLink.organization_id == org.id, SlackUserLink.user_id == user_id)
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
                "slack_accounts_linked": [
                    {"slack_user_id": link.slack_user_id, "linked_at": link.created_at.isoformat()} for link in slack
                ],
            }
        )
    await set_tenant_context(session, org_id=None, user_id=user_id)
    staff_role = await platform.role(session)
    body = {
        "exported_at": datetime.now(UTC).isoformat(),
        "account": {
            "id": str(user.id),
            "email": user.email,
            "display_name": user.display_name,
            "created_at": user.created_at.isoformat(),
            "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
            "mfa_enabled": user.mfa_enabled,
            "platform_staff_role": staff_role,
        },
        "organizations": organizations,
        "notes": (
            "Organization content (projects, reviews, reports) belongs to each organization; its owners can "
            f"export it. Activity lists at most {EXPORT_AUDIT_LIMIT} recent events per organization. "
            "Only organizations that still exist are included; memberships in deleted organizations are not exported."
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
    body: DeleteAccountIn, request: Request, session: SessionDep, identity: IdentityDep, settings: SettingsDep
) -> None:
    user_id = _user_id(identity)
    if body.confirmation != CONFIRM_PHRASE:
        raise ProblemError(
            422, "confirmation_required", "Confirmation required", f'Send {{"confirmation": "{CONFIRM_PHRASE}"}}'
        )
    ip = request.client.host if request.client else None
    await set_tenant_context(session, org_id=None, user_id=user_id)
    if await platform.role(session):
        raise Conflict(
            "You are platform staff. Ask another staff owner to close your staff role in the staff console, "
            "then delete your account."
        )
    old_email = (await session.execute(select(User.email).where(User.id == user_id))).scalar_one()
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
    tag = uuid.uuid4().hex
    placeholder = f"deleted-{tag}@deleted.invalid"
    for _m, org in memberships:
        await set_tenant_context(session, org_id=org.id, user_id=user_id)
        await session.execute(
            update(Invitation)
            .where(Invitation.organization_id == org.id, func.lower(Invitation.email) == old_email.lower())
            .values(email=placeholder)
        )
    for gone in await _memberships_in_deleted_orgs(session, user_id):
        await set_tenant_context(session, org_id=gone.organization_id, user_id=user_id)
        await session.execute(
            delete(RoleAssignment).where(
                RoleAssignment.organization_id == gone.organization_id, RoleAssignment.user_id == user_id
            )
        )
        await session.delete(gone)
    await set_tenant_context(session, org_id=None, user_id=user_id)
    user = (await session.execute(select(User).where(User.id == user_id))).scalar_one()
    user.email = placeholder
    user.display_name = "Deleted user"
    user.external_subject = f"deleted:{tag}"
    user.mfa_enabled = False
    user.is_platform_admin = False
    user.last_login_at = None
    await session.flush()
    await analytics.forget_user(session)
    # Last: if the provider call fails the transaction rolls back and nothing was deleted.
    await forget_at_identity_provider(settings, identity)
