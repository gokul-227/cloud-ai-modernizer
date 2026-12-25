"""S3 data lake layout and lakehouse readiness (ASM-F-035): a checklist with evidence, item by item.

Signals are found in code, SQL and IaC text with linear patterns; each item keeps its first evidence line.
The score is the share of items met, shown with every item so the number is never unexplained. Shown only
when the repository uses S3 for data (paths or buckets), so other projects get no lake verdict."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from ..metadata import Row
    from ..pipelines import Scan

CONTEXT = re.compile(r"\bs3a?://|aws_s3_bucket\b|AWS::S3::Bucket\b")
# key -> (label, pattern that meets it, what to do when missing)
ITEMS: dict[str, tuple[str, re.Pattern[str], str]] = {
    "partitioned": (
        "Partitioned layout",
        re.compile(
            r"\b(?:year|month|day|dt|date|hour|region)=[{\w$]|\.partitionBy\(|partition_keys|PARTITIONED\s+BY",
            re.I,
        ),
        "Write data under partition folders (for example dt=2026-01-01/) so queries read only what they need.",
    ),
    "columnar": (
        "Columnar file format (Parquet or ORC)",
        re.compile(r"\bparquet\b|\borc\b", re.I),
        "Store analytics data as Parquet (or ORC); CSV and JSON are read in full and compress poorly.",
    ),
    "table_format": (
        "Open table format (Iceberg, Delta Lake or Hudi)",
        re.compile(r"\biceberg\b|\bdelta\.tables\b|format\([\"']delta|\bUSING\s+DELTA\b|\bhudi\b|\bhoodie\.", re.I),
        "Consider Apache Iceberg, Delta Lake or Hudi for ACID updates, schema evolution and time travel.",
    ),
    "catalog": (
        "Data catalog (Glue Data Catalog or Hive metastore)",
        re.compile(
            r"aws_glue_catalog_(?:database|table)|aws_glue_crawler|AWS::Glue::(?:Database|Table|Crawler)|"
            r"from_catalog|glueContext\.create_dynamic_frame\.from_catalog|enableHiveSupport",
        ),
        "Register datasets in the Glue Data Catalog so engines share one schema definition.",
    ),
    "governance": (
        "Access governance (Lake Formation)",
        re.compile(r"aws_lakeformation_\w+|AWS::LakeFormation::"),
        "Manage table and column permissions with Lake Formation instead of bucket policies alone.",
    ),
    "lifecycle": (
        "Storage lifecycle rules",
        re.compile(
            r"aws_s3_bucket_lifecycle_configuration|lifecycle_rule\s*\{|LifecycleConfiguration|"
            r"intelligent_tiering|INTELLIGENT_TIERING"
        ),
        "Add lifecycle rules (or Intelligent-Tiering) so raw and old data moves to cheaper storage classes.",
    ),
}
ROW_FORMATS = re.compile(r"\.csv\(|format\([\"'](?:csv|json)[\"']|\bSTORED\s+AS\s+TEXTFILE|\.json\(", re.I)


@dataclass
class State:
    context: bool = False
    found: dict[str, Row] = field(default_factory=dict)
    row_formats: Row | None = None


def scan(s: Scan, text: str, state: State) -> None:
    window = text[:500_000]
    if not state.context and CONTEXT.search(window):
        state.context = True
    for key, (_, pattern, _) in ITEMS.items():
        if key not in state.found and (m := pattern.search(window)):
            state.found[key] = s.evidence(s.line(m.start()))
    if state.row_formats is None and (m := ROW_FORMATS.search(window)):
        state.row_formats = s.evidence(s.line(m.start()))


def finish(state: State) -> dict[str, Any] | None:
    if not state.context:
        return None
    items = []
    for key, (label, _, advice) in ITEMS.items():
        ev = state.found.get(key)
        items.append(
            {"key": key, "label": label, "met": ev is not None, "evidence": ev, "advice": None if ev else advice}
        )
    met = sum(1 for i in items if i["met"])
    return {
        "score": round(100 * met / len(items)),
        "met": met,
        "total": len(items),
        "items": items,
        "row_formats": state.row_formats,  # CSV/JSON reads or writes seen (evidence), even with Parquet elsewhere
        "basis": "Signals found in code, SQL and infrastructure files; the bucket contents were not inspected.",
    }
