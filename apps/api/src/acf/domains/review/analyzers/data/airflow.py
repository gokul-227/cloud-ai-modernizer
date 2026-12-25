"""Airflow DAG depth (ASM-F-033): parse-time work, timeouts, sensors, credentials, schedules, cycles."""

from __future__ import annotations

import ast
import re
from collections.abc import Iterator
from typing import TYPE_CHECKING

from ..base import plausible_secret

if TYPE_CHECKING:
    from ..pipelines import Scan

_SECRET_ARG = re.compile(r"(?i)^(?:password|passwd|pwd|secret|client_secret|token|api_key|apikey|access_key|"
                         r"secret_key|aws_secret_access_key|private_key)$")  # fmt: skip
_HTTP = {"get", "post", "put", "patch", "delete", "head", "request", "urlopen"}
_CONNECT_MODULES = {
    "psycopg2",
    "pymysql",
    "mysql",
    "cx_Oracle",
    "oracledb",
    "pyodbc",
    "snowflake",
    "redshift_connector",
}
_HOOK_METHODS = {"get_records", "get_first", "get_pandas_df", "run", "get_conn", "get_connection"}
LONG_SENSOR = 3600  # seconds


def dotted(node: ast.AST) -> str:
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
    elif isinstance(node, ast.Call):
        parts.append(dotted(node.func) + "()")
    return ".".join(reversed(parts))


def _parse_time(tree: ast.Module) -> Iterator[ast.AST]:
    """Nodes that run when the scheduler parses the file: everything outside function and lambda bodies."""
    stack: list[ast.AST] = list(tree.body)
    while stack:
        node = stack.pop()
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef | ast.Lambda):
            # Decorator arguments and defaults run at parse time; the body does not.
            if not isinstance(node, ast.Lambda):
                stack.extend(node.decorator_list)
            stack.extend(node.args.defaults)
            continue
        yield node
        stack.extend(ast.iter_child_nodes(node))


def _heavy(call: ast.Call) -> bool:
    name = dotted(call.func)
    last = name.rsplit(".", 1)[-1]
    head = name.split(".", 1)[0]
    if name.endswith("Variable.get") or name.endswith("BaseHook.get_connection"):
        return True
    if head in ("requests", "httpx", "urllib") and last in _HTTP:
        return True
    if last == "connect" and head in _CONNECT_MODULES:
        return True
    if last == "create_engine":
        return True
    # SomeHook(...).get_records(...)
    return (
        last in _HOOK_METHODS
        and isinstance(call.func, ast.Attribute)
        and isinstance(call.func.value, ast.Call)
        and dotted(call.func.value.func).endswith("Hook")
    )


def _seconds(node: ast.AST | None) -> float | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, int | float) and not isinstance(node.value, bool):
        return float(node.value)
    if isinstance(node, ast.Call) and dotted(node.func).endswith("timedelta"):
        units = {"weeks": 604800, "days": 86400, "hours": 3600, "minutes": 60, "seconds": 1}
        total = 0.0
        for k in node.keywords:
            if k.arg in units and isinstance(k.value, ast.Constant) and isinstance(k.value.value, int | float):
                total += units[k.arg] * float(k.value.value)
            else:
                return None
        if node.args and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, int | float):
            total += 86400 * float(node.args[0].value)
        return total
    return None


def _true(node: ast.AST | None) -> bool:
    return isinstance(node, ast.Constant) and node.value is True


def _defaults(tree: ast.Module) -> dict[str, ast.expr]:
    """default_args dictionaries of the file, merged (inherited task settings)."""
    out: dict[str, ast.expr] = {}
    names = {
        n.targets[0].id: n.value
        for n in ast.walk(tree)
        if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name)
    }
    for n in ast.walk(tree):
        if isinstance(n, ast.keyword) and n.arg == "default_args":
            value = names.get(n.value.id) if isinstance(n.value, ast.Name) else n.value
            if isinstance(value, ast.Dict):
                for k, v in zip(value.keys, value.values, strict=True):
                    if isinstance(k, ast.Constant) and isinstance(k.value, str):
                        out[k.value] = v
    return out


def _cycle(edges: list[tuple[str, str, int]]) -> int | None:
    graph: dict[str, list[tuple[str, int]]] = {}
    for a, b, line in edges:
        graph.setdefault(a, []).append((b, line))
    state: dict[str, int] = {}
    for root in list(graph):
        if root in state:
            continue
        stack = [(root, iter(graph.get(root, [])))]
        state[root] = 1
        while stack:
            node, children = stack[-1]
            nxt = next(children, None)
            if nxt is None:
                state[node] = 2
                stack.pop()
                continue
            child, line = nxt
            if state.get(child) == 1:
                return line
            if child not in state:
                state[child] = 1
                stack.append((child, iter(graph.get(child, []))))
    return None


