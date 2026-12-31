"""Integrity helpers for the AI Software Modernizer backups (ASM-F-015). Standard library only.

  python backup_tools.py mac <archive>         # writes <archive>.mac: HMAC-SHA256 of the encrypted archive
  python backup_tools.py verify <archive>      # exit 0 when <archive>.mac matches, 1 when changed or missing
  python backup_tools.py counts                # stdin: `pg_restore --data-only -f -` output; stdout: table<TAB>rows
  python backup_tools.py count-sql             # stdin: counts file; stdout: SQL that counts the same tables
  python backup_tools.py compare <want> <got>  # exit 0 when every table has the same row count, 1 otherwise

The archive is AES-256-CBC (openssl enc), which does not detect tampering by itself. The MAC key is derived
from BACKUP_PASSPHRASE with PBKDF2 under a separate label, so the encryption and MAC keys differ. The
passphrase is read from the environment only and never printed.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import sys
from pathlib import Path

MAC_PREFIX = "hmac-sha256:v1:"
MAC_LABEL = b"acf-backup-mac-v1"
ITERATIONS = 200_000
COPY = re.compile(r"^COPY ([\w$\".]+) \(.*\) FROM stdin;$")
TABLE = re.compile(r'^(?:"?[\w$]+"?)\.(?:"?[\w$]+"?)$')


def _key() -> bytes:
    passphrase = os.environ.get("BACKUP_PASSPHRASE", "")
    if not passphrase:
        raise SystemExit("BACKUP_PASSPHRASE is not set")
    return hashlib.pbkdf2_hmac("sha256", passphrase.encode(), MAC_LABEL, ITERATIONS)


def digest(path: Path) -> str:
    mac = hmac.new(_key(), digestmod="sha256")
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            mac.update(block)
    return mac.hexdigest()


def write_mac(path: Path) -> Path:
    out = Path(f"{path}.mac")
    out.write_text(f"{MAC_PREFIX}{digest(path)}  {path.name}\n")
    return out


def verify(path: Path) -> bool:
    mac_file = Path(f"{path}.mac")
    if not path.is_file() or not mac_file.is_file():
        return False
    stored = mac_file.read_text().split()[0] if mac_file.read_text().strip() else ""
    if not stored.startswith(MAC_PREFIX):
        return False
    return hmac.compare_digest(stored[len(MAC_PREFIX) :], digest(path))


def counts(lines: object) -> dict[str, int]:
    """Rows per table in a plain-text pg_restore script: COPY ... FROM stdin; one line per row; then \\."""
    out: dict[str, int] = {}
    table = None
    for raw in lines:  # type: ignore[attr-defined]
        line = raw.rstrip("\n")
        if table is None:
            m = COPY.match(line)
            if m:
                table = m[1].replace('"', "")
                out.setdefault(table, 0)
        elif line == "\\.":
            table = None
        else:
            out[table] += 1  # COPY text format escapes newlines inside values, so one line is one row
    return out


def read_counts(path: Path) -> dict[str, int]:
    out: dict[str, int] = {}
    for line in path.read_text().splitlines():
        if line.strip():
            name, _, n = line.partition("\t")
            out[name] = int(n)
    return out


def _ident(part: str) -> str:
    return '"' + part.replace('"', '""') + '"'


def count_sql(names: list[str]) -> str:
    """One SELECT per table with quoted identifiers; row_security off so RLS can never hide rows silently."""
    selects = []
    for name in names:
        if not TABLE.match(name):
            raise SystemExit(f"unexpected table name in counts file: {name!r}")
        schema, table = name.replace('"', "").split(".", 1)
        quoted = f"{_ident(schema)}.{_ident(table)}"
        literal = name.replace("'", "''")
        selects.append(f"SELECT '{literal}', count(*) FROM {quoted}")
    body = "\nUNION ALL\n".join(selects) if selects else "SELECT 'none', 0 WHERE false"
    return f"SET row_security = off;\n{body};\n"


def compare(want: dict[str, int], got: dict[str, int]) -> list[str]:
    problems = []
    for name in sorted(set(want) | set(got)):
        if want.get(name) != got.get(name):
            problems.append(f"{name}: backup {want.get(name, 'missing')}, restored {got.get(name, 'missing')}")
    return problems


def main(argv: list[str]) -> int:
    cmd = argv[1] if len(argv) > 1 else ""
    if cmd == "mac" and len(argv) == 3:
        print(f"mac: wrote {write_mac(Path(argv[2])).name}")
    elif cmd == "verify" and len(argv) == 3:
        if not verify(Path(argv[2])):
            print("verify: FAILED (archive changed, MAC missing, or a different passphrase)", file=sys.stderr)
            return 1
        print("verify: ok")
    elif cmd == "counts":
        for name, n in sorted(counts(sys.stdin).items()):
            print(f"{name}\t{n}")
    elif cmd == "count-sql":
        sys.stdout.write(count_sql([ln.split("\t")[0] for ln in sys.stdin.read().splitlines() if ln.strip()]))
    elif cmd == "compare" and len(argv) == 4:
        want, got = read_counts(Path(argv[2])), read_counts(Path(argv[3]))
        problems = compare(want, got)
        for p in problems:
            print(f"compare: {p}", file=sys.stderr)
        if problems or not want:
            return 1
        print(f"compare: ok, {len(want)} tables, {sum(want.values())} rows")
    else:
        print(__doc__, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
