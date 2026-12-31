"""Encryption key versioning and rotation (ASM-F-093): formats, old keys, and a full re-seal drill."""

from __future__ import annotations

import uuid

import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr, ValidationError

from acf.config import Settings
from acf.domains.integrations import secrets_box as box

A, B = Fernet.generate_key().decode(), Fernet.generate_key().decode()


def cfg(key: str, kid: str = "", old: str = "", **extra) -> Settings:
    return Settings(
        _env_file=None,
        database_url="unused",
        migration_database_url="unused",
        encryption_key=SecretStr(key),
        encryption_key_id=kid,
        encryption_old_keys=SecretStr(old) if old else None,
        **extra,
    )


def test_default_format_is_unchanged_and_v2_needs_a_key_id() -> None:
    v1 = box.seal(cfg(A), {"api_key": "s3cret"})
    assert v1.startswith("enc:v1:") and "s3cret" not in v1
    v2 = box.seal(cfg(A, kid="k1"), {"api_key": "s3cret"})
    assert v2.startswith("enc:v2:k1:")
    assert box.open_token(cfg(A), v2, "api_key") == "s3cret"  # current key opens either format
    with pytest.raises(ValidationError):
        cfg(A, kid="bad id!")


def test_rotation_with_old_keys_then_reseal() -> None:
    old = box.seal(cfg(A), {"api_key": "s3cret"})
    legacy = "enc:v1:" + Fernet(A.encode()).encrypt(b"bare-token").decode()
    rotated = cfg(B, kid="k2", old=f"k1:{A}")
    assert box.open_token(rotated, old, "api_key") == "s3cret"
    assert box.needs_reseal(rotated, old)
    new = box.reseal(rotated, old)
    assert new.startswith("enc:v2:k2:") and not box.needs_reseal(rotated, new)
    assert box.open_token(cfg(B, kid="k2"), new, "api_key") == "s3cret"  # old key no longer needed
    assert box.open_token(cfg(B, kid="k2"), box.reseal(rotated, legacy), "bot_token") == "bare-token"
    with pytest.raises(box.SecretsBoxError):
        box.open_sealed(cfg(B, kid="k2"), old)  # without the old key the old value cannot be read


def test_bad_inputs_are_refused_not_skipped() -> None:
    with pytest.raises(box.SecretsBoxError):
        box.old_keys(cfg(A, old="no-colon-here"))
    with pytest.raises(box.SecretsBoxError):
        box.old_keys(cfg(A, old="k1:not-a-fernet-key"))
    with pytest.raises(box.SecretsBoxError):
        box.open_sealed(cfg(A), "enc:v9:whatever")
    with pytest.raises(box.SecretsBoxError):
        box.open_sealed(cfg(A), "enc:v2:k1")  # no token part


async def test_reseal_job_drill(make_user, client, owner_db):
    from acf import reseal
    from acf.api.deps import _bind
    from acf.db import sessionmaker
    from acf.domains.review.provider_settings import AIProvider

    u = await make_user("rot")
    await u.create_org()
    org = uuid.UUID(u.org)
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=org, user=None, principal="system:test")
        s.add(
            AIProvider(
                organization_id=org,
                priority=1,
                kind="openai",
                base_url="https://example.org/v1",
                model="m",
                sealed_key=box.seal(cfg(A), {"api_key": "s3cret"}),
                last_four="cret",
            )
        )
    rotated = cfg(B, kid="k2", old=f"k1:{A}")
    dry = await reseal.run(rotated, dry_run=True, only={org})
    assert (dry.organizations, dry.resealed, dry.failed) == (1, 1, 0)
    stored = await owner_db.fetchval("SELECT sealed_key FROM ai_providers WHERE organization_id = $1", org)
    assert stored.startswith("enc:v1:")  # dry run changed nothing
    done = await reseal.run(rotated, only={org})
    assert (done.resealed, done.failed) == (1, 0)
    stored = await owner_db.fetchval("SELECT sealed_key FROM ai_providers WHERE organization_id = $1", org)
    assert stored.startswith("enc:v2:k2:") and box.open_token(cfg(B, kid="k2"), stored, "api_key") == "s3cret"
    again = await reseal.run(rotated, only={org})
    events = await owner_db.fetchval(
        "SELECT count(*) FROM audit_events WHERE organization_id = $1 AND action = 'secrets.resealed'", org
    )
    assert events == 1 and again.resealed == 0 and "s3cret" not in str(again)
