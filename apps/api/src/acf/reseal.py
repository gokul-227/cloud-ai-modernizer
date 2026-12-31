"""Re-seal stored credentials with the current encryption key (ASM-F-093).

Rotation drill: put the new key in ACF_ENCRYPTION_KEY with a new ACF_ENCRYPTION_KEY_ID, move the previous key to
ACF_ENCRYPTION_OLD_KEYS ("old-id:old-key"), restart, then run ``python -m acf.reseal`` (``--dry-run`` first).
When it reports 0 remaining, the old key can be removed. Each organization is handled under its own row-level
security binding and audited with counts only; no secret is logged."""

from __future__ import annotations

import argparse
import asyncio
import logging
import uuid
from dataclasses import dataclass, field

from sqlalchemy import select, text

from acf.api.deps import _bind
from acf.config import Settings, get_settings
from acf.db import dispose_engine, sessionmaker
from acf.domains.audit.service import Actor, record
from acf.domains.integrations import secrets_box
from acf.domains.integrations.models import Integration
from acf.domains.review.provider_settings import AIProvider

log = logging.getLogger("acf.reseal")


@dataclass
class Report:
    checked: int = 0
    resealed: int = 0
    failed: int = 0
    organizations: int = 0
    errors: list[str] = field(default_factory=list)


async def _org(settings: Settings, org: uuid.UUID, dry_run: bool, report: Report) -> None:
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=org, user=None, principal="system:reseal")
        changed = 0
        targets = [
            (row, "credential_ref")
            for row in (await s.execute(select(Integration).where(Integration.credential_ref.like("enc:%")))).scalars()
        ] + [
            (row, "sealed_key")
            for row in (await s.execute(select(AIProvider).where(AIProvider.sealed_key.like("enc:%")))).scalars()
        ]
        for row, column in targets:
            report.checked += 1
            ref = getattr(row, column)
            try:
                if not secrets_box.needs_reseal(settings, ref):
                    continue
                new = secrets_box.reseal(settings, ref)
            except secrets_box.SecretsBoxError as exc:
                report.failed += 1
                report.errors.append(f"{type(row).__tablename__} {row.id}: {exc}")
                continue
            changed += 1
            if not dry_run:
                setattr(row, column, new)
        report.resealed += changed
        if changed and not dry_run:
            await record(
                s,
                org_id=org,
                actor=Actor("system", "reseal"),
                action="secrets.resealed",
                resource_type="organization",
                resource_id=org,
                details={"count": changed, "key_id": settings.encryption_key_id or "v1"},
            )
        if dry_run:
            await s.rollback()


async def run(settings: Settings | None = None, dry_run: bool = False, only: set[uuid.UUID] | None = None) -> Report:
    settings = settings or get_settings()
    secrets_box.old_keys(settings)  # fail fast on a malformed old-key list
    report = Report()
    async with sessionmaker()() as s, s.begin():
        await _bind(s, org=None, user=None, principal="system:reseal")
        orgs = [r[0] for r in (await s.execute(text("SELECT organization_id FROM acf.orgs_with_sealed_values()")))]
    for org in orgs:
        if only is not None and org not in only:
            continue
        report.organizations += 1
        await _org(settings, org, dry_run, report)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Re-seal stored credentials with the current encryption key.")
    parser.add_argument("--dry-run", action="store_true", help="count what would change, change nothing")
    parser.add_argument("--org", action="append", type=uuid.UUID, help="limit to these organization ids")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    async def go() -> Report:
        try:
            return await run(dry_run=args.dry_run, only=set(args.org) if args.org else None)
        finally:
            await dispose_engine()

    r = asyncio.run(go())
    verb = "would re-seal" if args.dry_run else "re-sealed"
    log.info(
        "%d organizations, %d sealed values checked, %s %d, %d failed",
        r.organizations,
        r.checked,
        verb,
        r.resealed,
        r.failed,
    )
    for e in r.errors[:50]:
        log.warning("cannot open: %s", e)
    raise SystemExit(1 if r.failed else 0)


if __name__ == "__main__":
    main()
