import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { Review } from "@/lib/api";
import { fmtDate } from "@/components/ui";
import "./report.css";

function delta(current?: number | null, previous?: number | null) {
  if (current == null || previous == null) return "unavailable";
  const change = Math.round(current) - Math.round(previous);
  return change > 0 ? "+" + change : String(change);
}
const num = (v?: number | null) => v == null ? "–" : String(Math.round(v));

/** One figure before and after, with the direction that is good for it. */
function Change({ label, before, after, higherIsBetter }: { label: string; before?: number | null; after?: number | null; higherIsBetter: boolean }) {
  const d = before == null || after == null ? null : Math.round(after) - Math.round(before);
  const good = d == null || d === 0 ? "same" : (d > 0) === higherIsBetter ? "better" : "worse";
  const Icon = d == null || d === 0 ? ArrowRight : d > 0 ? ArrowUpRight : ArrowDownRight;
  return <li className="cmp-tile" data-change={good}>
    <span className="cmp-label">{label}</span>
    <span className="cmp-values"><span>{num(before)}</span><ArrowRight size={20} aria-hidden /><b>{num(after)}</b></span>
    <span className="cmp-delta"><Icon size={18} aria-hidden />{d == null ? "Not comparable" : d === 0 ? "No change" : `${d > 0 ? "+" : ""}${d} · ${good}`}</span>
  </li>;
}

/** Compares a completed review with the completed one before it (the latest two by default). */
export function History({ rows, current }: { rows: Review[]; current?: string }) {
  const done = rows.filter(r => r.status === "completed");
  const at = current ? done.findIndex(r => r.id === current) : 0;
  if (at < 0) return null;
  const recent = done.slice(at, at + 5);
  const [last, before] = recent;
  if (!before) return null;
  return <section className="cmp" aria-labelledby="cmp-title">
    <h3 id="cmp-title">Since the review on {fmtDate(before.created_at)}</h3>
    <p className="sr-only">{`Score ${delta(last.overall_score, before.overall_score)} · Open findings ${delta(last.open_findings, before.open_findings)}`}</p>
    <ul className="cmp-tiles">
      <Change label="Areas score" before={before.overall_score} after={last.overall_score} higherIsBetter />
      <Change label="Open findings" before={before.open_findings} after={last.open_findings} higherIsBetter={false} />
    </ul>
    {recent.length > 2 && <p className="cmp-trail">Areas score over the last {recent.length} reviews: {recent.map(r => num(r.overall_score)).reverse().join(" → ")}</p>}
    <p className="cmp-note">Open counts reflect each finding&apos;s current status.</p>
  </section>;
}
