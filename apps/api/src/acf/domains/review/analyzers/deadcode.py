"""Dead code detection (ASM-F-060), tuned for few false positives.

* Python: top-level functions and classes whose name appears nowhere else in the repository (any text file,
  strings and comments included, so ``getattr(mod, "name")``, config entry points and templates count as
  use), and imports never used in their file.
* JavaScript/TypeScript: named exports whose name appears in no other file.

Skipped on purpose: decorated definitions (routes, fixtures, registered handlers), dunder and test names,
``__all__`` members, ``__init__.py`` re-exports, framework file conventions (Next.js route segment exports,
Storybook, configs), and anything in tests, fixtures, migrations or generated code. Static only."""

from __future__ import annotations

import ast
import posixpath
import re
from collections import Counter

from .base import RawFinding, Snapshot, nonprod_reason

MAX_FILES = 5000
TOKEN = re.compile(r"[A-Za-z_$][\w$]*")
JS_EXT = (".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx")
JS_EXPORT = re.compile(
    r"^\s*export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|enum|interface|type|abstract\s+class)\s+([A-Za-z_$][\w$]*)",
    re.M,
)
# Names that frameworks read from a module by convention, never imported by the app itself.
FRAMEWORK_EXPORTS = {
    "default",
    "metadata",
    "generateMetadata",
    "generateStaticParams",
    "generateViewport",
    "viewport",
    "revalidate",
    "dynamic",
    "dynamicParams",
    "fetchCache",
    "runtime",
    "preferredRegion",
    "maxDuration",
    "config",
    "middleware",
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS",
    "loader",
    "action",
    "meta",
    "links",
    "handle",
    "getServerSideProps",
    "getStaticProps",
    "getStaticPaths",
    "headers",
    "ErrorBoundary",
    "HydrateFallback",
    "handler",
    "main",
    "setup",
    "teardown",
    "register",
    "activate",
    "deactivate",
}
CONFIG_FILE = re.compile(
    r"(^|/)[\w.-]*\.(config|setup|stories|story|d)\.[cm]?[jt]sx?$|(^|/)(index|main)\.[cm]?[jt]sx?$"
)
PY_KEEP = re.compile(r"^(test_|Test|_?_.*__$)|^(main|app|application|handler|lambda_handler|setup|teardown)$")


def _skip(path: str) -> bool:
    return nonprod_reason(path) is not None or bool(re.search(r"(^|/)(scripts?|examples?|docs?|bin)/", path))


def scan(snap: Snapshot) -> list[RawFinding]:
    files = [f for f in sorted(snap.code_files(), key=lambda x: x.path) if f.text][:MAX_FILES]
    texts = {f.path: f.text or "" for f in snap.text_files() if f.text}
    per_file: dict[str, Counter[str]] = {p: Counter(TOKEN.findall(t)) for p, t in texts.items()}
    total: Counter[str] = Counter()
    for c in per_file.values():
        total.update(c)

    def used_elsewhere(name: str, path: str) -> bool:
        return total[name] - per_file[path][name] > 0

    unused_defs: list[dict[str, object]] = []
    unused_imports: list[dict[str, object]] = []
    for f in files:
        if _skip(f.path):
            continue
        text = f.text or ""
        if f.path.endswith(".py"):
            try:
                tree = ast.parse(text)
            except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
                continue
            exported = _dunder_all(tree)
            lines = text.splitlines()
            for node in tree.body:
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    name = node.name
                    if node.decorator_list or PY_KEEP.search(name) or name in exported:
                        continue
                    if per_file[f.path][name] == 1 and not used_elsewhere(name, f.path):
                        kind = "class" if isinstance(node, ast.ClassDef) else "function"
                        unused_defs.append(
                            {"type": "code", "path": f.path, "line": node.lineno, "snippet": f"{kind} {name}"}
                        )
            if posixpath.basename(f.path) == "__init__.py":
                continue
            for node in tree.body:
                if not isinstance(node, (ast.Import, ast.ImportFrom)):
                    continue
                if isinstance(node, ast.ImportFrom) and node.module == "__future__":
                    continue
                line = lines[node.lineno - 1] if node.lineno <= len(lines) else ""
                if "noqa" in line:
                    continue
                for alias in node.names:
                    if alias.name == "*":
                        continue
                    bound = alias.asname or alias.name.split(".")[0]
                    if alias.asname and alias.asname == alias.name:
                        continue  # explicit re-export: "import x as x"
                    if bound in exported:
                        continue
                    # Bound once by the import itself; any second occurrence (code, string annotation) is a use.
                    if per_file[f.path][bound] <= _occurrences_in_imports(tree, bound):
                        unused_imports.append(
                            {"type": "code", "path": f.path, "line": node.lineno, "snippet": f"import {bound}"}
                        )
        elif f.path.endswith(JS_EXT) and not CONFIG_FILE.search(f.path):
            if re.search(r"(^|/)(app|pages|routes)/", f.path) and re.search(
                r"(^|/)(page|layout|route|loading|error|not-found|template|default|head|middleware|_app|_document)\.[jt]sx?$",
                f.path,
            ):
                continue
            for m in JS_EXPORT.finditer(text):
                name = m[1]
                if name in FRAMEWORK_EXPORTS or used_elsewhere(name, f.path):
                    continue
                if per_file[f.path][name] == 1:  # not even used inside its own file
                    at = text.count("\n", 0, m.start()) + 1
                    unused_defs.append({"type": "code", "path": f.path, "line": at, "snippet": f"export {name}"})
    out: list[RawFinding] = []
    if unused_defs:
        out.append(
            RawFinding(
                "code_quality",
                "low",
                "Unused functions, classes and exports",
                f"{len(unused_defs)} definition{'s are' if len(unused_defs) != 1 else ' is'} never referenced "
                "anywhere else in the repository (names were searched in all text files, including strings). "
                "Dead code still has to be read, maintained and migrated.",
                "Delete them, or document why they must stay (for example a public API used by other repositories).",
                "qa.dead-code",
                unused_defs[:25],
                "S",
            )
        )
    if len(unused_imports) >= 3:
        out.append(
            RawFinding(
                "code_quality",
                "low",
                "Unused imports",
                f"{len(unused_imports)} imports are never used in their file. They slow start-up, hide real "
                "dependencies and can create import cycles.",
                "Remove them; a linter such as Ruff (F401) or ESLint (no-unused-vars) keeps them out.",
                "qa.unused-import",
                unused_imports[:25],
                "S",
            )
        )
    return out


def _dunder_all(tree: ast.Module) -> set[str]:
    names: set[str] = set()
    for node in tree.body:
        if isinstance(node, ast.Assign):
            targets, value = node.targets, node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None:
            targets, value = [node.target], node.value
        else:
            continue
        if any(isinstance(t, ast.Name) and t.id == "__all__" for t in targets):
            for elt in getattr(value, "elts", []):
                if isinstance(elt, ast.Constant) and isinstance(elt.value, str):
                    names.add(elt.value)
    return names


def _occurrences_in_imports(tree: ast.Module, bound: str) -> int:
    """How often the bound name is written in import statements (``from a import b`` writes b once,
    ``import a.b`` writes a once; ``import a as b`` writes a and b)."""
    n = 0
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            if isinstance(node, ast.ImportFrom) and node.module:
                n += TOKEN.findall(node.module).count(bound)
            for alias in node.names:
                n += TOKEN.findall(alias.name).count(bound) + (alias.asname == bound)
    return n
