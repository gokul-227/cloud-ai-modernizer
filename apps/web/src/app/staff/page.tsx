"use client";

import { Art } from "@/components/Art";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Building2, ChartColumn, TrendingUp, ClipboardList, Flag, House, LogOut, Menu, Moon, Search, ShieldCheck, Sun, Users, X } from "lucide-react";
import Link from "next/link";
import { Overview } from "./overview";
import { GrowthView } from "./growth";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Brand } from "@/components/Brand";
import { Dialog } from "@/components/Dialog";
import { Button, Card, ErrorNotice, Input, Loading, Badge, Table, Td, fmtDate, sentence } from "@/components/ui";
import { api, ApiError, session } from "@/lib/api";
import { CONTEXT_VIEWS, Context } from "./context";
import { describe } from "./describe";
import { Actions, type Actor, type Row } from "./actions";

const sections = [
  ["overview", "Overview", House], ["growth", "Growth", TrendingUp], ["organizations", "Organizations", Building2],
  ["users", "Users", Users], ["jobs", "Review jobs", Activity], ["usage", "Usage", ChartColumn],
  ["flags", "Feature flags", Flag], ["operators", "Staff access", ShieldCheck], ["audit", "Platform audit", ClipboardList],
] as const;
const prompts: Record<string, string> = {
  organizations: "Organization name or ID", users: "Exact email or user ID", usage: "Organization name or ID",
  audit: "Action, actor ID or target", operators: "Staff role or user ID",
};
/** Shorter names under the phone tab icons, so each fits a fifth of a 320px screen; the full name stays the accessible name. */
const TAB_LABEL: Record<string, string> = { organizations: "Orgs", jobs: "Jobs" };
const labels: Record<string, string> = {
  name: "Name", email: "Email", action: "Action", organizations: "Organizations", failures_24h: "Failures in 24 hours", failures_30d: "Failures in 30 days",
  duration_seconds: "Duration", id: "ID", last_activity: "Last activity", disabled_at: "Staff access",
  suspended: "Account status", model_calls: "AI calls this month", model_tokens: "AI tokens this month", platform_calls: "On platform AI",
  created_at: "Created", occurred_at: "Time", role: "Role", status: "Status", reviews: "Reviews",
  actor: "Actor", target: "Target", reason: "Reason", enabled: "Enabled", error_code: "Error code",
};
const notes: Record<string, string> = {
  organizations: "Find an organization, see its details and suspend or restore it. Every change needs a reason.",
  users: "Look up a person by exact email or user ID. Email addresses stay hidden until you give a reason.",
  jobs: "Product review jobs across all organizations, newest first.",
  usage: "Reviews and AI use for each organization. AI counts cover the current calendar month (UTC) from the usage ledger. Not recorded means no data, not zero.",
  flags: "Switch platform features on or off for everyone. Changes are recorded in the platform audit.",
  operators: "People with staff access. Only the owner can add, change or remove staff.",
  audit: "Platform events: who did what, to what, when and why.",
  growth: "Sign-ups, activation, retention, sources and feature use, counted from this platform's own records.",
};
const root = "/api/v1/staff/";
type Results = { items: Row[]; more: boolean };

