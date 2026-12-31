"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { api, type Evidence, type Finding } from "@/lib/api";
import { ColumnLineage } from "./ColumnLineage";
import { MermaidDiagram } from "./MermaidDiagram";
import { fileLink, type Pipelines } from "@/lib/pipelines";
import { SEV_TONE } from "@/lib/reviewDetails";

type Props = { project: string; data: Pipelines; findings?: Finding[]; reviewId?: string };
export type Lineage = { mermaid: string | null; edges: number; total: number; truncated: boolean };

function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lineage diagram built by the API from the pipeline scan (labels sanitised server-side). */
function LineageDiagram({ reviewId }: { reviewId: string }) {
  const q = useQuery({
    queryKey: ["lineage", reviewId],
    queryFn: () => api<Lineage>(`/api/v1/reviews/${reviewId}/lineage`),
    retry: false,
  });
  const chart = q.data?.mermaid;
  if (!chart) return null;
  const md = "# Data lineage\n\n```mermaid\n" + chart + "\n```\n";
  return (
    <section aria-label="Lineage diagram" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Lineage diagram</h3>
        {q.data?.truncated && <span className="text-fg-muted">Showing {q.data.edges} of {q.data.total} links.</span>}
        <span className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => save("lineage.mmd", chart, "text/plain")}><Download size={14} aria-hidden /> Mermaid</Button>
          <Button size="sm" variant="secondary" onClick={() => save("lineage.md", md, "text/markdown")}><Download size={14} aria-hidden /> Markdown</Button>
        </span>
      </div>
      <MermaidDiagram chart={chart} label="Data lineage diagram" />
    </section>
  );
}

// Rule id -> technology heading for the findings list.
const FAMILIES: [RegExp, string][] = [
  [/^data\.glue\./, "AWS Glue"], [/^data\.redshift\./, "Amazon Redshift"],
  [/^data\.(?:spark\.|driver$)/, "Spark"], [/^data\.(?:airflow\.|retry$|catchup$)/, "Airflow"],
  [/^data\.(?:commit|idempotence)$/, "Kafka"], [/^data\.emr\./, "Amazon EMR"],
  [/^data\.(?:kinesis|firehose)\./, "Kinesis and Firehose"], [/^data\.msk\./, "Amazon MSK"],
  [/^data\.lambda\./, "Lambda stream consumers"], [/^data\.sfn\./, "Step Functions"],
  [/^data\.snowflake\./, "Snowflake"], [/^data\.databricks\./, "Databricks"], [/^data\.governance\./, "Data governance"], [/^data\.legacy_etl$/, "Legacy ETL"], [/^data\.(?:star|cross|filter|where|tests)$/, "SQL and dbt"],
];
export const technology = (ruleId: string) => FAMILIES.find(([re]) => re.test(ruleId))?.[1] ?? "Other";

function grouped<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return [...out.entries()];
}

