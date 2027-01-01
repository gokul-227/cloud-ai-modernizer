import type { Review } from "@/lib/api";

function delta(current?: number | null, previous?: number | null) {
  if (current == null || previous == null) return "unavailable";
  const change = Math.round(current) - Math.round(previous);
  return change > 0 ? "+" + change : String(change);
}

export function History({ rows }: { rows: Review[] }) {
  const recent = rows.filter(r => r.status === "completed").slice(0, 5);
  const [last, before] = recent;
  if (!before) return null;
  return <section className="mb-4 space-y-1 text-sm">
    <h3 className="font-semibold">What changed since the last review</h3>
    <p>{`Score ${delta(last.overall_score, before.overall_score)} · Open findings ${delta(last.open_findings, before.open_findings)}`}</p>
    <p className="text-xs text-fg-muted">Completed reviews, oldest to newest. Open counts reflect current status.</p>
    <p>Overall score: {recent.map(r => r.overall_score == null ? "–" : Math.round(r.overall_score)).reverse().join(" → ")}</p>
    <p>Open findings: {recent.map(r => r.open_findings ?? "–").reverse().join(" → ")}</p>
  </section>;
}
