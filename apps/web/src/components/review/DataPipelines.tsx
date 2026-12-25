import { Badge, Card } from "@/components/ui";
import type { Evidence, Finding } from "@/lib/api";
import { fileLink, type Pipelines } from "@/lib/pipelines";
import { SEV_TONE } from "@/lib/reviewDetails";

type Props = { project: string; data: Pipelines; findings?: Finding[] };

// Rule id -> technology heading for the findings list.
const FAMILIES: [RegExp, string][] = [
  [/^data\.glue\./, "AWS Glue"], [/^data\.redshift\./, "Amazon Redshift"],
  [/^data\.(?:spark\.|driver$)/, "Spark"], [/^data\.(?:airflow\.|retry$|catchup$)/, "Airflow"],
  [/^data\.(?:commit|idempotence)$/, "Kafka"], [/^data\.(?:star|cross|filter|where|tests)$/, "SQL and dbt"],
];
export const technology = (ruleId: string) => FAMILIES.find(([re]) => re.test(ruleId))?.[1] ?? "Other";

function grouped<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return [...out.entries()];
}

export function DataPipelines({ project, data, findings }: Props) {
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
