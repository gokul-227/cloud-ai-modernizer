"""Amazon Redshift (ASM-F-031): cluster settings from IaC, table DDL and load patterns.

SQL rules apply only when the repository shows Redshift (IaC, Redshift-only DDL keywords, or the
name in code), so plain PostgreSQL DDL is never judged by Redshift rules."""

from __future__ import annotations

import ast
import re
from bisect import bisect_right
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from . import iac

if TYPE_CHECKING:
    from ..metadata import Row
    from ..pipelines import Scan

CONTEXT = re.compile(r"(?i)redshift|\b(?:diststyle|distkey|sortkey)\b")
_COMMENTS = re.compile(r"--[^\n]*|/\*.*?(?:\*/|$)", re.S)
_STRINGS = re.compile(r"'(?:''|[^'])*'")
_CREATE = re.compile(r"(?i)\bcreate\s+(?:temp(?:orary)?\s+)?table\s+(?:if\s+not\s+exists\s+)?([\w.\"]{1,128})\s*\(")
_INSERT_VALUES = re.compile(r"(?i)\binsert\s+into\s+([\w.\"]{1,128})[^;]{0,400}?\bvalues\b")
_COPY = re.compile(r"(?i)\bcopy\s+[\w.\"]{1,128}(?:\s*\([^)]{0,2000}\))?\s+from\s+'s3://")
_FACT = re.compile(r"(?i)(?:^|[._\"])(?:fact|fct)(?:_|s?\b)|_facts?\"?$")
LARGE_COLUMNS = 12
ROW_INSERTS = 10


@dataclass
class State:
    context: bool = False
    tables: list[tuple[Row, Row]] = field(default_factory=list)  # (evidence, facts) of CREATE TABLE
    inserts: list[Row] = field(default_factory=list)
    loads: list[Row] = field(default_factory=list)


def _columns(body: str) -> tuple[list[str], str]:
    """Top-level column definitions of a CREATE TABLE body and the text after the closing paren."""
    depth, start, parts = 0, 0, []
    for i, c in enumerate(body):
        if c == "(":
            depth += 1
        elif c == ")":
            if depth == 0:
                parts.append(body[start:i])
                return [p.strip() for p in parts if p.strip()], body[i + 1 :]
            depth -= 1
        elif c == "," and depth == 0:
            parts.append(body[start:i])
            start = i + 1
    return [], ""


def sql(s: Scan, text: str, state: State) -> None:
    text = _COMMENTS.sub(lambda m: re.sub(r"[^\n]", " ", m[0]), text)
    copy = _COPY.search(text)  # before strings are blanked: the S3 location is a string
    text = _STRINGS.sub(lambda m: "'" + re.sub(r"[^\n]", " ", m[0][1:-1]) + "'" if len(m[0]) > 1 else m[0], text)
    starts = [0] + [m.end() for m in re.finditer("\n", text)]

    def at(pos: int) -> int:
        return bisect_right(starts, pos)

    for m in _CREATE.finditer(text):
        end = text.find(";", m.end())
        statement = text[m.end() : end if end >= 0 else min(len(text), m.end() + 50_000)]
        columns, tail = _columns(statement)
        if not columns:
            continue
        cols = [c for c in columns if not re.match(r"(?i)(?:primary|unique|foreign|constraint|check)\b", c)]
        whole = " ".join(columns) + " " + tail
        sort = re.search(r"(?i)\bsortkey\s*\(([^)]{0,500})\)", whole)
        sort_cols = {x.strip(' "').lower() for x in sort[1].split(",")} if sort else set()
        sort_cols |= {c.split()[0].strip('"').lower() for c in cols if re.search(r"(?i)\bsortkey\b", c)}
        facts = {
            "large": bool(_FACT.search(m[1])) or len(cols) >= LARGE_COLUMNS,
            "dist": bool(re.search(r"(?i)\b(?:diststyle|distkey)\b", whole)),
            "sort": bool(sort_cols) or bool(re.search(r"(?i)\bsortkey\s+auto\b", whole)),
            "raw": [
                at(m.end() + statement.find(c))
                for c in cols
                if re.search(r"(?i)\bencode\s+raw\b", c) and c.split()[0].strip('"').lower() not in sort_cols
            ],
        }
        state.tables.append((s.evidence(at(m.start())), facts))
    inserts = list(_INSERT_VALUES.finditer(text))
    if len(inserts) >= ROW_INSERTS:
        state.inserts.append(s.evidence(at(inserts[0].start())))
    if copy and not re.search(r"(?i)\banalyze\b|\bstatupdate\s+on\b", text):
        state.loads.append(s.evidence(at(copy.start())))


