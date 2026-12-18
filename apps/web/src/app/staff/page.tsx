"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Building2, ChartColumn, ClipboardList, Flag, House, LogOut, Menu, Moon, Search, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Brand } from "@/components/Brand";
import { Dialog } from "@/components/Dialog";
import { Button, Card, ErrorNotice, Input, Loading, Select } from "@/components/ui";
import { api, ApiError, session } from "@/lib/api";
import { Actions, type Actor, type Row } from "./actions";

const sections = [
  ["overview", "Overview", House], ["organizations", "Organisations", Building2],
  ["users", "Users", Users], ["jobs", "Review jobs", Activity], ["usage", "Usage", ChartColumn],
  ["flags", "Feature flags", Flag], ["operators", "Staff access", ShieldCheck], ["audit", "Platform audit", ClipboardList],
] as const;
const prompts: Record<string, string> = {
  organizations: "Organisation name or ID", users: "Exact email or user ID", usage: "Organisation name or ID",
  audit: "Action, actor ID or target", operators: "Staff role or user ID",
};
const labels: Record<string, string> = {
  organizations: "Organisations", failures_24h: "Failures in 24 hours", failures_30d: "Failures in 30 days",
  duration_seconds: "Duration (seconds)", id: "ID", last_activity: "Last activity", disabled_at: "Staff access",
  suspended: "Account status", model_calls: "Model calls", model_tokens: "Model tokens",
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
    if (Array.isArray(value)) return value.join(", ");
    return Object.entries(value).map(([provider, count]) => `${provider} (${count})`).join(", ");
  }
  if (value == null) return "Not recorded";
  if (key.endsWith("_at") || key === "last_activity") return new Date(String(value)).toLocaleString();
  return String(value);
}

