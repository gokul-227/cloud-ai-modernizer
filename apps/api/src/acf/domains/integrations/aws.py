"""AWS read-only connector: cross-account IAM role with a per-connection external id.

Flow: the customer launches a CloudFormation quick-create stack that creates a role trusting the
platform principal (``ACF_AWS_PLATFORM_PRINCIPAL_ARN``) only when the caller presents the external id
issued for this connection. The platform assumes it with its own environment credentials for each
scan; temporary credentials are used in memory and never stored. Only the role ARN and external id
(not secrets) are persisted. All calls below are read-only (Describe/List/Get).

Functions here are synchronous (boto3) and run in a worker thread.
"""

from __future__ import annotations

import re
import secrets
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import boto3  # type: ignore[import-untyped]
from botocore.config import Config  # type: ignore[import-untyped]
from botocore.exceptions import BotoCoreError, ClientError  # type: ignore[import-untyped]

from acf.config import Settings
from acf.domains.review.analyzers.base import RawFinding

ACCOUNT_RE = re.compile(r"^\d{12}$")
ROLE_ARN_RE = re.compile(r"^arn:aws(?:-[a-z]+)*:iam::(\d{12}):role/[\w+=,.@/-]{1,512}$")
REGION_RE = re.compile(r"^[a-z]{2}(-[a-z]+)+-\d$")
READ_ONLY_POLICIES = (
    "arn:aws:iam::aws:policy/SecurityAudit",
    "arn:aws:iam::aws:policy/job-function/ViewOnlyAccess",
)
# Read-only data-platform inventory (ASM-F-045): metadata and run states, never data.
DATA_READ_ACTIONS = (
    "glue:GetJobs",
    "glue:GetJobRuns",
    "glue:GetDatabases",
    "redshift:DescribeClusters",
    "elasticmapreduce:ListClusters",
    "kinesis:ListStreams",
)
GLUE_JOBS_PER_REGION = 50
GLUE_RUNS = 20
GLUE_FAILING_SHARE = 0.2
ADMIN_PORTS = {22: "SSH", 3389: "RDP"}
DB_PORTS = {
    3306: "MySQL",
    5432: "PostgreSQL",
    1433: "SQL Server",
    1521: "Oracle",
    27017: "MongoDB",
    6379: "Redis",
    9200: "Elasticsearch",
    5984: "CouchDB",
}
OLD_GENERATIONS = ("t1.", "t2.", "m1.", "m2.", "m3.", "m4.", "c1.", "c3.", "c4.", "r3.", "r4.", "i2.")
KEY_MAX_AGE_DAYS = 90
# Lambda runtimes past AWS's deprecation date (AWS Lambda runtime deprecation schedule, checked 2026-12).
DEPRECATED_RUNTIMES = {
    "python2.7", "python3.6", "python3.7", "python3.8", "python3.9",
    "nodejs", "nodejs4.3", "nodejs6.10", "nodejs8.10", "nodejs10.x", "nodejs12.x", "nodejs14.x", "nodejs16.x",
    "nodejs18.x", "java8", "go1.x", "ruby2.5", "ruby2.7", "ruby3.2", "dotnetcore1.0", "dotnetcore2.0",
    "dotnetcore2.1", "dotnetcore3.1", "dotnet5.0", "dotnet6", "dotnet7", "provided",
}  # fmt: skip
DYNAMODB_TABLES_PER_REGION = 50
REGION_WORKERS = 8
_BOTO = Config(retries={"max_attempts": 3, "mode": "standard"}, connect_timeout=10, read_timeout=30)


class AwsError(Exception):
    """A user-presentable failure (never contains credentials)."""


def new_external_id() -> str:
    return "acf-" + secrets.token_urlsafe(24)


def template() -> str:
    """CloudFormation template for the read-only role. Static: no per-customer data inside."""
    policies = "\n".join(f"        - {p}" for p in READ_ONLY_POLICIES)
    data_actions = "\n".join(f"                  - {a}" for a in DATA_READ_ACTIONS)
    return f"""AWSTemplateFormatVersion: "2010-09-09"
Description: Read-only access for AI Software Modernizer product reviews (no write permissions).
Parameters:
  ExternalId:
    Type: String
    MinLength: 16
    Description: Per-connection external id issued by AI Software Modernizer.
  TrustedPrincipalArn:
    Type: String
    Description: The AI Software Modernizer principal allowed to assume this role.
Resources:
  ReadOnlyRole:
    Type: AWS::IAM::Role
    Properties:
      Description: Read-only role for AI Software Modernizer reviews
      MaxSessionDuration: 3600
      AssumeRolePolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Principal:
              AWS: !Ref TrustedPrincipalArn
            Action: sts:AssumeRole
            Condition:
              StringEquals:
                sts:ExternalId: !Ref ExternalId
      ManagedPolicyArns:
{policies}
      Policies:
        - PolicyName: CostExplorerRead
          PolicyDocument:
            Version: "2012-10-17"
            Statement:
              - Effect: Allow
                Action:
                  - ce:GetCostAndUsage
                Resource: "*"
        - PolicyName: DataPlatformRead
          PolicyDocument:
            Version: "2012-10-17"
            Statement:
              - Effect: Allow
                Action:
{data_actions}
                Resource: "*"
Outputs:
  RoleArn:
    Description: Paste this into AI Software Modernizer to verify the connection.
    Value: !GetAtt ReadOnlyRole.Arn
"""


