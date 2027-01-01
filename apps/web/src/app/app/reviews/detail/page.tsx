"use client";

import { Celebrate } from "@/components/Celebrate";
import { SampleNotice, isSample } from "@/components/review/SampleReview";
import { Priorities } from "@/components/review/Priorities";
import { InviteTeam } from "@/components/InviteTeam";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import { FindingPicker } from "@/components/review/FindingPicker";
import { TabBar, useHashTab } from "@/components/Tabs";
import { ScoreRing, SeverityBadges } from "@/components/review/Score";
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
import { FindingWork, FindingWorkBadges } from "@/components/review/FindingWork";
import { ApiEndpoints, type EndpointInventory } from "@/components/review/ApiEndpoints";
import { ModuleGraph, type ModuleGraphData } from "@/components/review/ModuleGraph";
import { useMe } from "@/lib/hooks";
import { AiNudge } from "@/components/review/AiNudge";
import { Pipeline } from "./Pipeline";
import { ArrowLeft } from "lucide-react";
import { IllustratedEmpty } from "@/components/CloudIllustration";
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
  type Member,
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

function FindingCard({
  f,
  trackers,
  tickets,
  onDecision,
  expanded = false,
  subFindings = [],
  allTickets = [],
  canTriage,
  members,
  meId,
}: {
  f: Finding;
  trackers: Integration[];
  tickets: FindingTicket[];
  onDecision?: (saved: Finding) => void;
  expanded?: boolean;
  subFindings?: Finding[];
  allTickets?: FindingTicket[];
  canTriage: boolean;
  members?: Member[];
  meId?: string;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(expanded);
  const [reason, setReason] = useState("");
  const meta = findingMeta(f);
  const grouped = meta.manifests.length > 0 || meta.advisories.length > 0;
  const update = useMutation({
    mutationFn: (status: Finding["status"]) =>
      api<Finding>(`/api/v1/findings/${f.id}`, { method: "PATCH", body: { status, reason: status === "dismissed" ? reason.trim() : null } }),
    onSuccess: async (saved) => {
      setReason("");
      onDecision?.(saved);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["findings", f.review_id] }),
        qc.invalidateQueries({ queryKey: ["reviews"] }),
      ]);
    },
  });
  return (
    <li className="px-3 py-2">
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
        <FindingWorkBadges f={f} members={members} meId={meId} />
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
              <ul className="mt-1 space-y-1 pl-4 text-xs text-fg-muted">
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
                  <FindingCard key={c.id} canTriage={canTriage} members={members} meId={meId} f={c} trackers={trackers} tickets={allTickets.filter((t) => t.finding_id === c.id)} />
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
          <h4 className="font-semibold">Owner and due date</h4>
          <FindingWork f={f} members={members} canTriage={canTriage} />
          {canTriage && !trackers.length && !tickets.length && <Link className="action soft" href="/app/integrations/">Connect a ticket tracker</Link>}
          {((canTriage && trackers.length > 0) || tickets.length > 0) && <TicketControl f={f} trackers={canTriage ? trackers : []} tickets={tickets} />}
        </div>
      )}
    </li>
  );
}

