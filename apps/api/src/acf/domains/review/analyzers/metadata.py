"""Shared path checks and redaction for source metadata."""

import re
from typing import Any

from acf.logging import redact

from .base import _safe_name
from .security import RULES

type Row = dict[str, Any]


def valid(path: str) -> bool:
    return (
        _safe_name(path) == path
        and not re.search(r"[:\x00-\x1f]", path)
        and all(part not in ("", ".", "..") for part in path.split("/"))
    )


def clean(value: str) -> str:
    if re.search(r"(?i)://[^/\s]+@|-----BEGIN|\b[A-Za-z0-9_+-]{32,}\b|\bbearer\s+\S+", value):
        return "[REDACTED]"
    if any(rule.secret and rule.pattern.search(value) for rule in RULES):
        return "[REDACTED]"
    return redact(
        re.sub(
            r"(?i)(?:password|secret|token|api[_-]?key)[\x22\x27]?\s*(?:[:=]|is\b)\s*.*",
            "[REDACTED]",
            value,
            flags=re.S,
        )
    )
