"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ReviewRow } from "@/components/review/ReviewRow";
import { Button, Card, ErrorNotice, Input, Loading, PageHeader } from "@/components/ui";
import { AREAS, AREA_LABEL, api, type Page, type Project, type Review } from "@/lib/api";
import { SEVERITY_ORDER, latestByProject } from "@/lib/reviewDetails";

const FILTERS = [
  ["all", "All"], ["active", "In progress"], ["completed", "Completed"], ["failed", "Failed"],
] as const;
const active = (r: Review) => r.status === "queued" || r.status === "running";

export default function Reviews() {
  const reviews = useQuery({
    queryKey: ["reviews", "all"],
    queryFn: () => api<Page<Review>>("/api/v1/reviews"),
    refetchInterval: (q) => (q.state.data?.items.some(active) ? 5000 : false),
  });
  const projects = useQuery({ queryKey: ["projects", "all"], queryFn: () => api<Page<Project>>("/api/v1/projects?limit=200") });
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [term, setTerm] = useState("");
  const name = (id: string) => projects.data?.items.find((p) => p.id === id)?.name ?? "Project";
  const items = reviews.data?.items ?? [];
  const inFilter = (r: Review, key: string) => key === "all" || (key === "active" ? active(r) : r.status === key);
  const shown = items.filter((r) => inFilter(r, filter) && name(r.project_id).toLowerCase().includes(term.trim().toLowerCase()));
  const latest = latestByProject(items).filter((r) => r.status === "completed");
  const totals = SEVERITY_ORDER.map((severity) => ({ severity, count: latest.reduce((sum, r) => sum + (r.finding_counts?.[severity] ?? 0), 0) }));
  const peak = Math.max(1, ...totals.map((t) => t.count));

  return (
    <>
      <PageHeader title="Product reviews" description="Each review checks one project and gives it a score, a list of findings and a plan."
        actions={<Link href="/app/get-started/" className="action bg-brand-600 text-white hover:bg-brand-700">Start a review</Link>} />
      <div className="page-grid">
        <div><section className="panel p-4" aria-label="Review list">
          <div className="mb-3 space-y-2">
            <Input type="search" aria-label="Search by project name" placeholder="Search by project name" value={term} onChange={(e) => setTerm(e.target.value)} />
            <div className="flex flex-wrap gap-1">
              {FILTERS.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className="action bg-slate-100 aria-pressed:soft dark:bg-slate-800">
                  {label}{reviews.data && <span className="text-xs font-normal">{items.filter((r) => inFilter(r, key)).length}</span>}
                </button>
              ))}
            </div>
          </div>
          {reviews.isLoading ? <Loading label="Loading reviews" /> : reviews.error ? null : !items.length ? (
            <div className="py-8 text-center">
              <p className="text-[17px] font-semibold">No reviews yet</p>
              <p className="mx-auto mb-4 mt-1 max-w-md text-slate-500">Tell us about your product or add its code. You get a score, findings with evidence, and cloud options.</p>
              <Link className="action soft" href="/app/get-started/">Start your first review</Link>
            </div>
          ) : !shown.length ? (
            <div className="py-8 text-center">
              <p className="mb-3 font-semibold">No reviews match</p>
              <Button variant="secondary" onClick={() => { setFilter("all"); setTerm(""); }}>Clear filters</Button>
            </div>
          ) : (
            <ul className="-mx-2">{shown.map((r) => <ReviewRow key={r.id} review={r} name={name(r.project_id)} />)}</ul>
          )}
          {reviews.data?.next_cursor && <p className="mt-3 text-xs text-slate-500">Showing the newest {items.length} reviews. Open a project to see its older ones.</p>}
          <ErrorNotice error={reviews.error ?? projects.error} />
          {(reviews.error || projects.error) && <button type="button" className="action mt-3 bg-slate-100 dark:bg-slate-800" onClick={() => { reviews.refetch(); projects.refetch(); }}>Try again</button>}
        </section></div>
        <div>
          <Card title="Findings to act on">
            {reviews.isLoading ? <Loading /> : !latest.length ? <p className="text-slate-500">Counts appear here after your first completed review.</p> : (
              <>
                <p className="mb-3 text-xs text-slate-500">From the latest review of each project.</p>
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
