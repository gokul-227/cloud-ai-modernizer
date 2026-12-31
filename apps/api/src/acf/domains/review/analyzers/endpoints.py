"""API endpoint inventory (ASM-F-063): routes declared in code and in OpenAPI files, listed per service.

Python is read with the AST (FastAPI/Starlette routers including ``prefix=``, Flask ``methods=``, Django
``path()``/``re_path()`` in ``urls.py``); Express, Spring, ASP.NET and Go routes come from the code index
patterns; OpenAPI/Swagger documents (YAML or JSON) add their ``paths``. Every endpoint keeps its file and line.
Static and bounded; nothing is imported or executed."""

from __future__ import annotations

import ast
import json
import posixpath
import re
from typing import Any

import yaml

from . import arch_code, code_index, inventory, yamlsafe
from .base import Snapshot, line_of, nonprod_reason

MAX_ENDPOINTS = 500
MAX_SPEC_BYTES = 2_000_000
VERBS = ("get", "post", "put", "patch", "delete", "head", "options")
MANIFESTS = (
    "package.json",
    "pyproject.toml",
    "setup.py",
    "requirements.txt",
    "go.mod",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "Dockerfile",
    "Cargo.toml",
    "Gemfile",
    "composer.json",
)
FRAMEWORK = {
    "JavaScript": "Express-style",
    "TypeScript": "Express-style",
    "Go": "Go net/http",
    "Java": "Spring",
    "C#": "ASP.NET",
}
Row = dict[str, Any]
# Receivers that are routers in Express, Koa, Fastify, Hono and similar; anything else (maps, caches) is skipped.
JS_ROUTER = re.compile(
    r"\b(?:app|router|routes?|server|api|fastify|hono|express\(\)|r|v\d+|\w+Router|\w+Routes)\s*\.\s*"
    r"(?:get|put|post|patch|delete|all)\s*\(",
    re.I,
)


def _join(prefix: str, path: str) -> str:
    if not prefix:
        return path or "/"
    return (prefix.rstrip("/") + "/" + path.lstrip("/")).rstrip("/") or "/"


def python_endpoints(path: str, text: str) -> list[Row]:
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
        return []
    prefixes: dict[str, str] = {}
    for node in ast.walk(tree):  # router = APIRouter(prefix="/api") / Blueprint("x", __name__, url_prefix="/x")
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call) and len(node.targets) == 1:
            target = node.targets[0]
            ctor = arch_code._dotted(node.value.func).split(".")[-1]
            if isinstance(target, ast.Name) and ctor in ("APIRouter", "Blueprint", "FastAPI", "Router"):
                prefixes[target.id] = arch_code._kw(node.value, "prefix", "url_prefix") or ""
    out: list[Row] = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for d in node.decorator_list:
                if not isinstance(d, ast.Call):
                    continue
                parts = arch_code._dotted(d.func).split(".")
                verb, owner = parts[-1], parts[0] if len(parts) > 1 else ""
                route = arch_code._arg(d, 0)
                if route is None:
                    route = arch_code._kw(d, "path", "rule")
                if route is None or (route and not route.startswith("/")):
                    continue
                full = _join(prefixes.get(owner, ""), route)
                if verb in VERBS:
                    methods = [verb.upper()]
                elif verb in ("route", "api_route", "websocket"):
                    methods = ["WS"] if verb == "websocket" else []
                    for k in d.keywords:
                        if k.arg == "methods" and isinstance(k.value, (ast.List, ast.Tuple, ast.Set)):
                            methods += [m.upper() for e in k.value.elts if (m := arch_code._str(e))]
                    methods = methods or (["GET"] if verb == "route" else ["ANY"])
                else:
                    continue
                fw = "FastAPI" if owner in prefixes or verb == "api_route" else "Flask/Starlette"
                out += [dict(method=m, path=full, framework=fw, file=path, line=d.lineno) for m in methods]
    if posixpath.basename(path) == "urls.py":  # Django
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and arch_code._dotted(node.func).split(".")[-1] in ("path", "re_path", "url"):
                route = arch_code._arg(node, 0)
                if route is not None and len(node.args) >= 2:
                    clean = "/" + route.lstrip("^").rstrip("$").lstrip("/")
                    out.append(dict(method="ANY", path=clean, framework="Django", file=path, line=node.lineno))
    return out


