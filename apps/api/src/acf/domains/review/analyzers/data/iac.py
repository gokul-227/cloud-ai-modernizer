"""Bounded extraction of Terraform and CloudFormation resource attributes (scalars only).

Terraform blocks are found by brace matching; CloudFormation YAML blocks by indentation; CloudFormation
JSON is parsed with ``json``. Only enum-like scalar values are kept, never free text."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import PurePosixPath

MAX_BLOCK = 20_000
_TF_ATTR = re.compile(r"""(?m)^[ \t]*([A-Za-z_][\w]*)[ \t]*=[ \t]*"?([\w.:/-]{0,80})"?[ \t]*(?:#[^\n]*)?$""")
_YAML_ATTR = re.compile(r"""(?m)^([ \t]*)([A-Za-z_][\w]*)[ \t]*:[ \t]*['"]?([\w.:/-]{0,80})['"]?[ \t]*(?:#[^\n]*)?$""")
_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")


@dataclass
class Resource:
    name: str
    line: int  # line of the resource declaration
    attrs: dict[str, str] = field(default_factory=dict)  # snake_case name -> scalar value (lower-cased)
    lines: dict[str, int] = field(default_factory=dict)  # attribute -> line
    body: str = ""  # raw block text, for nested map lookups (bounded)

    def has(self, key: str) -> bool:
        return key in self.attrs

    def get(self, key: str, default: str = "") -> str:
        return self.attrs.get(key, default)

    def at(self, key: str) -> int:
        return self.lines.get(key, self.line)


def snake(name: str) -> str:
    return _CAMEL.sub("_", name).lower()


def _line(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def _tf(text: str, tf_type: str) -> list[Resource]:
    out = []
    for m in re.finditer(
        r'(?m)^[ \t]*resource[ \t]+"' + re.escape(tf_type) + r'"[ \t]+"([\w.-]{1,120})"[ \t]*\{', text
    ):
        depth, i, end = 1, m.end(), min(len(text), m.end() + MAX_BLOCK)
        while i < end and depth:
            c = text[i]
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
            i += 1
        body = text[m.end() : i - 1]
        base = _line(text, m.end())
        res = Resource(m[1], _line(text, m.start()), body=body)
        for a in _TF_ATTR.finditer(body):
            key = a[1].lower()
            if key not in res.attrs:
                res.attrs[key] = a[2].lower()
                res.lines[key] = base + body.count("\n", 0, a.start())
        out.append(res)
    return out


def _cfn_yaml(text: str, cfn_type: str) -> list[Resource]:
    out = []
    lines = text.splitlines()
    for m in re.finditer(r"(?m)^([ \t]*)Type:[ \t]*['\"]?" + re.escape(cfn_type) + r"['\"]?[ \t]*$", text):
        type_line = _line(text, m.start())
        indent = len(m[1])
        # The logical id is the nearest line above with less indentation.
        start = type_line - 2
        while start >= 0 and (not lines[start].strip() or len(lines[start]) - len(lines[start].lstrip()) >= indent):
            start -= 1
        if start < 0:
            continue
        head = lines[start].strip()
        name = head[:-1] if head.endswith(":") else head
        parent = len(lines[start]) - len(lines[start].lstrip())
        stop = type_line
        while stop < len(lines) and stop - start < 2000:
            raw = lines[stop]
            if raw.strip() and len(raw) - len(raw.lstrip()) <= parent:
                break
            stop += 1
        body = "\n".join(lines[start + 1 : stop])[:MAX_BLOCK]
        res = Resource(re.sub(r"[^\w.-]", "", name)[:120], start + 1, body=body)
        for a in _YAML_ATTR.finditer(body):
            key = snake(a[2])
            if key not in res.attrs and a[3]:
                res.attrs[key] = a[3].lower()
                res.lines[key] = start + 2 + body.count("\n", 0, a.start())
        out.append(res)
    return out


def _cfn_json(text: str, cfn_type: str) -> list[Resource]:
    try:
        doc = json.loads(text)
    except (ValueError, RecursionError):
        return []
    resources = doc.get("Resources") if isinstance(doc, dict) else None
    if not isinstance(resources, dict):
        return []
    out = []
    for name, spec in list(resources.items())[:500]:
        if not isinstance(spec, dict) or spec.get("Type") != cfn_type:
            continue
        pos = text.find(f'"{name}"')
        res = Resource(re.sub(r"[^\w.-]", "", str(name))[:120], _line(text, max(pos, 0)))
        raw = spec.get("Properties")
        props: dict[str, object] = raw if isinstance(raw, dict) else {}
        res.body = json.dumps(props)[:MAX_BLOCK]
        for key, value in props.items():
            if isinstance(value, bool | int | float | str) and re.fullmatch(r"[\w.:/-]{0,80}", str(value)):
                res.attrs[snake(str(key))] = str(value).lower()
                res.lines[snake(str(key))] = res.line
        out.append(res)
    return out


def resources(path: str, text: str, tf_type: str, cfn_type: str) -> list[Resource]:
    suffix = PurePosixPath(path).suffix.lower()
    if suffix == ".tf":
        return _tf(text, tf_type) if tf_type in text else []
    if cfn_type not in text:
        return []
    if suffix == ".json":
        return _cfn_json(text, cfn_type)
    if suffix in (".yml", ".yaml", ".template"):
        return _cfn_yaml(text, cfn_type)
    return []


def number(value: str) -> float | None:
    try:
        return float(value)
    except ValueError:
        return None


def truthy(value: str) -> bool:
    return value.lower() in ("true", "yes", "1")
