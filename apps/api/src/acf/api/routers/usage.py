"""AI usage for organization admins (ASM-F-007/008): token counts per stage and provider, trial status.

Counts only: the ledger never holds prompt, code or answer text."""

from __future__ import annotations

from datetime import UTC, date, datetime

from fastapi import APIRouter, Query
from sqlalchemy import text

from acf.api.deps import OrgDep, SettingsDep
from acf.api.routers.ai_providers import authorize
from acf.domains.review.provider_settings import entries, trial_used
from acf.errors import ProblemError

router = APIRouter(prefix="/api/v1/usage", tags=["Usage"])

_SUMS = "count(*) AS calls, coalesce(sum(tokens_in),0) AS tokens_in, coalesce(sum(tokens_out),0) AS tokens_out"


def _period(month: str | None) -> tuple[datetime, datetime]:
    today = datetime.now(UTC).date()
    if month is None:
        first = today.replace(day=1)
    else:
        try:
            first = date.fromisoformat(f"{month}-01")
        except ValueError as exc:
            raise ProblemError(422, "invalid_month", "Use a month in the form YYYY-MM.") from exc
    nxt = date(first.year + first.month // 12, first.month % 12 + 1, 1)
    return datetime(first.year, first.month, 1, tzinfo=UTC), datetime(nxt.year, nxt.month, 1, tzinfo=UTC)


@router.get("")
async def usage(
    ctx: OrgDep, settings: SettingsDep, month: str | None = Query(None, pattern=r"^\d{4}-\d{2}$")
) -> dict[str, object]:
    authorize(ctx)
    start, end = _period(month)
    params = {"org": ctx.org_id, "start": start, "end": end}
    where = "organization_id=:org AND created_at>=:start AND created_at<:end"
    total = (
        await ctx.session.execute(
            text(f"SELECT {_SUMS}, count(*) FILTER (WHERE platform) AS platform_calls FROM ai_usage WHERE {where}"),  # noqa: S608 - constant fragments
            params,
        )
    ).one()
    stages = await ctx.session.execute(
        text(f"SELECT stage, {_SUMS} FROM ai_usage WHERE {where} GROUP BY stage ORDER BY 3 DESC, stage"),  # noqa: S608
        params,
    )
    providers = await ctx.session.execute(
        text(
            f"""SELECT provider, model, platform, {_SUMS}, count(*) FILTER (WHERE estimated) AS estimated_calls
            FROM ai_usage WHERE {where} GROUP BY provider, model, platform ORDER BY 5 DESC, provider, model"""  # noqa: S608
        ),
        params,
    )
    own = bool(await entries(ctx.session, ctx.org_id))
    used = await trial_used(ctx.session, ctx.org_id)
    limit = settings.trial_ai_reviews
    return {
        "period": {"start": start.isoformat(), "end": end.isoformat()},
        "totals": dict(total._mapping),
        "by_stage": [dict(r._mapping) for r in stages],
        "by_provider": [dict(r._mapping) for r in providers],
        "trial": {
            "limit": limit,
            "used": min(used, limit),
            "remaining": max(limit - used, 0),
            # The trial runs on platform AI only for organizations without a provider of their own.
            "applies": settings.platform_ai_fallback and not own,
        },
    }
