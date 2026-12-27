"""Encrypt connector credentials at rest (Fernet). Plaintext tokens never reach the database or the logs.

Formats:
* ``enc:v1:<fernet token>`` — written while ``ACF_ENCRYPTION_KEY_ID`` is empty (the default), so a rollback to an
  older release can still read every value;
* ``enc:v2:<key id>:<fernet token>`` — written once a key id is set (ASM-F-093).

Reading tries the key named by the value first, then the current key ``ACF_ENCRYPTION_KEY`` and the read-only old
keys ``ACF_ENCRYPTION_OLD_KEYS`` ("id:key,id:key"). ``needs_reseal`` tells the rotation job (``python -m
acf.reseal``) which stored values are not yet in the current format under the current key."""

from __future__ import annotations

import json
import re
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from acf.config import Settings

PREFIX = "enc:v1:"
PREFIX_V2 = "enc:v2:"
LEGACY_KEY = "value"
KEY_ID = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


class SecretsBoxError(RuntimeError):
    pass


def configured(settings: Settings) -> bool:
    return settings.encryption_key is not None


def _fernet(settings: Settings) -> Fernet:
    if settings.encryption_key is None:
        raise SecretsBoxError("ACF_ENCRYPTION_KEY is not configured")
    try:
        return Fernet(settings.encryption_key.get_secret_value().encode())
    except ValueError:
        raise SecretsBoxError("ACF_ENCRYPTION_KEY is not a valid Fernet key") from None


def old_keys(settings: Settings) -> dict[str, Fernet]:
    """Read-only keys by id. A malformed entry stops the call: a silently skipped key would lose data."""
    raw = settings.encryption_old_keys.get_secret_value() if settings.encryption_old_keys else ""
    out: dict[str, Fernet] = {}
    for part in filter(None, (p.strip() for p in raw.split(","))):
        kid, sep, key = part.partition(":")
        if not sep or not KEY_ID.match(kid):
            raise SecretsBoxError("ACF_ENCRYPTION_OLD_KEYS entries must look like id:key")
        try:
            out[kid] = Fernet(key.encode())
        except ValueError:
            raise SecretsBoxError(f"ACF_ENCRYPTION_OLD_KEYS has an invalid key for id {kid}") from None
    return out


def seal(settings: Settings, value: dict[str, Any]) -> str:
    token = _fernet(settings).encrypt(json.dumps(value, separators=(",", ":")).encode()).decode()
    kid = settings.encryption_key_id
    return f"{PREFIX_V2}{kid}:{token}" if kid else PREFIX + token


def _parse(ref: str | None) -> tuple[str | None, str]:
    if ref and ref.startswith(PREFIX):
        return None, ref.removeprefix(PREFIX)
    if ref and ref.startswith(PREFIX_V2):
        kid, sep, token = ref.removeprefix(PREFIX_V2).partition(":")
        if sep and KEY_ID.match(kid):
            return kid, token
    raise SecretsBoxError("credential is not sealed with a supported version")


def _decrypt(settings: Settings, ref: str | None) -> tuple[str, bool]:
    """Plaintext, and whether the current key opened it."""
    kid, token = _parse(ref)
    current = _fernet(settings)
    olds = old_keys(settings)
    order: list[tuple[bool, Fernet]] = []
    if kid is not None and kid != settings.encryption_key_id and kid in olds:
        order.append((False, olds[kid]))
    order.append((True, current))
    order += [(False, f) for k, f in olds.items() if k != kid]
    for is_current, f in order:
        try:
            return f.decrypt(token.encode()).decode(), is_current
        except InvalidToken:
            continue
    raise SecretsBoxError("credential cannot be decrypted with the configured keys")


def open_sealed(settings: Settings, ref: str | None) -> dict[str, Any]:
    raw, _ = _decrypt(settings, ref)
    try:
        value = json.loads(raw)
    except ValueError:
        value = None
    # Legacy format (early Slack connector): a bare token string was sealed instead of a JSON object.
    return value if isinstance(value, dict) else {LEGACY_KEY: raw}


def needs_reseal(settings: Settings, ref: str | None) -> bool:
    """True when the value opens, but not with the current key or not in the format seal() writes now."""
    kid, _ = _parse(ref)
    _, by_current = _decrypt(settings, ref)
    return not by_current or kid != (settings.encryption_key_id or None)


def reseal(settings: Settings, ref: str) -> str:
    """The same secret sealed with the current key and format. The legacy bare-string form is kept as is."""
    raw, _ = _decrypt(settings, ref)
    token = _fernet(settings).encrypt(raw.encode()).decode()
    kid = settings.encryption_key_id
    return f"{PREFIX_V2}{kid}:{token}" if kid else PREFIX + token


def open_token(settings: Settings, ref: str | None, key: str) -> str:
    """Return one token from a sealed bundle, accepting the legacy bare-string format."""
    bundle = open_sealed(settings, ref)
    token = bundle.get(key, bundle.get(LEGACY_KEY))
    if not isinstance(token, str) or not token:
        raise SecretsBoxError(f"sealed credential has no {key}")
    return token
