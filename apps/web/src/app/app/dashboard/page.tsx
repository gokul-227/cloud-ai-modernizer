"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Check, ChevronRight, FileSearch, Folder, Plus, Users, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { ReviewRow } from "@/components/review/ReviewRow";
import { Card, ErrorNotice, Loading, PageHeader, fmtDate, sentence } from "@/components/ui";
import { api, type AuditEvent, type Integration, type Member, type Page, type Project, type Review, type Workspace } from "@/lib/api";
import { useCurrentMembership, useMe } from "@/lib/hooks";
import { auditKeys } from "@/lib/organization";
import { highRisk, latestByProject } from "@/lib/reviewDetails";
import { firstRunChecklist, trialMessage } from "@/lib/firstRun";
import { useState } from "react";

function Stat({ label, value, href, icon: Icon }: { label: string; value: string; href: string; icon: LucideIcon }) {
  return (
    <Link href={href} className="panel flex items-center gap-3 p-4 hover:bg-slate-50 dark:hover:bg-slate-800">
      <span className="hidden size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-link sm:grid dark:bg-slate-800"><Icon size={20} aria-hidden /></span>
      <span>
        <span className="block text-2xl font-bold leading-7 tabular-nums">{value}</span>
        <span className="block text-xs text-slate-500">{label}</span>
      </span>
    </Link>
  );
}

const count = (p?: Page<unknown>) => (p ? `${p.items.length}${p.next_cursor ? "+" : ""}` : "…");

export default function Dashboard() {
  const { membership } = useCurrentMembership();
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
    retry: false,
  });
  const capabilities = useQuery({ queryKey: ["review-capabilities"], queryFn: () => api<{trial_exhausted:boolean;has_org_provider:boolean;platform_fallback:boolean;ai_providers:string[] }>("/api/v1/review-capabilities"), retry:false });
  const userId = useMe().data?.id;
  const [dismissedNow, setDismissed] = useState(false);
  // The id only exists after the client fetch, so the first render matches the static page.
  const dismissed = dismissedNow || !userId || localStorage.getItem(`first-run-dismissed:${userId}`) === "1";

  const projectName = (id: string) => projects.data?.items.find((p) => p.id === id)?.name ?? "Project";
  const latest = latestByProject(reviews.data?.items ?? []);
  const risky = latest.reduce((sum, r) => sum + highRisk(r), 0);
  const connected = integrations.data?.filter((i) => i.status === "active") ?? [];
  const setup = firstRunChecklist({ projects: projects.data?.items.length ?? 0, reviews: reviews.data?.items.length ?? 0, members: members.data?.length ?? 0, hasProvider: capabilities.data?.has_org_provider ?? false });

  return (
    <>
      <PageHeader title={membership?.organization.name ?? "Dashboard"} description="Reviews, risks and recent changes across your projects."
        actions={<Link href="/app/get-started/" className="action bg-brand-600 text-white hover:bg-brand-700"><Plus size={18} aria-hidden />Start a review</Link>} />
      <div className="page-grid">
        {capabilities.data && <div className="panel col-span-full flex flex-wrap items-center justify-between gap-3 p-4"><p>{trialMessage(capabilities.data)}</p><Link className="action soft" href="/app/settings/ai-provider/">Settings → AI provider</Link></div>}
        <div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon={Folder} label="Projects" value={projects.error ? "–" : count(projects.data)} href="/app/projects/" />
            <Stat icon={FileSearch} label="Reviews" value={reviews.error ? "–" : count(reviews.data)} href="/app/reviews/" />
            <Stat icon={AlertTriangle} label="High risks in latest reviews" value={reviews.error ? "–" : reviews.data ? String(risky) : "…"} href="/app/reviews/" />
            <Stat icon={Users} label="Members" value={members.error ? "–" : members.data ? String(members.data.length) : "…"} href="/app/members/" />
          </div>
          <Card title="Latest reviews" actions={<Link className="font-semibold text-link" href="/app/reviews/">View all</Link>}>
            {reviews.isLoading ? <Loading /> : reviews.error ? <ErrorNotice error={reviews.error} /> : !latest.length ? (
              <div className="py-6 text-center">
                <p className="text-[17px] font-semibold">Review your first product</p>
                <p className="mx-auto mb-4 mt-1 max-w-md text-slate-500">Create a project, add requirements or code, and get a report on risks, architecture, cloud and cost.</p>
                <Link href="/app/get-started/" className="action soft">Get started</Link>
              </div>
            ) : (
              <ul className="-mx-2">{latest.slice(0, 5).map((r) => <ReviewRow key={r.id} review={r} name={projectName(r.project_id)} />)}</ul>
            )}
          </Card>
          <Card title="Recent activity" actions={<Link className="font-semibold text-link" href="/app/audit/">Audit log</Link>}>
            {audit.isLoading ? <Loading /> : audit.error ? <ErrorNotice error={audit.error} /> : !audit.data?.items.length ? (
              <p className="text-slate-500">No activity yet.</p>
            ) : (
              <ul className="space-y-1">
                {audit.data.items.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-1">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 dark:bg-slate-800"><Activity size={18} aria-hidden /></span>
                    <span className="flex-1">{sentence(e.action)}</span>
                    <time className="shrink-0 text-xs text-slate-500" dateTime={e.occurred_at}>{fmtDate(e.occurred_at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div>
          {!dismissed && <Card title="Your first steps" actions={<button type="button" aria-label="Dismiss checklist" onClick={() => { setDismissed(true); if (userId) localStorage.setItem(`first-run-dismissed:${userId}`, "1"); }}><X size={18} aria-hidden /></button>}>
            {!setup.length && <p className="text-slate-500">Checking your progress…</p>}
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
          <Card title="Workspaces" actions={<Link className="font-semibold text-link" href="/app/workspaces/">Manage</Link>}>
            {ws.isLoading ? <Loading /> : ws.error ? <ErrorNotice error={ws.error} /> : !ws.data?.items.length ? (
              <p className="text-slate-500">No workspaces yet.</p>
            ) : (
              <ul className="space-y-2">
                {ws.data.items.slice(0, 6).map((w) => {
                  const total = projects.data?.items.filter((p) => p.workspace_id === w.id).length;
                  return (
                    <li key={w.id} className="flex items-center justify-between gap-3">
                      <span className="font-semibold">{w.name}</span>
                      {total != null && !projects.data?.next_cursor && <span className="shrink-0 text-xs text-slate-500">{total} {total === 1 ? "project" : "projects"}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card title="Connected services" actions={<Link className="font-semibold text-link" href="/app/integrations/">Manage</Link>}>
            {integrations.isLoading ? <Loading /> : integrations.error ? <ErrorNotice error={integrations.error} /> : !connected.length ? (
              <p className="text-slate-500">Nothing connected. You can still upload code or use a public repository.</p>
            ) : (
              <ul className="space-y-2">{connected.slice(0, 6).map((i) => <li key={i.id}><span className="font-semibold">{i.display_name}</span> <span className="text-xs text-slate-500">{sentence(i.provider)}</span></li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
