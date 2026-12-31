"""Database schema analysis (ASM-F-064).

Builds a model of tables, columns, primary keys, foreign keys and indexes from SQL DDL (``.sql`` files and SQL
inside migration files), Alembic ``op.create_index`` calls and SQLAlchemy models, then reports:

* foreign keys whose columns are not the leading columns of any index (PostgreSQL and SQL Server do not index
  them automatically, so parent deletes and joins scan the child table; MySQL/InnoDB files are skipped),
* tables without a primary key,
* very wide tables.

Static and bounded: regular expressions over at most ``MAX_FILES`` files, no SQL is executed."""

from __future__ import annotations

import itertools
import posixpath
import re
from dataclasses import dataclass, field

from .base import RawFinding, Snapshot, line_of, nonprod_reason

MAX_FILES = 400
MAX_TEXT = 500_000
WIDE_COLUMNS = 50
SQL_IN = {".sql", ".py", ".rb", ".java", ".kt", ".cs", ".go", ".ts", ".js"}
MIGRATION_PATH = re.compile(r"(^|/)(migrations?|alembic|db/migrate|flyway|liquibase|schema)(/|$)|\.sql$", re.I)

_IDENT = r'(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z_][\w$]*)'
_QNAME = rf"{_IDENT}(?:\s*\.\s*{_IDENT})*"
CREATE_TABLE = re.compile(
    rf"\bCREATE\s+(?:(?:GLOBAL\s+|LOCAL\s+)?(?P<temp>TEMP|TEMPORARY)\s+|UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"
    rf"(?P<name>{_QNAME})\s*\(",
    re.I,
)
CREATE_INDEX = re.compile(
    rf"\bCREATE\s+(?:UNIQUE\s+)?(?:CLUSTERED\s+|NONCLUSTERED\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?"
    rf"(?:(?P<iname>{_QNAME})\s+)?ON\s+(?:ONLY\s+)?(?P<table>{_QNAME})\s*(?:USING\s+\w+\s*)?\(",
    re.I,
)
ALTER_TABLE = re.compile(
    rf"\bALTER\s+TABLE\s+(?:ONLY\s+)?(?:IF\s+EXISTS\s+)?(?P<table>{_QNAME})\s+"
    r'(?P<rest>(?:(?!\b(?:ALTER|CREATE|DROP)\s)[^;"])*)',
    re.I,
)
DROP_TABLE = re.compile(rf"\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?P<name>{_QNAME})", re.I)
DROP_INDEX = re.compile(rf"\bDROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?(?P<name>{_QNAME})", re.I)
FK_CLAUSE = re.compile(rf"FOREIGN\s+KEY\s*\((?P<cols>[^)]*)\)\s*REFERENCES\s+(?P<ref>{_QNAME})", re.I)
PK_CLAUSE = re.compile(r"PRIMARY\s+KEY\s*(?:CLUSTERED\s*|NONCLUSTERED\s*)?\((?P<cols>[^)]*)\)", re.I)
UNIQUE_CLAUSE = re.compile(r"\bUNIQUE\s*(?:KEY|INDEX)?\s*(?:" + _IDENT + r"\s*)?\((?P<cols>[^)]*)\)", re.I)
MYSQL = re.compile(r"\bENGINE\s*=\s*InnoDB\b|`\w+`\s+(?:int|varchar|bigint)", re.I)
ALEMBIC_INDEX = re.compile(
    r"\bop\.create_index\(\s*(?:op\.f\()?\s*['\"][^'\"]*['\"]\s*\)?\s*,\s*['\"](?P<table>[\w.]+)['\"]\s*,\s*\[(?P<cols>[^\]]*)\]"
)
SA_CLASS = re.compile(r"^class\s+\w+\s*\([^)]*\)\s*:\s*$", re.M)
SA_TABLENAME = re.compile(r"__tablename__\s*=\s*['\"](?P<name>\w+)['\"]")
SA_COLUMN = re.compile(
    r"^\s+(?P<col>\w+)\s*(?::[^=\n]+)?=\s*(?:sa\.|db\.)?(?:mapped_column|Column)\((?P<args>.*)$", re.M
)
SA_INDEX = re.compile(r"\bIndex\(\s*['\"][^'\"]*['\"]\s*,(?P<cols>[^)]*)\)")


