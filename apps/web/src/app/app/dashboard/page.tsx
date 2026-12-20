"use client";

import { InviteTeam, useInviteAccess } from "@/components/InviteTeam";

import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Check, ChevronRight, FileCode2, FileSearch, Folder, KeyRound, Plug, Plus, Users, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { ReviewRow } from "@/components/review/ReviewRow";
import { Card, ErrorNotice, Loading, PageHeader, fmtDate, sentence } from "@/components/ui";
import { api, type AuditEvent, type Integration, type Member, type Page, type Project, type Review, type Workspace } from "@/lib/api";
import { auditKeys, auditTarget } from "@/lib/organization";
import { highRisk, latestByProject } from "@/lib/reviewDetails";
import { firstRunChecklist, trialMessage } from "@/lib/firstRun";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";
import { useState } from "react";
import { useMemberNames } from "@/components/RecentChanges";
import { useAccess } from "@/lib/access";
import { providerName } from "@/lib/providers";
import { ConnectorIcon } from "@/components/ConnectorIcon";

function Stat({ label, value, href, icon: Icon, tile }: { label: string; value: string; href: string; icon: LucideIcon; tile: string }) {
  return (
    <Link href={href} className="panel flex items-center gap-3 p-4 hover:bg-slate-50 dark:hover:bg-slate-800">
      <span className={`hidden size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white sm:grid ${tile}`}><Icon size={20} aria-hidden /></span>
      <span>
        <span className="block text-2xl font-bold leading-7 tabular-nums">{value}</span>
        <span className="block text-xs text-slate-500">{label}</span>
      </span>
    </Link>
  );
}

/** Icon and colour by the kind of thing an audit action touched, for example "review.started". */
function ActivityIcon({ action }: { action: string }) {
  const [Icon, tile] = ACTIVITY.find(([pattern]) => pattern.test(action))?.slice(1) as [LucideIcon, string] ?? [Activity, "from-slate-500 to-slate-600"];
  return <span className={`grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white ${tile}`}><Icon size={17} aria-hidden /></span>;
}
const ACTIVITY: [RegExp, LucideIcon, string][] = [
  [/review|finding/, FileSearch, "from-violet-500 to-indigo-500"],
  [/source|repo|snapshot/, FileCode2, "from-sky-500 to-blue-500"],
  [/member|invit|role|user/, Users, "from-emerald-500 to-teal-500"],
  [/key|provider/, KeyRound, "from-yellow-500 to-amber-600"],
  [/integration|connect|slack|github/, Plug, "from-teal-500 to-cyan-500"],
  [/project|environment|workspace|organi/, Folder, "from-amber-500 to-orange-500"],
];

const count = (p?: Page<unknown>) => (p ? `${p.items.length}${p.next_cursor ? "+" : ""}` : "…");

