import { useQuery } from "@tanstack/react-query";
import { Activity, Building2, ClipboardList, Folder, Users, TriangleAlert } from "lucide-react";
import { Button, Card, ErrorNotice, Loading, fmtDate } from "@/components/ui";
import { api } from "@/lib/api";
import type { Row } from "./actions";

const tiles = [
  ["organizations", "Organisations", Building2], ["users", "Users", Users],
  ["projects", "Projects", Folder], ["reviews", "Reviews", Activity],
  ["failures_24h", "Failures in 24 hours", TriangleAlert], ["failures_30d", "Failures in 30 days", TriangleAlert],
] as const;
const feeds = [
  ["jobs", "Latest failed jobs", "No failed jobs."], ["organizations", "Newest organisations", "No organisations yet."],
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
    {error ? <><ErrorNotice error={error}/><Button onClick={() => refetch()}>Try again</Button></> :
      !data ? <Loading/> : !data.length ? <p className="text-slate-500">{empty}</p> :
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {data.map(row => <li key={row.id} className="flex items-start gap-2 py-2">
          <span className="round-control">{view === "jobs" ? <TriangleAlert size={18}/> :
            view === "audit" ? <ClipboardList size={18}/> : <Building2 size={18}/>}</span>
          <div>
            {view === "organizations" ? <a className="font-semibold text-link" href={"#organizations/"+row.id}>{row.name}</a> :
              <strong>{row.name ?? String(row.action)}</strong>}
            <p className="text-xs text-slate-500">{fmtDate(String(row.created_at ?? row.occurred_at))}</p>
            {view !== "organizations" && <p className="text-xs">{String(row.target ?? row.id)}</p>}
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
    {error ? <><ErrorNotice error={error}/><Button onClick={() => refetch()}>Try again</Button></> :
      !data ? <Loading/> : <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map(([key,label,Icon]) => <div key={key} className="panel p-3">
          <dt className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Icon size={18} className="shrink-0 text-link"/>{label}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums">{data[key]?.toLocaleString() ?? "Not recorded"}</dd>
        </div>)}
      </dl>}
    <div className="grid flex-1 gap-3 md:grid-cols-3">
      {feeds.map(([view,title,empty]) => <Feed key={view} view={view} title={title} empty={empty} actor={actor}/>)}
    </div>
  </>;
}
