"""Private project plans, never included in staff or public report responses."""

import asyncio
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select, text

from acf.api.deps import OrgDep, SettingsDep
from acf.domains.audit.service import record
from acf.domains.identity.models import User
from acf.domains.review import effort, planning, starter
from acf.domains.review.models import Finding, MigrationPlan, PlanItemProgress, ProductSource, Review, SourceIndex
from acf.domains.review.planning import Cloud, Row, Strategy
from acf.errors import Conflict, Forbidden, NotFound
from acf.rbac import P

from .repository import snapshot
from .reviews import _project

router = APIRouter(prefix="/api/v1/projects/{project_id}/plans", tags=["Migration plans"])


class Generate(BaseModel):
    cloud: Cloud


class Edit(BaseModel):
    revision: int
    component: str
    wave: int = Field(ge=1, le=100)
    strategy: Strategy
    notes: str = Field(max_length=2000)


ProgressStatus = Literal["not_started", "in_progress", "done", "blocked"]


class ProgressIn(BaseModel):
    status: ProgressStatus
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] | None = None


class Approve(BaseModel):
    revision: int
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


async def access(project_id: uuid.UUID, ctx: OrgDep, response: Response) -> Row:
    response.headers["Cache-Control"] = "private, no-store"
    project = await _project(ctx, project_id)
    await ctx.require_scoped(P.PROJECT_READ, workspace_id=project.workspace_id, project_id=project_id)
    member = ctx.identity.kind == "user"
    try:
        await ctx.require_scoped(P.REPO_ANALYZE, workspace_id=project.workspace_id, project_id=project_id)
        edit = member
    except Forbidden:
        edit = False
    try:
        await ctx.require_scoped(P.MIGRATION_MANAGE, workspace_id=project.workspace_id, project_id=project_id)
        track = member
    except Forbidden:
        track = False
    return dict(can_edit=edit, can_approve=member and ctx.role_key in {"org_owner", "org_admin"}, can_track=track)


Access = Annotated[Row, Depends(access)]


def serialize(plan: MigrationPlan) -> Row:
    data: Row = dict(**plan.payload, version=plan.version, revision=plan.revision, cloud=plan.cloud, status=plan.status)
    data["wave_risk"] = planning.wave_risk(data.get("components") or [])  # follows waves edited by hand
    data["effort_ranges"] = effort.ranges(data.get("components") or [])  # follows the coefficients file
    return data


async def save(ctx: OrgDep, plan: MigrationPlan, action: str, details: Row) -> Row:
    await ctx.session.flush()
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="plan." + action,
        resource_type="migration_plan",
        resource_id=plan.id,
        details=dict(version=plan.version, revision=plan.revision, **details),
        ip_address=ctx.ip,
    )
    from acf.domains.integrations import slack_bot

    slack_bot.queue_plan(ctx.org_id, plan.project_id, plan.version, action)
    return serialize(plan)


@router.get("")
async def read(project_id: uuid.UUID, ctx: OrgDep, rights: Access, version: int | None = None) -> Row:
    scope = (MigrationPlan.organization_id == ctx.org_id, MigrationPlan.project_id == project_id)
    versions = list(
        await ctx.session.scalars(select(MigrationPlan.version).where(*scope).order_by(MigrationPlan.version.desc()))
    )
    plan = None
    if versions or version is not None:
        plan = await get_plan(ctx, project_id, version if version is not None else versions[0])
    return dict(**rights, versions=versions, plan=serialize(plan) if plan else None)


