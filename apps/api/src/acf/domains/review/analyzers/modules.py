"""Module dependency graph (ASM-F-062): imports between the repository's own modules, cycles and a diagram.

A *module* is a source directory (a Python package, a JS/TS folder, a Java package). Imports are read
statically: Python with the AST (absolute and relative), JS/TS ``import``/``require``/``export ... from`` with
relative paths, Java ``package``/``import`` lines. Third-party imports are ignored. Strongly connected
modules form a cycle, reported with the import lines that close it. Labels in the diagram are sanitised and
node ids generated, because paths come from untrusted repository content."""

from __future__ import annotations

import ast
import posixpath
import re
from typing import Any

from acf.domains.review.cloud_map import _label

from .base import RawFinding, Snapshot, nonprod_reason

MAX_FILES = 3000
MAX_DIAGRAM_EDGES = 60
JS_EXT = (".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx")
JS_IMPORT = re.compile(
    r"""(?:\bimport\s+(?:[^'"]*?\sfrom\s+)?|\bexport\s+[^'";]*?\sfrom\s+|\brequire\s*\(\s*|\bimport\s*\(\s*)['"](\.{1,2}/[^'"]+)['"]"""
)
JAVA_PACKAGE = re.compile(r"^\s*package\s+([\w.]+)\s*;", re.M)
JAVA_IMPORT = re.compile(r"^\s*import\s+(?:static\s+)?([\w.]+)\s*;", re.M)
ENTRY = re.compile(
    r"(^|/)(main|__main__|app|application|wsgi|asgi|manage|worker|server|cli|index)\.(py|js|mjs|ts)$|(^|/)\w*Application\.java$"
)
Edge = tuple[str, str]  # module -> module
Row = dict[str, Any]


def _python_module(path: str) -> str:
    mod = path[:-3].replace("/", ".")
    return mod[: -len(".__init__")] if mod.endswith(".__init__") else mod