export default function Dashboard() {
  const { me, canInvite } = useInviteAccess();
  const { membership } = me;
  const { can, canAnywhere } = useAccess();
  const canReview = canAnywhere("repository:analyze");
  const canAudit = can("audit:read");
  // The API limits AI providers to these two roles, whatever permissions a custom role has.
  const canSetProvider = !membership || ["org_owner", "org_admin"].includes(membership.role_key);
  const nameOf = useMemberNames();
  const ws = useQuery({ queryKey: ["workspaces"], queryFn: () => api<Page<Workspace>>("/api/v1/workspaces?limit=200") });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api<Page<Project>>("/api/v1/projects?limit=200") });
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members") });
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: () => api<Integration[]>("/api/v1/integrations"), retry: false });
  const reviews = useQuery({
    queryKey: ["reviews", "all"],
    queryFn: () => api<Page<Review>>("/api/v1/reviews"),
    refetchInterval: (q) => (q.state.data?.items.some((r) => r.status === "queued" || r.status === "running") ? 5000 : false),
  });
  const audit = useQuery({
    queryKey: auditKeys.recent,
    queryFn: () => api<{ items: AuditEvent[] }>("/api/v1/audit-events?limit=8"),
    enabled: canAudit,
    retry: false,
  });
  const capabilities = useQuery({ queryKey: ["review-capabilities"], queryFn: () => api<{trial_exhausted:boolean;has_org_provider:boolean;platform_fallback:boolean;ai_providers:string[] }>("/api/v1/review-capabilities"), retry:false });
  const userId = me.data?.id;
  const [dismissedNow, setDismissed] = useState(false);
  // The id only exists after the client fetch, so the first render matches the static page.
  const dismissed = dismissedNow || !userId || localStorage.getItem(`first-run-dismissed:${userId}`) === "1";

  // Review and source events record the project id, not a name.
  const activityTarget = (e: AuditEvent) => auditTarget(e) ?? projects.data?.items.find((p) => p.id === e.resource_id || p.id === e.details?.project_id)?.name;
  const projectName = (id: string) => projects.data?.items.find((p) => p.id === id)?.name ?? "Project";
  const latest = latestByProject(reviews.data?.items ?? []);
  const risky = latest.reduce((sum, r) => sum + highRisk(r), 0);
  const connected = integrations.data?.filter((i) => i.status === "active") ?? [];
  const setup = firstRunChecklist({
    projects: projects.data?.items.length ?? 0,
    reviews: reviews.data?.items.filter(review => review.status === "completed").length ?? 0,
    members: members.data?.length ?? 0,
    hasProvider: capabilities.data?.has_org_provider ?? false,
  }).filter(item => ({ teammate: canInvite, provider: canSetProvider, code: canReview, review: canReview })[item.id] ?? true);

  return (
    <>
      <PageHeader title={membership?.organization.name ?? "Dashboard"} description="Reviews, risks and recent changes across your projects."
        actions={canReview && <Link href="/app/get-started/" className="action bg-brand-600 text-white hover:bg-brand-700"><Plus size={18} aria-hidden />Start a review</Link>} />
      <div className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-700 to-violet-800 p-4 text-white shadow-card sm:grid-cols-[1fr_auto] sm:px-6">
        <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-100">Organization overview</p>
        <div className="mt-1"><div><h2 className="text-xl font-bold">Your modernization workspace</h2><p className="mt-1 text-sm text-blue-50">Review applications, track risks and coordinate project access.</p></div><Link href="/app/projects/" className="action mt-3 bg-white text-blue-700 hover:bg-blue-50"><Folder size={17} aria-hidden/>Browse projects</Link></div>
        </div>
        <div className="hidden w-56 sm:block"><CloudIllustration scene="overview" tone="purple" /></div>
      </div>
      <InviteTeam />
      {capabilities.data && <div className="panel mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3"><p className="text-sm font-semibold">{trialMessage(capabilities.data, canSetProvider)}</p>{canSetProvider && <Link className="action soft" href="/app/settings/ai-provider/">{capabilities.data.has_org_provider ? "Manage AI providers" : "Add an AI key"}</Link>}</div>}
      <div className="page-grid">
        <div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon={Folder} tile="from-amber-500 to-orange-500" label="Projects" value={projects.error ? "–" : count(projects.data)} href="/app/projects/" />
            <Stat icon={FileSearch} tile="from-violet-500 to-indigo-500" label="Reviews" value={reviews.error ? "–" : count(reviews.data)} href="/app/reviews/" />
            <Stat icon={AlertTriangle} tile="from-rose-500 to-red-500" label="High risks in latest reviews" value={reviews.error ? "–" : reviews.data ? String(risky) : "…"} href="/app/reviews/" />
            <Stat icon={Users} tile="from-emerald-500 to-teal-500" label="Members" value={members.error ? "–" : members.data ? String(members.data.length) : "…"} href="/app/members/" />
          </div>
          <Card title="Latest reviews" actions={<Link className="font-semibold text-link" href="/app/reviews/">View all</Link>}>
            {reviews.isLoading ? <Loading /> : reviews.error ? <ErrorNotice error={reviews.error} onRetry={() => reviews.refetch()} /> : !latest.length ? (
              <div className="py-6 text-center">
                <IllustratedEmpty title="Review your first product" tone="purple" scene="reviews"><p>{canReview ? "Create a project, add requirements or code, and get a report on risks, architecture, cloud and cost." : "Reports will appear here after a teammate runs a review."}</p>{canReview && <Link href="/app/get-started/" className="action soft mt-3">Get started</Link>}</IllustratedEmpty>
              </div>
            ) : (
              <ul className="-mx-2">{latest.slice(0, 5).map((r) => <ReviewRow key={r.id} review={r} name={projectName(r.project_id)} />)}</ul>
            )}
          </Card>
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
                      <span className="block text-xs text-slate-500">{[nameOf(e.actor_id) ?? (e.actor_type === "api_key" ? "API key" : null), fmtDate(e.occurred_at)].filter(Boolean).join(" · ")}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>}
        </div>
        <div>
          {!dismissed && setup.length > 0 && <Card title="Your first steps" actions={<button type="button" aria-label="Dismiss checklist" onClick={() => { setDismissed(true); if (userId) localStorage.setItem(`first-run-dismissed:${userId}`, "1"); }}><X size={18} aria-hidden /></button>}>
            <ul className="-mx-2">
              {setup.map(({ id, label, href, done }) => (
                <li key={id}>
                  <Link href={href} className="flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <span className={done ? "grid size-6 shrink-0 place-items-center rounded-full bg-brand-600 text-white" : "size-6 shrink-0 rounded-full border-2 border-slate-400"}>
                      {done && <Check size={16} aria-hidden />}
                    </span>
                    <span className={done ? "flex-1 text-slate-500" : "flex-1 font-semibold"}>{label}{done && <span className="sr-only"> (done)</span>}</span>
                    {!done && <ChevronRight size={18} className="text-slate-500" aria-hidden />}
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
                  const total = projects.data?.items.filter((p) => p.workspace_id === w.id).length;
                  return (
                    <li key={w.id} className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 font-bold text-white" aria-hidden>{w.name.slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{w.name}</span>
                      {total != null && !projects.data?.next_cursor && <span className="shrink-0 text-xs text-slate-500">{total} {total === 1 ? "project" : "projects"}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card title="Connected services" actions={<Link className="font-semibold text-link" href="/app/integrations/">{can("integration:manage") ? "Manage" : "View all"}</Link>}>
            {integrations.isLoading ? <Loading /> : integrations.error ? <ErrorNotice error={integrations.error} onRetry={() => integrations.refetch()} /> : !connected.length ? (
              <IllustratedEmpty title="Nothing connected yet" tone="green" scene="integrations"><p>You can still upload code or use a public repository.</p><Link href="/app/integrations/" className="action mt-3 bg-brand-600 text-white">Browse integrations</Link></IllustratedEmpty>
            ) : (
              <ul className="space-y-2">{connected.slice(0, 6).map((i) => <li key={i.id} className="flex items-center gap-3"><ConnectorIcon name={i.provider} small /><span className="min-w-0"><span className="block truncate font-semibold">{i.display_name}</span><span className="block text-xs text-slate-500">{providerName(i.provider)}</span></span></li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
