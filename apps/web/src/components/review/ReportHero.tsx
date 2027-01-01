import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { ScoreRing } from "./Score";
import "./report.css";
import { countWord } from "./areaArt";
import type { Finding, Review } from "@/lib/api";

/** The result in a few plain words, led by what is still open. */
export function verdict(open: Finding[] | undefined, r: Review): string {
  const counts = open
    ? open.reduce<Record<string, number>>((c, f) => ({ ...c, [f.severity]: (c[f.severity] ?? 0) + 1 }), {})
    : (r.finding_counts ?? {}) as Record<string, number>;
  const total = open ? open.length : ["critical", "high", "medium", "low", "info"].reduce((n, k) => n + (counts[k] ?? 0), 0);
  const many = (n: number, one: string, more: string) => `${countWord(n)} ${n === 1 ? one : more}`;
  if (counts.critical) return `${many(counts.critical, "critical issue", "critical issues")} to fix first`;
  if (counts.high) return `${many(counts.high, "high-risk issue", "high-risk issues")} to fix first`;
  if (!total) return "All clear. Nothing open";
  if (total <= 3) return `Good start: ${countWord(total, true)} small ${total === 1 ? "fix" : "fixes"} left`;
  return `${many(total, "thing", "things")} to tidy up`;
}

type Props = {
  title: string;
  crumbs: [string, string][];
  meta: string;
  status: ReactNode;
  headline?: string;
  score?: number | null;
  warn?: boolean;
  checked?: string;
  actions?: ReactNode;
  compact?: boolean;
  children?: ReactNode;
};

/** Report head: where you are, the verdict in words, and the areas score as a large ring. */
export function ReportHero({ title, crumbs, meta, status, headline, score, warn, checked, actions, compact, children }: Props) {
  return <section className="rv-hero" data-compact={compact || undefined} data-warn={warn || undefined} aria-label="Review result">
    <div className="rv-hero-text">
      <nav aria-label="Breadcrumb">
        <ol>
          {crumbs.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link><ChevronRight size={14} aria-hidden /></li>)}
          <li aria-current="page">{title}</li>
        </ol>
      </nav>
      <h1>{title}</h1>
      {headline && !compact && <p className="rv-verdict">{headline}</p>}
      <p className="rv-meta">{status}<span>{meta}</span></p>
      {actions && <div className="rv-hero-actions">{actions}</div>}
    </div>
    {score !== undefined && <figure className="rv-ring">
      <ScoreRing score={score} size={compact ? 76 : 168} warn={warn} />
      {!compact && <figcaption><b>Areas score</b><span>{warn ? "Average of the checked areas. It does not outweigh a critical issue." : `Average of ${checked ?? "the checked"} areas`}</span></figcaption>}
    </figure>}
    {children}
  </section>;
}