@dataclass
class Table:
    name: str
    path: str
    line: int
    columns: list[str] = field(default_factory=list)
    pk: list[str] = field(default_factory=list)
    fks: list[tuple[list[str], str, str, int]] = field(default_factory=list)  # cols, referenced table, path, line
    indexes: dict[str, list[str]] = field(default_factory=dict)  # name -> leading columns
    orm: bool = False


def _name(raw: str) -> str:
    """Last part of a (schema-)qualified identifier, unquoted and lower-cased."""
    parts = re.findall(_IDENT, raw)
    return (parts[-1] if parts else raw).strip('"`[]').lower()


def _cols(raw: str) -> list[str]:
    out = []
    for part in raw.split(","):
        token = part.strip().split()
        if token:
            out.append(token[0].strip("\"`[]'").lower())
    return [c for c in out if c]


def _strip_comments(text: str) -> str:
    """Blank out SQL comments, keeping offsets (and so line numbers) intact."""
    return re.sub(r"--[^\n]*|/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group()), text, flags=re.S)


def _body(text: str, start: int) -> tuple[str, int]:
    """Text inside the parenthesis opened just before ``start``, honouring nesting and quotes."""
    depth, i, quote = 1, start, ""
    while i < len(text) and depth:
        ch = text[i]
        if quote:
            if ch == quote:
                quote = ""
        elif ch in "'\"`":
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        i += 1
    return text[start : i - 1], i


def _split(body: str) -> list[str]:
    parts: list[str] = []
    cur: list[str] = []
    depth = 0
    for ch in body:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    parts.append("".join(cur))
    return [p.strip() for p in parts if p.strip()]


class Model:
    def __init__(self) -> None:
        self.tables: dict[str, Table] = {}
        self.index_owner: dict[str, str] = {}  # index name -> table
        self.mysql = False

    def _index(self, table: str, name: str, cols: list[str]) -> None:
        t = self.tables.get(table)
        if t is not None and cols:
            t.indexes[name] = cols
            self.index_owner[name] = table

    def sql(self, path: str, text: str) -> None:
        if not path.endswith(".sql"):  # join adjacent string literals ("... ON t "\n "(a, b)"), keeping lines
            text = re.sub(r"(['\"])\s*\n\s*\1", lambda m: "\n" * m.group().count("\n"), text)
        text = _strip_comments(text)
        if MYSQL.search(text):
            self.mysql = True
        for m in CREATE_TABLE.finditer(text):
            if m.group("temp"):
                continue
            name = _name(m.group("name"))
            body, _ = _body(text, m.end())
            t = Table(name, path, line_of(text, m.start()))
            for n, part in enumerate(_split(body)):
                upper = part.upper()
                head = upper.split(None, 1)[0] if upper else ""
                if head in ("CONSTRAINT", "PRIMARY", "FOREIGN", "UNIQUE", "CHECK", "EXCLUDE", "KEY", "INDEX"):
                    if pk := PK_CLAUSE.search(part):
                        t.pk = _cols(pk.group("cols"))
                    for fk in FK_CLAUSE.finditer(part):
                        t.fks.append((_cols(fk.group("cols")), _name(fk.group("ref")), path, t.line))
                    if (uq := UNIQUE_CLAUSE.search(part)) and not FK_CLAUSE.search(part):
                        t.indexes[f"{name}#u{n}"] = _cols(uq.group("cols"))
                    if head in ("KEY", "INDEX") and "(" in part:
                        t.indexes[f"{name}#k{n}"] = _cols(part[part.index("(") + 1 : part.rindex(")")])
                    continue
                col = _cols(part.split(None, 1)[0])
                if not col:
                    continue
                t.columns.append(col[0])
                if re.search(r"\bPRIMARY\s+KEY\b", upper):
                    t.pk = [col[0]]
                if ref := re.search(rf"\bREFERENCES\s+(?P<ref>{_QNAME})", part, re.I):
                    t.fks.append(([col[0]], _name(ref.group("ref")), path, t.line))
                if re.search(r"\bUNIQUE\b", upper):
                    t.indexes[f"{name}#c{n}"] = [col[0]]
            self.tables[name] = t
        for m in CREATE_INDEX.finditer(text):
            table = _name(m.group("table"))
            body, _ = _body(text, m.end())
            iname = _name(m.group("iname")) if m.group("iname") else f"{table}#i{m.start()}"
            self._index(table, iname, _cols(body))
        for m in ALTER_TABLE.finditer(text):
            altered = self.tables.get(_name(m.group("table")))
            if altered is None:
                continue
            t = altered
            rest = m.group("rest")
            line = line_of(text, m.start())
            for fk in FK_CLAUSE.finditer(rest):
                t.fks.append((_cols(fk.group("cols")), _name(fk.group("ref")), path, line))
            if pk := PK_CLAUSE.search(rest):
                t.pk = _cols(pk.group("cols"))
            if (uq := UNIQUE_CLAUSE.search(rest)) and not FK_CLAUSE.search(rest):
                t.indexes[f"{t.name}#a{m.start()}"] = _cols(uq.group("cols"))
            for add in re.finditer(
                r"\bADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?P<col>" + _IDENT + r")\s+(?P<def>[^,;]*)", rest, re.I
            ):
                col = _cols(add.group("col"))
                if not col or col[0] in ("constraint", "primary", "foreign", "unique", "check"):
                    continue
                if col[0] not in t.columns:
                    t.columns.append(col[0])
                if ref := re.search(rf"\bREFERENCES\s+(?P<ref>{_QNAME})", add.group("def"), re.I):
                    t.fks.append((col, _name(ref.group("ref")), path, line))
        for m in DROP_INDEX.finditer(text):
            owner = self.index_owner.pop(_name(m.group("name")), None)
            if owner and owner in self.tables:
                self.tables[owner].indexes.pop(_name(m.group("name")), None)
        for m in DROP_TABLE.finditer(text):
            self.tables.pop(_name(m.group("name")), None)
        for m in ALEMBIC_INDEX.finditer(text):
            table = _name(m.group("table"))
            self._index(table, f"{table}#al{m.start()}", _cols(m.group("cols")))

    def orm(self, path: str, text: str) -> None:
        """SQLAlchemy declarative classes: foreign keys and `index=True` / `Index(...)` per class."""
        starts = [m.start() for m in SA_CLASS.finditer(text)] + [len(text)]
        for a, b in itertools.pairwise(starts):
            block = text[a:b]
            tn = SA_TABLENAME.search(block)
            if not tn or tn.group("name").lower() in self.tables:  # DDL already describes it
                continue
            t = Table(tn.group("name").lower(), path, line_of(text, a), orm=True)
            for m in SA_COLUMN.finditer(block):
                col, args = m.group("col").lower(), m.group("args")
                t.columns.append(col)
                if "primary_key=True" in args:
                    t.pk.append(col)
                if fk := re.search(r"ForeignKey\(\s*['\"](?P<ref>[\w.]+)['\"]", args):
                    t.fks.append(([col], fk.group("ref").split(".")[0].lower(), path, line_of(text, a + m.start())))
                if re.search(r"\b(index|unique)\s*=\s*True", args):
                    t.indexes[f"{col}#orm"] = [col]
            for ix in SA_INDEX.finditer(block):
                t.indexes[f"{t.name}#ix{ix.start()}"] = _cols(ix.group("cols"))
            if t.columns:
                self.tables[t.name] = t


def _covered(fk: list[str], t: Table) -> bool:
    candidates = [*t.indexes.values(), *([t.pk] if t.pk else [])]
    return any(ix[: len(fk)] == fk for ix in candidates)


def _skip(path: str) -> bool:
    return nonprod_reason(path) not in (None, "migration")  # migrations are exactly what describes the schema


def build(snap: Snapshot) -> Model:
    model = Model()
    seen = 0
    files = sorted(snap.code_files(), key=lambda f: f.path)  # migrations apply in name order
    for f in files:
        if seen >= MAX_FILES or not f.text or _skip(f.path):
            continue
        ext = posixpath.splitext(f.path)[1].lower()
        if ext not in SQL_IN:
            continue
        text = f.text[:MAX_TEXT]
        if ext == ".sql" or (
            MIGRATION_PATH.search(f.path) and re.search(r"CREATE\s+(TABLE|INDEX)|op\.create_index", text, re.I)
        ):
            model.sql(f.path, text)
            seen += 1
    for f in files:
        if seen >= MAX_FILES or not f.text or _skip(f.path) or not f.path.endswith(".py"):
            continue
        if "__tablename__" in f.text and ("mapped_column" in f.text or "Column(" in f.text):
            model.orm(f.path, f.text[:MAX_TEXT])
            seen += 1
    return model


def scan(snap: Snapshot) -> list[RawFinding]:
    model = build(snap)
    unindexed: list[dict[str, object]] = []
    no_pk: list[dict[str, object]] = []
    wide: list[dict[str, object]] = []
    for t in sorted(model.tables.values(), key=lambda x: x.name):
        if not model.mysql:
            for cols, ref, path, line in t.fks:
                if cols and not _covered(cols, t):
                    unindexed.append(
                        {"type": "code", "path": path, "line": line, "snippet": f"{t.name}({', '.join(cols)}) -> {ref}"}
                    )
        if not t.pk and not t.orm:  # ORM primary keys often come from mixins this scan cannot see
            no_pk.append({"type": "code", "path": t.path, "line": t.line, "snippet": f"table {t.name}"})
        if len(t.columns) > WIDE_COLUMNS:
            wide.append(
                {"type": "code", "path": t.path, "line": t.line, "snippet": f"table {t.name}: {len(t.columns)} columns"}
            )
    out: list[RawFinding] = []
    if unindexed:
        out.append(
            RawFinding(
                "performance",
                "medium",
                "Foreign keys without an index",
                f"{len(unindexed)} foreign key{'s are' if len(unindexed) != 1 else ' is'} not the leading column(s) "
                "of any index. PostgreSQL and SQL Server do not create these indexes automatically, so deleting or "
                "updating a parent row scans the child table and joins on the key are slow.",
                "Add an index on each listed foreign key column (or column list), or confirm the table stays small.",
                "db.fk-no-index",
                unindexed[:25],
                "S",
            )
        )
    if no_pk:
        out.append(
            RawFinding(
                "code_quality",
                "medium",
                "Tables without a primary key",
                f"{len(no_pk)} table{'s have' if len(no_pk) != 1 else ' has'} no primary key: rows cannot be "
                "addressed reliably, duplicates go unnoticed and logical replication or CDC tools may refuse them.",
                "Add a primary key (a surrogate id or the natural unique columns).",
                "db.no-primary-key",
                no_pk[:25],
                "S",
            )
        )
    if wide:
        out.append(
            RawFinding(
                "code_quality",
                "low",
                "Very wide tables",
                f"{len(wide)} table{'s have' if len(wide) != 1 else ' has'} more than {WIDE_COLUMNS} columns, which "
                "often mixes several concepts and makes rows expensive to read and change.",
                "Split rarely used or optional groups of columns into related tables.",
                "db.wide-table",
                wide[:25],
                "M",
            )
        )
    return out
