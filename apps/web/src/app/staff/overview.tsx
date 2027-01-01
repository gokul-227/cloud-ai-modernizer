import { useQuery } from "@tanstack/react-query";
import { Activity, Building2, ClipboardList, Folder, Users, TriangleAlert } from "lucide-react";
import { Card, ErrorNotice, Loading, fmtDate, sentence } from "@/components/ui";
import { api } from "@/lib/api";
import { describe } from "./describe";
import type { Row } from "./actions";
import { IconTile } from "@/components/StatTiles";

const tiles = [
  ["organizations", "Organizations", Building2, "teal", "organizations"], ["users", "Users", Users, "purple", "users"],
  ["projects", "Projects", Folder, "blue", null], ["reviews", "Reviews", Activity, "gold", "jobs"],
  ["failures_24h", "Failures in 24 hours", TriangleAlert, "amber", "jobs"], ["failures_30d", "Failures in 30 days", TriangleAlert, "red", "jobs"],
] as const;
const feeds = [
  ["jobs", "Latest failed jobs", "No failed jobs."], ["organizations", "Newest organizations", "No organizations yet."],
  ["audit", "Recent audit events", "No platform audit events yet."],
] as const;

async function recent(view: string, signal: AbortSignal) {
  let rows: Row[] = [];
  for (let page = 1; ; page++) {
    signal.throwIfAborted();
    const result = await api<{items: Row[]; more: boolean}>(
      `/api/v1/staff/${view}?page=${page}&q=${view === "jobs" ? "failed" : ""}`, { org: false });
    if (view !== "organizations") return result.items.slice(0, 5);
    // The directory is alphabetical. Keep only the newest five across all pages.
    rows = rows.concat(result.items).sort((a,b) =>
      Date.parse(String(b.created_at)) - Date.parse(String(a.created_at))).slice(0,5);
    if (!result.more) return rows;
  }
}

function Feed({ view, title, empty, actor }: { view: string; title: string; empty: string; actor: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", actor, "recent", view], queryFn: ({signal}) => recent(view, signal),
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  return <Card title={title} actions={<a className="font-semibold text-link" href={"#"+view}>View all</a>}>
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> :
      !data ? <Loading/> : !data.length ? <div className="rounded-lg bg-slate-50 p-3 text-center dark:bg-slate-800"><p className="font-medium">{empty}</p><p className="mt-1 text-xs text-slate-500">New platform records will appear here as they are created.</p></div> :
      <ul className="divide-y divide-divider">
        {data.map(row => <li key={row.id} className="flex items-start gap-2 py-2">
          <span className={`grid size-9 shrink-0 place-items-center rounded-full ${view === "jobs" ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-pressed text-fg-muted"}`}>{view === "jobs" ? <TriangleAlert size={18}/> :
            view === "audit" ? <ClipboardList size={18}/> : <Building2 size={18}/>}</span>
          <div>
            {view === "organizations" ? <a className="font-semibold text-link" href={"#organizations/"+row.id}>{row.name}</a> :
              <strong>{row.name ?? describe(row)}</strong>}
            <p className="text-xs text-slate-500">{fmtDate(String(row.created_at ?? row.occurred_at))}</p>
            {view === "jobs" && <p className="text-xs text-slate-500">{sentence(String(row.status ?? ""))}{row.error_code ? ` · ${String(row.error_code)}` : ""} · <span className="font-mono">{String(row.id).slice(0, 8)}</span></p>}
            {view === "audit" && <>{row.reason ? <p className="text-xs text-fg">{String(row.reason)}</p> : null}<p className="break-all font-mono text-xs text-slate-500">{String(row.target ?? "")}</p></>}
          </div>
        </li>)}
      </ul>}
  </Card>;
}

type Funnel = { steps: string[]; weeks: { week: string; counts: Record<string, number> }[] };
const STEP_LABELS: Record<string, string> = {
  signup_completed: "Sign-ups", organization_created: "Organizations created", onboarding_completed: "First source added", review_started: "Reviews started",
  review_completed: "Reviews completed", report_exported: "Reports exported", share_created: "Share links created",
};

/** Weekly counts of first-party product events (ids only, no content), newest week first. */
export function FunnelCard({ actor }: { actor: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", actor, "funnel"], queryFn: () => api<Funnel>("/api/v1/staff/funnel", { org: false }),
    retry: false, gcTime: 0,
  });
  const [current, previous] = data?.weeks ?? [];
  return <Card title="Weekly funnel">
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> : !data || !current ? <Loading /> : <>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {data.steps.map((step) => {
          const now = current.counts[step] ?? 0;
          const before = previous?.counts[step] ?? 0;
          return <li key={step} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
            <span className="block text-xl font-bold tabular-nums">{now.toLocaleString()}</span>
            <span className="block text-xs text-fg-muted">{STEP_LABELS[step] ?? sentence(step)}</span>
            <span className="block text-xs text-fg-muted">Last week: {before.toLocaleString()}</span>
          </li>;
        })}
      </ol>
      <p className="mt-2 text-xs text-fg-muted">Week starting {current.week} (UTC). Counts come from recorded product events only; nothing is estimated.</p>
    </>}
  </Card>;
}

export function Overview({ actor }: { actor: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", actor, "overview"], queryFn: () => api<Record<string, number>>("/api/v1/staff/overview", {org:false}),
    retry: false, gcTime: 0,
  });
  const failed = data?.failures_24h ?? 0;
  return <>
    {data && <a href={failed ? "#jobs" : "#audit"} data-stat={failed ? "red" : "green"} className="lift mb-3 flex items-center gap-3 rounded-[28px] p-4 sm:p-5">
      <IconTile icon={failed ? TriangleAlert : ClipboardList} tone={failed ? "red" : "green"} />
      <span className="min-w-0">
        <span className="block text-[1.625rem] font-bold leading-tight">{failed ? `${failed.toLocaleString("en-US")} failed review ${failed === 1 ? "job" : "jobs"} in the last 24 hours` : "Nothing needs you right now"}</span>
        <span className="block text-fg-muted">{failed ? "Open review jobs to see each error and the organization it belongs to." : "No review job failed in the last 24 hours. The platform audit shows the latest staff decisions."}</span>
      </span>
    </a>}
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> :
      !data ? <Loading/> : <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map(([key, label, Icon, tone, view]) => {
          const body = <>
            <IconTile icon={Icon} tone={key.startsWith("failures") && (data[key] ?? 0) > 0 ? tone : "slate"} />
            <span className="min-w-0">
              <span className="block text-2xl font-bold leading-7 tabular-nums">{data[key]?.toLocaleString() ?? "Not recorded"}</span>
              <span className="block text-xs text-fg-muted">{label}</span>
            </span>
          </>;
          const alarm = key.startsWith("failures");
          const look = "flex h-full w-full items-center gap-3 p-3 sm:p-4";
          const stat = alarm ? ((data[key] ?? 0) > 0 ? "red" : "green") : tone;
          return <li key={key}>{view ? <a href={"#" + view} data-stat={stat} className={look + " lift"}>{body}</a> : <div data-stat={stat} className={look}>{body}</div>}</li>;
        })}
      </ul>}
    <div className="mt-3"><FunnelCard actor={actor} /></div>
    <div className="mt-3 grid items-start gap-3 md:grid-cols-3">
      {feeds.map(([view,title,empty]) => <Feed key={view} view={view} title={title} empty={empty} actor={actor}/>)}
    </div>
  </>;
}
