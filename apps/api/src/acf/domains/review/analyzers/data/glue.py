"""AWS Glue (ASM-F-030): job settings from Terraform/CloudFormation and Glue ETL script patterns."""

from __future__ import annotations

import ast
import re
from typing import TYPE_CHECKING

from . import iac

if TYPE_CHECKING:
    from ..metadata import Row
    from ..pipelines import Scan

OLD_VERSIONS = {"0.9", "1.0", "2.0"}
BIG_WORKERS = {"g.2x", "g.4x", "g.8x"}
_BOOKMARKS = re.compile(r"""--job-bookmark-option["']?[ \t]*[=:][ \t]*["']?job-bookmark-enable""")
_AUTOSCALE = re.compile(r"""--enable-auto-scaling["']?[ \t]*[=:][ \t]*["']?true""", re.I)
_READS = {"from_catalog", "from_options", "create_dynamic_frame_from_catalog", "create_dynamic_frame_from_options"}
_CATALOG = {"from_catalog", "create_dynamic_frame_from_catalog"}


def bookmarks_enabled(text: str) -> bool:
    return bool(_BOOKMARKS.search(text))


def jobs(s: Scan, path: str, text: str) -> None:
    for job in iac.resources(path, text, "aws_glue_job", "AWS::Glue::Job"):
        version = job.get("glue_version")
        if version in OLD_VERSIONS:
            s.issue(
                "glue.version",
                job.at("glue_version"),
                "Glue job on an out-of-support version",
                f"Glue {version} is out of support. Glue 0.9 and 1.0 also bill a 10-minute minimum per run; "
                "newer versions start faster and bill per second after the first minute.",
                "Move the job to Glue 4.0 or later and test it on the newer Spark version first.",
                area="cost",
            )
        workers = iac.number(job.get("number_of_workers"))
        worker_type = job.get("worker_type")
        if worker_type in BIG_WORKERS and workers is not None and workers <= 2:
            s.issue(
                "glue.sizing",
                job.at("worker_type"),
                "Large Glue workers with almost no parallelism",
                f"{worker_type.upper()} with {int(workers)} workers leaves at most one executor next to the driver, "
                "so the job pays for large workers but processes data on one node.",
                "Try more G.1X workers, or check the job metrics to confirm one large executor is really needed.",
                "low",
                "cost",
            )
        number = iac.number(version) if version else None
        if (
            workers is not None
            and workers >= 10
            and number is not None
            and number >= 3
            and not _AUTOSCALE.search(job.body)
        ):
            s.issue(
                "glue.autoscaling",
                job.at("number_of_workers"),
                "Fixed Glue worker count without auto scaling",
                f"The job always starts {int(workers)} workers, even for small runs.",
                'Set "--enable-auto-scaling" = "true" so Glue adds workers only when the stage needs them; '
                "number_of_workers becomes the maximum.",
                area="cost",
            )
        if not job.has("timeout"):
            s.issue(
                "glue.timeout",
                job.line,
                "Glue job without a timeout",
                "A stuck run keeps going until the service default timeout (many hours) and is billed the whole time.",
                "Set timeout (minutes) to a little above the longest normal run.",
                area="cost",
            )
        if job.get("max_retries", "0") == "0":
            s.issue(
                "glue.retries",
                job.at("max_retries"),
                "Check Glue job retries",
                "No retry is configured, so a temporary failure (throttling, a spot interruption) fails the run.",
                "If the job is safe to rerun, set max_retries to 1 or 2; otherwise make it idempotent first.",
                "low",
                "bugs",
            )


def _name(node: ast.AST) -> str:
    return getattr(node, "attr", getattr(node, "id", ""))


def script(s: Scan, tree: ast.Module, pending: list[Row]) -> None:
    """Glue ETL scripts. Reads without transformation_ctx are returned in ``pending``: they matter only
    when job bookmarks are enabled somewhere in the repository (decided after every file is read)."""
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call) or _name(node.func) not in _READS:
            continue
        keys = {k.arg for k in node.keywords if k.arg}
        if "transformation_ctx" not in keys:
            pending.append(s.evidence(node.lineno))
        if _name(node.func) in _CATALOG and "push_down_predicate" not in keys:
            options = next((k.value for k in node.keywords if k.arg == "additional_options"), None)
            if not (
                isinstance(options, ast.Dict)
                and any(isinstance(k, ast.Constant) and k.value == "catalogPartitionPredicate" for k in options.keys)
            ):
                s.issue(
                    "glue.pushdown",
                    node.lineno,
                    "Catalog read without a partition filter",
                    "Without push_down_predicate Glue lists and reads every partition of the table, "
                    "then filters in Spark.",
                    "Pass push_down_predicate (or catalogPartitionPredicate) for partitioned tables.",
                    "low",
                )


def finish(s: Scan, pending: list[Row], bookmarks: bool) -> None:
    if not bookmarks:
        return
    for ev in pending:
        s.issue(
            "glue.bookmark_ctx",
            ev["line"],
            "Job bookmarks without transformation_ctx",
            "Bookmarks track progress per transformation_ctx. A read without it is processed in full on every "
            "run, so data can be loaded twice.",
            'Give every source read a stable transformation_ctx="..." and call job.commit() at the end.',
            "high",
            "bugs",
            ev=ev,
        )
