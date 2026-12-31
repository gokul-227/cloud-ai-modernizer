"""Review report export (Markdown / HTML / JSON) and revocable read-only share links."""

from __future__ import annotations

import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Query, Request
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from acf.api.common import ListLimit, Offset
from acf.api.deps import OrgDep, SessionDep, _bind
from acf.domains.audit.service import Actor, record
from acf.domains.platform.service import feature_enabled
from acf.domains.review import lineage, report
from acf.domains.review.analyzers.data import columns as column_lineage
from acf.domains.review.models import Finding, Review
from acf.domains.review.shares import MAX_DAYS, ReviewShare, new_token, token_hash
from acf.domains.tenancy.models import Organization
from acf.domains.workspace.models import Project
from acf.errors import Forbidden, NotFound, ProblemError
from acf.rbac import P

router = APIRouter(prefix="/api/v1", tags=["reports"])

MEDIA = {"md": "text/markdown; charset=utf-8", "html": "text/html; charset=utf-8", "json": "application/json"}


async def _load(session: AsyncSession, review_id: uuid.UUID) -> tuple[Review, Project]:
    rv = (await session.execute(select(Review).where(Review.id == review_id))).scalar_one_or_none()
    if rv is None:
        raise NotFound("Review")
    p = (await session.execute(select(Project).where(Project.id == rv.project_id))).scalar_one_or_none()
    if p is None:
        raise NotFound("Review")
    return rv, p


async def _readable(ctx: OrgDep, review_id: uuid.UUID) -> tuple[Review, Project]:
    """reports:read or project:read (org role or scoped to the workspace/project)."""
    rv, p = await _load(ctx.session, review_id)
    try:
        await ctx.require_scoped(P.REPORTS_READ, workspace_id=p.workspace_id, project_id=p.id)
    except Forbidden:
        await ctx.require_scoped(P.PROJECT_READ, workspace_id=p.workspace_id, project_id=p.id)
    return rv, p


async def _report(session: AsyncSession, rv: Review, p: Project) -> dict[str, object]:
    findings = list((await session.execute(select(Finding).where(Finding.review_id == rv.id))).scalars())
    return report.build(rv, p, findings)


def _slug(name: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (name or "review").lower()).strip("-")[:60] or "review"


def _html_response(body: str, diagrams: bool, **headers: str) -> HTMLResponse:
    return HTMLResponse(
        body,
        headers={
            "Content-Security-Policy": report.csp(diagrams),
            "Referrer-Policy": "no-referrer",
            "X-Robots-Tag": "noindex, nofollow",
            **headers,
        },
    )


@router.get("/reviews/{review_id}/export")
async def export_review(
    review_id: uuid.UUID,
    ctx: OrgDep,
    format: Literal["md", "html", "json"] = Query("html"),
    diagrams: bool = Query(True, description="HTML only: render Mermaid via a pinned CDN script"),
) -> Response:
    rv, p = await _readable(ctx, review_id)
    if rv.status != "completed":
        raise ProblemError(409, "review_not_completed", "Only completed reviews can be exported")
    data = await _report(ctx.session, rv, p)
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="review.exported",
        resource_type="review",
        resource_id=rv.id,
        details={"format": format},
        ip_address=ctx.ip,
    )
    stamp = (rv.finished_at or rv.created_at).strftime("%Y%m%d")
    disposition = {"Content-Disposition": f'attachment; filename="{_slug(p.name)}-review-{stamp}.{format}"'}
    if format == "json":
        return Response(json.dumps(data, indent=2, default=str), media_type=MEDIA["json"], headers=disposition)
    if format == "md":
        return Response(report.to_markdown(data), media_type=MEDIA["md"], headers=disposition)
    return _html_response(report.to_html(data, diagrams), diagrams, **disposition)


@router.get("/reviews/{review_id}/lineage")
async def review_lineage(
    review_id: uuid.UUID,
    ctx: OrgDep,
    format: Literal["json", "mermaid", "md"] = Query("json"),
    impact: str | None = Query(None, min_length=3, max_length=300, pattern=r"^[\w.$-]+\.[\w$-]+$"),
) -> Response:
    """Data lineage diagram (ASM-F-037), built in code from the review's pipeline scan, with column lineage
    (ASM-F-036). `impact=table.column` returns the columns that feed it and the ones that depend on it."""
    rv, p = await _readable(ctx, review_id)
    pipelines = report._d(report._d(rv.profile).get("pipelines"))
    cols = report._d(pipelines.get("columns"))
    if impact is not None:
        table, _, column = impact.rpartition(".")
        result = column_lineage.impact(report._l(cols.get("edges")), table, column)
        return Response(json.dumps(result), media_type=MEDIA["json"])
    data = lineage.mermaid(pipelines)
    if format == "json":
        return Response(json.dumps({**data, "columns": cols or None}), media_type=MEDIA["json"])
    if not data["mermaid"]:
        raise ProblemError(404, "no_lineage", "No data lineage was found in this review")
    stamp = (rv.finished_at or rv.created_at).strftime("%Y%m%d")
    name = f"{_slug(p.name)}-lineage-{stamp}"
    if format == "mermaid":
        disposition = {"Content-Disposition": f'attachment; filename="{name}.mmd"'}
        return Response(str(data["mermaid"]), media_type="text/plain; charset=utf-8", headers=disposition)
    body = (
        f"# Data lineage: {report._md(p.name)}\n\n{report._lineage_note(data)}\n\n```mermaid\n{data['mermaid']}\n```\n"
    )
    return Response(body, media_type=MEDIA["md"], headers={"Content-Disposition": f'attachment; filename="{name}.md"'})


class ShareIn(BaseModel):
    expires_in_days: int = Field(7, ge=1, le=MAX_DAYS)


class ShareOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    review_id: uuid.UUID
    token_hint: str
    expires_at: datetime
    revoked_at: datetime | None
    created_by: uuid.UUID | None
    created_at: datetime
    last_accessed_at: datetime | None
    access_count: int
    active: bool = False


class ShareCreated(ShareOut):
    token: str
    path: str


def _share_out(s: ReviewShare) -> ShareOut:
    out = ShareOut.model_validate(s)
    out.active = s.revoked_at is None and s.expires_at > datetime.now(UTC)
    return out


@router.post("/reviews/{review_id}/share", status_code=201, response_model=ShareCreated)
async def create_share(review_id: uuid.UUID, body: ShareIn, ctx: OrgDep) -> ShareCreated:
    """Create a read-only link to the HTML report. The token is returned once and stored hashed."""
    rv, p = await _readable(ctx, review_id)
    # Publishing outside the organization needs more than read access.
    await ctx.require_scoped(P.REPO_ANALYZE, workspace_id=p.workspace_id, project_id=p.id)
    if not await feature_enabled(ctx.session, "new_report_links"):
        raise ProblemError(403, "sharing_paused", "Creating new report links is paused")
    if rv.status != "completed":
        raise ProblemError(409, "review_not_completed", "Only completed reviews can be shared")
    token = new_token()
    s = ReviewShare(
        organization_id=ctx.org_id,
        review_id=rv.id,
        token_hash=token_hash(token),
        token_hint=token[-6:],
        expires_at=datetime.now(UTC) + timedelta(days=body.expires_in_days),
        created_by=ctx.identity.user_id,
        access_count=0,
    )
    ctx.session.add(s)
    await ctx.session.flush()
    await record(
        ctx.session,
        org_id=ctx.org_id,
        actor=ctx.actor,
        action="review.share_created",
        resource_type="review_share",
        resource_id=s.id,
        details={"review_id": str(rv.id), "expires_in_days": body.expires_in_days},
        ip_address=ctx.ip,
    )
    await ctx.session.refresh(s)
    out = _share_out(s)
    return ShareCreated(**out.model_dump(), token=token, path=f"/api/v1/shared/{token}")


@router.get("/reviews/{review_id}/shares", response_model=list[ShareOut])
async def list_shares(review_id: uuid.UUID, ctx: OrgDep, offset: Offset = 0, limit: ListLimit = 200) -> list[ShareOut]:
    rv, _ = await _readable(ctx, review_id)
    rows = (
        await ctx.session.execute(
            select(ReviewShare)
            .where(ReviewShare.review_id == rv.id)
            .order_by(ReviewShare.created_at.desc(), ReviewShare.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).scalars()
    return [_share_out(s) for s in rows]


@router.delete("/reviews/{review_id}/shares/{share_id}", status_code=204)
async def revoke_share(review_id: uuid.UUID, share_id: uuid.UUID, ctx: OrgDep) -> None:
    rv, p = await _readable(ctx, review_id)
    s = (
        await ctx.session.execute(select(ReviewShare).where(ReviewShare.id == share_id, ReviewShare.review_id == rv.id))
    ).scalar_one_or_none()
    if s is None:
        raise NotFound("Share link")
    if not (ctx.identity.user_id and s.created_by == ctx.identity.user_id):
        await ctx.require_scoped(P.REPO_ANALYZE, workspace_id=p.workspace_id, project_id=p.id)
    if s.revoked_at is None:
        s.revoked_at = datetime.now(UTC)
        await record(
            ctx.session,
            org_id=ctx.org_id,
            actor=ctx.actor,
            action="review.share_revoked",
            resource_type="review_share",
            resource_id=s.id,
            details={"review_id": str(rv.id)},
            ip_address=ctx.ip,
        )


_TOKEN_RE = re.compile(r"^rsh_[A-Za-z0-9_-]{20,80}$")


@router.get("/shared/{token}", response_class=HTMLResponse, include_in_schema=True)
async def view_shared(token: str, request: Request, session: SessionDep) -> HTMLResponse:
    """The shared HTML report. No authentication: the unguessable, expiring, revocable token is the grant."""
    if not _TOKEN_RE.match(token):
        raise NotFound("Share link")
    row = (
        await session.execute(
            text("SELECT id, organization_id, review_id FROM acf.find_review_share(:h)"), {"h": token_hash(token)}
        )
    ).first()
    if row is None:
        raise NotFound("Share link")  # unknown, expired and revoked links look the same
    share_id, org_id, review_id = row
    await _bind(session, org=org_id, user=None, principal=f"share:{share_id}")
    # Recheck the grant after binding, including concurrent revocation and tenant deletion.
    active = await session.scalar(
        select(ReviewShare.id)
        .join(Organization, Organization.id == ReviewShare.organization_id)
        .where(
            ReviewShare.id == share_id,
            ReviewShare.organization_id == org_id,
            ReviewShare.review_id == review_id,
            ReviewShare.revoked_at.is_(None),
            ReviewShare.expires_at > datetime.now(UTC),
            Organization.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not active:
        raise NotFound("Share link")
    rv, p = await _load(session, review_id)
    data = await _report(session, rv, p)
    await session.execute(
        update(ReviewShare)
        .where(ReviewShare.id == share_id)
        .values(last_accessed_at=datetime.now(UTC), access_count=ReviewShare.access_count + 1)
    )
    await record(
        session,
        org_id=org_id,
        actor=Actor("system", f"share:{share_id}"),
        action="review.share_viewed",
        resource_type="review_share",
        resource_id=share_id,
        details={"review_id": str(review_id)},
        ip_address=request.client.host if request.client else None,
    )
    return _html_response(report.to_html(data, True), True)
