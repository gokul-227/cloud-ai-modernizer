"""Tenant provider storage. Only attach credentials to a local copy of settings."""

import uuid

from sqlalchemy import ForeignKey, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from acf.config import Settings
from acf.db import Base
from acf.domains.billing import entitlements
from acf.domains.integrations.secrets_box import SecretsBoxError, open_token
from acf.domains.review.gateway import Provider


class AIProvider(Base):
    __tablename__ = "ai_providers"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    priority: Mapped[int]
    kind: Mapped[str]
    base_url: Mapped[str]
    model: Mapped[str]
    sealed_key: Mapped[str | None]
    last_four: Mapped[str | None]

    def provider(self, settings: Settings) -> Provider:
        key = open_token(settings, self.sealed_key, "api_key") if self.sealed_key else ""
        return Provider(self.kind, self.base_url, key, self.model, str(self.id), settings.allow_private_ai_urls)


async def entries(session: AsyncSession, org: uuid.UUID) -> list[AIProvider]:
    return list(
        await session.scalars(select(AIProvider).where(AIProvider.organization_id == org).order_by(AIProvider.priority))
    )


async def scoped_settings(
    session: AsyncSession,
    org: uuid.UUID,
    settings: Settings,
    *,
    review_id: uuid.UUID | None = None,
    followup: bool = False,
) -> Settings:
    scoped = settings.model_copy()
    available = []
    for row in await entries(session, org):
        try:
            available.append(row.provider(settings))
        except SecretsBoxError:
            continue
    scoped._org_providers = tuple(available)
    scoped._platform_used = False
    if available:
        # Policy (ASM-F-005): an organization with its own provider never has its code sent to the
        # platform's shared providers, not even when its own provider fails. Platform keys serve only the trial.
        scoped.platform_ai_fallback = False
    if scoped.platform_ai_fallback:
        # The trial belongs to the person who created this organization and is shared by every organization
        # they created (acf.trial_used); the lock serialises reservations for that person.
        if review_id:
            holder = await session.scalar(text("SELECT acf.trial_holder()"))
            await session.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"), {"key": f"trial:{holder}"}
            )
        params = {"org": org, "rid": review_id}
        # A follow-up may finish a review that already consumed its slot.
        consumed = review_id and await session.scalar(
            text("SELECT 1 FROM review_trial WHERE organization_id=:org AND review_id=:rid AND expires_at IS NULL"),
            params,
        )
        if consumed:
            return scoped
        # Trial counted per person across the organisations they created (acf.trial_used, owner decision
        # 2026-12-25), capped by the plan's trial limit when the plan sets one (None = no plan cap).
        used = await session.scalar(text("SELECT acf.trial_used()"))
        plan_cap = await entitlements.limit(session, org, "trial_ai_reviews")
        cap = scoped.trial_ai_reviews if plan_cap is None else min(scoped.trial_ai_reviews, plan_cap)
        if followup or (used or 0) >= cap:
            scoped.platform_ai_fallback = False
            scoped._trial_exhausted = not available
        elif review_id:
            await session.execute(
                text("""INSERT INTO review_trial(organization_id,review_id,expires_at)
                VALUES(:org,:rid,now()+interval '30 minutes')
                ON CONFLICT (organization_id,review_id) DO UPDATE SET expires_at=excluded.expires_at
                WHERE review_trial.expires_at IS NOT NULL"""),
                params,
            )
    return scoped


async def trial_used(session: AsyncSession, org: uuid.UUID) -> int:
    """Trial reviews counted for the organization (completed or in flight), for display."""
    used = await session.scalar(
        text("""
        SELECT count(*) FROM (
          SELECT review_id FROM review_trial WHERE organization_id=:org
            AND (expires_at IS NULL OR expires_at>now())
          UNION
          SELECT id FROM reviews WHERE organization_id=:org AND status='completed'
            AND coverage->'ai'->>'used'='true' AND coverage->'ai'->>'platform' IS NULL
        ) AS assisted"""),
        {"org": org},
    )
    return int(used or 0)


async def finish_trial(session: AsyncSession, org: uuid.UUID, rid: uuid.UUID, used: bool) -> None:
    """Commit a successful trial slot in the same transaction as its report, or release it."""
    params = {"org": org, "rid": rid}
    if used:
        claimed = await session.scalar(
            text("""UPDATE review_trial SET expires_at=NULL
            WHERE organization_id=:org AND review_id=:rid AND (expires_at IS NULL OR expires_at>now())
            RETURNING review_id"""),
            params,
        )
        if not claimed:
            raise RuntimeError("AI review reservation expired")
    else:
        await session.execute(
            text("""DELETE FROM review_trial WHERE organization_id=:org AND review_id=:rid
            AND expires_at IS NOT NULL"""),
            params,
        )
