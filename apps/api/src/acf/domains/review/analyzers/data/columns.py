"""ASM-F-036: column-level lineage for dbt models and SQL that creates or fills a table.

SQL from a repository is untrusted text. It is parsed by sqlglot (MIT, pure Python: nothing is executed
or connected to), only up to a size cap per file, a column cap per model, an edge cap and a wall-clock
budget per review. Jinja is not rendered: ref() and source() calls are replaced by the names they point
at and every other template expression is blanked, so a model whose SQL depends on macros may not parse.
Such models are counted as not parsed, never guessed.

Pinned below sqlglot 30.22: 30.22+ stopped resolving columns of a second CTE in lineage (see
tests/test_column_lineage.py::test_second_cte_resolves).
"""

from __future__ import annotations

import re
import time
from pathlib import PurePosixPath
from typing import Any

import sqlglot
from sqlglot import exp
from sqlglot.lineage import lineage

from ..base import FileEntry

MAX_SQL_CHARS = 100_000
MAX_COLUMNS_PER_MODEL = 100  # lineage cost grows with the square of the output columns
MAX_WORK = 50_000  # column references (CTEs included) x traced output columns; about 2 s of lineage at worst
MAX_EDGES = 5000
BUDGET_SECONDS = 20.0
DIALECTS: tuple[str | None, ...] = (None, "snowflake")
_NAME = re.compile(r"^[\w.$*-]{1,140}$")


def render(text: str) -> str:
    """dbt Jinja -> plain SQL, without evaluating anything."""
    text = re.sub(r"\{#.*?#\}", " ", text, flags=re.S)
    text = re.sub(r"--[^\n]*", " ", text)
    text = re.sub(
        r"""\{\{\s*ref\s*\(\s*(?:['"][\w.-]+['"]\s*,\s*)?['"]([\w.-]+)['"][^)]*\)\s*\}\}""", r"\1", text
    )  # ref('model') or ref('package', 'model')
    text = re.sub(r"""\{\{\s*source\s*\(\s*['"]([\w.-]+)['"]\s*,\s*['"]([\w.-]+)['"]\s*\)\s*\}\}""", r"\1.\2", text)
    text = re.sub(r"\{\{\s*config\s*\(.*?\)\s*\}\}", " ", text, flags=re.S)
    text = re.sub(r"\{%.*?%\}", " ", text, flags=re.S)
    return re.sub(r"\{\{.*?\}\}", "NULL", text, flags=re.S)


def _ok(name: str) -> str:
    return name if _NAME.match(name) else ""


def _table(t: exp.Table) -> str:
    return _ok(".".join(p for p in (t.catalog, t.db, t.name) if p))


def _queries(text: str, model: str) -> list[tuple[str, exp.Query]]:
    """(output table, SELECT) pairs: the model's final query, or CREATE ... AS / INSERT ... SELECT targets."""
    for dialect in DIALECTS:
        try:
            statements = [s for s in sqlglot.parse(text, read=dialect) if s is not None]
        except Exception:  # noqa: S112 - untrusted SQL: a parse failure in one dialect means try the next
            continue
        out: list[tuple[str, exp.Query]] = []
        for st in statements:
            if model and isinstance(st, exp.Query):
                out.append((model, st))
            elif isinstance(st, (exp.Create, exp.Insert)) and isinstance(st.expression, exp.Query):
                target = st.this.this if isinstance(st.this, exp.Schema) else st.this
                if isinstance(target, exp.Table) and (name := _table(target)):
                    out.append((name, st.expression))
        return out
    raise ValueError("not parsed")


class TooLarge(ValueError):
    pass


def _leaves(query: exp.Query) -> dict[str, list[tuple[str, str]]]:
    """Output column -> [(source table, source column)]; ("", column) when it cannot be resolved.
    Only the first MAX_COLUMNS_PER_MODEL output columns are traced: the query is cut down before lineage runs."""
    result: dict[str, list[tuple[str, str]]] = {}
    outputs = min(len(query.selects), MAX_COLUMNS_PER_MODEL) or 1
    refs = 0
    for _ in query.find_all(exp.Column):
        refs += 1
        if refs * outputs > MAX_WORK:
            raise TooLarge
    if isinstance(query, exp.Select) and len(query.expressions) > MAX_COLUMNS_PER_MODEL:
        query = query.copy()
        query.set("expressions", query.expressions[:MAX_COLUMNS_PER_MODEL])
    elif len(query.selects) > MAX_COLUMNS_PER_MODEL:
        raise TooLarge
    nodes = lineage(None, query, schema={}, copy=True)
    if not isinstance(nodes, dict):
        return result
    for out, node in list(nodes.items())[:MAX_COLUMNS_PER_MODEL]:
        found: list[tuple[str, str]] = []
        for leaf in node.walk():
            if leaf.downstream:
                continue
            col = leaf.name.rsplit(".", 1)[-1]
            table = _table(leaf.source) if isinstance(leaf.source, exp.Table) else ""
            if (pair := (table, _ok(col))) not in found and pair[1]:
                found.append(pair)
        if _ok(out):
            result[out] = found
    return result


