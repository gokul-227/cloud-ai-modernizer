"use client";

import "./dashboard.css";

import { InviteTeam, useInviteAccess } from "@/components/InviteTeam";

import { useQuery } from "@tanstack/react-query";
import { Activity, Check, ChevronRight, Loader2, UserRoundX, FileCode2, FileSearch, Folder, KeyRound, Plug, Upload, GitBranch, FolderGit2, Sparkles, TriangleAlert, Users, X, type LucideIcon } from "lucide-react";
import { TONE_SOLID, toneFor } from "@/lib/palette";
import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { IconTile, type Tone as StatTone } from "@/components/StatTiles";
import { ReviewResult, cloudLabel, stageLabel } from "@/components/review/ReviewRow";
import { Badge, Card, ErrorNotice, Loading, SuccessNotice, fmtDate, sentence } from "@/components/ui";
import { DrawnCheck } from "@/components/motion/Motion";
import { takeJoined } from "@/lib/invitations";
import { api, type AuditEvent, type Finding, type Integration, type Member, type Page, type Review, type ReviewSummary } from "@/lib/api";
import { auditKeys, auditTarget } from "@/lib/organization";
import { isActive, pageTotal, useRecentProjects, useReviewSummary, useWorkspaces } from "@/lib/lists";
import { firstRunChecklist, trialMessage } from "@/lib/firstRun";
import { IllustratedEmpty } from "@/components/CloudIllustration";
import { useEffect, useState } from "react";
import { useMemberNames } from "@/components/RecentChanges";
import { useAccess } from "@/lib/access";
import { providerName } from "@/lib/providers";
import { ConnectorIcon } from "@/components/ConnectorIcon";
import { SampleReviewButton } from "@/components/review/SampleReview";
import { SEV_TONE, groupFindings } from "@/lib/reviewDetails";

/** One figure in the summary strip. Values come from the API; "–" means it could not be loaded. */
function Stat({ label, value, href, icon, tone }: { label: string; value: string; href: string; icon: LucideIcon; tone: StatTone }) {
  return (
    <li><Link href={href} data-stat={value === "0" && (tone === "red" || tone === "amber") ? "slate" : tone} className="db-stat">
      {/* A status colour on a zero figure would signal a problem that is not there. */}
      <IconTile icon={icon} tone={value === "0" && (tone === "red" || tone === "amber") ? "slate" : tone} />
      <span className="flex min-w-0 flex-col">
        <span className="db-stat-value">{value}</span>
        <span className="db-stat-label">{label}</span>
      </span>
    </Link></li>
  );
}

/** Icon by the kind of thing an audit action touched, for example "review.started". */
function ActivityIcon({ action }: { action: string }) {
  const Icon = ACTIVITY.find(([pattern]) => pattern.test(action))?.[1] ?? Activity;
  return <span className={`grid size-10 shrink-0 place-items-center rounded-xl text-white ${TONE_SOLID[toneFor(action.split(".")[0])]}`}><Icon size={18} aria-hidden /></span>;
}
const ACTIVITY: [RegExp, LucideIcon][] = [
  [/review|finding/, FileSearch],
  [/source|repo|snapshot/, FileCode2],
  [/member|invit|role|user/, Users],
  [/key|provider/, KeyRound],
  [/integration|connect|slack|github/, Plug],
  [/project|environment|workspace|organi/, Folder],
];

const count = (p?: Page<unknown>) => (p ? String(pageTotal(p)) : "…");

/** Review steps in the order the review engine runs them; optional ones are skipped for some sources. */
const REVIEW_STEPS = ["loading sources", "static analysis", "dependency vulnerabilities", "cloud inventory (read-only)", "AI architecture, product and cost review"];

