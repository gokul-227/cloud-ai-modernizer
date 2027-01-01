"""Human operator sessions only. All changes commit before the response is sent."""

from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from acf.api.deps import SettingsDep, get_identity, get_session
from acf.auth import API_KEY_PREFIX
from acf.domains.analytics import service as analytics
from acf.domains.ops import notifier
from acf.domains.ops import producers as ops
from acf.domains.platform import service
from acf.errors import Forbidden, NotFound, ProblemError

router = APIRouter(
    prefix="/api/v1/staff", tags=["staff"], responses={404: {"description": "No staff access or missing record"}}
)


@dataclass
class Operator:
    session: AsyncSession
    user_id: UUID
    role: str

    def require_management(self, target: UUID | None = None, *, owner_only: bool = False) -> None:
        if self.user_id == target or self.role not in ({"owner"} if owner_only else {"owner", "admin"}):
            raise Forbidden("platform management")


async def authenticate(
    request: Request, settings: SettingsDep, session: Annotated[AsyncSession, Depends(get_session, scope="function")]
) -> Operator:
    if not service.eligible(settings, ""):
        raise NotFound("Page")
    if request.headers.get("authorization", "").partition(" ")[2].strip().startswith(API_KEY_PREFIX):
        raise NotFound("Page")
    try:
        identity = await get_identity(request, session, settings)
    except ProblemError as exc:
        raise NotFound("Page") from exc
    if identity.kind != "user" or not identity.user_id or not service.eligible(settings, identity.claims.get("sub")):
        raise NotFound("Page")
    role = await service.role(session)
    if not role:
        raise NotFound("Page")
    request.state.staff_authenticated = True
    await ops.staff_device(session, identity.user_id, request.headers.get("user-agent", ""))
    return Operator(session, identity.user_id, role)


Staff = Annotated[Operator, Depends(authenticate, scope="function")]


class Overview(BaseModel):
    organizations: int
    users: int
    projects: int
    reviews: int
    failures_24h: int
    failures_30d: int


class Organization(BaseModel):
    id: UUID
    name: str
    created_at: datetime
    suspended: bool


class OrganizationDetail(Organization):
    reviews: int
    members: int
    projects: int
    integrations: dict[str, int] | None


class User(BaseModel):
    id: UUID
    email: str = Field(pattern=r"^.\*{3}@\*{3}$")
    suspended: bool


class UserDetail(User):
    organizations: list[str] | None
    last_activity: datetime | None


class StaffMember(User):
    role: Literal["admin", "owner", "support"]
    created_at: datetime
    disabled_at: datetime | None


class Job(BaseModel):
    id: UUID
    name: str
    created_at: datetime
    status: str
    error_code: Literal["REVIEW_FAILED"] | None
    duration_seconds: float | None


class Usage(BaseModel):
    id: UUID
    name: str
    reviews: int
    model_calls: int | None  # this calendar month (UTC), from the AI usage ledger
    model_tokens: int | None
    platform_calls: int | None = None


class Feature(BaseModel):
    name: Literal["new_report_links"]
    enabled: bool


class Entry(BaseModel):
    id: int
    actor: UUID
    action: str
    target: str
    reason: str
    occurred_at: datetime


class IntegrationRow(BaseModel):
    id: UUID
    organization_id: UUID
    organization: str
    provider: str
    workspace: str
    status: str
    created_at: datetime | None = None
    last_event_at: datetime | None = None


class Page[T](BaseModel):
    items: list[T]
    more: bool