def _edges(tree: ast.Module) -> list[tuple[str, str, int]]:
    out: list[tuple[str, str, int]] = []

    def names(n: ast.AST) -> list[str]:
        items = n.elts if isinstance(n, ast.List | ast.Tuple) else [n]
        return [x.id for x in items if isinstance(x, ast.Name)]

    for n in ast.walk(tree):
        if isinstance(n, ast.BinOp) and isinstance(n.op, ast.RShift | ast.LShift):
            left = n.left.right if isinstance(n.left, ast.BinOp) and isinstance(n.left.op, type(n.op)) else n.left
            ups, downs = (
                (names(left), names(n.right)) if isinstance(n.op, ast.RShift) else (names(n.right), names(left))
            )
            out += [(a, b, n.lineno) for a in ups for b in downs]
        elif (
            isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and n.func.attr in ("set_upstream", "set_downstream")
            and isinstance(n.func.value, ast.Name)
            and n.args
        ):
            me = n.func.value.id
            for other in names(n.args[0]):
                out.append((other, me, n.lineno) if n.func.attr == "set_upstream" else (me, other, n.lineno))
    return out[:5000]


def check(s: Scan, tree: ast.Module) -> None:
    defaults = _defaults(tree)
    for node in _parse_time(tree):
        if isinstance(node, ast.Call) and _heavy(node):
            s.issue(
                "airflow.top_level",
                node.lineno,
                "Work done every time the DAG file is parsed",
                f"{dotted(node.func)}(...) runs at parse time. The scheduler parses DAG files every few seconds to "
                "minutes, so this call hits the database or network constantly and slows scheduling.",
                'Move it into a task, or use a template such as "{{ var.value.name }}" that resolves at run time.',
            )
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        op = dotted(node.func).rsplit(".", 1)[-1]
        kw = {k.arg: k.value for k in node.keywords if k.arg}
        if op in ("DAG", "dag"):
            _dag(s, node, kw, defaults)
            continue
        if op == "Connection" or op.endswith(("Operator", "Sensor", "Hook")):
            for key, value in kw.items():
                if (
                    _SECRET_ARG.match(key)
                    and isinstance(value, ast.Constant)
                    and isinstance(value.value, str)
                    and plausible_secret(key, value.value)
                ):
                    s.issue(
                        "airflow.credentials",
                        value.lineno,
                        "Credential written into the DAG",
                        "Anyone who can read the repository or the DAG folder can use this credential.",
                        "Rotate it and store it as an Airflow connection or in a secrets backend.",
                        "high",
                        "security",
                    )
        if not op.endswith(("Operator", "Sensor")):
            continue
        merged = {**defaults, **kw}
        if op.endswith("Sensor"):
            mode = merged.get("mode")
            reschedule = isinstance(mode, ast.Constant) and mode.value == "reschedule"
            timeout = _seconds(merged.get("timeout")) if "timeout" in merged else 7 * 86400.0
            if (
                not reschedule
                and not _true(merged.get("deferrable"))
                and timeout is not None
                and timeout >= LONG_SENSOR
            ):
                s.issue(
                    "airflow.sensor_poke",
                    node.lineno,
                    "Long-running sensor holds a worker slot",
                    "In poke mode the sensor occupies a worker slot for its whole timeout (7 days by default), "
                    "which can starve other tasks.",
                    'Use mode="reschedule" or deferrable=True, and set a realistic timeout.',
                )
        if _true(merged.get("depends_on_past")) and _true(merged.get("wait_for_downstream")):
            s.issue(
                "airflow.past_downstream",
                node.lineno,
                "One failed run blocks all later runs",
                "depends_on_past with wait_for_downstream makes each run wait for the previous run and its "
                "downstream tasks, so a single failure stalls the DAG until someone intervenes.",
                "Keep both only where strict ordering is needed, and alert on stuck runs.",
                "low",
                "bugs",
            )
    if (line := _cycle(_edges(tree))) is not None:
        s.issue(
            "airflow.cycle",
            line,
            "Task dependency cycle",
            "The tasks depend on each other in a loop; Airflow refuses to load a DAG with a cycle.",
            "Remove one of the dependencies so the graph has a clear start and end.",
            "high",
            "bugs",
        )


def _dag(s: Scan, node: ast.Call, kw: dict[str, ast.expr], defaults: dict[str, ast.expr]) -> None:
    if "schedule_interval" in kw:
        s.issue(
            "airflow.schedule_interval",
            kw["schedule_interval"].lineno,
            "Deprecated schedule_interval argument",
            "schedule_interval was deprecated in Airflow 2.4 and removed in Airflow 3.",
            "Use schedule=... instead (same values).",
            "low",
            "code_quality",
        )
    if "dagrun_timeout" not in kw and "execution_timeout" not in defaults:
        s.issue(
            "airflow.timeout",
            node.lineno,
            "No DAG run or task timeout",
            "Without dagrun_timeout or an execution_timeout, a hung task keeps its slot and the run never fails.",
            "Set dagrun_timeout on the DAG and execution_timeout in default_args.",
            "low",
            "bugs",
        )
    if _true(kw.get("catchup")) and "max_active_runs" not in kw:
        s.issue(
            "airflow.max_active_runs",
            node.lineno,
            "Backfill without a run limit",
            "With catchup on and no max_active_runs, enabling the DAG can start many past runs at once.",
            "Set max_active_runs (for example 1-3) for DAGs that catch up.",
            "low",
        )
