"""ASM-F-045: read-only AWS data-platform inventory (Glue, Redshift, EMR, Kinesis). moto only, no real AWS."""

from __future__ import annotations

import boto3
import yaml

from acf.domains.integrations import aws
from tests.test_cloud import _CfnLoader, _role, aws_env  # noqa: F401 - fixture

REGION = "us-east-1"


def _seed() -> None:
    glue = boto3.client("glue", region_name=REGION)
    for name in ("nightly", "hourly"):
        glue.create_job(Name=name, Role="r", Command={"Name": "glueetl", "ScriptLocation": "s3://x/y.py"})
    glue.create_database(DatabaseInput={"Name": "lake"})
    boto3.client("redshift", region_name=REGION).create_cluster(
        ClusterIdentifier="warehouse", NodeType="ra3.xlplus", MasterUsername="admin", MasterUserPassword="Passw0rd1",
        ClusterType="single-node", PubliclyAccessible=True, Encrypted=False,
    )  # fmt: skip
    boto3.client("emr", region_name=REGION).run_job_flow(
        Name="adhoc", ReleaseLabel="emr-7.1.0", JobFlowRole="r", ServiceRole="r",
        Instances={"MasterInstanceType": "m5.xlarge", "SlaveInstanceType": "m5.xlarge", "InstanceCount": 3,
                   "KeepJobFlowAliveWhenNoSteps": True},
    )  # fmt: skip
    boto3.client("kinesis", region_name=REGION).create_stream(StreamName="clicks", ShardCount=1)


def test_inventory_and_findings(aws_env, monkeypatch):  # noqa: F811
    role_arn = _role()
    _seed()
    real = aws._Scan.client

    class Runs:
        """Glue in moto only reports successful runs: give 'nightly' a failing history."""

        def __init__(self, inner):
            self.inner = inner

        def __getattr__(self, name):
            return getattr(self.inner, name)

        def get_job_runs(self, JobName, MaxResults):
            if JobName == "nightly":
                states = ["FAILED", "SUCCEEDED", "TIMEOUT", "SUCCEEDED", "SUCCEEDED", "ERROR"]
                return {"JobRuns": [{"JobRunState": s} for s in states]}
            return self.inner.get_job_runs(JobName=JobName, MaxResults=MaxResults)

    def client(self, name, region):
        inner = real(self, name, region)
        return Runs(inner) if name == "glue" else inner

    monkeypatch.setattr(aws._Scan, "client", client)
    findings, stats = aws.scan(role_arn, "acf-external", [REGION], allowlist=True)
    inv = stats["inventory"]
    assert (inv["glue_jobs"], inv["glue_databases"], inv["redshift_clusters"]) == (2, 1, 1)
    assert inv["emr_clusters_active"] == 1 and inv["kinesis_streams"] == 1
    assert {f"{c}:{REGION}" for c in ("glue", "redshift", "emr", "kinesis")} <= set(stats["checks_ok"])
    rules = {f.rule_id: f for f in findings}
    failing = rules["aws.glue.failing"]
    assert "nightly failed 3 of its last 6 runs" in failing.title
    assert failing.evidence[0]["resource"] == "nightly" and failing.evidence[0]["region"] == REGION
    assert {"aws.redshift.public", "aws.redshift.unencrypted", "aws.emr.idle"} <= set(rules)
    assert not [f for f in findings if f.rule_id == "aws.glue.failing" and "hourly" in f.title]


def test_denied_data_checks_are_recorded_not_faked(aws_env, monkeypatch):  # noqa: F811
    from botocore.exceptions import ClientError

    role_arn = _role()

    def denied(self, region):
        raise ClientError({"Error": {"Code": "AccessDeniedException", "Message": "no"}}, "GetJobs")

    monkeypatch.setattr(aws._Scan, "glue", denied)
    _, stats = aws.scan(role_arn, "acf-external", [REGION], allowlist=True)
    assert stats["errors"][f"glue:{REGION}"] == "AccessDeniedException"
    assert "glue_jobs" not in stats["inventory"] and f"glue:{REGION}" not in stats["checks_ok"]


def test_template_adds_only_read_actions():
    doc = yaml.load(aws.template(), Loader=_CfnLoader)
    policies = {p["PolicyName"]: p for p in doc["Resources"]["ReadOnlyRole"]["Properties"]["Policies"]}
    actions = [a for s in policies["DataPlatformRead"]["PolicyDocument"]["Statement"] for a in s["Action"]]
    assert actions == list(aws.DATA_READ_ACTIONS)
    assert all(a.split(":")[1].startswith(("Get", "Describe", "List")) for a in actions)
