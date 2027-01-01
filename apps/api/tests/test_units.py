from __future__ import annotations

import pytest
from pydantic import ValidationError

from acf.config import Settings
from acf.logging import redact
from acf.rbac import BUILTIN_ROLES, P, can_grant


def test_redaction():
    # Fake values are assembled at runtime so secret scanners do not flag the test source.
    gh = "ghp" + "_" + "abcdefghij" + "klmnopqrstuvwxyz123456"
    assert "ghp_" in redact(f"token {gh}") and "abcdefghij" not in redact(f"token {gh}")
    pw = "s3" + "cr3t"
    assert pw not in redact(f"pass{'word'}={pw}&x=1")
    assert "AKIA[REDACTED]" in redact("AKIA" + "ABCDEFGHIJKLMNOP")


def test_production_refuses_dev_auth():
    with pytest.raises(ValidationError):
        Settings(environment="production", auth_mode="dev")
    with pytest.raises(ValidationError):
        Settings(environment="production", auth_mode="workos", workos_client_id=None)


def test_live_compose_runs_as_production():
    """ASM-F-006: the live stack is labelled production, so production validators and log labels apply."""
    from pathlib import Path

    import yaml

    compose = Path(__file__).resolve().parents[3] / "infra/compose/compose.vm.yml"
    env = yaml.safe_load(compose.read_text())["x-api-env"]
    assert env["ACF_ENVIRONMENT"] == "production"
    assert env["ACF_PLATFORM_AI_FALLBACK"] == "true"  # trial only; see ASM-F-005


def test_role_matrix():
    assert len(BUILTIN_ROLES) == 11  # + platform Super Admin flag = the spec's twelve roles
    assert P.APPROVAL_CRITICAL in BUILTIN_ROLES["cto"].permissions
    assert P.APPROVAL_CRITICAL not in BUILTIN_ROLES["developer"].permissions
    assert not can_grant(BUILTIN_ROLES["org_admin"].permissions, BUILTIN_ROLES["org_owner"].permissions)
    assert can_grant(BUILTIN_ROLES["org_admin"].permissions, BUILTIN_ROLES["developer"].permissions)


def test_tunnel_images_share_a_release_digest():
    import re
    from pathlib import Path

    import yaml

    compose = Path(__file__).resolve().parents[3] / "infra/compose/compose.vm.yml"
    services = yaml.safe_load(compose.read_text())["services"]
    image = services["cloudflared"]["image"]
    assert services["cloudflared-quick"]["image"] == image
    assert re.fullmatch(r"cloudflare/cloudflared:\d+\.\d+\.\d+@sha256:[0-9a-f]{64}", image)
