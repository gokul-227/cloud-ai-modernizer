"""AWS streaming and orchestration (ASM-F-034): EMR, Kinesis, Firehose, MSK, Lambda stream consumers and
Step Functions running Glue, from Terraform, CloudFormation and state machine definitions.

Static and bounded: attributes come from iac.resources (scalars only); state machine blocks are found by
brace matching within a fixed window."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from . import iac

if TYPE_CHECKING:
    from ..metadata import Row
    from ..pipelines import Scan

KINESIS_SHARDS = 4  # fixed shard counts from here on are worth a utilisation check
KINESIS_LONG_RETENTION_HOURS = 168
FIREHOSE_MIN_MB = 5  # the service default; smaller buffers mean many tiny S3 objects
FIREHOSE_MIN_SECONDS = 60
EMR_CORE_FOR_SPOT = 3
_GLUE_TASK = re.compile(r"arn:aws:states:::glue:startJobRun(\.sync)?")
_SPOT = re.compile(
    r"(?i)bid_price|target_spot_capacity|TargetSpotCapacity|BidPrice|\bmarket\b[\"']?\s*[=:]\s*[\"']?spot"
)
_KEEP_ALIVE = re.compile(r"(?i)keep_?job_?flow_?alive_?when_?no_?steps[\"']?\s*[=:]\s*[\"']?false")
_CORE_TF = re.compile(r"(?is)core_instance_(?:group|fleet)\s*\{[^}]{0,2000}?instance_count\s*=\s*(\d+)")
_CORE_CFN = re.compile(r"(?is)CoreInstanceGroup:.{0,600}?InstanceCount:\s*(\d+)")
_STREAM_SOURCE = re.compile(r"(?i)kinesis|dynamodb|stream")
_WINDOW = 6000
MAX_TASKS = 50


@dataclass
class State:
    emr_spot: bool = False  # spot capacity anywhere (instance groups or fleets may live in other files)
    emr_big: list[Row] = field(default_factory=list)  # clusters large enough to suggest spot task nodes


def _block(text: str, pos: int) -> str:
    """The innermost {...} around pos (bounded window), or '' when there is none."""
    depth, i = 0, pos
    lo = max(0, pos - _WINDOW)
    while i > lo:
        i -= 1
        if text[i] == "}":
            depth += 1
        elif text[i] == "{":
            if depth == 0:
                break
            depth -= 1
    else:
        return ""
    start, depth, j = i, 0, i
    hi = min(len(text), pos + _WINDOW)
    while j < hi:
        if text[j] == "{":
            depth += 1
        elif text[j] == "}":
            depth -= 1
            if depth == 0:
                return text[start : j + 1]
        j += 1
    return ""


def check(s: Scan, path: str, text: str, state: State) -> None:
    _emr(s, path, text, state)
    _kinesis(s, path, text)
    _firehose(s, path, text)
    _msk(s, path, text)
    _lambda(s, path, text)
    _step_functions(s, text)


def _emr(s: Scan, path: str, text: str, state: State) -> None:
    for kind in (
        ("aws_emr_instance_group", "AWS::EMR::InstanceGroupConfig"),
        ("aws_emr_instance_fleet", "AWS::EMR::InstanceFleetConfig"),
    ):
        for group in iac.resources(path, text, *kind):
            state.emr_spot = state.emr_spot or bool(_SPOT.search(group.body))
    for c in iac.resources(path, text, "aws_emr_cluster", "AWS::EMR::Cluster"):
        body = c.body
        state.emr_spot = state.emr_spot or bool(_SPOT.search(body))
        terminates = "auto_termination_policy" in body or "AutoTerminationPolicy" in body or _KEEP_ALIVE.search(body)
        if not terminates:
            s.issue(
                "emr.auto_termination",
                c.line,
                "EMR cluster without auto-termination",
                "The cluster keeps running, and billing, after its last step until someone shuts it down.",
                "Add an auto-termination policy (idle timeout), or set keep_job_flow_alive_when_no_steps to false "
                "for step-based clusters.",
                area="cost",
            )
        core = _CORE_TF.search(body) or _CORE_CFN.search(body)
        if core and int(core[1]) >= EMR_CORE_FOR_SPOT:
            state.emr_big.append(s.evidence(c.line))


def finish(s: Scan, state: State) -> None:
    if state.emr_spot:
        return
    for ev in state.emr_big[:50]:
        s.issue(
            "emr.spot",
            ev["line"],
            "Large EMR cluster with on-demand capacity only",
            "Batch work on many on-demand nodes costs several times what it costs with spot task nodes.",
            "Keep core nodes on-demand (they hold HDFS data) and add task nodes or an instance fleet with "
            "spot capacity, so an interruption only slows the job down.",
            "low",
            "cost",
            ev=ev,
        )


def _kinesis(s: Scan, path: str, text: str) -> None:
    for k in iac.resources(path, text, "aws_kinesis_stream", "AWS::Kinesis::Stream"):
        on_demand = k.get("stream_mode") == "on_demand"
        shards = iac.number(k.get("shard_count"))
        if not on_demand and shards is not None and shards >= KINESIS_SHARDS:
            s.issue(
                "kinesis.provisioned",
                k.at("shard_count"),
                "Fixed Kinesis shard count",
                f"{int(shards)} provisioned shards are billed every hour whether traffic uses them or not; "
                "a burst above them is throttled.",
                "Check the IncomingBytes and throttling metrics. Use on-demand mode for unpredictable traffic, or "
                "resize shards on a schedule for predictable peaks.",
                "low",
                "cost",
            )
        hours = iac.number(k.get("retention_period"))
        if hours is not None and hours >= KINESIS_LONG_RETENTION_HOURS:
            s.issue(
                "kinesis.retention",
                k.at("retention_period"),
                "Long Kinesis retention",
                f"Retention of {int(hours)} hours is billed per shard hour beyond the 24-hour default.",
                "Keep 24 hours in the stream for replay and archive to S3 (for example with Firehose) for longer "
                "history.",
                "low",
                "cost",
            )
        if k.get("encryption_type", "none") == "none" and "StreamEncryption" not in k.body:
            s.issue(
                "kinesis.encryption",
                k.line,
                "Kinesis stream not encrypted at rest",
                "Records stay readable in the service's storage without server-side encryption.",
                'Set encryption_type = "KMS" with the AWS managed key alias/aws/kinesis or your own key.',
                "medium",
                "security",
            )


def _firehose(s: Scan, path: str, text: str) -> None:
    for f in iac.resources(path, text, "aws_kinesis_firehose_delivery_stream", "AWS::KinesisFirehose::DeliveryStream"):
        size = iac.number(f.get("buffering_size") or f.get("buffer_size") or f.get("size_in_m_bs"))
        seconds = iac.number(f.get("buffering_interval") or f.get("buffer_interval") or f.get("interval_in_seconds"))
        if (size is not None and size < FIREHOSE_MIN_MB) or (seconds is not None and seconds < FIREHOSE_MIN_SECONDS):
            key = next(
                (k for k in ("buffering_size", "buffer_size", "size_in_m_bs") if f.has(k) and size is not None),
                "buffering_interval",
            )
            s.issue(
                "firehose.buffering",
                f.at(key),
                "Firehose writes many small files",
                "Small buffers flush tiny objects to S3; every later query lists and opens all of them.",
                "Use at least 64 MB and 300 seconds for analytics data, more with Parquet conversion; lower the "
                "interval only if the data is needed within minutes.",
                "low",
            )


def _msk(s: Scan, path: str, text: str) -> None:
    for m in iac.resources(path, text, "aws_msk_cluster", "AWS::MSK::Cluster"):
        mode = m.get("client_broker")
        if mode in ("plaintext", "tls_plaintext"):
            s.issue(
                "msk.plaintext",
                m.at("client_broker"),
                "MSK accepts unencrypted client traffic",
                f"client_broker = {mode.upper()} lets clients send and read messages without TLS.",
                'Set client_broker = "TLS" once every client connects over TLS (port 9094 or the IAM port).',
                "medium",
                "security",
            )


def _lambda(s: Scan, path: str, text: str) -> None:
    for e in iac.resources(path, text, "aws_lambda_event_source_mapping", "AWS::Lambda::EventSourceMapping"):
        if not _STREAM_SOURCE.search(e.body):
            continue
        bisect = iac.truthy(e.get("bisect_batch_on_function_error"))
        partial = "ReportBatchItemFailures" in e.body
        if not bisect and not partial:
            s.issue(
                "lambda.batch_failure",
                e.line,
                "One bad record can stall a stream consumer",
                "When the function fails, Lambda retries the whole batch, and the shard stops moving until the "
                "records expire or the retries run out.",
                'Return partial batch failures (function_response_types = ["ReportBatchItemFailures"]) or set '
                "bisect_batch_on_function_error, and add an on-failure destination with maximum_retry_attempts.",
                area="reliability",
            )


def _step_functions(s: Scan, text: str) -> None:
    if "glue:startJobRun" not in text:
        return
    for i, m in enumerate(_GLUE_TASK.finditer(text)):
        if i >= MAX_TASKS:  # each check scans a bounded window; cap the number of windows too
            break
        block = _block(text, m.start())
        if not block:
            continue
        line = s.line(m.start())
        if not m[1]:
            s.issue(
                "sfn.glue_sync",
                line,
                "Step Functions starts a Glue job without waiting",
                "glue:startJobRun without .sync returns as soon as the run starts, so the next state runs before "
                "the job has finished or failed.",
                "Use arn:aws:states:::glue:startJobRun.sync so the state waits for the job and fails with it.",
                "high",
                "reliability",
            )
        if "Retry" not in block or "Catch" not in block:
            s.issue(
                "sfn.glue_retry",
                line,
                "Glue task without Retry and Catch",
                "A transient Glue error (for example concurrent run limits) fails the whole workflow, and nothing "
                "handles or reports the failure.",
                'Add Retry for "Glue.ConcurrentRunsExceededException" and States.TaskFailed with backoff, and a '
                "Catch that routes to a notification or clean-up state.",
                area="reliability",
            )
