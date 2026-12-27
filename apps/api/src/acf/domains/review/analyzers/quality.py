"""Maintainability: very large files, long/complex functions (Python AST; JS/TS/Java/Go/C#/Kotlin via
metrics.py), a maintainability index per file, duplicate code, debt markers."""

from __future__ import annotations

import ast
import hashlib
import posixpath
import re
from collections import defaultdict

from acf.domains.review.analyzers import metrics
from acf.domains.review.analyzers.base import RawFinding, Snapshot, leading_header_end, nonprod_reason

CODE = {".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".kt", ".go", ".rb", ".php", ".cs", ".rs", ".vue"}
LOW_MAINTAINABILITY = 10  # common 0-100 scale: below 10 is "hard to maintain"
BRANCHES = (ast.If, ast.For, ast.While, ast.Try, ast.With, ast.BoolOp, ast.IfExp, ast.comprehension, ast.Match)


def _complexity(node: ast.AST) -> int:
    return 1 + sum(isinstance(n, BRANCHES) for n in ast.walk(node))


def scan(snap: Snapshot) -> list[RawFinding]:
    big, long_fn, complex_fn, todos, hard = [], [], [], [], []
    windows: dict[str, list[tuple[str, int]]] = defaultdict(list)
    for f in snap.code_files():
        ext = posixpath.splitext(f.path)[1].lower()
        if ext not in CODE or not f.text:
            continue
        lines = f.text.splitlines()
        if len(lines) > 800 and not re.search(r"migrations?/", f.path):
            big.append({"type": "code", "path": f.path, "line": 1, "snippet": f"{len(lines)} lines"})
        for i, ln in enumerate(lines, 1):
            if re.search(r"\b(TODO|FIXME|HACK|XXX)\b", ln):
                todos.append({"type": "code", "path": f.path, "line": i, "snippet": ln.strip()[:160]})
        norm = [re.sub(r"\s+", " ", ln.strip()) for ln in lines]
        # Licence / SPDX / copyright headers repeat verbatim in every file; they are not duplicated logic.
        # Test/fixture/migration files repeat setup by design and are left out of duplication.
        start = len(norm) if nonprod_reason(f.path) else leading_header_end(lines)
        for i in range(start, max(0, len(norm) - 8)):
            block = norm[i : i + 8]
            if sum(len(x) for x in block) > 240:
                windows[hashlib.sha1("\n".join(block).encode(), usedforsecurity=False).hexdigest()].append(
                    (f.path, i + 1)
                )
        if (ext == ".py" or ext in metrics.BRACE_LANGS) and not nonprod_reason(f.path):
            mi = metrics.maintainability(f.text, python=ext == ".py")
            if mi is not None and mi < LOW_MAINTAINABILITY:
                hard.append({"type": "code", "path": f.path, "line": 1, "snippet": f"maintainability index {mi}"})
        if ext in metrics.BRACE_LANGS and not nonprod_reason(f.path):
            for fn in metrics.functions(f.text):
                ev = {"type": "code", "path": f.path, "line": fn.line, "snippet": f"{fn.name} ({fn.lines} lines)"}
                if fn.lines > 80:
                    long_fn.append(ev)
                if fn.complexity > 15:
                    complex_fn.append({**ev, "snippet": f"{fn.name} (complexity {fn.complexity})"})
        if ext == ".py":
            try:
                tree = ast.parse(f.text)
            except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
                continue
            for node in ast.walk(tree):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    length = (node.end_lineno or node.lineno) - node.lineno + 1
                    ev = {
                        "type": "code",
                        "path": f.path,
                        "line": node.lineno,
                        "snippet": f"def {node.name} ({length} lines)",
                    }
                    if length > 80:
                        long_fn.append(ev)
                    cc = _complexity(node)
                    if cc > 15:
                        complex_fn.append({**ev, "snippet": f"def {node.name} (complexity {cc})"})
    dups = [locs for locs in windows.values() if len({p for p, _ in locs}) > 1 or len(locs) > 1]
    out: list[RawFinding] = []
    if big:
        out.append(
            RawFinding(
                "code_quality",
                "medium",
                "Very large source files",
                f"{len(big)} files exceed 800 lines, which usually mixes responsibilities and slows reviews.",
                "Split by responsibility (modules per feature/layer).",
                "qa.large-file",
                big[:25],
                "M",
            )
        )
    if long_fn:
        out.append(
            RawFinding(
                "code_quality",
                "medium",
                "Long functions",
                f"{len(long_fn)} functions are longer than 80 lines.",
                "Extract well-named helpers; aim for functions that fit on one screen.",
                "qa.long-function",
                long_fn[:25],
                "M",
            )
        )
    if complex_fn:
        out.append(
            RawFinding(
                "bugs",
                "medium",
                "Highly complex functions",
                f"{len(complex_fn)} functions have cyclomatic complexity above 15; defect rates rise sharply with complexity.",
                "Refactor into smaller functions and add tests for each branch.",
                "qa.complexity",
                complex_fn[:25],
                "M",
            )
        )
    if len(dups) >= 3:
        duplicate_evidence: list[dict[str, object]] = [
            {"type": "code", "path": p, "line": ln, "snippet": "duplicated 8-line block"}
            for locs in dups[:10]
            for p, ln in locs[:2]
        ]
        out.append(
            RawFinding(
                "code_quality",
                "low",
                "Duplicated code",
                f"{len(dups)} blocks of 8+ lines are repeated; fixes must be applied in several places.",
                "Extract shared logic into a function or module.",
                "qa.duplication",
                duplicate_evidence[:25],
                "M",
            )
        )
    if hard:
        hard.sort(key=lambda e: float(str(e["snippet"]).rsplit(" ", 1)[1]))
        out.append(
            RawFinding(
                "code_quality",
                "low",
                "Files that are hard to maintain",
                f"{len(hard)} file{'s have' if len(hard) != 1 else ' has'} a maintainability index below "
                f"{LOW_MAINTAINABILITY} out of 100 (size, branching and vocabulary combined). Changes there take "
                "longer and break more often.",
                "Split the file by responsibility and simplify its most complex functions first.",
                "qa.maintainability",
                hard[:25],
                "M",
            )
        )
    if len(todos) >= 10:
        out.append(
            RawFinding(
                "code_quality",
                "low",
                "Accumulated TODO/FIXME markers",
                f"{len(todos)} TODO/FIXME/HACK markers indicate unfinished work and known shortcuts.",
                "Triage them into the backlog and remove stale ones.",
                "qa.todos",
                todos[:25],
                "S",
            )
        )
    return out