export function DataPipelines({ project, data, findings, reviewId }: Props) {
  function evidence(row: Partial<Evidence>) {
    const href = fileLink(project, row);
    const label = row.path + ":" + row.line;
    return href ? <a href={href} className="block text-link underline">{label}</a> : <span>{label}</span>;
  }

  const issues = findings?.filter(f => f.rule_id.startsWith("data."));
  return (
    <Card title="Data pipelines" className="min-w-0">
      {!data.inventory.length ? <p>No data pipelines found in this source</p> : (
        <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
          <p>These details come from the code. Names set when a job runs may be missing.</p>
          {data.truncated && <p role="status">The scan reached its limit. Some results are missing.</p>}
          {data.score && (
            <p>
              <strong>Data platform score: {data.score.value}/100</strong>{" "}
              <span className="text-fg-muted">({data.score.issues.length} pipeline findings) {data.score.method}</span>
            </p>
          )}
          <ul className="flex flex-wrap gap-2" aria-label="Technologies found">
            {grouped(data.inventory, (item) => item.tech).map(([tech, rows]) => (
              <li key={tech}><Badge tone="slate">{tech} · {rows.length}</Badge></li>
            ))}
          </ul>
          <details>
            <summary className="cursor-pointer py-2 font-semibold">Inventory ({data.inventory.length})</summary>
            <ul className="divide-y divide-slate-400/30">
              {data.inventory.map((item, i) => <li key={i} className="py-2">
                <strong>{item.tech}</strong> · {item.name}
                {item.detail && <div>{item.detail}</div>}
                {evidence(item)}
              </li>)}
            </ul>
          </details>
          {!!data.cost_drivers?.length && (
            <details>
              <summary className="cursor-pointer py-2 font-semibold">Cost drivers ({data.cost_drivers.length})</summary>
              <p className="text-fg-muted">What each service bills by and the setting here that multiplies it. No prices: they depend on region, contract and usage.</p>
              <ul className="divide-y divide-slate-400/30">
                {data.cost_drivers.map((d, i) => <li key={i} className="py-2">
                  <strong>{d.service}</strong>: {d.driver}. {d.detail}
                  {evidence(d)}
                </li>)}
              </ul>
            </details>
          )}
          {data.governance && (
            <section aria-label="Data quality and governance" className="space-y-1">
              <h3 className="font-semibold">Data quality and governance</h3>
              <p className="text-fg-muted">{data.governance.basis}</p>
              <ul className="list-disc pl-5">
                {data.governance.dbt_models > 0 && (
                  <li>dbt models with tests: {data.governance.dbt_tested} of {data.governance.dbt_models} ({data.governance.test_coverage}%)</li>
                )}
                <li>Data quality frameworks: {data.governance.frameworks.join(", ") || "none found"}</li>
                {data.governance.pii_columns > 0 && (
                  <li>Columns named like personal data: {data.governance.pii_columns}, without tags: {data.governance.pii_unprotected}
                    {" "}(masking policies: {data.governance.masking_policies ? "yes" : "none found"})</li>
                )}
                <li>Data contracts: {data.governance.contracts ? "yes" : "none found"}; ownership metadata: {data.governance.ownership ? "yes" : "none found"}</li>
              </ul>
            </section>
          )}
          {data.lake && (
            <section aria-label="Lakehouse readiness" className="space-y-1">
              <h3 className="font-semibold">Lakehouse readiness: {data.lake.met} of {data.lake.total} ({data.lake.score}%)</h3>
              <p className="text-fg-muted">{data.lake.basis}</p>
              <ul className="space-y-1">
                {data.lake.items.map((item) => (
                  <li key={item.key}>
                    <Badge tone={item.met ? "green" : "amber"}>{item.met ? "Met" : "Missing"}</Badge> {item.label}
                    {item.evidence ? evidence(item.evidence) : <p className="text-fg-muted">{item.advice}</p>}
                  </li>
                ))}
              </ul>
              {data.lake.row_formats && <p className="text-fg-muted">CSV or JSON data is also read or written here: {evidence(data.lake.row_formats)}</p>}
            </section>
          )}
          {reviewId && data.lineage.length > 0 && <LineageDiagram reviewId={reviewId} />}
          {data.columns && <ColumnLineage columns={data.columns} reviewId={reviewId} evidence={evidence} />}
          <details open>
            <summary className="cursor-pointer py-2 font-semibold">Lineage ({data.lineage.length})</summary>
            {!data.lineage.length && <p>No named inputs or outputs found.</p>}
            <ul className="divide-y divide-slate-400/30">
              {data.lineage.map((edge, i) => <li key={i} className="py-2">
                <strong>{edge.job}</strong> {edge.action} {edge.kind} <strong>{edge.name}</strong>
                {evidence(edge)}
              </li>)}
            </ul>
          </details>
          {issues && <details open>
            <summary className="cursor-pointer py-2 font-semibold">Pipeline findings ({issues.length})</summary>
            {grouped(issues, (f) => technology(f.rule_id)).map(([tech, items]) => (
              <section key={tech} className="mt-2">
                <h3 className="mb-1 font-semibold">{tech} ({items.length})</h3>
                <ul className="space-y-3">
                  {items.map(f => <li key={f.id}>
                    <Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge> <strong>{f.title}</strong>
                    <p>{f.description}</p>
                    <p>{f.recommendation}</p>
                    {f.evidence.filter(e => e.path && e.line).map((e, i) => <div key={i}>{evidence(e)}</div>)}
                  </li>)}
                </ul>
              </section>
            ))}
          </details>}
        </div>
      )}
    </Card>
  );
}