@router.post("")
async def generate(project_id: uuid.UUID, ctx: OrgDep, settings: SettingsDep, rights: Access, body: Generate) -> Row:
    if not rights["can_edit"]:
        raise Forbidden(P.REPO_ANALYZE)
    review = await ctx.session.scalar(
        select(Review)
        .where(Review.organization_id == ctx.org_id, Review.project_id == project_id, Review.status == "completed")
        .order_by(Review.finished_at.desc(), Review.id.desc())
        .limit(1)
    )
    sources = (
        select(ProductSource)
        .where(
            ProductSource.organization_id == ctx.org_id,
            ProductSource.project_id == project_id,
            ProductSource.storage_key.is_not(None),
        )
        .order_by(ProductSource.created_at.desc(), ProductSource.id.desc())
    )
    src = await ctx.session.scalar(
        sources.join(
            SourceIndex,
            (SourceIndex.organization_id == ProductSource.organization_id)
            & (SourceIndex.source_id == ProductSource.id),
        ).limit(1)
    )
    profile = review.profile if review else {}
    if src and (not review or str(src.id) not in review.source_ids):
        if not review or not profile.get("current_architecture") or src.created_at > review.created_at:
            profile = {}
        else:
            src = None
    if not src and review and review.source_ids:
        src = await ctx.session.scalar(
            sources.where(ProductSource.id.in_([uuid.UUID(s) for s in review.source_ids])).limit(1)
        )
    index = await ctx.session.get(SourceIndex, (ctx.org_id, src.id)) if src else None
    snap = None
    if src:
        try:
            snap = await asyncio.to_thread(snapshot, settings, src)
        except NotFound:
            if not profile:
                raise
    findings: list[Row] = []
    if review and profile:
        rows = await ctx.session.execute(
            select(Finding.severity, Finding.status, Finding.evidence).where(
                Finding.organization_id == ctx.org_id,
                Finding.review_id == review.id,
                Finding.status == "open",
                Finding.severity.in_(("critical", "high")),
            )
        )
        findings = [dict(severity=s, status=st, evidence=ev) for s, st, ev in rows]
    payload = await asyncio.to_thread(
        planning.build, body.cloud, profile, snap, index.payload if index else {}, findings
    )
    if not payload["components"]:
        raise Conflict("No components found. Run a review or index an archive with application code.")
    payload.update(source_id=str(src.id) if src else None, review_id=str(review.id) if review and profile else None)
    await ctx.session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": f"plan:{project_id}"})
    latest = await ctx.session.scalar(
        select(MigrationPlan.version)
        .where(MigrationPlan.organization_id == ctx.org_id, MigrationPlan.project_id == project_id)
        .order_by(MigrationPlan.version.desc())
        .limit(1)
    )
    plan = MigrationPlan(
        organization_id=ctx.org_id, project_id=project_id, version=(latest or 0) + 1, cloud=body.cloud, payload=payload
    )
    ctx.session.add(plan)
    return await save(ctx, plan, "generated", dict(cloud=body.cloud))


async def get_plan(ctx: OrgDep, project_id: uuid.UUID, version: int, revision: int | None = None) -> MigrationPlan:
    stmt = select(MigrationPlan).where(
        MigrationPlan.organization_id == ctx.org_id,
        MigrationPlan.project_id == project_id,
        MigrationPlan.version == version,
    )
    plan = await ctx.session.scalar(stmt.with_for_update() if revision is not None else stmt)
    if not plan:
        raise NotFound("Migration plan")
    if revision is not None:
        if plan.status != "draft" or plan.revision != revision:
            raise Conflict("Plan changed or approved. Reload before continuing.")
        plan.revision += 1
    return plan


@router.patch("/{version}")
async def edit(project_id: uuid.UUID, version: int, ctx: OrgDep, rights: Access, body: Edit) -> Row:
    if not rights["can_edit"]:
        raise Forbidden(P.REPO_ANALYZE)
    plan = await get_plan(ctx, project_id, version, body.revision)
    payload = serialize(plan)
    rows = payload["components"]
    current = next((c for c in rows if c["id"] == body.component), None)
    if not current:
        raise NotFound("Component")
    changes = body.model_dump(exclude={"revision", "component"})
    moved = current["cycle"] or [body.component]
    updated = [dict(c, **changes) if c == current else dict(c, wave=body.wave) if c["id"] in moved else c for c in rows]
    plan.payload = {**plan.payload, "components": updated}
    return await save(
        ctx,
        plan,
        "edited",
        dict(
            component=body.component,
            wave=body.wave,
            strategy=body.strategy,
            notes_changed=current["notes"] != body.notes,
        ),
    )


@router.post("/{version}/approve")
async def approve(project_id: uuid.UUID, version: int, ctx: OrgDep, rights: Access, body: Approve) -> Row:
    if not rights["can_approve"]:
        raise Forbidden("Owner or admin")
    plan = await get_plan(ctx, project_id, version, body.revision)
    plan.status = "approved"
    plan.payload = {**plan.payload, "reason": body.reason}
    return await save(ctx, plan, "approved", dict(reason=body.reason))


