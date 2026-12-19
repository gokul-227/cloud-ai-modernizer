"""Tenant provider storage. Only attach credentials to a local copy of settings."""

import uuid

from sqlalchemy import ForeignKey, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from acf.config import Settings
from acf.db import Base
from acf.domains.integrations.secrets_box import SecretsBoxError, open_token
from acf.domains.review.gateway import Provider
from acf.domains.review.models import Review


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


async def scoped_settings(session: AsyncSession, org: uuid.UUID, settings: Settings) -> Settings:
    scoped = settings.model_copy()
    available = []
    for row in await entries(session, org):
        try:
            available.append(row.provider(settings))
        except SecretsBoxError:
            continue
    scoped._org_providers = tuple(available)
    if not available and scoped.platform_ai_fallback:
        used = await session.scalar(
            select(func.count())
            .select_from(Review)
            .where(
                Review.organization_id == org,
                Review.status == "completed",
                Review.coverage["ai"]["used"].as_boolean().is_(True),
            )
        )
        if (used or 0) >= scoped.trial_ai_reviews:
            scoped.platform_ai_fallback = False
            scoped._trial_exhausted = True
    return scoped
