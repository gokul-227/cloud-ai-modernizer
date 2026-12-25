"""'Review ready' email for members who opted in (ASM-F-011). Imported once by the app to register."""

from __future__ import annotations

import uuid

from sqlalchemy import text

from acf.api.deps import _bind
from acf.config import get_settings
from acf.db import sessionmaker
from acf.domains.notifications import email
from acf.domains.review import engine


async def notify(org_id: uuid.UUID, review_id: uuid.UUID) -> None:
    settings = get_settings()
    if not email.enabled(settings):
        return
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=org_id, user=None, principal="system:email")
        row = (
            await s.execute(
                text("""SELECT p.name AS project, o.name AS org FROM reviews r
                    JOIN projects p ON p.id = r.project_id JOIN organizations o ON o.id = r.organization_id
                    WHERE r.id = :rid AND r.status = 'completed'"""),
                {"rid": review_id},
            )
        ).first()
        if row is None:
            return
        people = (
            await s.execute(
                text("""SELECT u.email FROM users u JOIN memberships m ON m.user_id = u.id
                    WHERE m.organization_id = :org AND u.notify_review_ready
                      AND u.email NOT LIKE '%@deleted.invalid'"""),
                {"org": org_id},
            )
        ).scalars()
        link = f"{settings.public_base_url.rstrip('/')}/app/reviews/detail/?id={review_id}"
        for address in list(people)[:200]:
            await email.enqueue(
                s,
                org_id=org_id,
                kind="review_ready",
                to=address,
                subject=f"Review ready: {row.project}"[:200],
                body=f"The review of {row.project} in {row.org} has finished.\n\nOpen the report:\n{link}",
            )


engine.completion_listeners.append(notify)
