import clsx from "clsx";
import { Badge } from "@/components/ui";
import { AREA_LABEL, type Area, type FindingCounts, type Review } from "@/lib/api";
import { SEV_TONE, countsSummary } from "@/lib/reviewDetails";

export function scoreColor(v: number) {
  return v >= 80 ? "text-[#1e6b33] dark:text-[#8fd6a2]" : v >= 50 ? "text-[#7a5300] dark:text-[#f5cf6b]" : "text-[#b0122e] dark:text-[#ff9aab]";
}

/** Score out of 100 as a ring with the number inside. */
export function ScoreRing({ score, size = 48, warn = false }: { score: number | null | undefined; size?: number; warn?: boolean }) {
  const value = score == null ? null : Math.round(score);
  // With an open critical finding the ring is never green, whatever the average says.
  const tone = value == null ? null : warn ? Math.min(value, 79) : value;
  return (
    <span role="img" aria-label={value == null ? "No score" : `Score ${value} out of 100`}
      className={clsx("relative inline-grid shrink-0 place-items-center", tone == null ? "text-fg-muted" : scoreColor(tone))}
      style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="16" fill="none" strokeWidth="3" className="stroke-slate-100 dark:stroke-slate-700" />
        {value != null && <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" pathLength={100} strokeDasharray={`${value} 100`} />}
      </svg>
      <span className="relative font-bold tabular-nums" style={{ fontSize: size / 3 }}>{value ?? "–"}</span>
    </span>
  );
}

export function SeverityBadges({ counts, empty }: { counts: FindingCounts | undefined; empty?: string }) {
  const { severities } = countsSummary(counts);
  if (!severities.length) return empty ? <span className="text-xs text-fg-muted">{empty}</span> : null;
  return (
    <span className="flex flex-wrap gap-1">
      {severities.map(({ severity, count }) => <Badge key={severity} tone={SEV_TONE[severity]}>{count} {severity}</Badge>)}
    </span>
  );
}

/** One row per area: name, bar and score. Rows become links or buttons when `onPick` is given. */
export function AreaScores({ areas, scores, onPick }: { areas: readonly Area[]; scores: Review["scores"]; onPick?: (area: Area) => void }) {
  return (
    <ul className="grid gap-x-6 sm:grid-cols-2">
      {areas.map((area) => {
        const v = scores[area];
        const row = (
          <>
            <span className="w-36 shrink-0 text-left">{AREA_LABEL[area]}</span>
            <span className={clsx("h-2 flex-1 overflow-hidden rounded-full bg-pressed", v != null && scoreColor(v))} aria-hidden>
              {v != null && <span className="block h-full rounded-full bg-current" style={{ width: `${v}%` }} />}
            </span>
            <span className={clsx("w-20 shrink-0 text-right", v != null ? ["font-bold tabular-nums", scoreColor(v)] : "text-xs text-fg-muted")}>
              {v != null ? Math.round(v) : "Not checked"}
            </span>
          </>
        );
        const cls = "flex min-h-11 w-full items-center gap-2 rounded-md px-2 sm:min-h-10";
        return (
          <li key={area}>
            {onPick && v != null
              ? <button type="button" className={clsx(cls, "hover:bg-hover")} title={`Show ${AREA_LABEL[area]} findings`} onClick={() => onPick(area)}>{row}</button>
              : <div className={cls}>{row}</div>}
          </li>
        );
      })}
    </ul>
  );
}
