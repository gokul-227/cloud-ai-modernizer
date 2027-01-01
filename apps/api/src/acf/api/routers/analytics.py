"""Interaction events from the web app (docs/analytics/EVENTS.md).

Only CLIENT_EVENTS are accepted: state changes (sign-up, reviews, subscriptions) are recorded by the API
where they happen, so a client cannot inflate a funnel. Signed out, only ANONYMOUS_EVENTS are accepted,
with no person attached. Properties are cut to the event's allow-list. A request with DNT: 1 or Sec-GPC: 1
is answered 204 and nothing is stored."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from acf.api.deps import SessionDep, get_identity
from acf.auth import Identity
from acf.domains.analytics import service as analytics
from acf.domains.analytics.context import opted_out
from acf.errors import Forbidden, ProblemError

router = APIRouter(prefix="/api/v1/analytics", tags=["analytics"])


class ClientEvent(BaseModel):
    name: str = Field(max_length=40)
    props: dict[str, str | int | bool] = Field(default_factory=dict, max_length=8)


def _check(name: str, allowed: frozenset[str]) -> None:
    if name not in allowed:
        raise ProblemError(422, "unknown_event", "Unknown event", "This event is not accepted from a browser.")


@router.post("/visit", status_code=204, response_class=Response)
async def visit(body: ClientEvent, session: SessionDep) -> Response:
    """Signed-out interactions (aggregate page views, sign-up started, support requested): no person, no id."""
    _check(body.name, analytics.ANONYMOUS_EVENTS)
    if not opted_out.get():
        await analytics.emit_untenanted(session, body.name, props=body.props)
    return Response(status_code=204)


@router.post("/events", status_code=204, response_class=Response)
async def event(
    body: ClientEvent, session: SessionDep, identity: Annotated[Identity, Depends(get_identity)]
) -> Response:
    """A signed-in person's interaction (feature opened, search counts, onboarding step)."""
    _check(body.name, analytics.CLIENT_EVENTS)
    if identity.kind != "user":
        raise Forbidden("user_session")
    if not opted_out.get():
        await analytics.emit_untenanted(session, body.name, user_id=identity.user_id, props=body.props)
    return Response(status_code=204)