function Records({ view, id, actor, initial }: { view: string; id?: string; actor: Actor; initial: string }) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState(initial);
  const filter = (value: string) => { setPage(1); setQ(value); };
  const directory = view === "users" || view === "organizations";
  const overview = view === "overview";
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", actor.id, view, id, page, q], gcTime: 0, retry: false,
    queryFn: async (): Promise<Results> => {
      if (id || overview) {
        const item = await api<Row>(root + view + (id ? "/" + id : ""), { org: false });
        return { items: [item], more: false };
      }
      if (view === "users") return api(root + "users/search", { org: false, body: { q, page } });
      return api(root + view + "?" + new URLSearchParams({ q, page: String(page) }), { org: false });
    },
  });
  return <>
    {id && <a className="action bg-panel text-link" href={"#" + view}>Back to list</a>}
    {!id && prompts[view] && <form className="flex items-center gap-2" onSubmit={event => {
      event.preventDefault();
      filter(String(new FormData(event.currentTarget).get("search")).trim());
    }}>
      <Input type="search" defaultValue={initial} name="search" aria-label={prompts[view]} placeholder={prompts[view]} maxLength={320}
        onChange={event => { if (!event.target.value) filter(""); }} />
      <Button><Search size={18} />Search</Button>
    </form>}
    {view === "jobs" && <Select aria-label="Job status" onChange={e => filter(e.target.value)}>
      <option value="">All statuses</option>
      {["queued","running","completed","failed"].map(s => <option key={s}>{s}</option>)}
    </Select>}
    {error ? <><ErrorNotice error={error} /><Button onClick={() => refetch()}>Try again</Button></> :
      !data ? <Loading /> : <>
        {!data.items.length && <Card>No results found.</Card>}
        {data.items.map(row => {
          const title = view === "flags" ? "New report links" : row.name || row.email || String(row.action ?? "");
          return <Card key={row.id ?? view} title={title}>
            <dl className={overview ? "grid grid-cols-2 gap-5 sm:grid-cols-3" : "space-y-2"}>
              {Object.entries(row).filter(([key]) => !["name","email","action"].includes(key)).map(([key, value]) =>
                <div key={key} className={overview ? "" : "grid grid-cols-[36%_1fr] gap-3"}>
                  <dt className="text-slate-500 first-letter:uppercase">{labels[key] ?? key.replaceAll("_"," ")}</dt>
                  <dd className={overview ? "text-2xl font-bold" : "min-w-0"}>{format(key,value)}</dd>
                </div>)}
            </dl>
            {directory && !id ? <a href={`#${view}/${row.id}`} className="action mt-3 bg-brand-50 text-brand-700">View details</a> :
              (id || view === "operators" || view === "flags") && <div className="mt-3">
                <Actions view={view} row={row} actor={actor} refresh={refetch} />
              </div>}
          </Card>;
        })}
        {(page > 1 || data.more) && <div className="flex items-center justify-between">
          <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page-1)}>Previous</Button>
          Page {page}
          <Button disabled={!data.more} onClick={() => setPage(page+1)}>Next</Button>
        </div>}
      </>}
  </>;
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
  if (error) return <main className="mx-auto max-w-lg p-4"><Card title="Staff">
    {error instanceof ApiError && error.status === 404 ? <p>Page not found.</p> :
      <><ErrorNotice error={error} /><Button onClick={() => refetch()}>Try again</Button></>}
    <Link href="/login/" className="action text-link">Sign in</Link>
  </Card></main>;
  if (!actor) return <Loading />;
  const links = (rail: boolean, close?: () => void) => sections.slice(0, rail ? sections.length : 4).map(([key,label,Icon]) =>
    <a key={key} href={"#"+key} aria-label={label} title={label} onClick={close} aria-current={key===view ? "page" : undefined}
      className={rail ? "flex items-center gap-3 rounded-lg p-2 font-semibold aria-current:text-link" :
        "flex h-14 flex-1 items-center justify-center border-b-[3px] border-transparent aria-current:border-brand-600 aria-current:text-link"}>
      <span className={rail ? "round-control" : ""}><Icon size={22} /></span>{rail && label}
    </a>);
  const rail = (close?: () => void) => <nav>{links(true,close)}
    <p className="p-3 text-slate-500">Billing · Planned</p>
  </nav>;
  return <>
    <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-2 bg-panel px-3 shadow-card">
      <Link href="/app/dashboard/" aria-label="Back to Cloud AI Modernizer" className="max-lg:[&_span]:text-[0px]"><Brand /></Link>
      <strong className="text-lg text-link">Staff</strong>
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
      <nav className="mx-auto hidden max-w-lg flex-1 lg:flex">{links(false)}</nav>
      <span className="hidden capitalize sm:inline">{actor.role}</span>
      <span className="round-control font-bold text-link" title={actor.role} aria-label={actor.role}>{actor.role[0].toUpperCase()}</span>
      <button className="round-control" aria-label="Sign out" onClick={() => {
        session.setToken(null);
        session.setOrg(null);
        cache.clear();
        location.replace("/login/");
      }}><LogOut size={20} /></button>
      <button onClick={toggleTheme} aria-label="Toggle colour theme" className="round-control"><Moon size={20} /></button>
    </header>
    <div className="mx-auto flex max-w-6xl gap-6 p-3 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <aside className="hidden w-80 shrink-0 lg:block">{rail()}</aside>
      <main className="mx-auto w-full max-w-2xl space-y-3">
        <h1 className="text-2xl font-bold">{title}</h1>
        <Records initial={view === "users" ? lookup.search : ""} key={actor.id+hash+lookup.revision} view={view} id={id} actor={actor} />
      </main>
    </div>
    <nav className="fixed inset-x-0 bottom-0 flex bg-panel pb-[env(safe-area-inset-bottom)] shadow-card lg:hidden">
      {links(false)}
      <Dialog title="Staff" trigger={open => <button className="flex flex-1 items-center justify-center" aria-label="All sections" onClick={open}><Menu /></button>}>
        {close => rail(close)}
      </Dialog>
    </nav>
  </>;
}
