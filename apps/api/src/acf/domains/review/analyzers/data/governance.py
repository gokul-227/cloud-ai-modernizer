"""Data quality and governance signals (ASM-F-039): dbt test coverage, data quality frameworks, PII-like
column names without tags or masking, data contracts and ownership metadata.

Column names only: no data is read. PII detection is by name and therefore a hint, labelled as such."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import PurePosixPath
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from ..metadata import Row
    from ..pipelines import Scan

PII_NAME = re.compile(
    r"^(?:e_?mail(?:_address)?|phone(?:_number)?|mobile(?:_number)?|ssn|social_security(?:_number)?|tax_id|"
    r"national_id|passport(?:_number)?|first_name|last_name|full_name|date_of_birth|dob|birth_?date|"
    r"street(?:_address)?|address(?:_line_?\d)?|post_?code|zip(?:_code)?|iban|credit_card(?:_number)?|"
    r"card_number|ip_address)$",
    re.I,
)
_PROTECTED = re.compile(r"(?i)\bpii\b|sensitive|policy_tags|masking_policy|\bmasked\b|classification")
_COLUMN = re.compile(r"""^(\s*)-\s*name:\s*['"]?([\w.-]{1,128})['"]?\s*$""")
_MASKING = re.compile(r"snowflake_masking_policy|(?i:create\s+(?:or\s+replace\s+)?masking\s+policy)|policy_tags")
_CONTRACT = re.compile(r"(?m)contract:\s*(?:\{\s*enforced:\s*true|\n\s+enforced:\s*true)")
_OWNER = re.compile(r"(?m)^\s+(?:owner|group):\s*\S")
FRAMEWORKS: dict[str, re.Pattern[str]] = {
    "Great Expectations": re.compile(r"\bgreat_expectations\b|\bgx\.get_context\b"),
    "Deequ": re.compile(r"\bpydeequ\b|com\.amazon\.deequ"),
    "Soda": re.compile(r"\bsoda\.scan\b|\bfrom soda\b|^checks for \w", re.M),
    "dbt-expectations": re.compile(r"dbt_expectations|calogica/dbt_expectations"),
    "Elementary": re.compile(r"elementary-data/elementary|\belementary\.\w"),
}
MAX_COLUMNS = 200


@dataclass
class State:
    frameworks: dict[str, Row] = field(default_factory=dict)
    pii: list[Row] = field(default_factory=list)
    masking: bool = False
    contracts: bool = False
    ownership: bool = False


def scan(s: Scan, path: str, text: str, state: State, dbt_schema: bool) -> None:
    window = text[:500_000]
    name = PurePosixPath(path).name.lower()
    for fw, pattern in FRAMEWORKS.items():
        if fw not in state.frameworks and (m := pattern.search(window)):
            state.frameworks[fw] = s.evidence(s.line(m.start()))
    if fw_file := {"great_expectations.yml": "Great Expectations", "checks.yml": "Soda"}.get(name):
        state.frameworks.setdefault(fw_file, s.evidence(1))
    state.masking = state.masking or bool(_MASKING.search(window))
    if name in ("datacontract.yaml", "datacontract.yml") or name.endswith(".odcs.yaml"):
        state.contracts = True
    if dbt_schema:
        state.contracts = state.contracts or bool(_CONTRACT.search(window))
        state.ownership = state.ownership or bool(_OWNER.search(window))
        _columns(s, window, state)


def _columns(s: Scan, text: str, state: State) -> None:
    lines = text.splitlines()
    in_columns, columns_indent = False, -1
    for i, raw in enumerate(lines):
        stripped = raw.strip()
        indent = len(raw) - len(raw.lstrip())
        if stripped.startswith("columns:"):
            in_columns, columns_indent = True, indent
            continue
        if in_columns and stripped and indent <= columns_indent and not stripped.startswith("-"):
            in_columns = False
        if not in_columns or len(state.pii) >= MAX_COLUMNS:
            continue
        m = _COLUMN.match(raw)
        if not m or not PII_NAME.match(m[2]):
            continue
        # The column's own block: following lines indented deeper than its "- name:".
        block = []
        for nxt in lines[i + 1 : i + 40]:
            if nxt.strip() and len(nxt) - len(nxt.lstrip()) <= len(m[1]):
                break
            block.append(nxt)
        state.pii.append({"column": m[2], **s.evidence(i + 1), "protected": bool(_PROTECTED.search("\n".join(block)))})


def finish(s: Scan, state: State, models: set[str], tested: set[str]) -> dict[str, Any] | None:
    covered = len(models & tested)
    if not (models or state.frameworks or state.pii):
        return None
    exposed = [c for c in state.pii if not c["protected"]]
    if exposed and not state.masking:
        for c in exposed[:50]:
            s.issue(
                "governance.pii",
                c["line"],
                "Personal-data column names without tags or masking",
                "Columns named like personal data have no PII tag, policy tag or masking policy, so access rules "
                "and audits cannot find them. Detected by name only.",
                "Tag the columns (for example meta: {pii: true} or policy tags) and apply a masking policy or "
                "column-level permissions.",
                "low",
                "security",
                ev={k: c[k] for k in ("path", "line", "source")},
            )
    return {
        "dbt_models": len(models),
        "dbt_tested": covered,
        "test_coverage": round(100 * covered / len(models)) if models else None,
        "frameworks": sorted(state.frameworks),
        "pii_columns": len(state.pii),
        "pii_unprotected": len(exposed),
        "masking_policies": state.masking,
        "contracts": state.contracts,
        "ownership": state.ownership,
        "basis": "Column names, dbt YAML and code only; no data was read. Personal data is detected by name.",
    }
