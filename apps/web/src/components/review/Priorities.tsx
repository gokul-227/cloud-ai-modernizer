import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Flame, Timer, Undo2 } from "lucide-react";
import { useState } from "react";
import { api, type Finding } from "@/lib/api";
import { Button, ErrorNotice } from "@/components/ui";
import { AREA_ICON, AREA_TONE, RISK_LABEL, countWord, jobLabel } from "./areaArt";

function weight(f: Finding) {
  const severity = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };
  return severity[f.severity] * f.confidence / { S: 1, M: 2, L: 3 }[f.effort ?? "M"];
}

export function priorities(rows: Finding[]) {
  return rows.filter(f => f.status === "open").sort((a,b) => weight(b) - weight(a)).slice(0,3);
}

type Status = Finding["status"];
const DONE_TEXT: Partial<Record<Status, string>> = { fixed: "Marked as done.", accepted: "Accepted.", dismissed: "Ignored as irrelevant." };

function useDecide(reviewId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: Status; title: string }) => api<Finding>(`/api/v1/findings/${id}`, {
      method: "PATCH", body: { status, reason: status === "dismissed" ? "Not relevant to this project" : null },
    }),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: ["findings", reviewId] }),
      client.invalidateQueries({ queryKey: ["reviews"] }),
    ]),
  });
}

/** The three open findings worth doing first, as equal cards. A decision says what happened and can be undone. */
export function Priorities({ rows, canTriage }: { rows: Finding[]; canTriage: boolean }) {
  const top = priorities(rows);
  const reviewId = rows[0]?.review_id ?? "";
  const decide = useDecide(reviewId);
  const undo = useDecide(reviewId);
  const [last, setLast] = useState<{ id: string; status: Status; title: string; left: number }>();
  const act = (f: Finding, status: Status) => decide.mutate({ id: f.id, status, title: f.title }, {
    onSuccess: () => { setLast({ id: f.id, status, title: f.title, left: rows.filter(r => r.status === "open" && r.id !== f.id).length }); undo.reset(); },
  });
  const result = last && <div role="status" className="rv-result">
    <p><b>{DONE_TEXT[last.status]}</b> {last.left ? `${countWord(last.left)} open ${last.left === 1 ? "finding" : "findings"} left.` : "Nothing open is left."}</p>
    {undo.isSuccess ? <span>Back in the list.</span>
      : <Button variant="secondary" disabled={undo.isPending} onClick={() => undo.mutate({ id: last.id, status: "open", title: last.title })}><Undo2 size={18} aria-hidden />Undo</Button>}
    <ErrorNotice error={undo.error} />
  </div>;
  if (!top.length) return <section className="rv-first" aria-label="Open findings">{result}<p className="rv-clear">Nothing open. Every finding has a decision.</p></section>;
  const title = top.length === 1 ? "Do this first" : `Do these ${countWord(top.length, true)} things first`;
  return <section className="rv-first" aria-labelledby="rv-first-title">
    <h2 id="rv-first-title">{title}</h2>
    {result}
    <ErrorNotice error={decide.error} />
    <ol className="rv-fixes" data-count={top.length}>
      {top.map((f, index) => {
        const file = f.evidence.find(e => e?.path);
        const Icon = AREA_ICON[f.area] ?? Flame;
        return <li key={f.id} data-tone={AREA_TONE[f.area] ?? "orange"} style={{ animationDelay: `${index * 60}ms` }}>
          <span className="rv-fix-icon" aria-hidden><Icon /></span>
          <p className="rv-chips">
            <span data-severity={f.severity}><Flame size={16} aria-hidden />{RISK_LABEL[f.severity] ?? f.severity}</span>
            <span><Timer size={16} aria-hidden />{jobLabel(f.effort)}</span>
          </p>
          <h3>{f.title}</h3>
          {file && <code>{file.path}{file.line ? `:${file.line}` : ""}</code>}
          <details open={index === 0 || undefined}>
            <summary>How to fix</summary>
            <p>{f.description}</p>
            <p className="rv-fix-do">{f.recommendation}</p>
          </details>
          {canTriage && <div className="rv-fix-actions print:hidden">
            <Button disabled={decide.isPending} onClick={() => act(f, "fixed")}>Done</Button>
            <Button disabled={decide.isPending} variant="secondary" onClick={() => act(f, "accepted")}>Accept</Button>
            <Button disabled={decide.isPending} variant="ghost" onClick={() => act(f, "dismissed")}>Ignore as irrelevant</Button>
          </div>}
        </li>;
      })}
    </ol>
  </section>;
}
