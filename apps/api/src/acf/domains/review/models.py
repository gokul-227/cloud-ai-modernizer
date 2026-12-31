"""Product review: sources the customer provides and reviews computed from them.

A *source* is any input about the product: a requirements document, an uploaded code archive or
a public Git repository snapshot. A *review* analyses all sources of a project and records
*findings* in nine areas, each with evidence and a recommendation.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from acf.db import Base, TimestampMixin

AREAS = (
    "requirements",
    "architecture",
    "cloud",
    "features",
    "bugs",
    "security",
    "code_quality",
    "performance",
    "cost",
)
SEVERITIES = ("critical", "high", "medium", "low", "info")


def _project_fk(name: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["organization_id", "project_id"], ["projects.organization_id", "projects.id"], ondelete="CASCADE", name=name
    )


class ProductSource(TimestampMixin, Base):
    __tablename__ = "product_sources"
    __table_args__ = (
        UniqueConstraint("organization_id", "id", name="uq_product_sources_org_id"),
        _project_fk("fk_sources_project"),
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    kind: Mapped[str] = mapped_column(String(32))  # requirements | archive | git
    name: Mapped[str] = mapped_column(String(300))
    content: Mapped[str | None] = mapped_column(Text)  # requirements text
    storage_key: Mapped[str | None] = mapped_column(String(300))  # archive blob
    origin_url: Mapped[str | None] = mapped_column(String(500))
    sha256: Mapped[str | None] = mapped_column(String(64))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    stats: Mapped[dict[str, object]] = mapped_column(JSONB, default=dict)
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))


class Review(TimestampMixin, Base):
    __tablename__ = "reviews"
    __table_args__ = (
        UniqueConstraint("organization_id", "id", name="uq_reviews_org_id"),
        _project_fk("fk_reviews_project"),
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    status: Mapped[str] = mapped_column(String(16), default="queued")  # queued|running|completed|failed
    stage: Mapped[str | None] = mapped_column(String(64))
    product_stage: Mapped[str] = mapped_column(String(16), default="unknown")  # idea|early|growth|mature|unknown
    target_cloud: Mapped[str | None] = mapped_column(String(16))  # aws|azure|gcp|undecided
    source_ids: Mapped[list[str]] = mapped_column(JSONB, default=list)
    profile: Mapped[dict[str, object]] = mapped_column(JSONB, default=dict)
    scores: Mapped[dict[str, object]] = mapped_column(JSONB, default=dict)
    overall_score: Mapped[float | None] = mapped_column(Float)
    summary: Mapped[str | None] = mapped_column(Text)
    coverage: Mapped[dict[str, object]] = mapped_column(JSONB, default=dict)
    error: Mapped[str | None] = mapped_column(Text)
    requested_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Finding(TimestampMixin, Base):
    __tablename__ = "review_findings"
    __table_args__ = (
        UniqueConstraint("organization_id", "id", name="uq_review_findings_org_id"),
        ForeignKeyConstraint(
            ["organization_id", "review_id"],
            ["reviews.organization_id", "reviews.id"],
            ondelete="CASCADE",
            name="fk_findings_review",
        ),
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    review_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    area: Mapped[str] = mapped_column(String(32))
    severity: Mapped[str] = mapped_column(String(16))
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text)
    recommendation: Mapped[str] = mapped_column(Text)
    rule_id: Mapped[str] = mapped_column(String(100))
    origin: Mapped[str] = mapped_column(String(16))  # analyzer | ai
    confidence: Mapped[float] = mapped_column(Float, default=1.0)
    effort: Mapped[str | None] = mapped_column(String(8))  # S|M|L
    evidence: Mapped[list[dict[str, object]]] = mapped_column(JSONB, default=list)
    status: Mapped[str] = mapped_column(String(16), default="open")  # open|accepted|dismissed|fixed
    status_reason: Mapped[str | None] = mapped_column(Text)
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), default=None
    )
    due_date: Mapped[date | None] = mapped_column(Date, default=None)


class FindingComment(Base):
    """A note on a finding from a member of the organization (ASM-F-019). Plain text, rendered escaped."""

    __tablename__ = "finding_comments"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "finding_id"],
            ["review_findings.organization_id", "review_findings.id"],
            ondelete="CASCADE",
            name="fk_finding_comments_finding",
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE")
    )
    finding_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    author_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SourceIndex(Base):
    __tablename__ = "source_indexes"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "source_id"],
            ["product_sources.organization_id", "product_sources.id"],
            ondelete="CASCADE",
            name="fk_index_source",
        ),
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    source_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    payload: Mapped[dict[str, object]] = mapped_column(JSONB)


class MigrationPlan(TimestampMixin, Base):
    __tablename__ = "migration_plans"
    __table_args__ = (
        UniqueConstraint("organization_id", "project_id", "version", name="uq_plan_version"),
        _project_fk("fk_plan_project"),
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    version: Mapped[int] = mapped_column(Integer)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    cloud: Mapped[str] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(12), default="draft")
    payload: Mapped[dict[str, object]] = mapped_column(JSONB)


class PlanItemProgress(Base):
    """One status change of a plan component (ASM-F-073). Append-only: the newest row is the current status."""

    __tablename__ = "plan_item_progress"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "project_id", "plan_version"],
            ["migration_plans.organization_id", "migration_plans.project_id", "migration_plans.version"],
            ondelete="CASCADE",
            name="fk_plan_progress_plan",
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE")
    )
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    plan_version: Mapped[int] = mapped_column(Integer)
    component_id: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(12))
    note: Mapped[str | None] = mapped_column(Text)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
