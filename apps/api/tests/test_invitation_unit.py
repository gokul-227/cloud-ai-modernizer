"""A lookup result may have changed before tenant binding completes."""

import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock

import pytest
from sqlalchemy.dialects.postgresql import dialect

from acf.api.routers.access import _pending_invitation
from acf.domains.tenancy.models import Invitation
from acf.errors import NotFound


@pytest.mark.parametrize("state", ["accepted", "revoked", "expired", "pending", "unavailable"])
async def test_locked_invitation_rechecks_current_state(state):
    now = datetime.now(UTC)
    item = Invitation(
        id=uuid.uuid4(),
        organization_id=uuid.uuid4(),
        accepted_at=now if state == "accepted" else None,
        revoked_at=now if state == "revoked" else None,
        expires_at=now + timedelta(days=-1 if state == "expired" else 1),
    )
    session = AsyncMock()
    session.scalar.return_value = None if state == "unavailable" else item
    if state == "pending":
        assert await _pending_invitation(session, item.id, item.organization_id) is item
    else:
        with pytest.raises(NotFound):
            await _pending_invitation(session, item.id, item.organization_id)
    statement = session.scalar.await_args.args[0].compile(dialect=dialect())
    assert "JOIN organizations ON organizations.id = invitations.organization_id" in str(statement)
    assert "organizations.deleted_at IS NULL" in str(statement)
    assert str(statement).endswith("FOR UPDATE")
    assert set(statement.params.values()) == {item.id, item.organization_id}
