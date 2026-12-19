"""Static declarations and line evidence only. Never load a customer module."""

import ast
import posixpath
import re
from itertools import islice
from typing import Any

from . import arch_code, dependencies, inventory
from .base import Snapshot, _safe_name, line_of

MAX_ROWS = 50_000

type Row = dict[str, Any]


def valid(path: str) -> bool:
    return (
        _safe_name(path) == path
        and not re.search(r"[:\x00-\x1f]", path)
        and all(part not in ("", ".", "..") for part in path.split("/"))
    )


def python_rows(text: str) -> list[Row]:
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, OverflowError):
        return []
    rows: list[Row] = []
    stack: list[tuple[ast.AST, str, bool]] = [(tree, "", False)]
    while stack:
        node, prefix, in_class = stack.pop()

        def add(kind: str, name: str, line: int = getattr(node, "lineno", 1)) -> None:
            rows.append(dict(kind=kind, name=name, line=line))

        if isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            in_class_node = isinstance(node, ast.ClassDef)
            add("class" if in_class_node else "method" if in_class else "function", prefix + node.name)
            prefix += node.name + "."
            in_class = in_class_node
            for decorator in node.decorator_list:
                if isinstance(decorator, ast.Call):
                    verb = arch_code._dotted(decorator.func).split(".")[-1]
                    route = arch_code._arg(decorator, 0) or arch_code._kw(decorator, "path")
                    if (
                        verb in ("get", "put", "patch", "post", "delete", "route", "api_route")
                        and route
                        and route.startswith("/")
                    ):
                        add("endpoint", verb.upper() + " " + route, decorator.lineno)
        elif isinstance(node, ast.Import):
            for alias in node.names:
                add("import", alias.name, alias.lineno)
        elif isinstance(node, ast.ImportFrom):
            add("import", "." * node.level + (node.module or ""))
        elif not prefix and isinstance(node, (ast.Assign, ast.AnnAssign)):
            for target in node.targets if isinstance(node, ast.Assign) else [node.target]:
                if isinstance(target, ast.Name) and target.id.isupper():
                    add("constant", target.id)
        elif (
            isinstance(node, ast.If)
            and isinstance(node.test, ast.Compare)
            and isinstance(node.test.left, ast.Name)
            and node.test.left.id == "__name__"
            and isinstance(node.test.ops[0], ast.Eq)
            and arch_code._str(node.test.comparators[0]) == "__main__"
        ):
            add("entry", "__main__")
        stack.extend((child, prefix, in_class) for child in ast.iter_child_nodes(node))
    return rows


JS = [
    ("class", r"\bclass\s+([\w$]+)"),
    ("function", r"\bfunction\s*\*?\s*([\w$]+)"),
    (
        "function",
        r"\b(?:const|let|var)\s+([\w$]+)(?:\s*:[^=;]+)?\s*=\s*(?:async\s*)?(?:function\b|(?:<[^;]+?>\s*)?(?:\([^;]*?\)|[\w$]+)\s*(?::[^=;]+)?=>)",
    ),
    ("constant", r"\bexport\s+const\s+([\w$]+)"),
    (
        "method",
        r"(?:^|[{};])\s*(?:(?:public|private|static|async|protected)\s+)*([\w$]+)(?:<[^;]+?>)?\s*\([^;{}]*\)\s*(?::[^;{}]+)?\{",
    ),
    ("import", r"""(?:\b(?:import|from)\s*|\brequire\s*\(\s*)['"]([^'"]+)"""),
]
GO = [
    ("class", r"\btype\s+(\w+)\s+(?:struct|interface)"),
    ("method", r"\bfunc\s*\([^)]*\)\s*(\w+)"),
    ("function", r"\bfunc\s+(\w+)"),
    ("constant", r"\bconst\s+([A-Z]\w*)"),
    ("import", r'\bimport\s+(?:[.\w]+\s+)?"([^"]+)"'),
]
MANAGED = [
    ("class", r"\b(?:class|record|interface|struct)\s+(\w+)"),
    ("import", r"\b(?:import|using)\s+(?:static\s+)?([\w.*]+)\s*;"),
    ("constant", r"\b(?:const|static\s+final)\s+[\w.<>]+\s+(\w+)"),
    (
        "method",
        r"(?:^|[;{}\]])\s*(?:(?:public|protected|private|async|static|virtual|final|override|abstract)\s+)*(?!return\b|new\b)[\w.<>?,\[\]]+\s+(\w+)(?:<[^>]+>)?\s*\(",
    ),
]
ROUTES = [
    r"""\.(get|put|post|patch|delete|HandleFunc|Handle|MapGet|MapPost|MapPut|MapDelete|MapPatch)\s*\(\s*['"](/[^'"]*)""",
    r'(?:@|\[)(?:Http)?(Get|Post|Put|Delete|Patch|Request)(?:Mapping)?\s*\(\s*(?:(?:value|path)\s*=\s*)?"([^"]*)',
    r'\.HandleFunc\(\s*"(GET|POST|DELETE|PUT|PATCH) (/[^"]*)',
]
TOKEN = re.compile(r"""//[^\n]*|/\*[\s\S]*?(?:\*/|\Z)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`""")


