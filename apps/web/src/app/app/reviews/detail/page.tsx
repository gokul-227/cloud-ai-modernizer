"use client";

import { InviteTeam } from "@/components/InviteTeam";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { StatTiles } from "@/components/StatTiles";
import { cloudLabel, stageLabel } from "@/components/review/ReviewRow";
import { useAccess } from "@/lib/access";
import { ListFooter } from "@/components/ListFooter";
import { useSteps } from "@/lib/lists";
import { Architecture } from "@/components/review/Architecture";
import { CloudOptions } from "@/components/review/CloudOptions";
import { DataPipelines } from "@/components/review/DataPipelines";
import { CostEfficiency } from "@/components/review/CostEfficiency";
import { CoveragePanel } from "@/components/review/CoveragePanel";
import { statusTone } from "@/components/review/ProductReview";
import { ReportExport } from "@/components/review/ReportExport";
import { TicketControl } from "@/components/review/TicketControl";
import { Gauge, ListChecks, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";
import { Badge, Button, Card, ErrorNotice, Input, Loading, Facts, PageHeader, Select, fmtDate, sentence } from "@/components/ui";
import {
  AREAS,
  AREA_LABEL,
  api,
  cloudOptionsPending, narrativePending,
  isTracker,
  type Area,
  type Finding,
  type FindingTicket,
  type Integration,
  type Project,
  type Review,
} from "@/lib/api";
import { architectureView } from "@/lib/architecture";
import { cloudView } from "@/lib/cloudOptions";
import { costView } from "@/lib/costView";
import { pullRequestOf, visibleAreas } from "@/lib/github";
import { highRisk, anyRetryPending, findingMeta, groupFindings, SEV_TONE, countsSummary } from "@/lib/reviewDetails";


function scoreColor(v: number) {
  return v >= 80 ? "text-emerald-700 dark:text-emerald-300" : v >= 50 ? "text-amber-800 dark:text-amber-300" : "text-red-700 dark:text-red-300";
}

// Both themes need the side colour to win over the neutral border.
const SEV_EDGE: Record<Finding["severity"], string> = {
  critical: "!border-l-red-700", high: "!border-l-red-500", medium: "!border-l-amber-500", low: "!border-l-slate-400", info: "!border-l-brand-500",
};

function FindingCard({
  f,
  trackers,
  tickets,
  subFindings = [],
  allTickets = [],
  canTriage,
}: {
  f: Finding;
  trackers: Integration[];
  tickets: FindingTicket[];
  subFindings?: Finding[];
  allTickets?: FindingTicket[];
  canTriage: boolean;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const meta = findingMeta(f);
  const grouped = meta.manifests.length > 0 || meta.advisories.length > 0;
  const update = useMutation({
    mutationFn: (status: Finding["status"]) =>
      api<Finding>(`/api/v1/findings/${f.id}`, { method: "PATCH", body: { status, reason: reason || null } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["findings", f.review_id] }),
  });
  return (
    <li className={clsx("rounded-lg border border-l-4 border-slate-200 p-3 dark:border-slate-800", SEV_EDGE[f.severity])}>
      <button className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left sm:flex-nowrap" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Badge tone={SEV_TONE[f.severity]}>{sentence(f.severity)}</Badge>
        <span className="flex-1 font-semibold max-sm:basis-full">{f.title}</span>
        <span className="text-xs text-slate-500">{AREA_LABEL[f.area]}</span>
        {meta.cwe.map((c) => <Badge key={c} tone="slate">{c}</Badge>)}
        {meta.evidenceCount > 1 && <span className="text-xs text-slate-500" title="Evidence merged from duplicate findings and locations">{meta.evidenceCount} evidence</span>}
        {f.origin === "ai" && <Badge tone="brand">AI · {Math.round(f.confidence * 100)}%</Badge>}
        {meta.needsVerification && <Badge tone="amber">Needs verification</Badge>}
        {meta.aiContext.length > 0 && <span className="text-xs text-slate-500" title="AI findings merged into this one as duplicates">+AI context</span>}
        {f.status !== "open" && <Badge tone={f.status === "dismissed" ? "slate" : "green"}>{sentence(f.status)}</Badge>}
        {tickets.length > 0 && <Badge tone="brand">{tickets.map((t) => t.external_key).join(", ")}</Badge>}
      </button>
      {open && (
        <div className="mt-3 space-y-3 text-sm">
          <p className="text-slate-700 dark:text-slate-300">{f.description}</p>
          {meta.needsVerification && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Not counted in the score: {meta.needsVerification.reason ?? "no cited line shows this issue."}
              {meta.needsVerification.claimedSeverity && ` The AI rated it ${meta.needsVerification.claimedSeverity}.`}
            </p>
          )}
          {meta.aiContext.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">AI review also noted ({meta.aiContext.length})</summary>
              <ul className="mt-1 space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-400">
                {meta.aiContext.map((c, i) => (
                  <li key={i}>
                    <span className="font-medium">{c.title}</span>
                    {!c.verified && <span className="text-amber-800 dark:text-amber-300"> (location not verified)</span>}: {c.text}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {subFindings.length > 0 && (
            <details aria-label="Packages">
              <summary className="cursor-pointer text-sm font-medium">{subFindings.length} vulnerable package{subFindings.length === 1 ? "" : "s"}</summary>
              <ul className="mt-2 space-y-2">
                {subFindings.map((c) => (
                  <FindingCard key={c.id} canTriage={canTriage} f={c} trackers={trackers} tickets={allTickets.filter((t) => t.finding_id === c.id)} />
                ))}
              </ul>
            </details>
          )}
          {(meta.cwe.length > 0 || meta.owasp.length > 0) && (
            <div className="flex flex-wrap items-center gap-1" aria-label="Classification">
              {meta.cwe.map((c) => (
                <a key={c} href={`https://cwe.mitre.org/data/definitions/${c.replace(/\D/g, "")}.html`} target="_blank" rel="noreferrer" className="hover:underline">
                  <Badge tone="slate">{c}</Badge>
                </a>
              ))}
              {meta.owasp.map((o) => <Badge key={o} tone="amber">OWASP {o}</Badge>)}
            </div>
          )}
          {meta.isFlow && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-900 dark:bg-emerald-950">
              <span className="font-semibold">How to fix: </span>
              {f.recommendation}
            </div>
          )}
          {grouped && (
            <div className="space-y-1">
              {meta.manifests.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium">Pinned in {meta.manifests.length} manifest{meta.manifests.length === 1 ? "" : "s"}</summary>
                  <ul className="mt-1 space-y-0.5 pl-4 font-mono text-xs">{meta.manifests.map((m) => <li key={m}>{m}</li>)}</ul>
                </details>
              )}
              {meta.advisories.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium">{meta.advisories.length} advisor{meta.advisories.length === 1 ? "y" : "ies"}</summary>
                  <ul className="mt-1 flex flex-wrap gap-2 pl-4 font-mono text-xs">
                    {meta.advisories.map((a) => (
                      <li key={a.id}>{a.url ? <a className="text-link hover:underline" href={a.url} target="_blank" rel="noreferrer">{a.id}</a> : a.id}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
          {!meta.isFlow && <p>
            <span className="font-semibold">Recommendation: </span>
            {f.recommendation}
            {f.effort && <span className="ml-2 text-xs text-slate-500">Effort {f.effort}</span>}
          </p>}
          {!grouped && f.evidence.some((e) => e.path || e.url || e.source) && (
            <ul className="space-y-1 rounded bg-slate-50 p-2 font-mono text-xs dark:bg-panel">
              {f.evidence.map((e, i) =>
                e.url ? (
                  <li key={i}>
                    <a className="text-link hover:underline" href={e.url} target="_blank" rel="noreferrer">{e.id}</a>
                  </li>
                ) : e.path || e.source ? (
                  <li key={i}>
                    {e.path ?? e.source}
                    {e.line ? `:${e.line}` : ""}
                    {e.snippet ? <span className="text-slate-500"> — {e.snippet}</span> : null}
                  </li>
                ) : null,
              )}
            </ul>
          )}
          {f.status_reason && <p className="text-xs text-slate-500">Reason: {f.status_reason}</p>}
          {canTriage && <div className="flex flex-wrap items-center gap-2">
            {f.status !== "accepted" && <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate("accepted")}>Accept</Button>}
            {f.status !== "fixed" && <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate("fixed")}>Mark fixed</Button>}
            {f.status !== "dismissed" && <>
              <Input aria-label="Reason for dismissing" placeholder="Reason for dismissing" value={reason} onChange={(e) => setReason(e.target.value)} className="sm:max-w-xs" />
              <Button variant="ghost" disabled={update.isPending || !reason.trim()} title={reason.trim() ? undefined : "Give a reason first"} onClick={() => update.mutate("dismissed")}>Dismiss</Button>
            </>}
            {f.status !== "open" && <Button variant="ghost" disabled={update.isPending} onClick={() => update.mutate("open")}>Reopen</Button>}
          </div>}
          {update.isSuccess && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">Finding status updated.</p>}
          <ErrorNotice error={update.error} />
          {((canTriage && trackers.length > 0) || tickets.length > 0) && <TicketControl f={f} trackers={canTriage ? trackers : []} tickets={tickets} />}
        </div>
      )}
    </li>
  );
}

function Report() {
  const qc = useQueryClient();
  const id = useSearchParams().get("id") ?? "";
  const review = useQuery({
    queryKey: ["review", id],
    queryFn: () => api<Review>(`/api/v1/reviews/${id}`),
    enabled: !!id,
    refetchInterval: (q) =>
      q.state.data && ["queued", "running"].includes(q.state.data.status) ? 2000 : anyRetryPending(q.state.data) ? 30000 : false,
  });
  const done = review.data?.status === "completed";
  const findings = useQuery({
    queryKey: ["findings", id],
    queryFn: () => api<Finding[]>(`/api/v1/reviews/${id}/findings`),
    enabled: done,
  });
  const integrations = useQuery({
    queryKey: ["integrations"],
    queryFn: () => api<Integration[]>("/api/v1/integrations"),
    enabled: done,
  });
  const tickets = useQuery({
    queryKey: ["tickets", id],
    queryFn: () => api<FindingTicket[]>(`/api/v1/reviews/${id}/tickets`),
    enabled: done,
  });
  const trackers = useMemo(
    () => (integrations.data ?? []).filter((i) => isTracker(i.provider) && i.status === "active"),
    [integrations.data],
  );
  const project = useQuery({
    queryKey: ["project", review.data?.project_id],
    queryFn: () => api<Project>(`/api/v1/projects/${review.data!.project_id}`),
    enabled: !!review.data,
  });
  const access = useAccess();
  const router = useRouter();
  const again = useMutation({
    mutationFn: () => api<Review>(`/api/v1/projects/${review.data!.project_id}/reviews`, {
      body: { product_stage: review.data!.product_stage, target_cloud: review.data!.target_cloud ?? "undecided" },
    }),
    onSuccess: (next) => {
      qc.invalidateQueries({ queryKey: ["reviews"] });
      router.push(`/app/reviews/detail/?id=${next.id}`);
    },
  });
  const [area, setArea] = useState<Area | "all">("all");
  const [status, setStatus] = useState("open");
  const shown = useMemo(
    () => (findings.data ?? []).filter((f) => (area === "all" || f.area === area) && (status === "all" || f.status === status)),
    [findings.data, area, status],
  );
  const groups = useSteps(useMemo(() => groupFindings(shown), [shown]), `${area} ${status}`);

  if (review.isLoading) return <Loading />;
  if (review.error || !review.data) return <ErrorNotice error={review.error ?? new Error("Review not found")} onRetry={() => review.refetch()} />;
  const r = review.data;
  const scope = [project.data?.workspace_id, r.project_id];
  const canRun = access.can("repository:analyze", ...scope);
  const canTriage = access.can("pr:review", ...scope);
  const running = r.status === "queued" || r.status === "running";
  const ai = r.profile.ai;
  const prof = r.profile as Record<string, unknown>;
  const pr = pullRequestOf(r.profile);
  const archView = architectureView(prof);
  const areas = visibleAreas(AREAS, r);

  return (
    <>
      <PageHeader
        crumbs={[["Product reviews", "/app/reviews/"]]}
        title={project.data ? `${project.data.name} review` : "Product review"}
        description={`${fmtDate(r.created_at)} · ${stageLabel(r.product_stage)} · ${cloudLabel(r.target_cloud)}`}
        actions={project.data && <Link className="action soft" href={`/app/projects/detail/?id=${r.project_id}`}>Open project</Link>}
      />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-violet-700 to-blue-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Review overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-violet-100">Evidence-based assessment</p><h2 className="mt-1 text-xl font-bold">{done ? "What we found, and what to do first" : running ? "Your review is running" : "This review did not finish"}</h2><p className="mt-1 text-sm text-violet-50">{done ? "Start with the highest risks. Every finding shows the file and line it came from." : running ? "You can leave this page. The report appears here when it is ready." : "Nothing in your project was changed. You can run it again."}</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{sentence(r.status)}</span>{r.finished_at && <span className="rounded-full bg-white/15 px-3 py-1 text-xs">{done ? "Finished" : "Stopped"} {fmtDate(r.finished_at)}</span>}</div></div><CloudIllustration tone="purple" scene="reviews"/></section>
      {done && <StatTiles items={[
        { icon: Gauge, tone: "green", label: "Overall score", value: r.overall_score == null ? "–" : `${Math.round(r.overall_score)} / 100` },
        { icon: TriangleAlert, tone: "red", label: "High risks", value: highRisk(r) },
        { icon: ListChecks, tone: "amber", label: "Open findings", value: findings.data ? findings.data.filter((f) => f.status === "open").length : findings.error ? "–" : "…" },
        { icon: ShieldCheck, tone: "purple", label: "Areas checked", value: r.coverage.score_coverage ? `${r.coverage.score_coverage.analysed} of ${r.coverage.score_coverage.total}` : "–" },
      ]} />}
      {pr && (
        <p className="mb-4 text-sm">
          <a className="text-link hover:underline" href={pr.url} target="_blank" rel="noreferrer">
            Pull request #{pr.number} in {pr.repository}
          </a>
          {pr.title && <span className="text-slate-500"> — {pr.title}</span>}
          <span className="ml-2 text-xs text-slate-500">Only issues introduced in the changed files are listed.</span>
        </p>
      )}
      {!done && (
        <div className="page-grid">
          <div>
            <Card title={running ? "Progress" : "What happened"}>
              <div className="flex flex-wrap items-center gap-3">
                {running && <Loader2 className="size-5 animate-spin text-link" aria-hidden />}
                <Badge tone={statusTone(r.status)}>{sentence(r.status)}</Badge>
                {running && <span role="status">{r.stage ? `${sentence(r.stage)}…` : "Waiting to start…"}</span>}
                {r.error && <span className="text-red-700 dark:text-red-300">{r.error}</span>}
              </div>
              {!running && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {canRun && <Button loading={again.isPending} onClick={() => again.mutate()}>Run the review again</Button>}
                  <Link className="action soft" href={`/app/projects/detail/?id=${r.project_id}#review`}>Check the project’s sources</Link>
                </div>
              )}
              {again.error && <div className="mt-3"><ErrorNotice error={again.error} /></div>}
            </Card>
            <Card title="What the report covers">
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {AREAS.map((a, i) => (
                  <li key={a} className="flex items-center gap-2.5 rounded-lg bg-slate-50 p-2.5 font-semibold dark:bg-slate-800">
                    <span className={clsx("size-2.5 shrink-0 rounded-full", ["bg-blue-500", "bg-purple-500", "bg-emerald-500", "bg-amber-500"][i % 4])} aria-hidden />{AREA_LABEL[a]}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-slate-500">It depends on what you add. The report shows which areas were checked.</p>
            </Card>
          </div>
          <div>
            <Card title="Review details">
              <Facts items={[
                ["Project", project.data?.name ?? "–"],
                ["Product stage", stageLabel(r.product_stage)],
                ["Target cloud", cloudLabel(r.target_cloud)],
                ["Sources", r.source_ids.length],
                ["Started", fmtDate(r.started_at ?? r.created_at)],
                ...(r.finished_at ? [["Stopped", fmtDate(r.finished_at)] as [string, string]] : []),
              ]} />
            </Card>
          </div>
        </div>
      )}
      {done && (
        <div className="space-y-3">
          <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Review sections">{[["#review-health", "Health", "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200"], ["#review-scores", "Area scores", "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200"], ["#review-architecture", "Architecture", "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200"], ["#review-findings", "Findings", "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200"]].map(([href, label, tone]) => <a key={href} href={href} className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold hover:brightness-95 dark:hover:brightness-125 ${tone}`}><span className="size-2 rounded-full bg-current" aria-hidden/>{label}</a>)}</nav>
          <div className="grid items-start gap-3 xl:grid-cols-3">
            <div id="review-health" className="scroll-mt-20"><Card title="Overall health">
              <div className={clsx("text-2xl font-bold", r.overall_score != null && scoreColor(r.overall_score))}>
                {r.overall_score != null ? Math.round(r.overall_score) : "—"}
                <span className="text-lg text-slate-500">/100</span>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Average of the areas analysed. Each area starts at 100 and loses points per finding by severity.
              </p>
              {r.coverage.score_coverage && (
                <p className="mt-1 text-xs text-slate-500">
                  Covers {r.coverage.score_coverage.analysed} of {r.coverage.score_coverage.total} areas ({r.coverage.score_coverage.percent}%); areas not analysed are excluded, not counted as 100.
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-1">
                {countsSummary(r.finding_counts).severities.map(({ severity, count }) => (
                  <Badge key={severity} tone={SEV_TONE[severity]}>{count} {severity}</Badge>
                ))}
              </div>
              {countsSummary(r.finding_counts).extras.length > 0 && (
                <p className="mt-2 text-xs text-slate-500">Not in the counts above: {countsSummary(r.finding_counts).extras.join(", ")}.</p>
              )}
            </Card></div>
            <Card title="Summary" className="xl:col-span-2">
              {r.summary ? <p className="text-sm leading-6">{r.summary}</p> : <p className="text-sm text-slate-500">No AI summary for this review.</p>}
              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400 sm:grid-cols-4">
                <div><dt>Files analysed</dt><dd className="font-semibold">{r.coverage.files_analysed ?? 0}</dd></div>
                <div><dt>Lines of code</dt><dd className="font-semibold">{String(prof.lines_of_code ?? "—")}</dd></div>
                <div><dt>Dependencies checked</dt><dd className="font-semibold">{r.coverage.dependencies?.checked ? r.coverage.dependencies.pinned_dependencies : "Not checked"}</dd></div>
                <div><dt>AI analysis</dt><dd className="font-semibold">{r.coverage.ai?.used ? r.coverage.ai.model : "Not used"}</dd></div>
              </dl>
              {cloudOptionsPending(r) && (
                <p className="mt-2 text-xs text-sky-700 dark:text-sky-300">
                  Cloud options are being generated, check back in a few minutes.
                </p>
              )}
              {r.coverage.ai?.partial && !cloudOptionsPending(r) && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">AI analysis partial: {r.coverage.ai.partial_reason}</p>}
              {!r.coverage.ai?.used && r.coverage.ai?.reason && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">AI analysis unavailable: {r.coverage.ai.reason}{" "}
                <Link className="text-link underline" href="/app/settings/ai-provider/">Settings → AI provider</Link></p>}
              {r.coverage.dependencies?.error && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">{r.coverage.dependencies.error}</p>}
            </Card>
          </div>

          <div id="review-scores" className="scroll-mt-20"><Card title="Scores by area">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {areas.map((a) => {
                const v = r.scores[a];
                return (
                  <button
                    key={a}
                    onClick={() => {
                      setArea(area === a ? "all" : a);
                      if (area !== a) document.getElementById("review-findings")?.scrollIntoView({ behavior: "smooth" });
                    }}
                    title={`Show ${AREA_LABEL[a]} findings`}
                    aria-pressed={area === a}
                    className={clsx("rounded-md p-3 text-left", area === a ? "bg-brand-50 text-link dark:bg-brand-700/20" : "bg-slate-50 dark:bg-slate-800")}
                  >
                    <div className="text-xs text-slate-500">{AREA_LABEL[a]}</div>
                    <div className={clsx("text-2xl font-semibold", v != null ? scoreColor(v) : "text-slate-500")}>{v ?? "—"}</div>
                    {v == null && <div className="text-xs text-slate-500">Not checked</div>}
                  </button>
                );
              })}
            </div>
          </Card></div>

          <CoveragePanel coverage={r.coverage} />

          {archView && <div id="review-architecture" className="scroll-mt-20"><Architecture view={archView} narrativePending={narrativePending(review.data)} /></div>}

          {r.profile.pipelines && (
            <DataPipelines project={r.project_id} data={r.profile.pipelines} findings={findings.data} />
          )}

          <CloudOptions view={cloudView(prof, r.target_cloud)} aiReason={r.coverage.ai?.used ? r.coverage.ai.partial_reason : r.coverage.ai?.reason} />

          <CostEfficiency view={costView(prof)} />

          {!!ai?.requirements_refined?.length && (
            <Card title={ai.requirements_basis === "inferred_from_code" ? "Inferred product capabilities" : "Refined requirements"}>
              {ai.requirements_basis === "inferred_from_code" && (
                <p className="mb-2 text-xs text-slate-500">Inferred from code (routes, models, pages). No requirements document was provided.</p>
              )}
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {ai.requirements_refined.map((q, i) => <li key={i}>{q}</li>)}
              </ul>
            </Card>
          )}

          {!!r.profile.suggestions?.length && (
            <Card title={`Suggestions (${r.profile.suggestions.length})`}>
              <p className="mb-2 text-xs text-slate-500">Feature ideas from the AI review. They are not findings and do not affect the score.</p>
              <ul className="space-y-2 text-sm">
                {r.profile.suggestions.map((sg, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Badge tone={sg.kind === "new" ? "brand" : "slate"}>{sg.kind === "new" ? "New" : sg.kind === "build" ? "Build plan" : "Improve"}</Badge>
                    <div className="flex-1">
                      <span className="font-medium">{sg.title}</span>
                      {sg.effort && <span className="ml-2 text-xs text-slate-500">Effort {sg.effort}</span>}
                      {sg.why && <p className="text-slate-600 dark:text-slate-400">{sg.why}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <ReportExport reviewId={r.id} canShare={canRun} />
          <InviteTeam review />

          <div id="review-findings" className="scroll-mt-20"><Card
            title={`Findings (${shown.length})`}
            actions={
              <div className="flex flex-wrap gap-2">
                <Select value={area} onChange={(e) => setArea(e.target.value as Area | "all")} aria-label="Area">
                  <option value="all">All areas</option>
                  {areas.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
                </Select>
                <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
                  <option value="open">Open</option>
                  <option value="accepted">Accepted</option>
                  <option value="fixed">Fixed</option>
                  <option value="dismissed">Dismissed</option>
                  <option value="all">All</option>
                </Select>
              </div>
            }
          >
            {findings.isLoading ? <Loading /> : findings.error ? <ErrorNotice error={findings.error} onRetry={() => findings.refetch()} /> : !shown.length ? <IllustratedEmpty title="No findings match" tone="green"><p>Clear or change the filters to see findings for this review.</p></IllustratedEmpty> : (
              <ul className="space-y-2">{groups.items?.map(({ finding: f, children }) => (
                <FindingCard
                  key={f.id}
                  f={f}
                  canTriage={canTriage}
                  trackers={trackers}
                  tickets={(tickets.data ?? []).filter((t) => t.finding_id === f.id)}
                  subFindings={children}
                  allTickets={tickets.data ?? []}
                />
              ))}</ul>
            )}
            <ListFooter {...groups.footer} />
            <ErrorNotice error={integrations.error ?? tickets.error} onRetry={integrations.error ? () => integrations.refetch() : () => tickets.refetch()} />
          </Card></div>
        </div>
      )}
    </>
  );
}

export default function ReviewDetail() {
  return (
    <Suspense fallback={<Loading />}>
      <Report />
    </Suspense>
  );
}
