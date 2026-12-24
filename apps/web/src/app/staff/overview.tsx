import { useQuery } from "@tanstack/react-query";
import { Activity, Building2, ClipboardList, Folder, Users, TriangleAlert } from "lucide-react";
import { Card, ErrorNotice, Loading, fmtDate, sentence } from "@/components/ui";
import { api } from "@/lib/api";
import { describe } from "./describe";
import type { Row } from "./actions";
import { IconTile } from "@/components/StatTiles";

const tiles = [
  ["organizations", "Organizations", Building2, "amber", "organizations"], ["users", "Users", Users, "purple", "users"],
  ["projects", "Projects", Folder, "green", null], ["reviews", "Reviews", Activity, "blue", "jobs"],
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

export function Overview({ actor }: { actor: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", actor, "overview"], queryFn: () => api<Record<string, number>>("/api/v1/staff/overview", {org:false}),
    retry: false, gcTime: 0,
  });
  return <>
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> :
      !data ? <Loading/> : <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map(([key, label, Icon, tone, view]) => {
          const body = <>
            <IconTile icon={Icon} tone={key.startsWith("failures") && (data[key] ?? 0) > 0 ? tone : "slate"} />
            <span className="min-w-0">
              <span className="block text-2xl font-bold leading-7 tabular-nums">{data[key]?.toLocaleString() ?? "Not recorded"}</span>
              <span className="block text-xs text-slate-500">{label}</span>
            </span>
          </>;
          const look = "panel flex h-full w-full items-center gap-3 p-3 sm:p-4";
          return <li key={key}>{view ? <a href={"#" + view} className={look + " hover:bg-hover"}>{body}</a> : <div className={look}>{body}</div>}</li>;
        })}
      </ul>}
    <div className="mt-3 grid items-start gap-3 md:grid-cols-3">
      {feeds.map(([view,title,empty]) => <Feed key={view} view={view} title={title} empty={empty} actor={actor}/>)}
    </div>
  </>;
}
