"""Snowflake and Databricks configuration (ASM-F-038), from Terraform and Databricks job JSON.

Only explicit settings are judged: an attribute left unset falls back to the provider default, which is
reasonable for each rule here, so absence never raises a finding."""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from . import iac

if TYPE_CHECKING:
    from ..pipelines import Scan

SNOWFLAKE_MAX_SUSPEND = 600  # seconds; Snowflake's own default
BIG_WAREHOUSES = {"xlarge", "x-large", "xxlarge", "x2large", "2x-large", "xxxlarge", "x3large", "3x-large",
                  "x4large", "4x-large", "x5large", "5x-large", "x6large", "6x-large"}  # fmt: skip
SUPPORTED_RUNTIME = 13  # Databricks Runtime 12.x and older are past end of support
ON_DEMAND = {"on_demand", "on_demand_azure", "on_demand_gcp"}
_RUNTIME = re.compile(r"^(\d{1,2})\.\d{1,2}\.x")
_EXISTING = re.compile(r"(?m)^[ \t]*existing_cluster_id[ \t]*=")


def check(s: Scan, path: str, text: str) -> None:
    for w in iac.resources(path, text, "snowflake_warehouse", "Snowflake::Warehouse"):
        suspend = iac.number(w.get("auto_suspend"))
        if suspend is not None and (suspend == 0 or suspend > SNOWFLAKE_MAX_SUSPEND):
            s.issue(
                "snowflake.auto_suspend",
                w.at("auto_suspend"),
                "Snowflake warehouse that never or rarely suspends",
                "A running warehouse bills credits every second, even with no queries. "
                + ("auto_suspend = 0 never suspends it." if suspend == 0 else f"It idles {int(suspend)} s first."),
                "Set auto_suspend to 60-300 seconds; Snowflake resumes it on the next query.",
                area="cost",
            )
        if w.get("warehouse_size").replace("_", "-") in BIG_WAREHOUSES:
            s.issue(
                "snowflake.size",
                w.at("warehouse_size"),
                "Large Snowflake warehouse size",
                f"Size {w.get('warehouse_size').upper()} bills at least 16 credits per hour while running; "
                "most workloads do not use it fully.",
                "Check query history for spilling and queueing, and start one or two sizes smaller.",
                "low",
                "cost",
            )
        low = iac.number(w.get("min_cluster_count"))
        if low is not None and low > 1:
            s.issue(
                "snowflake.min_clusters",
                w.at("min_cluster_count"),
                "Snowflake multi-cluster warehouse always runs several clusters",
                f"min_cluster_count = {int(low)} keeps that many clusters running whenever the warehouse is on.",
                "Set min_cluster_count = 1 and let max_cluster_count add clusters only under concurrency.",
                area="cost",
            )
    for c in iac.resources(path, text, "databricks_cluster", "Databricks::Cluster"):
        _cluster(s, c.attrs, c.lines, c.line, c.body)
    for job in iac.resources(path, text, "databricks_job", "Databricks::Job"):
        if _EXISTING.search(job.body):
            _all_purpose(s, job.line)
        if "new_cluster" in job.body:
            _cluster(s, job.attrs, job.lines, job.line, job.body)
    if path.endswith(".json") and ("new_cluster" in text or "existing_cluster_id" in text):
        _job_json(s, text)


def _cluster(s: Scan, attrs: dict[str, str], lines: dict[str, int], line: int, body: str) -> None:
    def at(key: str) -> int:
        return lines.get(key, line)

    if attrs.get("autotermination_minutes") == "0":
        s.issue(
            "databricks.autotermination",
            at("autotermination_minutes"),
            "Databricks cluster that never terminates",
            "autotermination_minutes = 0 keeps the cluster and its cloud VMs running until someone stops it.",
            "Set autotermination_minutes (for example 30-60) on interactive clusters.",
            area="cost",
        )
    version = _RUNTIME.match(attrs.get("spark_version", ""))
    if version and int(version[1]) < SUPPORTED_RUNTIME:
        s.issue(
            "databricks.runtime",
            at("spark_version"),
            "Databricks Runtime past end of support",
            f"Runtime {attrs['spark_version']} no longer receives fixes or security patches.",
            "Move to a current LTS runtime (test the Spark and Python upgrade first).",
            area="reliability",
        )
    workers = iac.number(attrs.get("num_workers") or attrs.get("max_workers") or "")
    if attrs.get("availability") in ON_DEMAND and workers is not None and workers >= 4:
        s.issue(
            "databricks.spot",
            at("availability"),
            "Databricks workers on on-demand capacity only",
            f"{int(workers)} workers on on-demand VMs cost several times spot capacity for interruptible batch work.",
            "Use SPOT_WITH_FALLBACK (first_on_demand = 1 keeps the driver on-demand) for job clusters.",
            "low",
            "cost",
        )


def _all_purpose(s: Scan, line: int) -> None:
    s.issue(
        "databricks.all_purpose",
        line,
        "Databricks job runs on an all-purpose cluster",
        "existing_cluster_id runs the job on an interactive cluster, billed at the higher all-purpose rate and "
        "shared with people's notebooks.",
        "Give the job its own job cluster (new_cluster or job_cluster_key), which starts for the run and stops after.",
        area="cost",
    )


def _walk(node: Any, depth: int = 0) -> list[dict[str, Any]]:
    """Dicts in a parsed job spec (bounded depth and count)."""
    if depth > 8:
        return []
    out: list[dict[str, Any]] = []
    children: list[Any] = []
    if isinstance(node, dict):
        out.append(node)
        children = list(node.values())
    elif isinstance(node, list):
        children = node
    for child in children[:200]:
        out += _walk(child, depth + 1)
        if len(out) > 2000:
            break
    return out


def _job_json(s: Scan, text: str) -> None:
    try:
        doc = json.loads(text)
    except (ValueError, RecursionError):
        return
    for node in _walk(doc):
        if "existing_cluster_id" in node and isinstance(node.get("existing_cluster_id"), str):
            _all_purpose(s, s.line(max(text.find('"existing_cluster_id"'), 0)))
        cluster = node.get("new_cluster")
        if isinstance(cluster, dict):
            attrs = {
                iac.snake(str(k)): str(v).lower()
                for k, v in cluster.items()
                if isinstance(v, str | int | float | bool) and not isinstance(v, bool)
            }
            aws = cluster.get("aws_attributes") or cluster.get("azure_attributes") or cluster.get("gcp_attributes")
            if isinstance(aws, dict) and isinstance(aws.get("availability"), str):
                attrs["availability"] = aws["availability"].lower()
            scale = cluster.get("autoscale")
            if isinstance(scale, dict) and isinstance(scale.get("max_workers"), int):
                attrs["max_workers"] = str(scale["max_workers"])
            line = s.line(max(text.find('"new_cluster"'), 0))
            _cluster(s, attrs, {}, line, "")