def template_url(settings: Settings) -> str:
    return settings.aws_template_url or settings.public_api_url.rstrip("/") + "/api/v1/integrations/aws/template.yaml"


def quick_create_url(settings: Settings, external_id: str, region: str = "us-east-1") -> str:
    query = urlencode(
        {
            "templateURL": template_url(settings),
            "stackName": "AgenticCloudFactoryReadOnly",
            "param_ExternalId": external_id,
            "param_TrustedPrincipalArn": settings.aws_platform_principal_arn or "",
        }
    )
    return f"https://console.aws.amazon.com/cloudformation/home?region={region}#/stacks/quickcreate?{query}"


def assume(role_arn: str, external_id: str) -> dict[str, str]:
    """Assume the customer's role with the platform's own credentials. Returns temporary credentials."""
    try:
        sts = boto3.client("sts", config=_BOTO)
        r = sts.assume_role(RoleArn=role_arn, RoleSessionName="acf-review", ExternalId=external_id, DurationSeconds=900)
    except ClientError as exc:
        raise AwsError(f"AssumeRole was denied ({exc.response['Error'].get('Code', 'error')})") from exc
    except BotoCoreError as exc:
        raise AwsError(f"AssumeRole failed ({type(exc).__name__})") from exc
    c = r["Credentials"]
    return {
        "aws_access_key_id": c["AccessKeyId"],
        "aws_secret_access_key": c["SecretAccessKey"],
        "aws_session_token": c["SessionToken"],
    }


def verify(role_arn: str, external_id: str) -> str:
    """Assume the role and confirm the identity; returns the account id seen from inside the role."""
    creds = assume(role_arn, external_id)
    try:
        return str(boto3.client("sts", config=_BOTO, **creds).get_caller_identity()["Account"])
    except (ClientError, BotoCoreError) as exc:
        raise AwsError("Assumed role could not identify itself") from exc


# ---------------------------------------------------------------- scanner


def _ev(region: str, resource: str, **extra: object) -> list[dict[str, object]]:
    return [{"type": "cloud", "provider": "aws", "region": region, "resource": resource, **extra}]