/** Steps a running review has reached: earlier ones are behind it, the current one is in progress. */
function ReviewSteps({ review }: { review: Review }) {
  const at = review.stage ? REVIEW_STEPS.indexOf(review.stage) : -1;
  const steps = review.status === "queued" || !review.stage ? [] : at < 0 ? [review.stage] : REVIEW_STEPS.slice(0, at + 1);
  if (!steps.length) return <p role="status" className="mb-3 flex items-center gap-2 text-fg-muted"><Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden />Waiting to start</p>;
  return <ol aria-label="Review steps" className="mb-3 space-y-1.5">
    {steps.map((step, i) => {
      const current = i === steps.length - 1;
      return <li key={step} className={current ? "flex items-center gap-2 font-semibold" : "flex items-center gap-2 text-fg-muted"} aria-current={current ? "step" : undefined}>
        {current ? <Loader2 size={18} className="shrink-0 animate-spin text-link motion-reduce:animate-none" aria-hidden /> : <Check size={18} className="shrink-0 text-success" aria-hidden />}
        {sentence(step)}{current ? <span className="sr-only"> (in progress)</span> : <span className="sr-only"> (passed)</span>}
      </li>;
    })}
  </ol>;
}

/** Open critical and high findings with no one assigned, from one completed review. Shows nothing when there are none. */
function NeedsOwner({ review }: { review: Review }) {
  const findings = useQuery({ queryKey: ["findings", review.id], queryFn: () => api<Finding[]>(`/api/v1/reviews/${review.id}/findings`), retry: false });
  const open = groupFindings(findings.data ?? []).map(group => group.finding)
    .filter(f => f.status === "open" && !f.assignee_id && (f.severity === "critical" || f.severity === "high"))
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1));
  if (!open.length) return null;
  const href = `/app/reviews/detail/?id=${review.id}`;
  const name = review.project_name || "Project";
  return <li className="panel px-4 pt-3 pb-1">
    <div className="flex items-center gap-2">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-danger-tint text-danger-fg"><UserRoundX size={20} aria-hidden /></span>
      <span><strong className="block font-semibold">{name}</strong><span className="text-xs text-fg-muted">Review from {fmtDate(review.created_at)}</span></span>
    </div>
    <p className="my-3">{open.length === 1 ? "1 critical or high finding needs someone." : `${open.length} critical or high findings need someone.`} No one is assigned yet.</p>
    <ul className="mb-3 divide-y divide-divider">
      {open.slice(0, 3).map(f => <li key={f.id}>
        <Link href={`${href}&finding=${f.id}#findings`} className="flex min-h-11 items-center gap-2 rounded-md py-1.5 hover:bg-hover">
          <Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge><span className="min-w-0 flex-1 line-clamp-2">{f.title}</span>
        </Link>
      </li>)}
    </ul>
    <div className="flex border-t border-divider pt-1">
      <Link href={`${href}&finding=${open[0].id}#findings`} className="flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-md text-center font-semibold hover:bg-hover sm:min-h-8">Open finding</Link>
      <Link href={`${href}#findings`} className="flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-md text-center font-semibold hover:bg-hover sm:min-h-8">{open.length > 3 ? `See all ${open.length}` : "All findings"}</Link>
    </div>
  </li>;
}