function format(key: string, value: unknown): string {
  if (key === "disabled_at") return value ? "Disabled" : "Active";
  if (key === "suspended") return value ? "Suspended" : "Active";
  if (key === "enabled") return value ? "On" : "Off";
  if (key === "error_code" && !value) return "None";
  if (key === "integrations" || (key === "organizations" && typeof value !== "number")) {
    if (!value) return "None";
    if (Array.isArray(value)) return value.length ? value.join(", ") : "None";
    const names: Record<string, string> = { github: "GitHub", gitlab: "GitLab", slack: "Slack", jira: "Jira", linear: "Linear", aws: "AWS", azure: "Azure", gcp: "Google Cloud" };
    return Object.entries(value).map(([provider, count]) => `${names[provider] ?? sentence(provider)} (${count})`).join(", ");
  }
  if (key === "error_code") return sentence(String(value).toLowerCase());
  if (key === "role") return sentence(String(value));
  if (value == null) return "Not recorded";
  if (key === "duration_seconds") {
    const seconds = Number(value);
    return seconds < 60 ? `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
  }
  if (key.endsWith("_at") || key === "last_activity") return fmtDate(String(value));
  if (typeof value === "number") return value.toLocaleString("en-US");
  return String(value);
}

const columns: Record<string, string[]> = {
  organizations: ["name","created_at","suspended"],
  users: ["email","suspended"],
  operators: ["email","role","created_at","suspended","disabled_at"],
  jobs: ["name","created_at","status","duration_seconds","error_code"],
  usage: ["name","reviews","model_calls","model_tokens","platform_calls"],
  audit: ["action","occurred_at","actor","target","reason"],
  flags: ["name","enabled"],
};
const options: Record<string,string[]> = {
  organizations: ["Active","Suspended"], users: ["Active","Suspended"],
  jobs: ["queued","running","completed","failed"], operators: ["Active","Disabled"],
  usage: ["With reviews","No reviews"], audit: ["Today","Last 7 days"],
};

function matches(row: Row, choice: string, view: string) {
  if (!choice) return true;
  if (view === "usage") return Boolean(row.reviews) === (choice === "With reviews");
  if (view === "audit") {
    const start = new Date();
    start.setHours(0,0,0,0);
    if (choice === "Last 7 days") start.setDate(start.getDate()-6);
    return Date.parse(String(row.occurred_at)) >= start.getTime();
  }
  return Boolean(view === "operators" ? row.disabled_at : row.suspended) === (choice !== "Active");
}

function cell(row: Row, key: string) {
  if (key === "action") return <span title={String(row.action)}>{describe(row)}</span>;
  if ((key === "actor" || key === "target") && typeof row[key] === "string") {
    const full = String(row[key]);
    const short = full.replace(/\b([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "$1…");
    return <span title={full} className={key === "actor" ? "font-mono text-sm" : undefined}>{short}</span>;
  }
  if (key.endsWith("_at") && key !== "disabled_at" && row[key]) return <span className="xl:whitespace-nowrap">{fmtDate(String(row[key]))}</span>;
  if (key === "duration_seconds" && row[key] == null && ["queued", "running"].includes(String(row.status))) return <span className="text-fg-muted">In progress</span>;
  if (key === "error_code" && !row[key]) return <span className="text-fg-muted">None</span>;
  const value = format(key,row[key]);
  if (value === "Not recorded") return <span className="text-fg-muted">Not recorded</span>;
  if (["status","suspended","disabled_at","enabled"].includes(key)) {
    const tone = ["failed","Suspended","Disabled"].includes(value) ? "red" :
      ["Active","completed","On"].includes(value) ? "green" : "slate";
    return <Badge tone={tone}>{sentence(value)}</Badge>;
  }
  return value;
}

function Detail({actor,view,id}: {actor: Actor; view: string; id: string}) {
  const panel = useRef<HTMLDialogElement>(null);
  const cache = useQueryClient();
  useLayoutEffect(() => {
    const node = panel.current!;
    if (node.showModal) node.showModal();
    else node.open = true;
    return () => node.close?.();
  }, []);
  const close = () => { location.hash = view; };
  const {data,error,refetch} = useQuery({
    queryKey: ["staff",actor.id,view,id], gcTime: 0, retry:false,
    queryFn: () => api<Row>(root+view+"/"+id,{org:false}),
  });
  return <dialog ref={panel} className="detail-panel" aria-labelledby="detail-title"
    onCancel={event => {
      // React also delivers cancel events from the confirmation dialogs nested in this panel.
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      close();
    }}>
    <div className="relative mb-4 flex min-h-11 items-center justify-center px-12">
      <h2 id="detail-title" className="text-xl font-bold">{view === "users" ? "User" : "Organization"} details</h2>
      <button className="round-control absolute right-0" aria-label="Close" onClick={close}><X/></button>
    </div>
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> :
      !data ? <Loading/> : <>
        <strong className="text-lg">{data.name ?? data.email}</strong>
        <dl className="my-4 divide-y divide-divider">
          {Object.keys(data).filter(key => !["name","email"].includes(key)).map(key =>
            <div key={key} className="grid grid-cols-[36%_1fr] gap-2 py-2">
              <dt className="text-slate-500 first-letter:uppercase">{labels[key] ?? key.replaceAll("_"," ")}</dt>
              <dd className={key === "id" ? "break-all font-mono text-sm" : undefined}>{cell(data,key)}</dd>
            </div>)}
        </dl>
      </>}
    <div className="flex flex-wrap items-start gap-2">
      {data && !error && <Actions view={view} row={data} actor={actor} refresh={() => cache.invalidateQueries({queryKey:["staff",actor.id]})}/>}
      <a className="action bg-pressed" href={"#"+view}>Back to list</a>
    </div>
  </dialog>;
}

function Records({ view, actor, initial }: { view: string; actor: Actor; initial: string }) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState(initial);
  const [term,setTerm] = useState(initial);
  const [choice,setChoice] = useState("");
  const jobs = view === "jobs";
  const directory = view === "users" || view === "organizations";
  const controls = directory || view === "flags" || (view === "operators" && actor.role === "owner");
  const { data, error, refetch } = useQuery({
    queryKey: ["staff",actor.id,view,page,q], gcTime: 0, retry:false,
    queryFn: (): Promise<Results> => view === "users"
      ? api(root+"users/search",{org:false,body:{q,page}})
      : api(root+view+"?"+new URLSearchParams({q,page:String(page)}),{org:false}),
  });
  const rows = error ? undefined : data?.items.filter(row => jobs
    ? [row.name,row.id,row.error_code].some(v => v?.toString().toLowerCase().includes(term.trim().toLowerCase()))
    : matches(row,choice,view));
  const keys = columns[view];
  const head = keys.map(key => {
    if (key === "name" && (jobs || view === "usage")) return "Organization";
    if (key === "name" && view === "flags") return "Feature";
    return labels[key] ?? key.replaceAll("_"," ");
  });
  const prompt = jobs ? "Name or job ID on this page" : prompts[view];
  return <Card>
    {prompt && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <form className="flex w-full max-w-md items-center gap-2" onSubmit={event => {
        event.preventDefault();
        if (!jobs) {setPage(1); setQ(term.trim());}
      }}>
        <Input type="search" className="rounded-full! bg-field!" value={term} aria-label={prompt} placeholder={prompt} maxLength={320}
          onChange={event => {
            setTerm(event.target.value);
            if (!jobs && !event.target.value) {setPage(1); setQ("");}
          }}/>
        {!jobs && <Button><Search size={18}/>Search</Button>}
      </form>
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-xs text-slate-500">{jobs ? "Job status" : "On this page"}</span>
        {["",...options[view]].map(value => <button key={value} aria-pressed={(jobs ? q : choice) === value}
          className="action rounded-full! bg-pressed aria-pressed:soft"
          onClick={() => {if (jobs) {setPage(1); setQ(value);} else setChoice(value);}}>{sentence(value || "All")}</button>)}
      </div>
    </div>}
    <Table responsive head={controls ? [...head,"Actions"] : head}>
      {rows?.map((row,index) => <tr key={row.id ?? index}>
        {keys.map((key,i) => <Td key={key} label={head[i]} className={i ? "" : "w-1/4 max-md:w-auto"}>
          {i ? cell(row,key) : <>
            <strong>{view === "flags" ? "New report links" : cell(row,key)}</strong>
            {row.id != null && <p className={"text-xs text-slate-500" + (CONTEXT_VIEWS.includes(view) ? "" : " xl:whitespace-nowrap")}>{view === "audit" ? `Event #${row.id}` : row.id}</p>}
          </>}
        </Td>)}
        {controls && <Td>{directory ?
          <a href={`#${view}/${row.id}`} className="action soft">View details</a> :
          <Actions view={view} row={row} actor={actor} refresh={refetch}/>}</Td>}
      </tr>)}
    </Table>
    {error ? <ErrorNotice error={error} onRetry={() => refetch()} /> :
      !data ? <Loading/> : !rows?.length && <div className="space-y-2 py-4 text-center">
        <p>No results found.</p>
        {term || q || choice ? <Button variant="secondary" onClick={() => {
          setTerm(""); setQ(""); setChoice(""); setPage(1);
        }}>Clear filters</Button> : <Button variant="secondary" onClick={() => refetch()}>Refresh</Button>}
      </div>}
    {prompt && <div className="mt-3 flex items-center justify-between gap-1">
      <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page-1)}>Previous</Button>
      <span aria-live="polite">Page {page}</span>
      <Button variant="secondary" disabled={!data?.more || !!error} onClick={() => setPage(page+1)}>Next</Button>
    </div>}
  </Card>;
}