def extract(lang: str, text: str) -> list[Row]:
    if lang == "Python":
        return sorted(python_rows(text), key=lambda r: r["line"])
    rules = {"JavaScript": JS, "TypeScript": JS, "Go": GO, "Java": MANAGED, "C#": MANAGED}.get(lang)
    if not rules:
        return []
    # Keep offsets stable so matches starting inside comments and literals can be rejected.
    masked = TOKEN.sub(lambda m: re.sub(r"[^\n]", " ", m[0]), text)
    rows: list[Row] = []
    group = ""
    for n, (raw, code) in enumerate(zip(text.split("\n"), masked.split("\n"), strict=True), 1):
        if len(raw) > 2000:
            continue
        masked_line = code
        if lang == "Java":
            code = re.sub(r"@\w+(?:\([^)]*\))?", lambda m: " " * len(m[0]), code)
        if lang == "Go":
            if re.fullmatch(r"(?:import|const)\s*\(", code.strip()):
                group = code.partition("(")[0].strip()
            elif code.strip() == ")":
                group = ""
            elif group == "import" and (match := re.match(r'\s*(?:[.\w]+\s+)?"([^"]+)"', raw)):
                rows.append(dict(kind="import", name=match[1], line=n))
            elif group == "const" and (match := re.match(r"\s*([A-Z]\w*)", code)):
                rows.append(dict(kind="constant", name=match[1], line=n))
        arrows = set()
        for kind, pattern in rules:
            for m in re.finditer(pattern, raw if kind == "import" else code):
                if kind == "import" and code[m.start()] == " ":
                    continue
                if m[1] in ("if", "while", "for", "switch", "catch") or (kind == "constant" and m[1] in arrows):
                    continue
                if kind == "function":
                    arrows.add(m[1])
                rows.append(dict(kind=kind, name=m[1], line=n))
        for pattern in ROUTES:
            for m in re.finditer(pattern, raw, re.I):
                if masked_line[m.start()] != " ":
                    rows.append(dict(kind="endpoint", name=m[1].upper().removeprefix("MAP") + " " + m[2], line=n))
    return rows


def build(snap: Snapshot) -> Row:
    files = []
    rows: list[Row] = []
    truncated = False
    for path, f in sorted(snap.files.items()):
        if not valid(path):
            continue
        lang = inventory.LANGS.get(posixpath.splitext(path)[1].lower(), "Text" if f.text is not None else "Unknown")
        files.append(dict(path=path, size=f.size, language=lang, readable=f.text is not None))
        if len(rows) >= MAX_ROWS:
            truncated = True
            continue
        if f.text and not snap.excluded_reason(f):
            rows.extend(
                islice(
                    (
                        dict(r, path=path)
                        for r in extract(lang, f.text.replace("\r\n", "\n").replace("\r", "\n"))
                        if r["name"].isprintable() and len(r["name"]) <= 512
                    ),
                    MAX_ROWS + 1 - len(rows),
                )
            )
    for dep in dependencies.declared(snap):
        if len(rows) >= MAX_ROWS:
            truncated = True
            break
        if (
            valid(dep.path)
            and (file := snap.files.get(dep.path))
            and file.text
            and dep.name
            and dep.name.isprintable()
            and len(dep.name) <= 512
        ):
            i = file.text.find(dep.name)
            if i >= 0:
                rows.append(dict(path=dep.path, kind="dependency", name=dep.name, line=line_of(file.text, i)))
    return dict(files=files, rows=rows[:MAX_ROWS], truncated=truncated or len(rows) > MAX_ROWS)
