"""ASM-F-051: wider read-only AWS coverage (Lambda, ECS/EKS, VPC, ELB, DynamoDB, CloudTrail, GuardDuty, Config,
CloudFront). moto only, no real AWS."""

from __future__ import annotations

import io
import json
import zipfile

import boto3

from acf.domains.integrations import aws
from tests.test_cloud import _role, aws_env  # noqa: F401 - fixture

REGION = "us-east-1"
OTHER = "eu-west-1"


def _zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("index.py", "def handler(e, c):\n    return 1\n")
    return buf.getvalue()


def _seed() -> None:
    iam = boto3.client("iam", region_name=REGION)
    stmt = {"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}
    trust = {"Version": "2012-10-17", "Statement": [stmt]}
    role = iam.create_role(RoleName="fn-role", AssumeRolePolicyDocument=json.dumps(trust))["Role"]["Arn"]
    lam = boto3.client("lambda", region_name=REGION)
    lam.create_function(FunctionName="old", Runtime="python3.8", Role=role, Handler="index.handler",
                        Code={"ZipFile": _zip()})  # fmt: skip
    lam.create_function(FunctionName="big", Runtime="python3.12", Role=role, Handler="index.handler",
                        Code={"ZipFile": _zip()}, MemorySize=4096)  # fmt: skip
    lam.create_function(FunctionName="ok", Runtime="python3.12", Role=role, Handler="index.handler",
                        Code={"ZipFile": _zip()})  # fmt: skip
    boto3.client("ecs", region_name=REGION).create_cluster(clusterName="apps")
    ec2 = boto3.client("ec2", region_name=REGION)
    vpc = ec2.create_vpc(CidrBlock="10.1.0.0/16")["Vpc"]["VpcId"]
    logged = ec2.create_vpc(CidrBlock="10.2.0.0/16")["Vpc"]["VpcId"]
    ec2.create_flow_logs(ResourceIds=[logged], ResourceType="VPC", TrafficType="ALL", LogDestinationType="s3",
                         LogDestination="arn:aws:s3:::flow-bucket")  # fmt: skip
    subnets = [
        ec2.create_subnet(VpcId=vpc, CidrBlock=cidr, AvailabilityZone=az)["Subnet"]["SubnetId"]
        for cidr, az in (("10.1.1.0/24", "us-east-1a"), ("10.1.2.0/24", "us-east-1b"))
    ]
    elb = boto3.client("elbv2", region_name=REGION)
    lb = elb.create_load_balancer(Name="web", Subnets=subnets, Scheme="internet-facing", Type="application")
    arn = lb["LoadBalancers"][0]["LoadBalancerArn"]
    tg = elb.create_target_group(Name="t", Protocol="HTTP", Port=80, VpcId=vpc)["TargetGroups"][0]["TargetGroupArn"]
    elb.create_listener(LoadBalancerArn=arn, Protocol="HTTP", Port=80,
                        DefaultActions=[{"Type": "forward", "TargetGroupArn": tg}])  # fmt: skip
    ddb = boto3.client("dynamodb", region_name=REGION)
    for name in ("orders", "sessions"):
        ddb.create_table(TableName=name, KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
                         AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}],
                         BillingMode="PAY_PER_REQUEST")  # fmt: skip
    ddb.update_continuous_backups(TableName="orders",
                                  PointInTimeRecoverySpecification={"PointInTimeRecoveryEnabled": True})  # fmt: skip
    boto3.client("guardduty", region_name=REGION).create_detector(Enable=True)


def test_coverage_inventory_and_findings(aws_env):  # noqa: F811
    role_arn = _role()
    _seed()
    findings, stats = aws.scan(role_arn, "acf-external", [REGION, OTHER], allowlist=True)
    inv = stats["inventory"]
    assert inv["lambda_functions"] == 3 and inv["ecs_clusters"] == 1 and inv["dynamodb_tables"] == 2
    assert inv["load_balancers"] == 1 and inv["vpcs"] >= 2
    for check in ("lambda", "containers", "vpc", "elb", "dynamodb", "guardduty", "config"):
        assert f"{check}:{REGION}" in stats["checks_ok"], stats["errors"]
    assert {"cloudtrail", "cloudfront"} <= set(stats["checks_ok"]), stats["errors"]

    by_rule: dict[str, list] = {}
    for f in findings:
        by_rule.setdefault(f.rule_id, []).append(f)
    old = by_rule["aws.lambda.deprecated_runtime"]
    assert [f.evidence[0]["resource"] for f in old] == ["old"]
    assert [f.evidence[0]["resource"] for f in by_rule["aws.lambda.large_memory"]] == ["big"]
    assert [f.evidence[0]["resource"] for f in by_rule["aws.dynamodb.no_pitr"]] == ["sessions"]
    assert [f.evidence[0]["resource"] for f in by_rule["aws.elb.http_listener"]] == ["web"]
    flow = {f.evidence[0]["resource"] for f in by_rule["aws.vpc.no_flow_logs"]}
    assert flow and all(r.startswith("vpc-") for r in flow)
    assert len(by_rule["aws.cloudtrail.not_all_regions"]) == 1
    # GuardDuty is on in us-east-1 only: one aggregated finding naming the other region
    (gd,) = by_rule["aws.guardduty.disabled"]
    assert "1 region" in gd.title and OTHER in gd.description and REGION not in gd.description
    (cfg,) = by_rule["aws.config.disabled"]
    assert "2 regions" in cfg.title


def test_multi_region_trail_clears_the_cloudtrail_finding(aws_env):  # noqa: F811
    role_arn = _role()
    boto3.client("s3", region_name=REGION).create_bucket(Bucket="trail-bucket")
    ct = boto3.client("cloudtrail", region_name=REGION)
    ct.create_trail(Name="all", S3BucketName="trail-bucket", IsMultiRegionTrail=True)
    ct.start_logging(Name="all")
    findings, stats = aws.scan(role_arn, "acf-external", [REGION], allowlist=True)
    assert "cloudtrail" in stats["checks_ok"]
    assert not [f for f in findings if f.rule_id == "aws.cloudtrail.not_all_regions"]


def test_denied_coverage_check_is_recorded_not_faked(aws_env, monkeypatch):  # noqa: F811
    from botocore.exceptions import ClientError

    role_arn = _role()

    def denied(self, region):
        raise ClientError({"Error": {"Code": "AccessDeniedException", "Message": "no"}}, "ListDetectors")

    monkeypatch.setattr(aws._Scan, "guardduty", denied)
    findings, stats = aws.scan(role_arn, "acf-external", [REGION], allowlist=True)
    assert stats["errors"][f"guardduty:{REGION}"] == "AccessDeniedException"
    # a denied check must not be reported as "GuardDuty is off"
    assert not [f for f in findings if f.rule_id == "aws.guardduty.disabled"]
