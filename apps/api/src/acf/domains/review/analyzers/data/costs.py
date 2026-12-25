"""Pipeline cost drivers (ASM-F-041): what makes this data platform's bill grow, with evidence.

Relative drivers only, read from infrastructure code: the unit each service bills by and the setting in this
repository that multiplies it. No prices are stated or estimated (they depend on region, contract and usage)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from . import iac

if TYPE_CHECKING:
    from ..pipelines import Scan

MAX_DRIVERS = 60
_SPOT = re.compile(r"(?i)bid_price|target_spot_capacity|TargetSpotCapacity|BidPrice")


@dataclass
class State:
    drivers: list[dict[str, Any]] = field(default_factory=list)
    separate_lifecycle: bool = False  # aws_s3_bucket_lifecycle_configuration (AWS provider v4+)


def scan(s: Scan, path: str, text: str, state: State) -> None:
    out = state.drivers
    state.separate_lifecycle = state.separate_lifecycle or "aws_s3_bucket_lifecycle_configuration" in text

    def add(service: str, driver: str, detail: str, line: int) -> None:
        if len(out) < MAX_DRIVERS:
            out.append({"service": service, "driver": driver, "detail": detail, **s.evidence(line)})

    for job in iac.resources(path, text, "aws_glue_job", "AWS::Glue::Job"):
        workers, kind = job.get("number_of_workers") or job.get("max_capacity"), job.get("worker_type") or "standard"
        flex = job.get("execution_class") == "flex"
        add(
            "AWS Glue",
            "DPU-hours: workers x run time",
            f"{workers or 'default'} x {kind.upper()} workers"
            + ("; Flex execution (lower rate, may start later)" if flex else "; standard execution class"),
            job.at("number_of_workers"),
        )
    for c in iac.resources(path, text, "aws_emr_cluster", "AWS::EMR::Cluster"):
        spot = bool(_SPOT.search(c.body))
        add(
            "Amazon EMR",
            "Instance hours plus the EMR charge per instance",
            ("Spot capacity configured" if spot else "On-demand instances only")
            + ("; auto-termination set" if "auto_termination_policy" in c.body or "AutoTermination" in c.body else ""),
            c.line,
        )
    for r in iac.resources(path, text, "aws_redshift_cluster", "AWS::Redshift::Cluster"):
        nodes = r.get("number_of_nodes") or "1"
        add(
            "Amazon Redshift",
            "Provisioned node hours, billed while the cluster runs (pause when idle)",
            f"{nodes} x {r.get('node_type', 'unknown').upper()} nodes",
            r.at("node_type"),
        )
    for w in iac.resources(path, text, "aws_redshiftserverless_workgroup", "AWS::RedshiftServerless::Workgroup"):
        add(
            "Amazon Redshift Serverless",
            "RPU-hours while queries run",
            f"base capacity {w.get('base_capacity') or 'default'} RPUs",
            w.at("base_capacity"),
        )
    for k in iac.resources(path, text, "aws_kinesis_stream", "AWS::Kinesis::Stream"):
        on_demand = k.get("stream_mode") == "on_demand"
        add(
            "Kinesis Data Streams",
            "Data volume per GB (on-demand)" if on_demand else "Shard hours, whether used or not",
            "on-demand mode" if on_demand else f"{k.get('shard_count') or '?'} provisioned shards",
            k.at("shard_count"),
        )
    for b in iac.resources(path, text, "aws_s3_bucket", "AWS::S3::Bucket"):
        lifecycle = "lifecycle_rule" in b.body or "LifecycleConfiguration" in b.body
        add(
            "Amazon S3",
            "Stored GB per storage class plus requests",
            "lifecycle rules in the bucket" if lifecycle else "no lifecycle rules in this bucket block",
            b.line,
        )


def finish(state: State) -> list[dict[str, Any]] | None:
    if state.separate_lifecycle:
        for d in state.drivers:
            if d["service"] == "Amazon S3" and d["detail"].startswith("no lifecycle"):
                d["detail"] = "no lifecycle rules in the bucket block (separate lifecycle resources exist)"
    return state.drivers or None
