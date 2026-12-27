"""Code metrics beyond Python (ASM-F-061): function length and cyclomatic complexity for JavaScript, TypeScript,
Java, Go, C# and Kotlin with a linear tokeniser, and a maintainability index per file for every code language.

Complexity is 1 + decision points (``if``, loops, ``case``, ``catch``, ``&&``, ``||``, ternary ``?``) in the
function body, nested functions included, the same way the Python rule counts. Strings and comments are blanked
first so their contents never count. The maintainability index is the common 0-100 form:
``max(0, (171 - 5.2 ln V - 0.23 CC - 16.2 ln LOC) * 100 / 171)`` with V the Halstead volume of the file's
tokens, CC its decision count + 1 and LOC its non-blank lines."""

from __future__ import annotations

import ast
import math
import re
from dataclasses import dataclass

BRACE_LANGS = {".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".java", ".go", ".cs", ".kt"}
MASK = re.compile(r"""//[^\n]*|/\*[\s\S]*?(?:\*/|\Z)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`""")
PY_MASK = re.compile(
    r"""#[^\n]*|'''[\s\S]*?(?:'''|\Z)|\"\"\"[\s\S]*?(?:\"\"\"|\Z)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'"""
)
DECISION = re.compile(r"\b(?:if|for|foreach|while|case|catch|elif|except|and|or)\b|&&|\|\||(?<!\?)\?(?![.?:])")
CONTROL = {
    "if",
    "for",
    "foreach",
    "while",
    "switch",
    "catch",
    "with",
    "return",
    "function",
    "else",
    "do",
    "try",
    "using",
    "lock",
    "synchronized",
    "new",
    "typeof",
    "sizeof",
    "when",
    "select",
    "go",
    "defer",
}
HEADER = re.compile(
    r"(?:\bfunc\s*(?:\([^()]*\)\s*)?(?P<go>\w+)\s*\([^()]*\)[^{;]*"  # Go functions and methods
    r"|\bfunction\s*\*?\s*(?P<fn>[\w$]+)\s*\([^()]*\)[^{;]*"  # JS function declarations
    r"|\b(?P<arrow>[\w$]+)\s*(?::[^=;{}]+)?=\s*(?:async\s+)?(?:\([^()]*\)|[\w$]+)\s*(?::[^=;{}]+)?=>\s*"  # const f = () =>
    r"|(?P<method>[\w$]+)\s*(?:<[^<>;{}]*>)?\s*\([^()]*\)\s*(?::\s*[^{;=]+|throws\s+[\w.,\s]+)?\s*)$"  # name(...) {
)
TOKEN = re.compile(r"[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|==?=?|!==?|<=|>=|&&|\|\||=>|[-+*/%<>!&|^~?:.,;(){}\[\]=]")


@dataclass
class Function:
    name: str
    line: int
    lines: int
    complexity: int
    body: str = ""


def mask(text: str, python: bool = False) -> str:
    """Blank strings and comments, keeping offsets and newlines so positions still map to lines."""
    return (PY_MASK if python else MASK).sub(lambda m: re.sub(r"[^\n]", " ", m[0]), text)


def functions(text: str) -> list[Function]:
    """Functions of a brace language with their length and complexity."""
    code = mask(text)
    out: list[Function] = []
    for m in re.finditer(r"\{", code):
        start = max(code.rfind(";", 0, m.start()), code.rfind("}", 0, m.start()), code.rfind("{", 0, m.start()))
        head = code[start + 1 : m.start()]
        if len(head) > 400:
            head = head[-400:]
        h = HEADER.search(head.replace("\n", " "))
        if not h:
            continue
        name = h["go"] or h["fn"] or h["arrow"] or h["method"]
        if not name or name in CONTROL:
            continue
        end = _match(code, m.start())
        body = code[m.start() : end]
        line = code.count("\n", 0, m.start()) + 1
        out.append(Function(name, line, body.count("\n") + 1, 1 + len(DECISION.findall(body)), body))
    return out


def _match(code: str, open_at: int) -> int:
    depth = 0
    for i in range(open_at, len(code)):
        if code[i] == "{":
            depth += 1
        elif code[i] == "}":
            depth -= 1
            if depth == 0:
                return i + 1
    return len(code)


def _mi(code: str) -> float | None:
    loc = sum(1 for ln in code.splitlines() if ln.strip())
    tokens = TOKEN.findall(code)
    distinct = len(set(tokens))
    if not loc or distinct < 2:
        return None
    volume = len(tokens) * math.log2(distinct)
    cc = 1 + len(DECISION.findall(code))
    return max(0.0, (171 - 5.2 * math.log(volume) - 0.23 * cc - 16.2 * math.log(loc)) * 100 / 171)


def _python_bodies(text: str) -> list[str]:
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
        return []
    lines = mask(text, python=True).splitlines()
    return [
        "\n".join(lines[n.lineno - 1 : n.end_lineno or n.lineno])
        for n in ast.walk(tree)
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))
    ]


def maintainability(text: str, python: bool = False) -> float | None:
    """0-100 maintainability index of a file: the average over its functions (as IDEs report it for a type),
    or the whole file when it has no functions. None for files under 20 non-blank lines."""
    code = mask(text, python)
    if sum(1 for ln in code.splitlines() if ln.strip()) < 20:
        return None
    bodies = _python_bodies(text) if python else [f.body for f in functions(text)]
    values = [v for v in (_mi(b) for b in bodies) if v is not None] or [v for v in [_mi(code)] if v is not None]
    return round(sum(values) / len(values), 1) if values else None