class _Scan:
    def __init__(self, session: boto3.Session, account: str) -> None:
        self.s, self.account = session, account
        self.findings: list[RawFinding] = []
        self.inventory: dict[str, int] = {}
        self.errors: dict[str, str] = {}
        self.checked: list[str] = []
        self._lock = threading.Lock()  # regions are scanned concurrently
        self.missing: dict[str, list[str]] = {}  # region-level protections that are off, aggregated after the scan

    def client(self, name: str, region: str) -> Any:
        with self._lock:  # boto3 sessions are not thread-safe when creating clients
            return self.s.client(name, region_name=region, config=_BOTO)

    def count(self, key: str, n: int) -> None:
        with self._lock:
            self.inventory[key] = self.inventory.get(key, 0) + n

    def add(
        self,
        area: str,
        severity: str,
        title: str,
        description: str,
        recommendation: str,
        rule: str,
        region: str,
        resource: str,
        effort: str = "small",
        **extra: object,
    ) -> None:
        finding = RawFinding(
            area,
            severity,
            title,
            description,
            recommendation,
            f"aws.{rule}",
            _ev(region, resource, **extra),
            effort,
        )
        with self._lock:
            self.findings.append(finding)

    def run(self, check: str, fn: Any, *args: object) -> None:
        try:
            fn(*args)
            with self._lock:
                self.checked.append(check)
        except ClientError as exc:
            with self._lock:
                self.errors[check] = exc.response["Error"].get("Code", "ClientError")
        except BotoCoreError as exc:
            with self._lock:
                self.errors[check] = type(exc).__name__

    def region(self, region: str) -> None:
        self.run(f"ec2:{region}", self.ec2, region)
        self.run(f"ebs:{region}", self.ebs, region)
        self.run(f"security_groups:{region}", self.security_groups, region)
        self.run(f"rds:{region}", self.rds, region)
        self.run(f"glue:{region}", self.glue, region)
        self.run(f"redshift:{region}", self.redshift, region)
        self.run(f"emr:{region}", self.emr, region)
        self.run(f"kinesis:{region}", self.kinesis, region)
        # ASM-F-051: compute, network, data and detective controls (read-only describe/list calls)
        self.run(f"lambda:{region}", self.lambdas, region)
        self.run(f"containers:{region}", self.containers, region)
        self.run(f"vpc:{region}", self.vpc, region)
        self.run(f"elb:{region}", self.elb, region)
        self.run(f"dynamodb:{region}", self.dynamodb, region)
        self.run(f"guardduty:{region}", self.guardduty, region)
        self.run(f"config:{region}", self.config_recorder, region)

    def gap(self, key: str, region: str) -> None:
        with self._lock:
            self.missing.setdefault(key, []).append(region)

    def lambdas(self, region: str) -> None:
        lam = self.client("lambda", region)
        n = 0
        for page in lam.get_paginator("list_functions").paginate():
            for fn in page.get("Functions", []):
                n += 1
                name, runtime = fn.get("FunctionName", "?"), fn.get("Runtime") or ""
                if runtime in DEPRECATED_RUNTIMES:
                    self.add(
                        "security",
                        "medium",
                        f"Lambda function {name} uses the deprecated runtime {runtime}",
                        "AWS no longer applies security patches to deprecated runtimes, and later blocks creating "
                        "and then updating functions that use them.",
                        "Move the function to a supported runtime version and test it.",
                        "lambda.deprecated_runtime",
                        region,
                        name,
                        runtime=runtime,
                    )
                if int(fn.get("MemorySize") or 0) >= 3008:
                    self.add(
                        "cost",
                        "low",
                        f"Lambda function {name} has {fn.get('MemorySize')} MB of memory",
                        "Memory sets the price per millisecond; large settings are often left from a test.",
                        "Measure with Lambda Power Tuning or CloudWatch metrics and lower it if the function allows.",
                        "lambda.large_memory",
                        region,
                        name,
                    )
        self.count("lambda_functions", n)

    def containers(self, region: str) -> None:
        ecs = self.client("ecs", region)
        clusters = [a for p in ecs.get_paginator("list_clusters").paginate() for a in p.get("clusterArns", [])]
        self.count("ecs_clusters", len(clusters))
        services = 0
        for arn in clusters[:50]:
            services += sum(
                len(p.get("serviceArns", [])) for p in ecs.get_paginator("list_services").paginate(cluster=arn)
            )
        self.count("ecs_services", services)
        eks = self.client("eks", region)
        names = [c for p in eks.get_paginator("list_clusters").paginate() for c in p.get("clusters", [])]
        self.count("eks_clusters", len(names))
        for name in names[:50]:
            vpc = (eks.describe_cluster(name=name).get("cluster") or {}).get("resourcesVpcConfig") or {}
            if vpc.get("endpointPublicAccess") and "0.0.0.0/0" in (vpc.get("publicAccessCidrs") or ["0.0.0.0/0"]):
                self.add(
                    "security",
                    "medium",
                    f"EKS cluster {name} API endpoint is open to the internet",
                    "The Kubernetes API server accepts connections from any address; only authentication stands "
                    "in the way.",
                    "Restrict publicAccessCidrs to your offices and CI, or use the private endpoint only.",
                    "eks.public_endpoint",
                    region,
                    name,
                )

    def vpc(self, region: str) -> None:
        ec2 = self.client("ec2", region)
        vpcs = [v for p in ec2.get_paginator("describe_vpcs").paginate() for v in p.get("Vpcs", [])]
        self.count("vpcs", len(vpcs))
        self.count("subnets", sum(len(p.get("Subnets", [])) for p in ec2.get_paginator("describe_subnets").paginate()))
        nats = [g for p in ec2.get_paginator("describe_nat_gateways").paginate() for g in p.get("NatGateways", [])]
        self.count("nat_gateways", sum(1 for g in nats if g.get("State") == "available"))
        logged = {
            f.get("ResourceId")
            for p in ec2.get_paginator("describe_flow_logs").paginate()
            for f in p.get("FlowLogs", [])
        }
        for v in vpcs:
            if v.get("IsDefault") or v.get("VpcId") in logged:
                continue
            self.add(
                "security",
                "low",
                f"VPC {v.get('VpcId')} has no flow logs",
                "Without flow logs there is no record of network traffic to investigate an incident.",
                "Enable VPC flow logs to CloudWatch Logs or S3, with a retention period.",
                "vpc.no_flow_logs",
                region,
                str(v.get("VpcId")),
            )

    def elb(self, region: str) -> None:
        elb = self.client("elbv2", region)
        lbs = [lb for p in elb.get_paginator("describe_load_balancers").paginate() for lb in p.get("LoadBalancers", [])]
        self.count("load_balancers", len(lbs))
        for lb in lbs[:100]:
            if lb.get("Scheme") != "internet-facing" or lb.get("Type") != "application":
                continue
            for listener in elb.describe_listeners(LoadBalancerArn=lb["LoadBalancerArn"]).get("Listeners", []):
                actions = listener.get("DefaultActions") or []
                redirects = any(a.get("Type") == "redirect" for a in actions)
                if listener.get("Protocol") == "HTTP" and not redirects:
                    self.add(
                        "security",
                        "medium",
                        f"Load balancer {lb.get('LoadBalancerName')} serves plain HTTP",
                        "An internet-facing listener answers on HTTP without redirecting to HTTPS, so traffic "
                        "and cookies can be read in transit.",
                        "Redirect port 80 to HTTPS and serve the application on an HTTPS listener only.",
                        "elb.http_listener",
                        region,
                        str(lb.get("LoadBalancerName")),
                    )

    def dynamodb(self, region: str) -> None:
        ddb = self.client("dynamodb", region)
        tables = [t for p in ddb.get_paginator("list_tables").paginate() for t in p.get("TableNames", [])]
        self.count("dynamodb_tables", len(tables))
        for name in tables[:DYNAMODB_TABLES_PER_REGION]:
            desc = ddb.describe_continuous_backups(TableName=name).get("ContinuousBackupsDescription") or {}
            pitr = (desc.get("PointInTimeRecoveryDescription") or {}).get("PointInTimeRecoveryStatus")
            if pitr != "ENABLED":
                self.add(
                    "reliability",
                    "medium",
                    f"DynamoDB table {name} has no point-in-time recovery",
                    "An accidental delete or bad write cannot be rolled back to a moment in the last 35 days.",
                    "Turn on point-in-time recovery for tables that hold data you cannot rebuild.",
                    "dynamodb.no_pitr",
                    region,
                    name,
                )

    def guardduty(self, region: str) -> None:
        if not self.client("guardduty", region).list_detectors().get("DetectorIds"):
            self.gap("guardduty", region)

    def config_recorder(self, region: str) -> None:
        status = self.client("config", region).describe_configuration_recorder_status()
        if not any(r.get("recording") for r in status.get("ConfigurationRecordersStatus", [])):
            self.gap("config", region)

    def cloudtrail(self, home: str) -> None:
        ct = self.client("cloudtrail", home)
        trails = ct.describe_trails(includeShadowTrails=True).get("trailList", [])
        logging_all = any(
            t.get("IsMultiRegionTrail") and ct.get_trail_status(Name=t["TrailARN"]).get("IsLogging") for t in trails
        )
        self.count("cloudtrail_trails", len(trails))
        if not logging_all:
            self.add(
                "security",
                "high",
                "CloudTrail is not recording API activity in all regions",
                "No multi-region trail is logging, so account activity (including in unused regions) is not kept "
                "beyond the 90-day event history.",
                "Create a multi-region trail that writes to a protected S3 bucket.",
                "cloudtrail.not_all_regions",
                home,
                f"account/{self.account}",
            )

    def cloudfront(self) -> None:
        cf = self.client("cloudfront", "us-east-1")
        n = 0
        for page in cf.get_paginator("list_distributions").paginate():
            for d in (page.get("DistributionList") or {}).get("Items", []) or []:
                n += 1
                policy = (d.get("DefaultCacheBehavior") or {}).get("ViewerProtocolPolicy")
                if policy == "allow-all":
                    self.add(
                        "security",
                        "medium",
                        f"CloudFront distribution {d.get('Id')} allows plain HTTP",
                        "Viewers can reach the distribution over HTTP, so content and cookies travel unencrypted.",
                        "Set the viewer protocol policy to redirect-to-https or https-only.",
                        "cloudfront.allow_http",
                        "global",
                        str(d.get("Id")),
                    )
        self.count("cloudfront_distributions", n)

    def aggregate_gaps(self) -> None:
        texts = {
            "guardduty": ("GuardDuty is off", "No threat detection runs there, so compromised keys or instances go "
                          "unnoticed.", "Enable GuardDuty in every region (it can be managed from one account).",
                          "medium"),
            "config": ("AWS Config is not recording", "There is no history of resource configuration changes.",
                       "Enable an AWS Config recorder in each region you use.", "low"),
        }  # fmt: skip
        for key, regions in sorted(self.missing.items()):
            title, why, fix, sev = texts[key]
            regions = sorted(regions)
            self.add(
                "security",
                sev,
                f"{title} in {len(regions)} region{'s' if len(regions) != 1 else ''}",
                f"{why} Regions: {', '.join(regions)}.",
                fix,
                f"{key}.disabled",
                regions[0],
                f"account/{self.account}",
                regions=regions,
            )

    # -- Data platform (ASM-F-045): Glue, Redshift, EMR, Kinesis metadata only
    def glue(self, region: str) -> None:
        glue = self.client("glue", region)
        jobs = [j["Name"] for page in glue.get_paginator("get_jobs").paginate() for j in page.get("Jobs", [])]
        self.count("glue_jobs", len(jobs))
        self.count(
            "glue_databases",
            sum(len(p.get("DatabaseList", [])) for p in glue.get_paginator("get_databases").paginate()),
        )
        for name in jobs[:GLUE_JOBS_PER_REGION]:
            runs = glue.get_job_runs(JobName=name, MaxResults=GLUE_RUNS).get("JobRuns", [])
            failed = [r for r in runs if r.get("JobRunState") in ("FAILED", "TIMEOUT", "ERROR")]
            if len(runs) >= 5 and len(failed) / len(runs) >= GLUE_FAILING_SHARE:
                self.add(
                    "reliability",
                    "medium",
                    f"Glue job {name} failed {len(failed)} of its last {len(runs)} runs",
                    "Repeated failures mean late or missing data downstream, and each failed run is still billed.",
                    "Open the failed runs' error messages in the Glue console and fix the most common cause first.",
                    "glue.failing",
                    region,
                    name,
                    runs=len(runs),
                    failed=len(failed),
                )

    def redshift(self, region: str) -> None:
        rs = self.client("redshift", region)
        n = 0
        for page in rs.get_paginator("describe_clusters").paginate():
            for c in page.get("Clusters", []):
                n += 1
                cid = c.get("ClusterIdentifier", "?")
                if c.get("PubliclyAccessible"):
                    self.add(
                        "security",
                        "critical",
                        f"Redshift cluster {cid} is publicly accessible",
                        "The cluster has a public endpoint; only security groups stand in the way.",
                        "Turn off public accessibility and connect through the VPC.",
                        "redshift.public",
                        region,
                        cid,
                    )
                if not c.get("Encrypted"):
                    self.add(
                        "security",
                        "high",
                        f"Redshift cluster {cid} is not encrypted",
                        "Data, backups and snapshots are not encrypted at rest.",
                        "Enable encryption with a KMS key (Redshift can encrypt a running cluster).",
                        "redshift.unencrypted",
                        region,
                        cid,
                        effort="medium",
                    )
        self.count("redshift_clusters", n)

    def emr(self, region: str) -> None:
        emr = self.client("emr", region)
        active = ["STARTING", "BOOTSTRAPPING", "RUNNING", "WAITING"]
        n = 0
        for page in emr.get_paginator("list_clusters").paginate(ClusterStates=active):
            for c in page.get("Clusters", []):
                n += 1
                if (c.get("Status") or {}).get("State") == "WAITING":
                    self.add(
                        "cost",
                        "medium",
                        f"EMR cluster {c.get('Name') or c.get('Id')} is waiting idle",
                        "A WAITING cluster has no running steps but its instances are billed.",
                        "Terminate it, or set an auto-termination idle timeout.",
                        "emr.idle",
                        region,
                        str(c.get("Id")),
                    )
        self.count("emr_clusters_active", n)

    def kinesis(self, region: str) -> None:
        kin = self.client("kinesis", region)
        self.count(
            "kinesis_streams", sum(len(p.get("StreamNames", [])) for p in kin.get_paginator("list_streams").paginate())
        )

    # -- EC2 / EBS / security groups
    def ec2(self, region: str) -> None:
        ec2 = self.client("ec2", region)
        n = 0
        for page in ec2.get_paginator("describe_instances").paginate():
            for res in page["Reservations"]:
                for i in res["Instances"]:
                    n += 1
                    iid, itype, state = i["InstanceId"], i.get("InstanceType", ""), i["State"]["Name"]
                    if i.get("PublicIpAddress") and state == "running":
                        self.add(
                            "security",
                            "low",
                            f"EC2 instance {iid} has a public IP address",
                            "Instances reachable from the internet widen the attack surface.",
                            "Use private subnets behind a load balancer, or SSM Session Manager for access.",
                            "ec2.public_ip",
                            region,
                            iid,
                            instance_type=itype,
                        )
                    if itype.startswith(OLD_GENERATIONS):
                        self.add(
                            "cost",
                            "low",
                            f"EC2 instance {iid} uses previous-generation type {itype}",
                            "Older instance families cost more per unit of performance.",
                            "Move to a current generation (e.g. t3/t4g, m7g/m7i) after testing.",
                            "ec2.old_generation",
                            region,
                            iid,
                            instance_type=itype,
                            state=state,
                        )
        self.count("ec2_instances", n)

    def ebs(self, region: str) -> None:
        ec2 = self.client("ec2", region)
        n = 0
        for page in ec2.get_paginator("describe_volumes").paginate():
            for v in page["Volumes"]:
                n += 1
                vid = v["VolumeId"]
                if v.get("State") == "available":
                    self.add(
                        "cost",
                        "medium",
                        f"EBS volume {vid} is not attached",
                        f"Unattached {v.get('Size')} GiB volume is billed but not used.",
                        "Snapshot it if needed, then delete the volume.",
                        "ebs.unattached",
                        region,
                        vid,
                        size_gib=v.get("Size"),
                    )
                if v.get("VolumeType") == "gp2":
                    self.add(
                        "cost",
                        "low",
                        f"EBS volume {vid} uses gp2",
                        "gp3 is about 20% cheaper per GiB and has baseline performance independent of size.",
                        "Modify the volume type to gp3 (online, no downtime).",
                        "ebs.gp2",
                        region,
                        vid,
                        size_gib=v.get("Size"),
                    )
                if not v.get("Encrypted"):
                    self.add(
                        "security",
                        "medium",
                        f"EBS volume {vid} is not encrypted",
                        "Data at rest on this volume is not encrypted.",
                        "Enable EBS encryption by default and migrate the volume via an encrypted snapshot.",
                        "ebs.unencrypted",
                        region,
                        vid,
                    )
        self.count("ebs_volumes", n)

    def security_groups(self, region: str) -> None:
        ec2 = self.client("ec2", region)
        for page in ec2.get_paginator("describe_security_groups").paginate():
            for sg in page["SecurityGroups"]:
                for perm in sg.get("IpPermissions", []):
                    open_world = any(r.get("CidrIp") == "0.0.0.0/0" for r in perm.get("IpRanges", [])) or any(
                        r.get("CidrIpv6") == "::/0" for r in perm.get("Ipv6Ranges", [])
                    )
                    if not open_world:
                        continue
                    proto = perm.get("IpProtocol")
                    if proto == "-1":
                        exposed = {**ADMIN_PORTS, **DB_PORTS}
                    elif proto in ("tcp", "6"):
                        lo, hi = perm.get("FromPort", 0), perm.get("ToPort", 65535)
                        exposed = {p: n for p, n in {**ADMIN_PORTS, **DB_PORTS}.items() if lo <= p <= hi}
                    else:
                        continue
                    if not exposed:
                        continue
                    sev = "critical" if proto == "-1" or any(p in DB_PORTS for p in exposed) else "high"
                    names = ", ".join(f"{n} ({p})" for p, n in sorted(exposed.items()))
                    self.add(
                        "security",
                        sev,
                        f"Security group {sg['GroupId']} allows {names} from the internet",
                        "Admin and database ports open to 0.0.0.0/0 are scanned and brute-forced constantly.",
                        "Restrict sources to known CIDRs or security groups; use SSM or a VPN for admin.",
                        "sg.open_admin_db",
                        region,
                        sg["GroupId"],
                        ports=sorted(exposed),
                    )

    # -- S3 (global)
    def s3(self) -> None:
        s3 = self.client("s3", "us-east-1")
        buckets = s3.list_buckets().get("Buckets", [])
        self.inventory["s3_buckets"] = len(buckets)
        for b in buckets:
            name = b["Name"]
            try:
                cfg = s3.get_public_access_block(Bucket=name)["PublicAccessBlockConfiguration"]
                blocked = all(
                    cfg.get(k)
                    for k in ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets")
                )
            except ClientError as exc:
                if exc.response["Error"].get("Code") != "NoSuchPublicAccessBlockConfiguration":
                    raise
                blocked = False
            if not blocked:
                self.add(
                    "security",
                    "high",
                    f"S3 bucket {name} does not fully block public access",
                    "Without all four Block Public Access settings a policy or ACL change can expose data.",
                    "Enable all Block Public Access settings on the bucket (and at account level).",
                    "s3.public_access_block",
                    "global",
                    name,
                )
            try:
                s3.get_bucket_encryption(Bucket=name)
            except ClientError as exc:
                if exc.response["Error"].get("Code") != "ServerSideEncryptionConfigurationNotFoundError":
                    raise
                self.add(
                    "security",
                    "medium",
                    f"S3 bucket {name} has no default encryption configured",
                    "Objects may be stored without server-side encryption.",
                    "Configure default encryption (SSE-S3 or SSE-KMS).",
                    "s3.encryption",
                    "global",
                    name,
                )

    # -- RDS
    def rds(self, region: str) -> None:
        rds = self.client("rds", region)
        n = 0
        for page in rds.get_paginator("describe_db_instances").paginate():
            for db in page["DBInstances"]:
                n += 1
                dbid, cls = db["DBInstanceIdentifier"], db.get("DBInstanceClass", "")
                if db.get("PubliclyAccessible"):
                    self.add(
                        "security",
                        "critical",
                        f"RDS instance {dbid} is publicly accessible",
                        "The database endpoint resolves to a public address.",
                        "Set PubliclyAccessible=false and reach it from private subnets only.",
                        "rds.public",
                        region,
                        dbid,
                        instance_class=cls,
                    )
                if not db.get("StorageEncrypted"):
                    self.add(
                        "security",
                        "high",
                        f"RDS instance {dbid} storage is not encrypted",
                        "Data at rest, backups and snapshots are unencrypted.",
                        "Restore from an encrypted snapshot copy into an encrypted instance.",
                        "rds.unencrypted",
                        region,
                        dbid,
                        effort="medium",
                    )
                if not db.get("MultiAZ"):
                    self.add(
                        "cloud",
                        "medium",
                        f"RDS instance {dbid} is single-AZ",
                        "An availability-zone failure or maintenance causes downtime.",
                        "Enable Multi-AZ for production databases.",
                        "rds.single_az",
                        region,
                        dbid,
                        instance_class=cls,
                    )
                if cls.startswith(tuple("db." + g for g in OLD_GENERATIONS)):
                    self.add(
                        "cost",
                        "low",
                        f"RDS instance {dbid} uses previous-generation class {cls}",
                        "Older instance classes cost more per unit of performance.",
                        "Move to a current generation (e.g. db.t4g, db.m7g).",
                        "rds.old_generation",
                        region,
                        dbid,
                        instance_class=cls,
                    )
        self.count("rds_instances", n)

    # -- IAM (global)
    def iam(self) -> None:
        iam = self.client("iam", "us-east-1")
        summary = iam.get_account_summary()["SummaryMap"]
        if not summary.get("AccountMFAEnabled"):
            self.add(
                "security",
                "critical",
                "Root user has no MFA",
                "The root user can do anything in the account, including closing it.",
                "Enable MFA (hardware or passkey) on the root user and lock away its credentials.",
                "iam.root_mfa",
                "global",
                f"arn:aws:iam::{self.account}:root",
            )
        cutoff = datetime.now(UTC) - timedelta(days=KEY_MAX_AGE_DAYS)
        users = 0
        for page in iam.get_paginator("list_users").paginate():
            for u in page["Users"]:
                users += 1
                name = u["UserName"]
                try:
                    iam.get_login_profile(UserName=name)
                    console = True
                except ClientError as exc:
                    if exc.response["Error"].get("Code") != "NoSuchEntity":
                        raise
                    console = False
                if console and not iam.list_mfa_devices(UserName=name)["MFADevices"]:
                    self.add(
                        "security",
                        "high",
                        f"IAM user {name} can sign in to the console without MFA",
                        "A leaked password alone gives console access.",
                        "Require MFA for all console users, or move people to IAM Identity Center.",
                        "iam.user_no_mfa",
                        "global",
                        u["Arn"],
                    )
                for k in iam.list_access_keys(UserName=name)["AccessKeyMetadata"]:
                    if k.get("Status") == "Active" and k["CreateDate"] < cutoff:
                        age = (datetime.now(UTC) - k["CreateDate"]).days
                        self.add(
                            "security",
                            "medium",
                            f"IAM user {name} has an access key {age} days old",
                            f"Long-lived keys older than {KEY_MAX_AGE_DAYS} days increase leak impact.",
                            "Rotate the key, or replace it with roles / short-lived credentials.",
                            "iam.old_access_key",
                            "global",
                            u["Arn"],
                            key_id=k["AccessKeyId"],
                            age_days=age,
                        )
        self.inventory["iam_users"] = users

    # -- Cost Explorer (us-east-1 endpoint)
    def cost(self) -> None:
        ce = self.client("ce", "us-east-1")
        end = datetime.now(UTC).date()
        start = end - timedelta(days=30)
        r = ce.get_cost_and_usage(
            TimePeriod={"Start": start.isoformat(), "End": end.isoformat()},
            Granularity="MONTHLY",
            Metrics=["UnblendedCost"],
            GroupBy=[{"Type": "DIMENSION", "Key": "SERVICE"}],
        )
        by_service: dict[str, float] = {}
        unit = "USD"
        for period in r.get("ResultsByTime", []):
            for g in period.get("Groups", []):
                m = g["Metrics"]["UnblendedCost"]
                unit = m.get("Unit", unit)
                by_service[g["Keys"][0]] = by_service.get(g["Keys"][0], 0.0) + float(m["Amount"])
        total = round(sum(by_service.values()), 2)
        top = sorted(by_service.items(), key=lambda kv: -kv[1])[:10]
        self.cost_summary = {
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "unit": unit,
            "total": total,
            "top_services": [{"service": k, "amount": round(v, 2)} for k, v in top],
        }
        if top:
            lines = "; ".join(f"{k}: {v:,.2f} {unit}" for k, v in top[:5])
            self.add(
                "cost",
                "info",
                f"Last 30 days AWS spend: {total:,.2f} {unit}",
                f"Top services by cost: {lines}.",
                "Review the largest services first; check for idle resources and commitments (Savings Plans).",
                "ce.spend_by_service",
                "global",
                f"account/{self.account}",
                cost=self.cost_summary,
            )