def openapi_endpoints(path: str, text: str) -> list[Row]:
    if len(text) > MAX_SPEC_BYTES or not re.search(r"""(^|["{\s])["']?(openapi|swagger)["']?\s*:""", text[:4000]):
        return []
    try:
        doc = json.loads(text) if path.endswith(".json") else yamlsafe.load(text)
    except (ValueError, RecursionError, yaml.YAMLError):
        return []
    if not isinstance(doc, dict) or not isinstance(doc.get("paths"), dict):
        return []
    base = ""
    if isinstance(doc.get("basePath"), str):
        base = doc["basePath"]
    out: list[Row] = []
    for route, ops in doc["paths"].items():
        if not isinstance(route, str) or not isinstance(ops, dict):
            continue
        m = re.search(rf"^\s*['\"]?{re.escape(route)}['\"]?\s*:", text, re.M)
        line = line_of(text, m.start()) if m else 1
        for verb in ops:
            if isinstance(verb, str) and verb.lower() in VERBS:
                out.append(
                    dict(method=verb.upper(), path=_join(base, route), framework="OpenAPI", file=path, line=line)
                )
    return out


def _service(path: str, roots: list[str]) -> str:
    for root in roots:  # longest first
        if root == "" or path.startswith(root + "/"):
            return root or "(repository root)"
    return "(repository root)"


def analyze(snap: Snapshot) -> Row:
    roots = sorted(
        {posixpath.dirname(p) for p in snap.files if posixpath.basename(p) in MANIFESTS and not nonprod_reason(p)},
        key=lambda r: (-len(r), r),
    )
    found: list[Row] = []
    for f in sorted(snap.code_files(), key=lambda x: x.path):
        if not f.text or nonprod_reason(f.path):
            continue
        ext = posixpath.splitext(f.path)[1].lower()
        lang = inventory.LANGS.get(ext, "")
        if lang == "Python":
            found += python_endpoints(f.path, f.text)
        elif lang in FRAMEWORK:
            lines = f.text.replace("\r\n", "\n").split("\n")
            for r in code_index.extract(lang, "\n".join(lines)):
                if r["kind"] == "endpoint":
                    if lang in ("JavaScript", "TypeScript") and not JS_ROUTER.search(lines[r["line"] - 1]):
                        continue  # cache.get("/x"), pages.get("/") and other Map lookups are not routes
                    method, _, route = r["name"].partition(" ")
                    method = {"HANDLEFUNC": "ANY", "HANDLE": "ANY", "REQUEST": "ANY"}.get(method, method)
                    found.append(
                        dict(method=method, path=route, framework=FRAMEWORK[lang], file=f.path, line=r["line"])
                    )
        elif ext in (".yaml", ".yml", ".json"):
            found += openapi_endpoints(f.path, f.text)
    seen: set[tuple[str, str, str, str]] = set()
    rows: list[Row] = []
    for r in found:
        r["service"] = _service(r["file"], roots)
        key = (r["service"], r["method"], r["path"], r["framework"])
        if key in seen:
            continue
        seen.add(key)
        rows.append(r)
    rows.sort(key=lambda r: (r["service"], r["path"], r["method"]))
    by_service: dict[str, int] = {}
    for r in rows:
        by_service[r["service"]] = by_service.get(r["service"], 0) + 1
    return dict(
        total=len(rows),
        truncated=len(rows) > MAX_ENDPOINTS,
        by_service=by_service,
        endpoints=rows[:MAX_ENDPOINTS],
    )