export default function Dashboard() {
  const { me, canInvite } = useInviteAccess();
  const { membership } = me;
  const { can, canAnywhere } = useAccess();
  const canReview = canAnywhere("repository:analyze");
  const canAudit = can("audit:read");
  // The API limits AI providers to these two roles, whatever permissions a custom role has.
  const canSetProvider = !membership || ["org_owner", "org_admin"].includes(membership.role_key);
  const nameOf = useMemberNames();
  const ws = useWorkspaces();
  const projects = useRecentProjects();
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members") });
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: () => api<Integration[]>("/api/v1/integrations"), retry: false });
  const reviews = useQuery({
    queryKey: ["reviews", "latest", "dashboard"],
    queryFn: () => api<Page<Review>>("/api/v1/reviews?latest=true&limit=5"),
    refetchInterval: (q) => (q.state.data?.items?.some(isActive) ? 5000 : false),
  });
  const summary = useReviewSummary();
  const audit = useQuery({
    queryKey: auditKeys.recent,
    queryFn: () => api<{ items: AuditEvent[] }>("/api/v1/audit-events?limit=8"),
    enabled: canAudit,
    retry: false,
  });
  const capabilities = useQuery({ queryKey: ["review-capabilities"], queryFn: () => api<{trial_exhausted:boolean;has_org_provider:boolean;platform_fallback:boolean;ai_providers:string[] }>("/api/v1/review-capabilities"), retry:false });
  const userId = me.data?.id;
  const [dismissedNow, setDismissed] = useState(false);
  // Set once by the accept page; read after the first render so the static page still matches.
  const [joined, setJoined] = useState<string | null>(null);
  useEffect(() => { const id = takeJoined(); if (id) queueMicrotask(() => setJoined(id)); }, []);
  // The id only exists after the client fetch, so the first render matches the static page.
  const dismissed = dismissedNow || !userId || localStorage.getItem(`first-run-dismissed:${userId}`) === "1";

  // Review and source events record the project id, not a name.
  const activityTarget = (e: AuditEvent) => auditTarget(e) ?? projects.data?.items.find((p) => p.id === e.resource_id || p.id === e.details?.project_id)?.name;
  const latest = reviews.data?.items ?? [];
  const figure = (value: (s: ReviewSummary) => number) => (summary.data ? String(value(summary.data)) : summary.error ? "–" : "…");
  const urgent = (summary.data?.findings?.critical ?? 0) + (summary.data?.findings?.high ?? 0);
  const running = latest.filter(isActive).length;
  const failed = latest.filter((r) => r.status === "failed").length;
  const today = urgent ? `${urgent} critical or high ${urgent === 1 ? "finding" : "findings"} to fix first`
    : failed ? `${failed} ${failed === 1 ? "review" : "reviews"} did not finish`
    : running ? `${running} ${running === 1 ? "review is" : "reviews are"} running`
    : summary.data && !summary.data.total ? "Start with your first review"
    : summary.data ? (Object.values(summary.data.findings ?? {}).some((n) => Number(n) > 0) ? "Nothing urgent today" : "All clear today") : "Loading your day";
  const connected = integrations.data?.filter((i) => i.status === "active") ?? [];
  const setup = firstRunChecklist({
    projects: projects.data?.items.length ?? 0,
    reviews: summary.data?.completed ?? 0,
    members: members.data?.length ?? 0,
    hasProvider: capabilities.data?.has_org_provider ?? false,
  }).filter(item => ({ teammate: canInvite, provider: canSetProvider, code: canReview, review: canReview })[item.id] ?? true);

  return (
    <>
      <section className="db-hero" aria-labelledby="db-title">
        <div className="db-hero-text">
          <p className="db-eyebrow">{membership?.organization.name ?? "Your organization"}</p>
          <h1 id="db-title">Dashboard</h1>
          <p className="db-today">{today}</p>
          <div className="db-actions">
            {urgent > 0 && <Link href="/app/reviews/" className="action db-main">Open findings</Link>}
            {canReview && <Link href="/app/get-started/" className={urgent > 0 ? "action db-soft" : "action db-main"}>Start a review</Link>}
          </div>
        </div>
        <ul className="db-stats" aria-label="Summary">
          <Stat label="Projects" icon={Folder} tone="blue" value={projects.error ? "–" : count(projects.data)} href="/app/projects/" />
          <Stat label="Reviews" icon={FileSearch} tone="teal" value={figure((s) => s.total)} href="/app/reviews/" />
          <Stat label="Critical + high, latest" icon={TriangleAlert} tone="red" value={figure((s) => (s.findings?.critical ?? 0) + (s.findings?.high ?? 0))} href="/app/reviews/" />
          <Stat label="Members" icon={Users} tone="purple" value={members.error ? "–" : members.data ? String(members.data.length) : "…"} href="/app/members/" />
        </ul>
      </section>
      {joined && joined === membership?.organization.id && <div className="mb-3 flex items-center gap-2"><SuccessNotice>
        <DrawnCheck size={16} className="mr-1 inline align-[-3px]" />You joined {membership.organization.name} as {membership.role_name}. Its projects and reviews are below.
      </SuccessNotice></div>}
      <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,680px)_minmax(240px,360px)] min-[1100px]:justify-center">
        <div className="flex flex-col gap-3">
          {canReview && <section aria-labelledby="db-new-title" className="db-new">
            <h2 id="db-new-title">Start a review</h2>
            <div className="db-sources">
              {([["ZIP", "archive", Upload], ["Git link", "git", GitBranch], ["GitHub", "github", FolderGit2]] as const).map(([label, kind, Icon]) => (
                <Link key={kind} href={`/app/get-started/?source=${kind}`} data-source={kind}>
                  <Icon aria-hidden />{label}
                </Link>
              ))}
            </div>
          </section>}
      {(dismissed || !setup.some(item => item.id === "teammate")) && <InviteTeam />}
      {capabilities.data && <div className="panel mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"><p className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={16} className="shrink-0 text-link" aria-hidden />{trialMessage(capabilities.data, canSetProvider)}</p>{canSetProvider && <Link className="action soft" href="/app/settings/ai-provider/">{capabilities.data.has_org_provider ? "Manage AI providers" : "Add an AI key"}</Link>}</div>}

          <section className="db-needs" aria-labelledby="db-needs-title">
            <h2 id="db-needs-title">Needs you today</h2>
            <ul>{latest.filter(review => review.status === "completed").slice(0, 3).map(review => <NeedsOwner key={`owner-${review.id}`} review={review} />)}</ul>
          </section>
          <section aria-label="Latest reviews" className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Latest reviews</h2>
              <Link className="font-semibold text-link" href="/app/reviews/">View all</Link>
            </div>
            {reviews.isLoading ? <Loading /> : reviews.error ? <ErrorNotice error={reviews.error} onRetry={() => reviews.refetch()} /> : !latest.length ? (
              <div className="panel py-6 text-center">
                <IllustratedEmpty title="Review your first product" tone="purple" scene="reviews"><p>{canReview ? "Create a project, add requirements or code, and get a report on risks, architecture, cloud and cost." : "Reports will appear here after a teammate runs a review."}</p>{canReview && <Link href="/app/get-started/" className="action soft mt-3">Get started</Link>}<SampleReviewButton /></IllustratedEmpty>
              </div>
            ) : (
              <ul className="space-y-3">{latest.map(review => {
                const href = `/app/reviews/detail/?id=${review.id}`;
                const name = review.project_name || "Project";
                return <li key={review.id} className="panel px-4 pt-3 pb-1">
                  <Link href={href} className="flex items-center gap-2 hover:underline">
                    <Avatar name={name} id={review.project_id} size="lg" />
                    <span><strong className="block font-semibold">{name}</strong>
                      <span className="text-xs text-fg-muted">{fmtDate(review.created_at)}</span>
                    </span>
                  </Link>
                  <p className="my-3">{stageLabel(review.product_stage)} · {cloudLabel(review.target_cloud)}</p>
                  {isActive(review) ? <ReviewSteps review={review} /> : <div className="mb-3"><ReviewResult review={review} /></div>}
                  <div className="flex border-t border-divider pt-1">
                    {(review.status === "completed" ? [["Findings", "#findings"], ["Architecture", "#architecture"], ["Share", "#export"]] : [["View review", ""]]).map(([label, hash]) =>
                      <Link key={label} href={href + hash} className="flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-md text-center font-semibold hover:bg-hover sm:min-h-8">{label}</Link>)}
                  </div>
                </li>;
              })}
              </ul>
            )}
          </section>
          {canAudit && <Card title="Recent activity" actions={<Link className="font-semibold text-link" href="/app/audit/">Audit log</Link>}>
            {audit.isLoading ? <Loading /> : audit.error ? <ErrorNotice error={audit.error} onRetry={() => audit.refetch()} /> : !audit.data?.items.length ? (
              <IllustratedEmpty title="No recent activity" tone="blue" scene="audit"><p>Changes to projects and organization access will appear here.</p><Link href="/app/projects/" className="mt-2 inline-flex font-semibold text-link hover:underline">Explore projects</Link></IllustratedEmpty>
            ) : (
              <ul className="space-y-1">
                {audit.data.items.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-1">
                    <ActivityIcon action={e.action} />
                    <span className="flex-1">
                      <span className="block font-semibold">{[sentence(e.action), activityTarget(e)].filter(Boolean).join(": ")}</span>
                      <span className="block text-xs text-fg-muted">{[nameOf(e.actor_id) ?? (e.actor_type === "api_key" ? "API key" : null), fmtDate(e.occurred_at)].filter(Boolean).join(" · ")}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>}
        </div>
        <div className="flex flex-col gap-3">
          {!!members.data?.length && <section>
            <h2 className="px-2 text-lg font-semibold text-fg-muted">Team</h2>
            {members.data.slice(0, 5).map(member => <Link key={member.user_id} href="/app/members/" className="flex items-center gap-2 rounded-lg p-2 font-medium hover:bg-hover">
              <Avatar name={member.display_name || member.email} id={member.user_id} />{member.display_name || member.email}
            </Link>)}
          </section>}
          {!!projects.data?.items.length && <section className="border-t border-divider pt-3">
            <h2 className="px-2 text-lg font-semibold text-fg-muted">Recent projects</h2>
            {projects.data.items.slice(0, 5).map(project => <Link key={project.id} href={`/app/projects/detail/?id=${project.id}`} className="flex min-h-11 items-center gap-2 rounded-lg px-2 font-medium hover:bg-hover">
              <Folder className="shrink-0 text-link" aria-hidden />{project.name}
            </Link>)}
          </section>}
          {!dismissed && setup.length > 0 && <Card title="Your first steps" actions={<button type="button" className="round-control size-9! bg-transparent hover:bg-hover" aria-label="Dismiss checklist" onClick={() => { setDismissed(true); if (userId) localStorage.setItem(`first-run-dismissed:${userId}`, "1"); }}><X size={18} aria-hidden /></button>}>
            <ul className="-mx-2">
              {setup.map(({ id, label, href, done }) => (
                <li key={id}>
                  <Link href={href} className="flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover">
                    <span className={done ? "grid size-6 shrink-0 place-items-center rounded-full bg-brand-600 text-white" : "size-6 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-700"}>
                      {done && <Check size={16} aria-hidden />}
                    </span>
                    <span className={done ? "flex-1 text-fg-muted line-through decoration-fg-muted/50" : "flex-1 font-semibold"}>{label}{done && <span className="sr-only"> (done)</span>}</span>
                    {!done && <ChevronRight size={18} className="text-fg-muted" aria-hidden />}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>}
          <Card title="Workspaces" actions={<Link className="font-semibold text-link" href="/app/workspaces/">{can("workspace:create") ? "Manage" : "View all"}</Link>}>
            {ws.isLoading ? <Loading /> : ws.error ? <ErrorNotice error={ws.error} onRetry={() => ws.refetch()} /> : !ws.data?.items.length ? (
              <IllustratedEmpty title="Create a workspace to group projects" tone="green" scene="workspaces"><p>Your workspaces will appear here as soon as one is created.</p><Link href="/app/workspaces/" className="mt-2 inline-flex font-semibold text-link hover:underline">Create a workspace</Link></IllustratedEmpty>
            ) : (
              <ul className="space-y-2">
                {ws.data.items.slice(0, 6).map((w) => {
                  const total = w.project_count;
                  return (
                    <li key={w.id} className="flex items-center gap-3">
                      <span className={`grid size-10 shrink-0 place-items-center rounded-xl font-bold text-white ${TONE_SOLID[toneFor(w.name)]}`} aria-hidden>{w.name.slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0 flex-1 line-clamp-2 font-semibold">{w.name}</span>
                      {total != null && <span className="shrink-0 text-xs text-fg-muted tabular-nums">{total} {total === 1 ? "project" : "projects"}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card title="Connected services" actions={<Link className="font-semibold text-link" href="/app/integrations/">{can("integration:manage") ? "Manage" : "View all"}</Link>}>
            {integrations.isLoading ? <Loading /> : integrations.error ? <ErrorNotice error={integrations.error} onRetry={() => integrations.refetch()} /> : !connected.length ? (
              <IllustratedEmpty title="Nothing connected yet" tone="green" scene="integrations"><p>You can still upload code or use a public repository.</p><Link href="/app/integrations/" className="action soft mt-3">Browse integrations</Link></IllustratedEmpty>
            ) : (
              <ul className="space-y-2">{connected.slice(0, 6).map((i) => <li key={i.id} className="flex items-center gap-3"><ConnectorIcon name={i.provider} small /><span className="min-w-0"><span className="block truncate font-semibold">{i.display_name}</span><span className="block text-xs text-fg-muted">{providerName(i.provider)}</span></span></li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