def python(s: Scan, tree: ast.Module, state: State) -> None:
    """execute("INSERT ... VALUES ...") inside a loop: one round trip and one commit block per row."""
    for loop in ast.walk(tree):
        if not isinstance(loop, ast.For | ast.While | ast.AsyncFor):
            continue
        for node in ast.walk(loop):
            if (
                isinstance(node, ast.Call)
                and getattr(node.func, "attr", "") == "execute"
                and node.args
                and isinstance(node.args[0], ast.Constant)
                and isinstance(node.args[0].value, str)
                and _INSERT_VALUES.search(node.args[0].value[:2000])
            ):
                state.inserts.append(s.evidence(node.lineno))
                return


def clusters(s: Scan, path: str, text: str, state: State) -> None:
    for c in iac.resources(path, text, "aws_redshift_cluster", "AWS::Redshift::Cluster"):
        state.context = True
        if c.get("encrypted") == "false":
            s.issue(
                "redshift.unencrypted",
                c.at("encrypted"),
                "Redshift cluster stored unencrypted",
                "Data, backups and snapshots of this cluster are not encrypted at rest.",
                "Enable encryption with a KMS key (Redshift can encrypt an existing cluster in place).",
                "high",
                "security",
            )
        if iac.truthy(c.get("publicly_accessible")):
            s.issue(
                "redshift.public",
                c.at("publicly_accessible"),
                "Redshift cluster reachable from the internet",
                "publicly_accessible gives the cluster a public address; only security groups stand in the way.",
                "Set publicly_accessible to false and connect through the VPC, a VPN or a bastion.",
                "high",
                "security",
            )
        if not iac.truthy(c.get("enhanced_vpc_routing")):
            s.issue(
                "redshift.vpc_routing",
                c.at("enhanced_vpc_routing"),
                "Redshift COPY/UNLOAD traffic leaves the VPC",
                "Without enhanced VPC routing, traffic to S3 takes the public route and VPC endpoints, "
                "flow logs and endpoint policies do not apply.",
                "Set enhanced_vpc_routing to true and add an S3 gateway endpoint.",
                "low",
                "security",
            )
        retention = iac.number(c.get("automated_snapshot_retention_period", "1"))
        if retention is not None and retention <= 1:
            s.issue(
                "redshift.snapshots",
                c.at("automated_snapshot_retention_period"),
                "Short Redshift snapshot retention",
                "Automated snapshots are kept for one day or less (the default is one day), "
                "so a bad load noticed after the weekend cannot be rolled back.",
                "Keep automated snapshots for at least 7 days, or take manual snapshots before risky changes.",
                "low",
                "bugs",
            )
        node = c.get("node_type")
        if node.startswith(("dc1.", "dc2.", "ds2.")):
            s.issue(
                "redshift.legacy_nodes",
                c.at("node_type"),
                "Redshift on previous-generation nodes",
                f"{node} couples storage to compute, so storage growth forces more nodes.",
                "Compare RA3 nodes (managed storage) or Redshift Serverless for the same workload.",
                area="cost",
            )


def finish(s: Scan, state: State) -> None:
    if not state.context:
        return
    for ev, facts in state.tables:
        if not facts["large"]:
            continue
        if not facts["dist"]:
            s.issue(
                "redshift.dist",
                ev["line"],
                "Large table without a distribution style",
                "Redshift falls back to DISTSTYLE AUTO, which can move rows across nodes on every join "
                "with another large table.",
                "If the table is mostly joined on one column, set DISTKEY on it; keep AUTO if joins vary.",
                "low",
                ev=ev,
            )
        if not facts["sort"]:
            s.issue(
                "redshift.sortkey",
                ev["line"],
                "Large table without a sort key",
                "Without a sort key, range filters (for example on a date) cannot skip blocks.",
                "Add SORTKEY on the column most queries filter by range, or SORTKEY AUTO.",
                "low",
                ev=ev,
            )
        for line in facts["raw"]:
            s.issue(
                "redshift.encode_raw",
                line,
                "Column stored without compression",
                "ENCODE RAW on a column that is not the sort key uses more disk and I/O.",
                "Remove ENCODE RAW (Redshift picks an encoding) or use ENCODE AZ64/ZSTD.",
                "low",
                "cost",
                ev={**ev, "line": line},
            )
    for ev in state.inserts:
        s.issue(
            "redshift.insert_values",
            ev["line"],
            "Row-by-row INSERT into Redshift",
            "Each single-row INSERT is a separate commit on a columnar store and is far slower than a bulk load.",
            "Stage the rows in S3 and load them with COPY, or insert many rows per statement.",
            ev=ev,
        )
    for ev in state.loads:
        s.issue(
            "redshift.load_analyze",
            ev["line"],
            "Check statistics after the bulk load",
            "Redshift analyzes tables in the background, but after a large COPY the planner can use stale "
            "statistics until then.",
            "Run ANALYZE on the loaded table after the COPY, or use COPY ... STATUPDATE ON.",
            "low",
            ev=ev,
        )
