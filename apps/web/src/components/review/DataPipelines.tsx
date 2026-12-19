import { Badge, Card } from "@/components/ui";
import type { Evidence, Finding } from "@/lib/api";
import { fileLink, type Pipelines } from "@/lib/pipelines";
import { SEV_TONE } from "@/lib/reviewDetails";

type Props = { project: string; data: Pipelines; findings?: Finding[] };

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
            <ul className="space-y-3">
              {issues.map(f => <li key={f.id}>
                <Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge> <strong>{f.title}</strong>
                <p>{f.description}</p>
                <p>{f.recommendation}</p>
                {f.evidence.filter(e => e.path && e.line).map((e, i) => <div key={i}>{evidence(e)}</div>)}
              </li>)}
            </ul>
          </details>}
        </div>
      )}
    </Card>
  );
}
