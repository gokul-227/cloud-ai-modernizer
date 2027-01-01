import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type Finding } from "@/lib/api";
import { Button, Card, ErrorNotice } from "@/components/ui";

function weight(f: Finding) {
  const severity = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };
  return severity[f.severity] * f.confidence / { S: 1, M: 2, L: 3 }[f.effort ?? "M"];
}

export function priorities(rows: Finding[]) {
  return rows.filter(f => f.status === "open").sort((a,b) => weight(b) - weight(a)).slice(0,3);
}

function Actions({ finding }: { finding: Finding }) {
  const client = useQueryClient();
  const update = useMutation({
    mutationFn: (status: Finding["status"]) => api<Finding>(`/api/v1/findings/${finding.id}`, {
      method: "PATCH", body: { status, reason: status === "dismissed" ? "Not relevant to this project" : null },
    }),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: ["findings", finding.review_id] }),
      client.invalidateQueries({ queryKey: ["reviews"] }),
    ]),
  });
  return <div className="mt-2 flex flex-wrap items-center gap-2 print:hidden">
    <Button disabled={update.isPending} onClick={() => update.mutate("fixed")}>Done</Button>
    <Button disabled={update.isPending} variant="secondary" onClick={() => update.mutate("accepted")}>Accept</Button>
    <Button disabled={update.isPending} variant="ghost" onClick={() => update.mutate("dismissed")}>Ignore as irrelevant</Button>
    <ErrorNotice error={update.error} />
  </div>;
}

export function Priorities({ rows, canTriage }: { rows: Finding[]; canTriage: boolean }) {
  const top = priorities(rows);
  if (!top.length) return <p className="mb-4">No open findings.</p>;
  return <Card title={top.length === 1 ? "Do this first" : `Do these ${["", "", "two", "three"][top.length] ?? top.length} things first`}>
    <ol className="divide-y divide-border text-sm">
      {top.map(f => {
        const file = f.evidence.find(e => e?.path);
        return <li key={f.id} className="break-inside-avoid py-3 [overflow-wrap:anywhere]">
          <strong>{f.title}</strong> · {f.severity}
          {file && <code className="block">{file.path}{file.line ? `:${file.line}` : ""}</code>}
          <p>{f.description}</p>
          <p className="font-medium">{f.recommendation}</p>
          {canTriage && <Actions finding={f} />}
        </li>;
      })}
    </ol>
  </Card>;
}
