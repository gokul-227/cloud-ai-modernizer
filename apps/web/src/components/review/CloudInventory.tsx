import { Badge } from "@/components/ui";
import type { CloudCoverage } from "@/lib/api";

/** Labels for the inventory counters the read-only AWS scan records; unknown keys fall back to the key itself. */
const LABELS: Record<string, string> = {
  ec2_instances: "EC2 instances",
  ebs_volumes: "EBS volumes",
  rds_instances: "RDS instances",
  s3_buckets: "S3 buckets",
  iam_users: "IAM users",
  lambda_functions: "Lambda functions",
  ecs_clusters: "ECS clusters",
  ecs_services: "ECS services",
  eks_clusters: "EKS clusters",
  vpcs: "VPCs",
  subnets: "Subnets",
  nat_gateways: "NAT gateways",
  load_balancers: "Load balancers",
  dynamodb_tables: "DynamoDB tables",
  cloudtrail_trails: "CloudTrail trails",
  cloudfront_distributions: "CloudFront distributions",
  glue_jobs: "Glue jobs",
  glue_databases: "Glue databases",
  redshift_clusters: "Redshift clusters",
  emr_clusters_active: "Active EMR clusters",
  kinesis_streams: "Kinesis streams",
};

export function inventoryRows(inv: Record<string, number> | undefined): { key: string; label: string; count: number }[] {
  return Object.entries(inv ?? {})
    .filter(([, n]) => typeof n === "number")
    .map(([key, count]) => ({ key, label: LABELS[key] ?? key.replace(/_/g, " "), count }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Check names come as "service:region" (per region) or "service" (account-wide). */
export function deniedChecks(errors: Record<string, string> | undefined): { check: string; error: string }[] {
  return Object.entries(errors ?? {})
    .map(([check, error]) => ({ check, error }))
    .sort((a, b) => a.check.localeCompare(b.check));
}

export function CloudInventory({ cloud }: { cloud: CloudCoverage | undefined }) {
  if (!cloud) return null;
  if (!cloud.checked) {
    return (
      <section aria-label="Cloud inventory" className="mt-6">
        <h3 className="mb-2 text-sm font-semibold">Cloud inventory</h3>
        <p className="text-sm text-slate-500">Not scanned{cloud.reason ? `: ${cloud.reason}` : "."}</p>
      </section>
    );
  }
  const rows = inventoryRows(cloud.inventory);
  const denied = deniedChecks(cloud.errors);
  return (
    <section aria-label="Cloud inventory" className="mt-6">
      <h3 className="mb-2 text-sm font-semibold">
        Cloud inventory{" "}
        <span className="font-normal text-slate-500">
          ({(cloud.provider ?? "cloud").toUpperCase()}, read-only · {cloud.regions?.length ?? 0} region{cloud.regions?.length === 1 ? "" : "s"} ·{" "}
          {cloud.checks_ok?.length ?? 0} checks ran)
        </span>
      </h3>
      {rows.length ? (
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-3">
          {rows.map((r) => (
            <li key={r.key} className="flex justify-between border-t border-divider py-1">
              <span>{r.label}</span>
              <span className="font-semibold tabular-nums">{r.count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">No resources counted.</p>
      )}
      {!!denied.length && (
        <div className="mt-3">
          <p className="text-xs font-medium">
            <Badge tone="amber">{denied.length} not checked</Badge>{" "}
            <span className="text-slate-500">These checks failed or were denied, so their absence of findings means nothing.</span>
          </p>
          <ul className="mt-1 text-xs text-slate-500">
            {denied.map((d) => (
              <li key={d.check}>
                <code>{d.check}</code>: {d.error}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
