"""Multi-factor sign-in signal for the organisation MFA requirement (ASM-F-014).

The identity provider must state in the access token how the person signed in. Which claim carries that is
configuration (ACF_MFA_CLAIM), because it is not yet verified against the live provider: without it the
requirement is unavailable and the UI says it needs setup. API keys are not sign-in sessions and are not
affected; organisations that require MFA should keep keys scoped and short-lived."""

from __future__ import annotations

from collections.abc import Mapping

from acf.config import Settings


def available(settings: Settings) -> bool:
    return bool(settings.mfa_claim)


def session_has_mfa(settings: Settings, claims: Mapping[str, object]) -> bool:
    if not settings.mfa_claim:
        return False
    value = claims.get(settings.mfa_claim)
    accepted = {v.strip().lower() for v in settings.mfa_claim_values.split(",") if v.strip()}
    items = value if isinstance(value, list) else [value]
    return any(item is True or (isinstance(item, str) and item.strip().lower() in accepted) for item in items)


def required(org_settings: Mapping[str, object] | None) -> bool:
    return bool((org_settings or {}).get("require_mfa"))
