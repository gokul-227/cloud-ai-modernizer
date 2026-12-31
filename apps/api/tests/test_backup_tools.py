"""ASM-F-015: backup integrity (HMAC), row-count manifest and the restore drill's refusal of tampered archives.

The scripts live in scripts/backup and use the standard library only; nothing here touches a real backup."""

from __future__ import annotations

import importlib.util
import io
import os
import stat
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
BACKUP = ROOT / "scripts" / "backup"
spec = importlib.util.spec_from_file_location("backup_tools", BACKUP / "backup_tools.py")
assert spec and spec.loader
tools = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tools)

PASS = "unit-test-" + "passphrase"  # assembled: not a credential


@pytest.fixture
def passphrase(monkeypatch):
    monkeypatch.setenv("BACKUP_PASSPHRASE", PASS)


def _archive(tmp_path: Path) -> Path:
    a = tmp_path / "acf-20261227T031000Z.tar.enc"
    a.write_bytes(os.urandom(4096))
    return a


def test_mac_round_trip_and_tamper_detection(tmp_path, passphrase, monkeypatch):
    a = _archive(tmp_path)
    tools.write_mac(a)
    assert Path(f"{a}.mac").read_text().startswith("hmac-sha256:v1:")
    assert tools.verify(a)
    data = bytearray(a.read_bytes())
    data[100] ^= 1
    a.write_bytes(bytes(data))
    assert not tools.verify(a)  # one flipped bit
    a.write_bytes(bytes(data[:-16]))
    assert not tools.verify(a)  # truncated


def test_missing_mac_or_other_key_fails(tmp_path, passphrase, monkeypatch):
    a = _archive(tmp_path)
    assert not tools.verify(a)  # no .mac (an older archive, or the .mac was removed)
    tools.write_mac(a)
    monkeypatch.setenv("BACKUP_PASSPHRASE", PASS + "-other")
    assert not tools.verify(a)
    monkeypatch.delenv("BACKUP_PASSPHRASE")
    with pytest.raises(SystemExit):
        tools.verify(a)


def test_counts_read_rows_from_a_pg_restore_script():
    script = io.StringIO(
        "--\n-- Data for Name: orgs; Type: TABLE DATA\n--\n\n"
        "COPY public.organizations (id, name) FROM stdin;\n"
        "1\tAcme\n2\tLine one\\nline two\n\\.\n\n"
        'COPY acf."Mixed" (id) FROM stdin;\n\\.\n\n'
        "COPY public.findings (id, title) FROM stdin;\n10\tCOPY x FROM stdin;\n11\t\\\\.\n\\.\n"
    )
    assert tools.counts(script) == {"public.organizations": 2, "acf.Mixed": 0, "public.findings": 2}


def test_count_sql_quotes_names_and_turns_row_security_off():
    sql = tools.count_sql(["public.organizations", "acf.Mixed"])
    assert sql.startswith("SET row_security = off;")
    assert 'FROM "public"."organizations"' in sql and 'FROM "acf"."Mixed"' in sql
    for bad in ("public.x; DROP TABLE y", "x", "a.b.c", "public.o'x"):
        with pytest.raises(SystemExit):
            tools.count_sql([bad])


def test_compare_reports_every_difference(tmp_path):
    assert tools.compare({"a.t": 2, "a.u": 0}, {"a.t": 2, "a.u": 0}) == []
    assert tools.compare({"a.t": 2, "a.u": 1}, {"a.t": 1}) == [
        "a.t: backup 2, restored 1",
        "a.u: backup 1, restored missing",
    ]
    want, got = tmp_path / "want.tsv", tmp_path / "got.tsv"
    want.write_text("a.t\t2\n")
    got.write_text("a.t\t3\n")
    run = subprocess.run(
        [sys.executable, BACKUP / "backup_tools.py", "compare", want, got], capture_output=True, text=True
    )
    assert run.returncode == 1 and "a.t: backup 2, restored 3" in run.stderr
    got.write_text("a.t\t2\n")
    ok = subprocess.run(
        [sys.executable, BACKUP / "backup_tools.py", "compare", want, got], capture_output=True, text=True
    )
    assert ok.returncode == 0 and "1 tables, 2 rows" in ok.stdout


def _fake_bin(tmp_path: Path) -> tuple[Path, Path]:
    """docker and curl stubs that record calls; the drill must not reach docker when integrity fails."""
    bindir, calls = tmp_path / "bin", tmp_path / "calls.log"
    bindir.mkdir()
    for name in ("docker", "curl"):
        stub = bindir / name
        stub.write_text(f'#!/bin/sh\necho "{name} $*" >> "{calls}"\nexit 0\n')
        stub.chmod(stub.stat().st_mode | stat.S_IEXEC)
    return bindir, calls


def _drill(tmp_path: Path, archive: Path) -> subprocess.CompletedProcess[str]:
    bindir, _ = _fake_bin(tmp_path)
    env = {
        "PATH": f"{bindir}:{os.environ['PATH']}",
        "ACF_DRILL_NO_ENV": "1",
        "BACKUP_PASSPHRASE": PASS,
        "PYTHON": sys.executable,
        "ACF_BACKUP_DIR": str(tmp_path / "out"),
        "ACF_KUMA_DRILL_PUSH_URL": "https://kuma.invalid/api/push/test",
    }
    return subprocess.run(
        ["bash", BACKUP / "acf-restore-drill.sh", archive], env=env, capture_output=True, text=True, timeout=120
    )


def test_drill_exits_non_zero_on_a_tampered_archive_and_restores_nothing(tmp_path, passphrase):
    a = _archive(tmp_path)
    tools.write_mac(a)
    data = bytearray(a.read_bytes())
    data[-1] ^= 0xFF
    a.write_bytes(bytes(data))
    run = _drill(tmp_path, a)
    assert run.returncode == 3, run.stderr
    calls = (tmp_path / "calls.log").read_text()
    assert "docker" not in calls  # nothing decrypted, nothing restored
    assert "curl" in calls and "status=down" in calls
    log = (tmp_path / "out" / "restore-drill.log").read_text()
    assert "result=FAILED integrity check failed (HMAC)" in log and a.name in log


def test_drill_refuses_an_archive_without_mac(tmp_path, passphrase):
    a = _archive(tmp_path)
    run = _drill(tmp_path, a)
    assert run.returncode == 3
    assert "docker" not in (tmp_path / "calls.log").read_text()


def test_backup_script_seals_counts_and_reports():
    script = (BACKUP / "acf-backup.sh").read_text()
    assert 'backup_tools.py" mac' in script and "counts.tsv" in script and "push up" in script
    assert "trap 'push down" in script
    unit = (BACKUP / "acf-restore-drill.service").read_text()
    assert "Nice=19" in unit and "IOSchedulingClass=idle" in unit
    assert "acf_restore_drill" in (BACKUP / "acf-restore-drill.sh").read_text()
