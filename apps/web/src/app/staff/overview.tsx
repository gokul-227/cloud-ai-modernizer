import { useQuery } from "@tanstack/react-query";
import { Activity, Building2, ClipboardList, Folder, Users, TriangleAlert } from "lucide-react";
import { Card, ErrorNotice, Loading, fmtDate } from "@/components/ui";
import { api } from "@/lib/api";
import type { Row } from "./actions";
import { CloudIllustration } from "@/components/CloudIllustration";

const tiles = [
  ["organizations", "Organizations", Building2], ["users", "Users", Users],
  ["projects", "Projects", Folder], ["reviews", "Reviews", Activity],
  ["failures_24h", "Failures in 24 hours", TriangleAlert], ["failures_30d", "Failures in 30 days", TriangleAlert],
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

/** "organizations.suspend" reads as "Organizations: suspend". The audit page keeps the exact action name. */
const readable = (action: string) => {
  const text = action.replace(".", ": ").replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function Feed({ view, title, empty, actor }: { view: string; title: string; empty: string; actor: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", actor, "recent", view], queryFn: ({signal}) => recent(view, signal),
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  return <Card title={title} actions={<a className="font-semibold text-link" href={"#"+view}>View all</a>}>
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> :
      !data ? <Loading/> : !data.length ? <div className="rounded-lg bg-slate-50 p-3 text-center dark:bg-slate-800"><CloudIllustration tone="orange" scene="audit"/><p className="font-medium">{empty}</p><p className="mt-1 text-xs text-slate-500">New platform records will appear here as they are created.</p></div> :
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {data.map(row => <li key={row.id} className="flex items-start gap-2 py-2">
          <span className={`grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white ${view === "jobs" ? "from-rose-500 to-red-500" : view === "audit" ? "from-teal-500 to-cyan-500" : "from-amber-500 to-orange-500"}`}>{view === "jobs" ? <TriangleAlert size={18}/> :
            view === "audit" ? <ClipboardList size={18}/> : <Building2 size={18}/>}</span>
          <div>
            {view === "organizations" ? <a className="font-semibold text-link" href={"#organizations/"+row.id}>{row.name}</a> :
              <strong>{row.name ?? readable(String(row.action))}</strong>}
            <p className="text-xs text-slate-500">{fmtDate(String(row.created_at ?? row.occurred_at))}</p>
            {view !== "organizations" && <p className="break-all text-xs text-slate-500">{String(row.target ?? row.id)}</p>}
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
    <div className="mb-3 grid gap-3 sm:grid-cols-3">
      <div className="panel flex items-center gap-3 p-3"><span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br text-white from-blue-500 to-cyan-400"><Activity size={20}/></span><div><p className="text-xs text-slate-500">Recent failed jobs</p><p className="text-sm font-semibold">Latest platform events</p></div></div>
      <div className="panel flex items-center gap-3 p-3"><span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br text-white from-violet-500 to-indigo-500"><Building2 size={20}/></span><div><p className="text-xs text-slate-500">Organization directory</p><p className="text-sm font-semibold">Search and inspect records</p></div></div>
      <div className="panel flex items-center gap-3 p-3"><span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br text-white from-amber-500 to-orange-500"><ClipboardList size={20}/></span><div><p className="text-xs text-slate-500">Audit trail</p><p className="text-sm font-semibold">Changes include a reason</p></div></div>
    </div>
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> :
      !data ? <Loading/> : <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map(([key,label,Icon], index) => <div key={key} className="panel p-3">
          <dt className="flex items-center gap-2 text-xs font-semibold text-slate-500"><span className={`grid size-9 place-items-center rounded-xl bg-gradient-to-br text-white ${["from-blue-500 to-cyan-400", "from-violet-500 to-indigo-500", "from-emerald-500 to-teal-500", "from-teal-500 to-cyan-500", "from-amber-500 to-orange-500", "from-rose-500 to-red-500"][index]}`}><Icon size={18} className="shrink-0" aria-hidden/></span>{label}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums">{data[key]?.toLocaleString() ?? "Not recorded"}</dd>
        </div>)}
      </dl>}
    <div className="mt-3 grid items-start gap-3 md:grid-cols-3">
      {feeds.map(([view,title,empty]) => <Feed key={view} view={view} title={title} empty={empty} actor={actor}/>)}
    </div>
  </>;
}
