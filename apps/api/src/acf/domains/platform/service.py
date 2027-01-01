"""The only interface to the platform projections."""

from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from acf.config import Settings
from acf.errors import Forbidden, NotFound

VIEWS = frozenset(
    {
        "overview",
        "organizations",
        "organization",
        "users",
        "user",
        "jobs",
        "usage",
        "flags",
        "operators",
        "audit",
        "funnel",
        "integrations",
        "growth",
    }
)


def eligible(settings: Settings, subject: object) -> bool:
    # Development tokens are self-issued. Only the isolated test suite may use them.
    return (
        settings.auth_mode != "demo"
        and (settings.auth_mode == "workos" or settings.environment == "test")
        and not str(subject).startswith("demo|")
    )


async def feature_enabled(session: AsyncSession, name: str) -> bool:
    return bool(await session.scalar(text("SELECT acf.feature_enabled(:name)"), {"name": name}))


async def role(session: AsyncSession) -> str | None:
    value = await session.scalar(text("SELECT acf.staff_role()"))
    return str(value) if value else None


async def read(
    session: AsyncSession, view: str, q: str = "", page: int = 1, target: UUID | None = None
) -> list[dict[str, Any]]:
    if view not in VIEWS:
        raise NotFound("Page")
    sql = text(f"SELECT * FROM acf.staff_{view}(:q,:target,:skip)")  # noqa: S608
    return list((await session.scalars(sql, {"q": q.strip(), "target": target, "skip": 20 * (page - 1)})).all())


async def change(session: AsyncSession, kind: str, target: UUID | None, value: str, reason: str) -> str:
    result = await session.scalar(
        text("SELECT acf.staff_change(:kind,:target,:value,:reason)"),
        {"kind": kind, "target": target, "value": value, "reason": reason},
    )
    if result == "missing":
        raise NotFound("Record")
    if result == "denied":
        raise Forbidden("platform management")
    return str(result)
