"""Organisation MFA requirement (ASM-F-014): needs setup without a claim, lockout guard, enforcement."""

from __future__ import annotations

import jwt
import pytest

from acf.config import get_settings
from acf.domains.identity import mfa


def with_claims(token: str, **claims) -> str:
    s = get_settings()
    payload = jwt.decode(token, s.dev_token_secret.get_secret_value(), algorithms=["HS256"], issuer="acf-dev")
    return jwt.encode({**payload, **claims}, s.dev_token_secret.get_secret_value(), algorithm="HS256")


def test_claim_matching() -> None:
    s = get_settings().model_copy(update={"mfa_claim": "amr"})
    assert mfa.session_has_mfa(s, {"amr": ["pwd", "otp"]}) and mfa.session_has_mfa(s, {"amr": "MFA"})
    assert not mfa.session_has_mfa(s, {"amr": ["pwd"]}) and not mfa.session_has_mfa(s, {})
    assert not mfa.session_has_mfa(get_settings().model_copy(update={"mfa_claim": ""}), {"amr": ["mfa"]})


async def test_needs_setup_when_no_claim_is_configured(client, make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "mfa_claim", "")
    owner = await make_user("mfa-off")
    await owner.create_org()
    state = (await client.get("/api/v1/organizations/current/security", headers=owner.h())).json()
    assert state == {"require_mfa": False, "available": False, "session_has_mfa": False}
    r = await client.put("/api/v1/organizations/current/security", json={"require_mfa": True}, headers=owner.h())
    assert r.status_code == 409 and r.json()["code"] == "mfa_not_configured"


async def test_require_mfa_blocks_sessions_without_a_second_factor(client, make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "mfa_claim", "amr")
    owner, member = await make_user("mfa-own"), await make_user("mfa-mem")
    await owner.create_org()
    body = {"email": member.email, "role_key": "read_only"}
    inv = await client.post("/api/v1/invitations", json=body, headers=owner.h())
    await client.post("/api/v1/invitations/accept", json={"token": inv.json()["accept_token"]}, headers=member.h())

    guard = await client.put("/api/v1/organizations/current/security", json={"require_mfa": True}, headers=owner.h())
    assert guard.status_code == 409 and guard.json()["code"] == "mfa_session_required"  # no self-lockout

    owner_mfa = {
        "Authorization": f"Bearer {with_claims(owner.token, amr=['pwd', 'otp'])}",
        "X-Organization-Id": owner.org,
    }
    on = await client.put("/api/v1/organizations/current/security", json={"require_mfa": True}, headers=owner_mfa)
    assert on.status_code == 200 and on.json() == {"require_mfa": True, "available": True, "session_has_mfa": True}

    blocked = await client.get("/api/v1/workspaces", headers=member.h(org=owner.org))
    assert blocked.status_code == 403 and blocked.json()["code"] == "mfa_required"
    assert (await client.get("/api/v1/workspaces", headers=owner.h())).status_code == 403
    assert (await client.get("/api/v1/me", headers=member.h())).status_code == 200  # can still see their orgs
    member_mfa = {"Authorization": f"Bearer {with_claims(member.token, amr=['mfa'])}", "X-Organization-Id": owner.org}
    assert (await client.get("/api/v1/workspaces", headers=member_mfa)).status_code == 200
    denied = await client.put("/api/v1/organizations/current/security", json={"require_mfa": False}, headers=member_mfa)
    assert denied.status_code == 403  # members without security:manage cannot turn it off

    off = await client.put("/api/v1/organizations/current/security", json={"require_mfa": False}, headers=owner_mfa)
    assert off.json()["require_mfa"] is False
    assert (await client.get("/api/v1/workspaces", headers=member.h(org=owner.org))).status_code == 200
    actions = [e["action"] for e in (await client.get("/api/v1/audit-events", headers=owner.h())).json()["items"]]
    assert {"organization.mfa_required", "organization.mfa_optional"} <= set(actions)


@pytest.mark.parametrize("value", [["pwd"], "password", None])
def test_non_mfa_values(value) -> None:
    s = get_settings().model_copy(update={"mfa_claim": "amr"})
    assert not mfa.session_has_mfa(s, {"amr": value})
