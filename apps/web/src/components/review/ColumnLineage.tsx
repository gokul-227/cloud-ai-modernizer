"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { columnChoices, type ColumnImpact, type ColumnLineage as Columns } from "@/lib/pipelines";

type Props = { columns: Columns; reviewId?: string; evidence: (row: { source: string; path: string; line: number }) => React.ReactNode };

/** Column lineage with impact analysis: pick a column to see what feeds it and what depends on it. */
export function ColumnLineage({ columns, reviewId, evidence }: Props) {
  const [picked, setPicked] = useState("");
  const choices = columnChoices(columns.edges);
  const impact = useQuery({
    queryKey: ["column-impact", reviewId, picked],
    queryFn: () => api<ColumnImpact>(`/api/v1/reviews/${reviewId}/lineage?impact=${encodeURIComponent(picked)}`),
    enabled: !!reviewId && !!picked,
    retry: false,
  });
  const unresolved = columns.edges.filter((e) => !e.resolved).length;
  return (
    <section aria-label="Column lineage" className="space-y-2">
      <h3 className="font-semibold">Column lineage</h3>
      <p className="text-fg-muted">
        From {columns.parsed} SQL file{columns.parsed === 1 ? "" : "s"} parsed without running anything.
        {columns.failed > 0 && ` ${columns.failed} could not be parsed (templating or SQL this parser does not read).`}
        {columns.skipped > 0 && ` ${columns.skipped} skipped at the size or time limit.`}
        {unresolved > 0 && ` ${unresolved} column${unresolved === 1 ? "" : "s"} could not be traced to a table (for example an unqualified column in a join).`}
      </p>
      {columns.truncated && <p role="status">Column lineage reached its limit. Some columns are missing.</p>}
      {!columns.edges.length ? (
        <p>No column lineage found.</p>
      ) : (
        <>
          {reviewId && (
            <label className="flex flex-wrap items-center gap-2">
              <span>What depends on</span>
              <Select aria-label="Column" value={picked} onChange={(e) => setPicked(e.target.value)} className="max-w-md">
                <option value="">Choose a column</option>
                {choices.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </label>
          )}
          {picked && impact.isError && <p role="alert">Could not load the impact of {picked}.</p>}
          {picked && impact.data && (
            <div className="grid gap-3 md:grid-cols-2" aria-live="polite">
              <div>
                <h4 className="font-medium">Feeds {picked} ({impact.data.upstream.length})</h4>
                {impact.data.upstream.length ? (
                  <ul className="list-disc pl-5">{impact.data.upstream.map((c) => <li key={c.table + "." + c.column}><code>{c.table}.{c.column}</code></li>)}</ul>
                ) : <p className="text-fg-muted">Nothing upstream found.</p>}
              </div>
              <div>
                <h4 className="font-medium">Would break if it changes or is dropped ({impact.data.downstream.length})</h4>
                {impact.data.downstream.length ? (
                  <ul className="list-disc pl-5">{impact.data.downstream.map((c) => <li key={c.table + "." + c.column}><code>{c.table}.{c.column}</code></li>)}</ul>
                ) : <p className="text-fg-muted">Nothing downstream found.</p>}
              </div>
              {impact.data.truncated && <p role="status" className="md:col-span-2">The search stopped at its limit; there may be more.</p>}
            </div>
          )}
          <details>
            <summary className="cursor-pointer py-2 font-semibold">Column links ({columns.edges.length})</summary>
            <ul className="divide-y divide-slate-400/30">
              {columns.edges.map((e, i) => (
                <li key={i} className="py-2">
                  <code>{e.table}.{e.column}</code> ← {e.resolved ? <code>{e.from_table}.{e.from_column}</code> : <Badge tone="slate">not traced</Badge>}
                  {evidence(e)}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
