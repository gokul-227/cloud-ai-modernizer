"use client";

import { Activity, FileSearch, Gauge, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ReviewRow } from "@/components/review/ReviewRow";
import { Button, Card, ErrorNotice, Input, Loading, PageHeader } from "@/components/ui";
import { PagesFooter } from "@/components/ListFooter";
import { AREAS, AREA_LABEL, type Review, type ReviewSummary } from "@/lib/api";
import { isActive, useDebounced, usePages, useReviewSummary } from "@/lib/lists";
import { StatTiles } from "@/components/StatTiles";
import { useAccess } from "@/lib/access";
import { SEVERITY_ORDER } from "@/lib/reviewDetails";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

const FILTERS: [string, string, keyof ReviewSummary][] = [
  ["", "All", "total"], ["active", "In progress", "in_progress"], ["completed", "Completed", "completed"], ["failed", "Failed", "failed"],
];

export default function Reviews() {
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim());
  const query = new URLSearchParams({ limit: "50", ...(filter && { status: filter }), ...(term && { q: term }) });
  const reviews = usePages<Review>(["reviews", "list", query.toString()], `/api/v1/reviews?${query}`, { poll: isActive });
  const summary = useReviewSummary();
  const figure = (value: (s: ReviewSummary) => string | number) => (summary.data ? value(summary.data) : summary.error ? "–" : "…");
  const canReview = useAccess().canAnywhere("repository:analyze");
  const totals = SEVERITY_ORDER.map((severity) => ({ severity, count: summary.data?.findings?.[severity] ?? 0 }));
  const peak = Math.max(1, ...totals.map((t) => t.count));

  return (
    <>
      <PageHeader title="Product reviews" description="Each review checks one project and gives it a score, a list of findings and a plan."
        actions={canReview && <Link href="/app/get-started/" className="action bg-brand-600 text-white hover:bg-brand-700">Start a review</Link>} />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-violet-700 via-fuchsia-700 to-rose-600 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Review overview">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-violet-100">Software intelligence</p><h2 className="mt-1 text-xl font-bold">See what to fix first</h2><p className="mt-1 max-w-2xl text-sm text-violet-50">Scores, risks and architecture notes for every project, backed by the files and lines they came from.</p></div>
        <CloudIllustration tone="orange" scene="reviews" />
      </section>
      <StatTiles items={[
        { icon: FileSearch, tone: "purple", label: "Reviews", value: figure((s) => s.total) },
        { icon: Gauge, tone: "green", label: "Average latest score", value: figure((s) => (s.average_score == null ? "–" : Math.round(s.average_score))) },
        { icon: TriangleAlert, tone: "red", label: "High risks in latest reviews", value: figure((s) => s.findings.critical + s.findings.high) },
        { icon: Activity, tone: "blue", label: "In progress", value: figure((s) => s.in_progress) },
      ]} />
      <div className="page-grid">
        <div><section className="panel p-4" aria-label="Review list">
          <div className="mb-3 space-y-2">
            <Input type="search" aria-label="Search by project name" placeholder="Search by project name" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="flex flex-wrap gap-1">
              {FILTERS.map(([key, label, total]) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className="action bg-slate-100 aria-pressed:soft dark:bg-slate-800">
                  {label}{summary.data && <span className="text-xs font-normal">{String(summary.data[total])}</span>}
                </button>
              ))}
            </div>
          </div>
          {reviews.isLoading ? <Loading label="Loading reviews" /> : reviews.error && !reviews.items ? <ErrorNotice error={reviews.error} onRetry={() => reviews.refetch()} /> : !reviews.items?.length && !filter && !term ? (
            <IllustratedEmpty title="No reviews yet" tone="orange" scene="reviews"><p>{canReview ? "Tell us about your product or add its code. You get a score, findings with evidence, and cloud options." : "Reports will appear here after a teammate runs a review."}</p>{canReview && <Link className="action soft mt-3" href="/app/get-started/">Start your first review</Link>}</IllustratedEmpty>
          ) : !reviews.items?.length ? (
            <div className="py-8 text-center">
              <p className="mb-3 font-semibold">No reviews match</p>
              <Button variant="secondary" onClick={() => { setFilter(""); setSearch(""); }}>Clear filters</Button>
            </div>
          ) : (
            <>
              <ul className="-mx-2">{reviews.items.map((r) => <ReviewRow key={r.id} review={r} name={r.project_name ?? "Project"} />)}</ul>
              <PagesFooter list={reviews} />
            </>
          )}
        </section></div>
        <div>
          <Card title="Findings to act on">
            {summary.isLoading ? <Loading /> : summary.error && !summary.data ? <ErrorNotice error={summary.error} onRetry={() => summary.refetch()} /> : !summary.data?.projects_reviewed ? <div className="rounded-lg bg-orange-50 p-3 dark:bg-slate-800"><p className="font-medium">No completed reviews yet</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Finding totals appear after a review finishes.</p>{canReview && <Link className="mt-2 inline-flex font-semibold text-link hover:underline" href="/app/get-started/">Start a review</Link>}</div> : (
              <>
                <p className="mb-3 text-xs text-slate-500">From the latest completed review of each project.</p>
                <ul className="space-y-2">
                  {totals.map(({ severity, count }) => (
                    <li key={severity} className="flex items-center gap-2">
                      <span className="w-16 shrink-0 capitalize">{severity}</span>
                      <span className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden>
                        <span className={{ critical: "bg-red-700", high: "bg-red-500", medium: "bg-amber-500", low: "bg-slate-400", info: "bg-brand-500" }[severity] + " block h-full rounded-full"} style={{ width: `${(count / peak) * 100}%` }} />
                      </span>
                      <span className="w-8 shrink-0 text-right font-semibold tabular-nums">{count}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          <Card title="What a review can check">
            <ul className="grid grid-cols-2 gap-x-3 gap-y-2">{AREAS.map((area) => <li key={area}>{AREA_LABEL[area]}</li>)}</ul>
            <p className="mt-3 text-xs text-slate-500">It depends on what you add. The report shows which areas were checked.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