@router.get("/{version}/terraform")
async def preview(project_id: uuid.UUID, version: int, ctx: OrgDep, rights: Access) -> dict[str, str]:
    data = serialize(await get_plan(ctx, project_id, version))
    return starter.files(data["cloud"], data["components"])


@router.get("/{version}/export/{fmt}")
async def download(
    project_id: uuid.UUID, version: int, fmt: Literal["md", "csv", "zip"], ctx: OrgDep, rights: Access
) -> Response:
    data = serialize(await get_plan(ctx, project_id, version))
    content = (
        starter.archive(starter.files(data["cloud"], data["components"]))
        if fmt == "zip"
        else planning.export(data, fmt == "md")
    )
    return Response(
        content,
        media_type={"zip": "application/zip", "md": "text/markdown", "csv": "text/csv"}[fmt],
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="plan-{version}.{fmt}"',
        },
    )


async def _progress(ctx: OrgDep, project_id: uuid.UUID, plan: MigrationPlan) -> Row:
    """Current status per component (newest log row), % done per wave and overall, and recent history."""
    rows = (
        await ctx.session.execute(
            select(PlanItemProgress, User.display_name)
            .outerjoin(User, User.id == PlanItemProgress.actor_id)
            .where(
                PlanItemProgress.organization_id == ctx.org_id,
                PlanItemProgress.project_id == project_id,
                PlanItemProgress.plan_version == plan.version,
            )
            .order_by(PlanItemProgress.created_at.desc(), PlanItemProgress.id.desc())
            .limit(2000)
        )
    ).all()
    events: list[Row] = [
        dict(
            component=r.component_id,
            status=r.status,
            note=r.note,
            actor=name,
            at=r.created_at.isoformat(),
        )
        for r, name in rows
    ]
    current: dict[str, Row] = {}
    for e in events:
        current.setdefault(e["component"], e)
    components = serialize(plan).get("components") or []
    waves: dict[int, Row] = {}
    for c in components:
        w = waves.setdefault(c["wave"], dict(wave=c["wave"], total=0, done=0, in_progress=0, blocked=0))
        w["total"] += 1
        state = current.get(c["id"], {}).get("status", "not_started")
        if state in ("done", "in_progress", "blocked"):
            w[state] += 1
    wave_rows = [dict(w, percent=round(100 * w["done"] / w["total"])) for _, w in sorted(waves.items())]
    total = sum(w["total"] for w in wave_rows)
    done = sum(w["done"] for w in wave_rows)
    return dict(
        version=plan.version,
        tracking=plan.status == "approved",
        items=current,
        waves=wave_rows,
        percent=round(100 * done / total) if total else 0,
        history=events[:200],
    )


@router.get("/{version}/progress")
async def progress(project_id: uuid.UUID, version: int, ctx: OrgDep, rights: Access) -> Row:
    return await _progress(ctx, project_id, await get_plan(ctx, project_id, version))


@router.patch("/{version}/items/{item}")
async def set_progress(
    project_id: uuid.UUID, version: int, item: str, body: ProgressIn, ctx: OrgDep, rights: Access
) -> Row:
    project = await _project(ctx, project_id)
    await ctx.require_scoped(P.MIGRATION_MANAGE, workspace_id=project.workspace_id, project_id=project_id)
    if ctx.identity.kind != "user":
        raise Forbidden("user_session")
    plan = await get_plan(ctx, project_id, version)
    if plan.status != "approved":
        raise Conflict("Approve the plan before tracking progress.")
    if not any(c["id"] == item for c in serialize(plan).get("components") or []):
        raise NotFound("Component")
    ctx.session.add(
        PlanItemProgress(
            organization_id=ctx.org_id,
            project_id=project_id,
            plan_version=version,
            component_id=item,
            status=body.status,
            note=body.note or None,
            actor_id=ctx.identity.user_id,
        )
    )
    await ctx.session.flush()
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="plan.progress",
        resource_type="migration_plan",
        resource_id=plan.id,
        details=dict(version=version, component=item, status=body.status),
        ip_address=ctx.ip,
    )
    return await _progress(ctx, project_id, plan)