class Reason(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    reason: str = Field(min_length=1, max_length=300)


class Status(Reason):
    value: Literal["suspend", "restore"]


class Assignment(Reason):
    value: Literal["support", "admin", "owner", "disable"]


class Flag(Reason):
    value: Literal["on", "off"]


@router.get("/me")
async def me(actor: Staff) -> dict[str, str]:
    return {"id": str(actor.user_id), "role": actor.role}


@router.get("/overview", response_model=Overview)
async def overview(actor: Staff) -> dict[str, int]:
    rows = await service.read(actor.session, "overview")
    if not rows:
        raise NotFound("Page")
    return rows[0]


class FunnelWeek(BaseModel):
    week: str
    counts: dict[str, int]


class Funnel(BaseModel):
    steps: list[str]
    weeks: list[FunnelWeek]


@router.get("/funnel", response_model=Funnel)
async def funnel(actor: Staff) -> dict[str, Any]:
    """Weekly product-event counts for the last eight weeks (first-party analytics, ids only)."""
    return {"steps": list(analytics.FUNNEL), "weeks": await service.read(actor.session, "funnel")}


@router.get("/growth")
async def growth(actor: Staff) -> dict[str, Any]:
    """Founder growth figures from this database (staff accounts excluded); see docs/analytics/EVENTS.md."""
    rows = await service.read(actor.session, "growth")
    if not rows:
        raise NotFound("Page")
    return dict(rows[0])


class Search(BaseModel):
    q: str = Field(max_length=320)
    page: int = Field(default=1, ge=1, le=1000000)


@router.post("/users/search", response_model=Page[User])
async def search_users(actor: Staff, body: Search) -> Page[dict[str, Any]]:
    """Search by exact email or ID without putting email in the URL."""
    return await listing(actor, "users", body.q, body.page)


async def listing(
    actor: Staff,
    view: str,
    q: Annotated[str, Query(max_length=320)] = "",
    page: Annotated[int, Query(ge=1, le=1000000)] = 1,
) -> Page[dict[str, Any]]:
    rows = await service.read(actor.session, view, q, page)
    return Page(items=rows[:20], more=len(rows) > 20)


def register(view: str, model: type[BaseModel]) -> None:
    async def items(
        actor: Staff, q: Annotated[str, Query(max_length=320)] = "", page: Annotated[int, Query(ge=1, le=1000000)] = 1
    ) -> Page[dict[str, Any]]:
        """Filter by name or ID, job status, staff role, or audit action, actor or target."""
        return await listing(actor, view, q, page)

    router.add_api_route(
        "/" + view,
        items,
        methods=["GET"],
        name="staff_" + view,
        response_model=Page[model],  # type: ignore[valid-type]
    )


register("organizations", Organization)
register("users", User)
register("jobs", Job)
register("usage", Usage)
register("flags", Feature)
register("operators", StaffMember)
register("audit", Entry)
register("integrations", IntegrationRow)

Directory = Literal["organizations", "users"]


@router.get("/{directory}/{target}", response_model=UserDetail | OrganizationDetail)
async def detail(actor: Staff, directory: Directory, target: UUID) -> dict[str, Any]:
    rows = await service.read(actor.session, directory[:-1], target=target)
    if not rows:
        raise NotFound("Record")
    return rows[0]


@router.post("/{directory}/{target}/status", status_code=204)
async def status(actor: Staff, directory: Directory, target: UUID, body: Status) -> None:
    actor.require_management(target if directory == "users" else None)
    await service.change(actor.session, directory, target, body.value, body.reason)
    ops.on_staff_change(directory, body.value, str(target), actor.user_id)


@router.post("/users/{target}/reveal")
async def reveal(actor: Staff, target: UUID, body: Reason) -> dict[str, str]:
    email = await service.change(actor.session, "email", target, "reveal", body.reason)
    ops.on_staff_change("email", "reveal", str(target), actor.user_id)
    return {"email": email}


@router.post("/operators/{target}", status_code=204)
async def assign(actor: Staff, target: UUID, body: Assignment) -> None:
    actor.require_management(target, owner_only=True)
    await service.change(actor.session, "operators", target, body.value, body.reason)
    ops.on_staff_change("operators", body.value, str(target), actor.user_id)


@router.post("/flags/new_report_links", status_code=204)
async def toggle(actor: Staff, body: Flag) -> None:
    actor.require_management()
    await service.change(actor.session, "new_report_links", None, body.value, body.reason)
    ops.on_staff_change("flag new_report_links", body.value, None, actor.user_id)


class SlackEventOut(BaseModel):
    event: str
    label: str
    channel: str
    channel_configured: bool
    severity: str
    billing_gated: bool
    enabled_override: bool | None = None
    effective_enabled: bool
    threshold_default: int | None = None
    threshold_override: int | None = None
    threshold_effective: int | None = None


class SlackEvents(BaseModel):
    ops_enabled: bool
    dry_run: bool
    billing_enabled: bool
    events: list[SlackEventOut]


class SlackPolicy(Reason):
    enabled: Literal["on", "off", "default"]
    threshold: int | None = Field(default=None, ge=1, le=100_000_000)


@router.get("/slack-events", response_model=SlackEvents)
async def slack_events(actor: Staff, settings: SettingsDep) -> dict[str, Any]:
    """Owner Slack alerts: every event, its channel, on/off and threshold (defaults and staff overrides)."""
    from sqlalchemy import text

    rows = (await actor.session.execute(text("SELECT event, enabled, threshold FROM acf.slack_policies()"))).all()
    overrides = {str(e): (en, th) for e, en, th in rows}
    notifier.set_policies(overrides)
    events = []
    for name, spec in notifier.EVENTS.items():
        en, th = overrides.get(name, (None, None))
        events.append(
            {
                "event": name,
                "label": spec.label,
                "channel": spec.channel,
                "channel_configured": bool(notifier.channel_id(settings, spec.channel)),
                "severity": spec.severity,
                "billing_gated": spec.billing,
                "enabled_override": en,
                "effective_enabled": notifier.is_enabled(name, settings),
                "threshold_default": notifier.default_threshold(name, settings),
                "threshold_override": th,
                "threshold_effective": notifier.threshold(name, settings),
            }
        )
    return {
        "ops_enabled": settings.ops_slack_enabled,
        "dry_run": settings.ops_slack_dry_run,
        "billing_enabled": settings.billing_enabled,
        "events": events,
    }


@router.put("/slack-events/{event}", status_code=204)
async def set_slack_event(actor: Staff, event: str, body: SlackPolicy) -> None:
    """Switch an owner alert on/off or override its threshold. Admin or owner; written to the platform audit."""
    actor.require_management()
    spec = notifier.EVENTS.get(event)
    if spec is None:
        raise NotFound("Event")
    if body.threshold is not None and spec.threshold_setting is None:
        raise ProblemError(422, "no_threshold", "This event has no threshold")
    from sqlalchemy import text

    result = await actor.session.scalar(
        text("SELECT acf.staff_slack_policy(:e, :v, :t, :r)"),
        {"e": event, "v": body.enabled, "t": body.threshold, "r": body.reason},
    )
    if result == "denied":
        raise Forbidden("platform management")
    rows = (await actor.session.execute(text("SELECT event, enabled, threshold FROM acf.slack_policies()"))).all()
    notifier.set_policies({str(e): (en, th) for e, en, th in rows})
    # Always announced, so switching alerts off is never silent.
    notifier.notify(
        "security.staff_change",
        f":closed_lock_with_key: Slack alert policy changed: {event} {body.enabled}",
        fields={"threshold": body.threshold, "by": str(actor.user_id)},
        force=True,
    )


class Intake(Reason):
    kind: Literal["support", "critical", "feedback", "inquiry"]
    reference: UUID


@router.post("/intake", status_code=204)
async def record_intake(actor: Staff, body: Intake) -> None:
    """Record an external case once. Slack receives only its reference."""
    from sqlalchemy import text

    actor.require_management()
    created = await actor.session.scalar(
        text("SELECT acf.staff_intake(:kind,:ref,:reason)"),
        {"kind": body.kind, "ref": body.reference, "reason": body.reason},
    )
    if not created:
        return
    fields = {"reference": str(body.reference)}
    if body.kind == "critical":
        notifier.notify("support.critical", "Critical support request", fields=fields)
    elif body.kind == "inquiry":
        notifier.notify("growth.inquiry", "Enterprise inquiry", fields=fields)