def _line(text: str, column: str, start: int) -> int:
    """Line of the output column: searched from the last SELECT (the final query after any CTEs) first."""
    pattern = re.compile(r"(?i)\b" + re.escape(column) + r"\b")
    selects = [m.start() for m in re.finditer(r"(?i)\bselect\b", text)]
    m = pattern.search(text, selects[-1]) if selects else None
    m = m or pattern.search(text)
    return text.count("\n", 0, m.start()) + 1 if m else start


def scan(files: list[tuple[FileEntry, str]]) -> dict[str, Any]:
    """files: (file, dbt model name or "" for plain SQL). Returns edges plus honest coverage counts."""
    started = time.monotonic()
    edges: list[dict[str, Any]] = []
    parsed = failed = skipped = 0
    truncated = False
    for f, model in files:
        if time.monotonic() - started > BUDGET_SECONDS or len(edges) >= MAX_EDGES:
            truncated = True
            skipped += 1
            continue
        text = f.text or ""
        if len(text) > MAX_SQL_CHARS:
            skipped += 1
            continue
        sql = render(text) if model else text
        try:
            pairs = _queries(sql, model)
            columns = [(target, _leaves(query)) for target, query in pairs]
        except TooLarge:
            skipped += 1
            continue
        except Exception:  # parser and lineage bugs on hostile input must not fail the review
            failed += 1
            continue
        if not pairs:
            continue
        parsed += 1
        first = text.count("\n", 0, len(text) - len(text.lstrip())) + 1
        for target, mapping in columns:
            for out, sources in mapping.items():
                for table, col in sources or [("", out)]:
                    if len(edges) >= MAX_EDGES:
                        truncated = True
                        break
                    edges.append(
                        dict(
                            table=target,
                            column=out,
                            from_table=table,
                            from_column=col,
                            resolved=bool(table),
                            path=f.path,
                            line=_line(text, out, first),
                            source=f.source_id,
                        )
                    )
    return dict(edges=edges, parsed=parsed, failed=failed, skipped=skipped, truncated=truncated)


def _key(table: str, column: str) -> tuple[str, str]:
    """Match `analytics.stg_orders` to the dbt model `stg_orders`: compare the last name part, case-insensitively."""
    return table.rsplit(".", 1)[-1].lower(), column.lower()


def impact(edges: list[dict[str, Any]], table: str, column: str, limit: int = 500) -> dict[str, Any]:
    """Columns that feed `table.column` (upstream) and that would break if it changed (downstream)."""
    down: dict[tuple[str, str], set[tuple[str, str]]] = {}
    up: dict[tuple[str, str], set[tuple[str, str]]] = {}
    label: dict[tuple[str, str], tuple[str, str]] = {}
    for e in edges:
        if not e.get("resolved"):
            continue
        a, b = _key(e["from_table"], e["from_column"]), _key(e["table"], e["column"])
        label.setdefault(a, (e["from_table"], e["from_column"]))
        label.setdefault(b, (e["table"], e["column"]))
        down.setdefault(a, set()).add(b)
        up.setdefault(b, set()).add(a)

    def walk(graph: dict[tuple[str, str], set[tuple[str, str]]]) -> tuple[list[dict[str, str]], bool]:
        seen: set[tuple[str, str]] = set()
        todo = [_key(table, column)]
        while todo and len(seen) < limit:
            for nxt in graph.get(todo.pop(), ()):
                if nxt not in seen:
                    seen.add(nxt)
                    todo.append(nxt)
        rows = sorted(
            (dict(table=label[k][0], column=label[k][1]) for k in seen), key=lambda r: (r["table"], r["column"])
        )
        return rows, bool(todo)

    upstream, cut_up = walk(up)
    downstream, cut_down = walk(down)
    upstream = [r for r in upstream if _key(r["table"], r["column"]) != _key(table, column)]
    downstream = [r for r in downstream if _key(r["table"], r["column"]) != _key(table, column)]
    return dict(table=table, column=column, upstream=upstream, downstream=downstream, truncated=cut_up or cut_down)


def model_name(path: str) -> str:
    return PurePosixPath(path).stem
