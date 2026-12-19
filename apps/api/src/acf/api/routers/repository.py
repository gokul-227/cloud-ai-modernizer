"""Authenticated project-only exploration. No shared reports or staff routes."""

import asyncio
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from acf.api.deps import OrgDep, SettingsDep
from acf.domains.audit.service import record
from acf.domains.review import engine, explore
from acf.domains.review.analyzers.base import Snapshot, load_zip
from acf.domains.review.analyzers.code_index import Row, build, valid
from acf.domains.review.models import ProductSource, SourceIndex
from acf.domains.review.provider_settings import scoped_settings
from acf.errors import Forbidden, NotFound, ProblemError
from acf.rbac import P

from .reviews import _project

router = APIRouter(prefix="/api/v1/projects/{project_id}/repository", tags=["repository"])


async def latest(
    project_id: uuid.UUID, ctx: OrgDep, response: Response, source: uuid.UUID | None = None
) -> ProductSource:
    response.headers["Cache-Control"] = "private, no-store"
    project = await _project(ctx, project_id)
    await ctx.require_scoped(P.PROJECT_READ, workspace_id=project.workspace_id, project_id=project.id)
    src = await ctx.session.scalar(
        select(ProductSource)
        .where(
            ProductSource.organization_id == ctx.org_id,
            ProductSource.project_id == project_id,
            ProductSource.storage_key.is_not(None),
        )
        .order_by(ProductSource.created_at.desc(), ProductSource.id.desc())
        .limit(1)
    )
    if not src:
        raise NotFound("Source archive")
    if source and source != src.id:
        raise ProblemError(409, "source_changed", "The source changed. Open the latest files.")
    return src


Source = Annotated[ProductSource, Depends(latest)]


async def require_rebuild(ctx: OrgDep, src: ProductSource) -> None:
    project = await _project(ctx, src.project_id)
    await ctx.require_scoped(P.REPO_ANALYZE, workspace_id=project.workspace_id, project_id=project.id)


def snapshot(settings: SettingsDep, src: ProductSource) -> Snapshot:
    if not src.storage_key:
        raise NotFound("Source archive")
    try:
        return load_zip(engine.blob_path(settings, src.organization_id, src.storage_key).read_bytes())
    except OSError as exc:
        raise NotFound("Source archive") from exc


async def index_for(ctx: OrgDep, settings: SettingsDep, src: ProductSource, rebuild: bool = False) -> Row:
    key = (ctx.org_id, src.id)
    cached = await ctx.session.get(SourceIndex, key)
    if cached and not rebuild:
        return cached.payload
    # Serialize first readers of an immutable source and recheck after waiting.
    locked = await ctx.session.scalar(
        select(ProductSource.id)
        .where(ProductSource.id == src.id, ProductSource.organization_id == ctx.org_id)
        .with_for_update()
    )
    if not locked:
        raise NotFound("Source archive")
    if not rebuild and (cached := await ctx.session.get(SourceIndex, key)):
        return cached.payload
    payload = await asyncio.to_thread(lambda: build(snapshot(settings, src)))
    stmt = insert(SourceIndex).values(organization_id=ctx.org_id, source_id=src.id, payload=payload)
    await ctx.session.execute(
        stmt.on_conflict_do_update(
            index_elements=["organization_id", "source_id"], set_={"payload": stmt.excluded.payload}
        )
    )
    return payload


@router.get("/files")
async def tree(ctx: OrgDep, settings: SettingsDep, src: Source) -> Row:
    index = await index_for(ctx, settings, src)
    try:
        await require_rebuild(ctx, src)
        allowed = True
    except Forbidden:
        allowed = False
    return dict(
        source=src.id,
        files=index["files"],
        modules=explore.modules(index),
        truncated=index["truncated"],
        can_rebuild=allowed,
    )


@router.post("/rebuild")
async def rebuild_index(ctx: OrgDep, settings: SettingsDep, src: Source) -> Row:
    await require_rebuild(ctx, src)
    index = await index_for(ctx, settings, src, True)
    return dict(source=src.id, count=len(index["rows"]))


@router.get("/file")
async def view(path: str, settings: SettingsDep, src: Source) -> Row:
    if not valid(path):
        raise NotFound("File")
    snap = await asyncio.to_thread(snapshot, settings, src)
    if path not in snap.files:
        raise NotFound("File")
    return dict(path=path, text=snap.files[path].text)


@router.get("/symbols")
async def search(
    ctx: OrgDep,
    settings: SettingsDep,
    src: Source,
    q: str = Query("", max_length=120),
    offset: int = Query(0, ge=0),
    limit: int = Query(30, ge=1, le=100),
) -> Row:
    index = await index_for(ctx, settings, src)
    term = q.casefold()
    rows = [r for r in index["rows"] if term in r["name"].casefold() or term in r["path"].casefold()]
    return dict(total=len(rows), items=rows[offset : offset + limit])


async def respond(ctx: OrgDep, settings: SettingsDep, src: ProductSource, rows: list[Row], question: str = "") -> Row:
    settings = await scoped_settings(ctx.session, ctx.org_id, settings)
    result = await explore.explain(settings, rows, question)
    if result.pop("attempted", False):
        await record(
            ctx.session,
            org_id=ctx.org_id,
            actor=ctx.actor,
            action="repository.ask" if question else "repository.wiki",
            resource_type="product_source",
            resource_id=src.id,
            details={"provider": result.get("provider"), "claims": len(result["answers"])},
            ip_address=ctx.ip,
        )
    return result


@router.post("/wiki")
async def page(ctx: OrgDep, settings: SettingsDep, src: Source, module: str = "") -> Row:
    index = await index_for(ctx, settings, src)
    if module and module not in explore.modules(index):
        raise NotFound("Folder")
    return await respond(ctx, settings, src, explore.wiki(index, module))


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=500, pattern=r"\S")


@router.post("/ask")
async def ask(body: Question, ctx: OrgDep, settings: SettingsDep, src: Source) -> Row:
    index = await index_for(ctx, settings, src)
    return await respond(ctx, settings, src, explore.matches(index, body.question), body.question)