function subscribe(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

function toggleTheme() {
  const dark = document.documentElement.classList.toggle("dark");
  localStorage.setItem("acf.theme", dark ? "dark" : "light");
}

export default function StaffPage() {
  const [sectionQuery, setSectionQuery] = useState("");
  const [lookup, setLookup] = useState({ search: "", revision: 0 });
  const cache = useQueryClient();
  const hash = useSyncExternalStore(subscribe, () => location.hash.slice(1), () => "");
  const [section, target] = hash.split("/");
  const [view, title] = sections.find(([key]) => key === section) ?? sections[0];
  const id = ["users","organizations"].includes(view) && /^[a-f0-9-]{36}$/i.test(target) ? target : undefined;
  const { data: actor, error, refetch } = useQuery({
    queryKey: ["staff-session"], queryFn: () => api<Actor>(root+"me",{org:false}),
    retry: false, gcTime: 0, staleTime: 0, refetchInterval: 60000,
  });
  if (error) return <main className="mx-auto mt-8 max-w-lg space-y-4 p-4"><div className="flex items-center gap-2"><Brand /></div><h1 className="text-2xl font-bold">Staff console</h1><Card>
    {error instanceof ApiError && error.status === 404 ? <p>Page not found.</p> :
      <ErrorNotice error={error} onRetry={() => refetch()} />}
    <p className="mt-1 text-fg-muted">If you expected to see it, sign in with your staff account.</p>
    <div className="mt-4 flex flex-wrap gap-2"><Link href="/app/dashboard/" className="action bg-brand-600 text-white">Open your dashboard</Link><Link href="/login/" className="action soft">Sign in</Link></div>
  </Card></main>;
  if (!actor) return <Loading />;
  const groups: [string, string[]][] = [["", ["overview", "growth"]], ["People", ["organizations", "users", "operators"]], ["Operations", ["jobs", "usage", "flags"]], ["Security", ["audit"]]];
  const entry = (key: string) => sections.find(([k]) => k === key)!;
  const link = (key: string, rail: boolean, close?: () => void) => {
    const [, label, Icon] = entry(key);
    return <a key={key} href={"#"+key} aria-label={label} title={label} onClick={close} aria-current={key===view ? "page" : undefined}
      className={rail ? "flex min-h-11 items-center gap-3 rounded-lg px-2 py-1 font-semibold hover:bg-hover aria-[current=page]:bg-tint aria-[current=page]:text-link" :
        "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-fg-muted aria-[current=page]:text-link"}>
      <span className={rail ? "grid size-9 shrink-0 place-items-center rounded-full bg-pressed text-fg [[aria-current=page]_&]:bg-brand-600 [[aria-current=page]_&]:text-white" : "grid place-items-center"}><Icon size={rail ? 18 : 22} aria-hidden /></span>{rail ? label : <span aria-hidden className="max-w-full truncate px-1 text-micro font-semibold">{TAB_LABEL[key] ?? label}</span>}
    </a>;
  };
  const matches = groups.map(([group, keys]) => ({
    group,
    keys: keys.filter(key => (group + " " + entry(key)[1]).toLowerCase().includes(sectionQuery.trim().toLowerCase())),
  })).filter(group => group.keys.length);
  const rail = (close?: () => void) => <nav aria-label={close ? "All sections" : "Staff sections"} className="space-y-3">
    <Input type="search" className="rounded-full! bg-field!" aria-label="Search staff sections"
      placeholder="Search staff sections" value={sectionQuery} onChange={event => setSectionQuery(event.target.value)} />
    {!matches.length && <p role="status" className="p-2 text-fg-muted">No matching sections</p>}
    {matches.map(({ group, keys }) => <div key={group || "top"}>{group && <h2 className="mb-1 px-2 text-xs font-semibold text-fg-muted">{group}</h2>}{keys.map(key => link(key, true, close))}</div>)}
    <p className="border-t border-divider px-2 pt-3 text-xs text-fg-muted">Billing is switched off during launch</p>
  </nav>;
  const quick = ["overview", "organizations", "users", "jobs"];
  return <>
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 bg-surface px-2 shadow-[0_2px_4px_rgba(0,0,0,.1)] sm:px-4">
      <Link href="/app/dashboard/" aria-label="Back to AI Software Modernizer" className="max-xl:[&_span]:text-[0px] max-xl:[&_span]:gap-0"><Brand /></Link>
      <strong className="whitespace-nowrap rounded-md bg-tint px-2 py-1 text-sm text-link max-sm:hidden">Staff console</strong><strong className="rounded-md bg-tint px-2 py-1 text-sm text-link sm:hidden">Staff</strong>
      <Dialog title="Find a user" trigger={open => <button onClick={open} aria-label="Find a user" className="round-control"><Search size={20} /></button>}>
        {close => <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          const search = String(new FormData(event.currentTarget).get("search")).trim();
          if (!search) return;
          close();
          event.currentTarget.reset();
          setLookup({ search, revision: lookup.revision + 1 });
          location.hash = "users";
        }}>
          <Input name="search" aria-label="User email or ID" placeholder="Exact email or user ID" maxLength={320} required />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={close}>Cancel</Button><Button>Search</Button></div>
        </form>}
      </Dialog>
      <span className="flex-1"/>
      <span className="ml-auto hidden rounded bg-pressed px-2 py-0.5 text-xs font-semibold capitalize sm:inline">{actor.role}</span>
      <span className="round-control font-bold text-link" title={actor.role} aria-label={actor.role}>{actor.role[0].toUpperCase()}</span>
      <button className="round-control" aria-label="Sign out" onClick={async () => {
        await session.logout();
        session.setOrg(null);
        cache.clear();
        location.replace("/login/");
      }}><LogOut size={20} /></button>
      <button onClick={toggleTheme} aria-label="Toggle colour theme" className="round-control"><Moon size={20} className="dark:hidden" /><Sun size={20} className="hidden dark:block" /></button>
    </header>
    <div className="mx-auto flex max-w-[1600px] gap-4 p-3 lg:p-5 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <aside className="sticky top-[4.75rem] hidden h-[calc(100dvh-6rem)] w-[320px] shrink-0 overflow-auto rounded-lg bg-surface p-2 shadow-card lg:block">{rail()}</aside>
      <main className="flex min-h-[calc(100dvh-6rem)] flex-1 flex-col gap-3">
        <div data-page-head className="head-surface flex items-center justify-between gap-4 overflow-hidden rounded-lg px-4 py-4 shadow-card sm:px-5">
          <div><p className="text-xs font-semibold text-fg-muted">Platform operations</p><h1 className="text-2xl font-bold">{title}</h1>
            <p className="mt-1 max-w-3xl text-sm text-fg-muted">{view === "overview" ? "Platform activity and service health. Sensitive changes require a reason and are recorded in the platform audit." : notes[view]}</p></div>
          <Art scene={view === "overview" || view === "growth" ? "overview" : view === "audit" ? "audit" : view === "users" || view === "operators" ? "members" : view === "organizations" ? "workspaces" : "security"} size={150} className="-my-3 hidden shrink-0 md:block" />
        </div>
        {view === "overview" ? <Overview actor={actor.id}/> : view === "growth" ? <GrowthView actor={actor.id}/> : <div className={CONTEXT_VIEWS.includes(view) ? "page-grid" : "min-w-0"}>
          <div><Records initial={view === "users" ? lookup.search : ""} key={actor.id+view+lookup.revision} view={view} actor={actor} /></div>
          {CONTEXT_VIEWS.includes(view) && <Context view={view} actor={actor.id}/>}
        </div>}
        {id && <Detail key={id} actor={actor} view={view} id={id}/>}
      </main>
    </div>
    <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-30 flex bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_2px_rgba(0,0,0,.15)] lg:hidden">
      {quick.map(key => link(key, false))}
      <Dialog title="Staff" trigger={open => <button className={"flex h-14 flex-1 items-center justify-center " + (quick.includes(view) ? "text-fg-muted" : "text-link")} aria-label="All sections" onClick={open}><span className="flex flex-col items-center gap-0.5"><Menu size={22} aria-hidden /><span aria-hidden className="text-micro font-semibold">Menu</span></span></button>}>
        {close => rail(close)}
      </Dialog>
    </nav>
  </>;
}