def _line(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def file_imports(snap: Snapshot) -> tuple[dict[str, str], list[tuple[str, str, int]]]:
    """Map of file -> module, and (importing file, imported file, line) for imports resolved inside the repo."""
    files = [
        f
        for f in sorted(snap.code_files(), key=lambda x: x.path)
        if f.text and not nonprod_reason(f.path) and f.path.endswith((".py", ".java", *JS_EXT))
    ][:MAX_FILES]
    paths = {f.path for f in files}
    # Entry points (composition roots) import everything; kept apart so they do not merge with leaf modules
    # that happen to share their directory, such as config.py next to main.py.
    module_of = {f.path: f.path if ENTRY.search(f.path) else posixpath.dirname(f.path) or "." for f in files}
    py_index: dict[str, str] = {}
    for p in paths:
        if p.endswith(".py"):
            full = _python_module(p)
            parts = full.split(".")
            for i in range(len(parts)):  # src/acf/x.py is importable as acf.x and src.acf.x
                py_index.setdefault(".".join(parts[i:]), p)
    java_pkg: dict[str, str] = {}
    java_cls: dict[str, str] = {}
    for f in files:
        if f.path.endswith(".java") and (m := JAVA_PACKAGE.search(f.text or "")):
            module_of[f.path] = m[1]
            java_pkg.setdefault(m[1], f.path)
            java_cls[m[1] + "." + posixpath.splitext(posixpath.basename(f.path))[0]] = f.path
    out: list[tuple[str, str, int]] = []
    for f in files:
        text = f.text or ""
        if f.path.endswith(".py"):
            try:
                tree = ast.parse(text)
            except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
                continue
            here = _python_module(f.path).split(".")
            package = here if f.path.endswith("__init__.py") else here[:-1]
            for node in ast.walk(tree):
                names: list[str] = []
                if isinstance(node, ast.Import):
                    names = [a.name for a in node.names]
                elif isinstance(node, ast.ImportFrom):
                    base = node.module or ""
                    if node.level:
                        anchor = package[: len(package) - (node.level - 1)] if node.level > 1 else package
                        base = ".".join([*anchor, *([base] if base else [])])
                    names = [base + "." + a.name for a in node.names if a.name != "*"] + [base]
                for name in names:
                    target = py_index.get(name)
                    if target and target != f.path:
                        out.append((f.path, target, getattr(node, "lineno", 1)))
                        break
        elif f.path.endswith(JS_EXT):
            for m in JS_IMPORT.finditer(text):
                base = posixpath.normpath(posixpath.join(posixpath.dirname(f.path), m[1]))
                stem = re.sub(r"\.(js|mjs|cjs|jsx)$", "", base)
                for cand in (base, *(stem + e for e in JS_EXT), *(base + "/index" + e for e in JS_EXT)):
                    if cand in paths and cand != f.path:
                        out.append((f.path, cand, _line(text, m.start())))
                        break
        elif f.path.endswith(".java"):
            for m in JAVA_IMPORT.finditer(text):
                name = m[1]
                target = java_cls.get(name) or java_pkg.get(name.rsplit(".", 1)[0]) or java_pkg.get(name)
                if target and target != f.path:
                    out.append((f.path, target, _line(text, m.start())))
    return module_of, out


def _sccs(nodes: list[str], edges: dict[str, set[str]]) -> list[list[str]]:
    """Tarjan's strongly connected components, iterative (no recursion limit on deep graphs)."""
    index: dict[str, int] = {}
    low: dict[str, int] = {}
    on: set[str] = set()
    stack: list[str] = []
    out: list[list[str]] = []
    counter = 0
    for root in nodes:
        if root in index:
            continue
        work = [(root, iter(sorted(edges.get(root, ()))))]
        index[root] = low[root] = counter
        counter += 1
        stack.append(root)
        on.add(root)
        while work:
            v, it = work[-1]
            nxt = next(it, None)
            if nxt is not None:
                if nxt not in index:
                    index[nxt] = low[nxt] = counter
                    counter += 1
                    stack.append(nxt)
                    on.add(nxt)
                    work.append((nxt, iter(sorted(edges.get(nxt, ())))))
                elif nxt in on:
                    low[v] = min(low[v], index[nxt])
                continue
            work.pop()
            if work:
                low[work[-1][0]] = min(low[work[-1][0]], low[v])
            if low[v] == index[v]:
                comp = []
                while True:
                    w = stack.pop()
                    on.discard(w)
                    comp.append(w)
                    if w == v:
                        break
                if len(comp) > 1:
                    out.append(sorted(comp))
    return out


def analyze(snap: Snapshot) -> tuple[Row, list[RawFinding]]:
    module_of, imports = file_imports(snap)
    edges: dict[str, set[str]] = {}
    evidence: dict[Edge, tuple[str, int]] = {}
    for src, dst, line in imports:
        a, b = module_of[src], module_of[dst]
        if a == b:
            continue
        edges.setdefault(a, set()).add(b)
        evidence.setdefault((a, b), (src, line))
    modules = sorted(set(module_of.values()))
    cycles = _sccs(modules, edges)
    pairs = sorted((a, b) for a, bs in edges.items() for b in bs)
    in_cycle = {m for c in cycles for m in c}
    shown = sorted(pairs, key=lambda e: (not (e[0] in in_cycle and e[1] in in_cycle), e))[:MAX_DIAGRAM_EDGES]
    ids: dict[str, str] = {}
    lines = ["flowchart LR"]
    for a, b in shown:
        for m in (a, b):
            if m not in ids:
                ids[m] = f"m{len(ids)}"
                lines.append(f'  {ids[m]}["{_label(m)}"]')
    for a, b in shown:
        arrow = "==>" if a in in_cycle and b in in_cycle and b in _reach(edges, b, a) else "-->"
        lines.append(f"  {ids[a]} {arrow} {ids[b]}")
    groups: list[Row] = []
    for c in cycles[:20]:
        loops = _shortest_cycles(c, edges)
        groups.append(
            {
                "modules": c,
                "loops": [
                    [
                        {"from": a, "to": b, "path": evidence[(a, b)][0], "line": evidence[(a, b)][1]}
                        for a, b in zip(loop, loop[1:] + loop[:1], strict=True)
                    ]
                    for loop in loops
                ],
            }
        )
    data: Row = {
        "modules": len(modules),
        "edges": len(pairs),
        "cycles": groups,
        "mermaid": "\n".join(lines) if shown else None,
        "truncated": len(pairs) > len(shown),
    }
    findings: list[RawFinding] = []
    shortest = [[i["from"] for i in g["loops"][0]] for g in groups[:3] if g["loops"]]
    if cycles:
        ev: list[dict[str, object]] = []
        for g in groups:
            for loop in g["loops"]:
                for i in loop:
                    item = {
                        "type": "code",
                        "path": i["path"],
                        "line": i["line"],
                        "snippet": f"{i['from']} imports {i['to']}",
                    }
                    if item not in ev:
                        ev.append(item)
        findings.append(
            RawFinding(
                "architecture",
                "medium",
                "Circular dependencies between modules",
                f"{len(cycles)} group{'s' if len(cycles) != 1 else ''} of modules import each other in a cycle; "
                f"the shortest: {'; '.join(' -> '.join([*loop, loop[0]]) for loop in shortest)}. "
                "Cycles make modules impossible to change, test or extract on their own.",
                "Move the shared code into a lower-level module, or invert one import with an interface or event.",
                "arch.module-cycle",
                ev[:25],
                "M",
            )
        )
    return data, findings


def _reach(edges: dict[str, set[str]], start: str, goal: str) -> set[str]:
    """Nodes reachable from start (stops early once goal is found); used to mark edges inside a cycle."""
    seen, todo = {start}, [start]
    while todo and goal not in seen:
        for n in edges.get(todo.pop(), ()):
            if n not in seen:
                seen.add(n)
                todo.append(n)
    return seen


def _shortest_cycles(group: list[str], edges: dict[str, set[str]], limit: int = 3) -> list[list[str]]:
    """Up to `limit` shortest distinct cycles inside one strongly connected group (BFS back from each edge)."""
    members = set(group)
    found: list[list[str]] = []
    seen: set[frozenset[str]] = set()
    candidates = []
    for a in sorted(group):
        for b in sorted(edges.get(a, set()) & members):
            prev: dict[str, str] = {b: b}
            todo = [b]
            while todo and a not in prev:
                nxt = []
                for n in todo:
                    for m in sorted(edges.get(n, set()) & members):
                        if m not in prev:
                            prev[m] = n
                            nxt.append(m)
                todo = nxt
            if a in prev:
                path = [a]
                while path[-1] != b:
                    path.append(prev[path[-1]])
                candidates.append([a, *reversed(path[1:])] if len(path) > 1 else [a])
    for loop in sorted(candidates, key=lambda x: (len(x), x)):
        key = frozenset(loop)
        if key not in seen:
            seen.add(key)
            found.append(loop)
        if len(found) >= limit:
            break
    return found