def enabled_regions(sc: _Scan, fallback: list[str]) -> tuple[list[str], dict[str, object]]:
    """All regions enabled for the account, as seen by the assumed role; the connection's configured
    regions if the role may not call DescribeRegions."""
    home = fallback[0] if fallback else "us-east-1"
    try:
        resp = sc.client("ec2", home).describe_regions(AllRegions=False)
        found = sorted(r["RegionName"] for r in resp.get("Regions", []) if REGION_RE.match(r.get("RegionName", "")))
        if found:
            return found, {"source": "describe_regions"}
        reason = "DescribeRegions returned no regions"
    except ClientError as exc:
        reason = f"DescribeRegions denied ({exc.response['Error'].get('Code', 'error')})"
    except BotoCoreError as exc:
        reason = f"DescribeRegions failed ({type(exc).__name__})"
    return list(fallback) or ["us-east-1"], {"source": "connection", "reason": reason}


def scan(
    role_arn: str, external_id: str, regions: list[str], *, allowlist: bool = False
) -> tuple[list[RawFinding], dict[str, object]]:
    """Assume the role and collect read-only inventory and findings.

    With ``allowlist`` (the connection configured explicit regions) only ``regions`` are scanned;
    otherwise every region enabled for the account is discovered and scanned, ``regions`` being the
    fallback if discovery is denied. The mode is recorded in ``region_mode``.

    Regions are scanned concurrently (bounded pool); each check in each region fails independently
    and is recorded in ``errors``. Global services (IAM, S3 listing, Cost Explorer) run once."""
    creds = assume(role_arn, external_id)
    session = boto3.Session(**creds)
    m = ROLE_ARN_RE.match(role_arn)
    sc = _Scan(session, m.group(1) if m else "unknown")
    discovery: dict[str, object]
    if allowlist and regions:
        regions, discovery = sorted(set(regions)), {"source": "allowlist"}
    else:
        regions, discovery = enabled_regions(sc, regions)
    with ThreadPoolExecutor(max_workers=min(REGION_WORKERS, len(regions)), thread_name_prefix="aws-scan") as pool:
        list(pool.map(sc.region, regions))
    sc.aggregate_gaps()
    sc.run("cloudtrail", sc.cloudtrail, regions[0])
    sc.run("cloudfront", sc.cloudfront)
    sc.run("s3", sc.s3)
    sc.run("iam", sc.iam)
    sc.run("cost_explorer", sc.cost)
    stats: dict[str, object] = {
        "provider": "aws",
        "account": sc.account,
        "regions": regions,
        "region_mode": "allowlist" if discovery["source"] == "allowlist" else "all_enabled",
        "region_discovery": discovery,
        "regions_with_errors": sorted({k.split(":", 1)[1] for k in sc.errors if ":" in k}),
        "checks_ok": sorted(sc.checked),
        "errors": sc.errors,
        "inventory": sc.inventory,
        "findings": len(sc.findings),
    }
    if hasattr(sc, "cost_summary"):
        stats["cost"] = sc.cost_summary
    return sc.findings, stats