const WIDE = "(min-width: 1100px)";
function subscribeWide(change: () => void) {
  const query = window.matchMedia?.(WIDE);
  if (!query) return () => {};
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

const REPORT_TABS = [
  { key: "overview", label: "Overview" }, { key: "findings", label: "Findings" }, { key: "architecture", label: "Architecture" },
  { key: "pipelines", label: "Data pipelines" }, { key: "cloud", label: "Cloud options" }, { key: "cost", label: "Cost" }, { key: "export", label: "Export and share" },
] as const;

function Report() {
  const qc = useQueryClient();
  const params = useSearchParams();
  const id = params.get("id") ?? "";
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
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members"), enabled: done, retry: false });
  const me = useMe();
  const meId = me.data?.id;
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
  const [assigned, setAssigned] = useState<"all" | "me" | "unassigned">("all");
  const shown = useMemo(
    () => (findings.data ?? []).filter((f) => (area === "all" || f.area === area) && (status === "all" || f.status === status)
      && (assigned === "all" || (assigned === "me" ? !!meId && f.assignee_id === meId : !f.assignee_id))),
    [findings.data, area, status, assigned, meId],
  );
  const grouped = useMemo(() => groupFindings(shown), [shown]);
  // Links from Home open one finding with ?finding=<id>.
  const [picked, setPicked] = useState<string | undefined>(() => params.get("finding") ?? undefined);
  const groups = useSteps(grouped, `${area} ${status} ${assigned}`);
  // Wide screens show the list and the detail side by side, so open the first finding instead of an empty pane.
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia?.(WIDE).matches ?? false, () => false);
  const [decision, setDecision] = useState<Finding>();
  const current = groups.items?.find(group => group.finding.id === picked)?.finding.id ?? (wide ? groups.items?.[0]?.finding.id : undefined);
  const selectedGroup = groups.items?.find(group => group.finding.id === current);
  const tab = useHashTab(REPORT_TABS, "overview");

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
      <PageHeader scene="reviews"
        crumbs={[["Reviews", "/app/reviews/"]]}
        title={project.data ? `${project.data.name} review` : "Product review"}
        description={`${fmtDate(r.created_at)} · ${stageLabel(r.product_stage)} · ${cloudLabel(r.target_cloud)}`}
        actions={project.data && <><Link className="action soft" href={`/app/projects/detail/?id=${r.project_id}`}>Open project</Link>{r.status==="completed" && <Link className="action soft" href={`/app/projects/detail/?id=${r.project_id}#migration`}>Migration plan</Link>}</>}
      />
      {isSample(project.data) && <SampleNotice />}
      <section className="panel mb-3 overflow-hidden" aria-label="Review overview">
        {tab !== "findings" && <div className="flex flex-wrap items-center gap-4 p-4">
          <ScoreRing score={done ? r.overall_score : null} size={88} />
          {done && <Celebrate id={r.id} />}
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold">{done ? "Overall health" : running ? "Your review is running" : "This review did not finish"}</p>
            <p className="text-sm text-fg-muted">{done ? "Select an area to see its findings." : running ? "You can leave this page. The report appears here when it is ready." : "Nothing in your project was changed. You can run it again."}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone={statusTone(r.status)}>{sentence(r.status)}</Badge>
              {r.finished_at && <span className="text-xs text-fg-muted">{done ? "Finished" : "Stopped"} {fmtDate(r.finished_at)}</span>}
              {done && <SeverityBadges counts={r.finding_counts} empty="No findings" />}
            </div>
          </div>
          {done && <dl className="grid grid-cols-3 gap-x-6 gap-y-1 text-sm">
            <div><dt className="text-xs text-fg-muted">Critical + high</dt><dd className="text-xl font-bold tabular-nums">{highRisk(r)}</dd></div>
            <div><dt className="text-xs text-fg-muted">Open findings</dt><dd className="text-xl font-bold tabular-nums">{findings.data ? findings.data.filter((f) => f.status === "open").length : findings.error ? "–" : "…"}</dd></div>
            <div><dt className="text-xs text-fg-muted">Areas checked</dt><dd className="text-xl font-bold tabular-nums">{r.coverage.score_coverage ? `${r.coverage.score_coverage.analysed} of ${r.coverage.score_coverage.total}` : "–"}</dd></div>
          </dl>}
        </div>}
        {done && <TabBar label="Report sections" active={tab} items={REPORT_TABS.filter((t) => t.key !== "pipelines" || r.profile.pipelines).map((t) => t.key === "findings" ? { ...t, count: findings.data?.filter((f) => f.status === "open").length } : t)} />}
      </section>
      {done && tab === "overview" && (findings.isLoading ? <Loading /> : findings.error ? <ErrorNotice error={findings.error} onRetry={() => findings.refetch()} /> : <Priorities rows={findings.data ?? []} canTriage={canTriage} />)}
      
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
                {running && <Pipeline stage={r.stage} />}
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
                {AREAS.map((a) => (
                  <li key={a} className="flex items-center gap-2.5 rounded-lg bg-app p-2.5 font-semibold">
                    <span className={clsx("size-2.5 shrink-0 rounded-full", "bg-brand-600")} aria-hidden />{AREA_LABEL[a]}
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
          {tab === "overview" && <>
          <div id="review-scores" className="scroll-mt-20"><Card title="Scores by area">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {areas.map((a) => {
                const v = r.scores[a];
                return (
                  <button
                    key={a}
                    onClick={() => {
                      setArea(area === a ? "all" : a);
                      if (area !== a) location.hash = "findings";
                    }}
                    data-score={v == null ? "none" : v >= 90 ? "good" : v >= 60 ? "fair" : "poor"}
                    title={`Show ${AREA_LABEL[a]} findings`}
                    aria-pressed={area === a}
                    className={clsx("flex flex-col justify-start rounded-md p-3 text-left", area === a ? "soft" : "bg-app hover:bg-hover")}
                  >
                    <div className="text-xs text-slate-500">{AREA_LABEL[a]}</div>
                    <div className={"score-value text-2xl font-bold"}>{v ?? "—"}</div>
                    {v == null && <div className="text-xs text-slate-500">Not checked</div>}
                  </button>
                );
              })}
            </div>
          </Card></div>

          <details id="review-explanation">
            <summary className="cursor-pointer p-3 font-semibold">Summary, scoring and coverage</summary>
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
              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs text-fg-muted sm:grid-cols-4">
                <div><dt>Files analysed</dt><dd className="font-semibold">{r.coverage.files_analysed ?? 0}</dd></div>
                <div><dt>Lines of code</dt><dd className="font-semibold">{String(prof.lines_of_code ?? "—")}</dd></div>
                <div><dt>Dependencies checked</dt><dd className="font-semibold">{r.coverage.dependencies?.checked ? r.coverage.dependencies.pinned_dependencies : "Not checked"}</dd></div>
                <div><dt>AI analysis</dt><dd className="font-semibold">{r.coverage.ai?.used ? r.coverage.ai.model : "Not used"}</dd></div>
              </dl>
              {cloudOptionsPending(r) && (
                <p className="mt-2 text-xs text-link">
                  Cloud options are being generated, check back in a few minutes.
                </p>
              )}
              {r.coverage.ai?.partial && !cloudOptionsPending(r) && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">AI analysis partial: {r.coverage.ai.partial_reason}</p>}
              {!r.coverage.ai?.used && r.coverage.ai?.reason && r.coverage.ai.reason !== "no sources" && <AiNudge reason={r.coverage.ai.reason} />}
              {r.coverage.dependencies?.error && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">{r.coverage.dependencies.error}</p>}
            </Card>
          </div>

          </details>
          <CoveragePanel coverage={r.coverage} />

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
                      {sg.why && <p className="text-fg-muted">{sg.why}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          </>}

          {tab === "architecture" && (archView ? <div id="review-architecture"><Architecture view={archView} narrativePending={narrativePending(review.data)} /></div>
            : <Card><IllustratedEmpty title="No architecture map for this review" scene="reviews"><p>Add code or infrastructure files to the project and run the review again to map components.</p>{!isSample(project.data) && <Link className="action soft mt-3" href={`/app/projects/detail/?id=${r.project_id}#repository`}>Add files to the project</Link>}</IllustratedEmpty></Card>)}
          {tab === "architecture" && <div className="mt-3 space-y-3"><ModuleGraph data={prof.module_graph as ModuleGraphData | undefined} /><ApiEndpoints data={prof.api_endpoints as EndpointInventory | undefined} /></div>}

          {tab === "pipelines" && r.profile.pipelines && (
            <DataPipelines project={r.project_id} data={r.profile.pipelines} findings={findings.data} reviewId={r.id} />
          )}

          {tab === "cloud" && <CloudOptions view={cloudView(prof, r.target_cloud)} aiReason={r.coverage.ai?.used ? r.coverage.ai.partial_reason : r.coverage.ai?.reason} />}

          {tab === "cost" && (costView(prof) ? <CostEfficiency view={costView(prof)} />
            : <Card><IllustratedEmpty title="No cost drivers found" scene="reviews"><p>This review found nothing that drives cloud cost, such as databases, queues, containers or infrastructure files. Add deployment or infrastructure files, or requirements, and run the review again.</p>{!isSample(project.data) && <Link className="action soft mt-3" href={`/app/projects/detail/?id=${r.project_id}#repository`}>Add files to the project</Link>}</IllustratedEmpty></Card>)}

          {tab === "export" && <>
          <ReportExport reviewId={r.id} canShare={canRun} />
          <InviteTeam review />
          </>}

          {tab === "findings" && decision?.review_id === r.id && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0c4a40] p-3 text-white">
              <strong>{decision.status === "open" ? "Reopened" : sentence(decision.status)} · {decision.title}</strong>
              <Button variant="secondary" onClick={() => {
                setStatus(decision.status);
                setPicked(undefined);
                setDecision(undefined);
              }}>View {decision.status} findings</Button>
            </div>
          )}
          {tab === "findings" && <div id="review-findings" className="grid items-start gap-3 min-[1100px]:grid-cols-[360px_minmax(0,1fr)]"><Card
            className={selectedGroup ? "max-[1100px]:hidden" : undefined}
            title={grouped.length === shown.length ? `Findings (${shown.length})` : `Findings (${grouped.length} · ${shown.length - grouped.length} grouped)`}
            actions={
              <div className="flex flex-wrap gap-2">
                <Select className="w-auto!" value={area} onChange={(e) => setArea(e.target.value as Area | "all")} aria-label="Area">
                  <option value="all">All areas</option>
                  {areas.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
                </Select>
                <Select className="w-auto!" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
                  <option value="open">Open</option>
                  <option value="accepted">Accepted</option>
                  <option value="fixed">Fixed</option>
                  <option value="dismissed">Dismissed</option>
                  <option value="all">All</option>
                </Select>
                <Select className="w-auto!" value={assigned} onChange={(e) => setAssigned(e.target.value as "all" | "me" | "unassigned")} aria-label="Assignee filter">
                  <option value="all">Anyone</option>
                  <option value="me">Assigned to me</option>
                  <option value="unassigned">Unassigned</option>
                </Select>
              </div>
            }
          >
            {findings.isLoading ? <Loading /> : findings.error ? <ErrorNotice error={findings.error} onRetry={() => findings.refetch()} /> : !shown.length ? <IllustratedEmpty title="No findings match" tone="green"><Button variant="secondary" onClick={() => {
                setStatus("all");
                setAssigned("all");
                setArea("all");
              }}>Show all findings</Button></IllustratedEmpty> : (
              <FindingPicker items={(groups.items ?? []).map(group => group.finding)} selected={current} select={id => {
                setPicked(id);
                requestAnimationFrame(() => {
                  const panel = document.getElementById("finding-detail");
                  panel?.focus({ preventScroll: true });
                  if (window.innerWidth < 1100) panel?.scrollIntoView({ block: "start" });
                });
              }} />

            )}
            <ListFooter {...groups.footer} />
            <ErrorNotice error={integrations.error ?? tickets.error} onRetry={integrations.error ? () => integrations.refetch() : () => tickets.refetch()} />
          </Card>
          <section id="finding-detail" tabIndex={-1} aria-label="Finding detail" className={clsx("panel scroll-mt-16", !selectedGroup && "max-[1100px]:hidden")}>
            {selectedGroup ? <>
              <button type="button" className="action text-link min-[1100px]:hidden" onClick={() => {
                setPicked(undefined);
                requestAnimationFrame(() => document.getElementById(`finding-row-${picked}`)?.focus());
              }}><ArrowLeft size={18} aria-hidden />Back to findings</button>
              <ul>
                <FindingCard
                  key={selectedGroup.finding.id}
                  onDecision={setDecision}
                  expanded
                  f={selectedGroup.finding}
                  canTriage={canTriage}
                  members={members.data}
                  meId={meId}
                  trackers={trackers}
                  tickets={(tickets.data ?? []).filter((t) => t.finding_id === selectedGroup.finding.id)}
                  subFindings={selectedGroup.children}
                  allTickets={tickets.data ?? []}
                />
              </ul></> : <p className="p-4 text-fg-muted">Select a finding to see evidence and comments.</p>}
          </section></div>}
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
