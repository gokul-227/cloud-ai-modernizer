"use client";

import { chooseOrganization } from "@/lib/organization";

import clsx from "clsx";
import { Building2, ClipboardList, FileSearch, Folder, House, KeyRound, LogOut, Menu, Moon, PauseCircle, Plug, Search, Settings, Sun, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { NAV, searchPages } from "@/components/nav";
import { Dialog } from "@/components/Dialog";
import { Mark, BRAND } from "@/components/Brand";
import { Button, ErrorNotice, Input, Loading } from "@/components/ui";
import { api, session, type Page, type Project } from "@/lib/api";
import { useAccess } from "@/lib/access";
import { pageTotal, useDebounced } from "@/lib/lists";
import { useAuthMode, useCurrentMembership, useRequireSession } from "@/lib/hooks";

const SUPPORT = "contact@ai-software-modernizer.com";
const icons: Record<string, LucideIcon> = {
  "/app/dashboard/": House, "/app/projects/": Folder, "/app/reviews/": FileSearch,
  "/app/integrations/": Plug, "/app/workspaces/": Building2, "/app/members/": Users,
  "/app/api-keys/": KeyRound, "/app/audit/": ClipboardList, "/app/settings/": Settings,
};
const tiles: Record<string, string> = {
  "/app/dashboard/": "from-blue-500 to-cyan-400", "/app/projects/": "from-amber-500 to-orange-500", "/app/reviews/": "from-violet-500 to-indigo-500",
  "/app/integrations/": "from-emerald-500 to-teal-500", "/app/workspaces/": "from-sky-500 to-blue-500", "/app/members/": "from-pink-500 to-rose-500",
  "/app/api-keys/": "from-yellow-500 to-amber-600", "/app/audit/": "from-teal-500 to-cyan-500", "/app/settings/": "from-slate-500 to-slate-600",
};
// Pages the API only answers for holders of a permission.
const needs: Record<string, string> = { "/app/api-keys/": "apikeys:manage", "/app/audit/": "audit:read" };
const tabs = ["/app/dashboard/", "/app/projects/", "/app/reviews/", "/app/integrations/"];

const shortLabels: Record<string, string> = {
  "/app/dashboard/": "Home",
  "/app/reviews/": "Reviews",
  "/app/integrations/": "Connect",
};

export default function AppLayout({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const authMode = useAuthMode();
  const { data: me, membership, isLoading, isFetching, error, refetch } = useCurrentMembership();
  const signedIn = useRequireSession(error);
  const access = useAccess();
  const [searching, setSearching] = useState(false);
  const lookup = useDebounced(query.trim().slice(0, 200));
  const projects = useQuery({
    queryKey: ["projects", "search", lookup], queryFn: () => api<Page<Project>>(`/api/v1/projects?limit=6&q=${encodeURIComponent(lookup)}`),
    enabled: searching && !!lookup && !!membership, placeholderData: keepPreviousData,
  });
  const [changedOrg, setChangedOrg] = useState(false);
  useEffect(() => {
    function checkSelection(event: StorageEvent) {
      if (!session.token()) router.replace("/login/");
      if (event.key === "acf.org" || event.key === null || !session.token()) setChangedOrg(true);
    }
    window.addEventListener("storage", checkSelection);
    return () => window.removeEventListener("storage", checkSelection);
  }, [router]);
  useEffect(() => {
    if (!signedIn || changedOrg || error || !me || isFetching) return;
    if (me.memberships.length === 0) router.replace("/onboarding/");
    else if (!membership) router.replace("/select/");
  }, [signedIn, changedOrg, error, me, membership, isFetching, router]);

  if (changedOrg) return (
    <main className="panel mx-auto mt-8 max-w-lg space-y-3 p-5">
      <p role="alert">Your organization changed in another tab. Reload to continue with the selected organization.</p>
      <Button onClick={() => location.reload()}>Reload workspace</Button>
    </main>
  );
  if (signedIn && error && (!membership || !me)) {
    return <main className="mx-auto mt-8 max-w-lg p-4"><ErrorNotice error={error} onRetry={() => refetch()} /></main>;
  }
  if (!signedIn || isLoading || !me || !membership) return <Loading label="Loading your workspace" />;

  const toggleTheme = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("acf.theme", next ? "dark" : "light");
  };
  const signOut = async () => {
    await session.logout();
    session.setOrg(null);
    qc.clear();
    router.replace("/login/");
  };
  const switchOrg = (id: string) => {
    chooseOrganization(qc, id);
    router.replace("/app/dashboard/");
  };

  const pages = searchPages("");
  // Hidden only once the answer is known, so the menu does not jump for people who have access.
  const visible = (item: { href?: string }) => !!item.href && (access.loading || !needs[item.href] || access.can(needs[item.href]));
  const results = searchPages(query).filter(visible);
  const term = query.trim();
  const foundProjects = term && lookup ? projects.data?.items ?? [] : [];
  const searchingProjects = !!term && !projects.error && (term.slice(0, 200) !== lookup || projects.isFetching);
  const navigation = (close?: () => void) => (
    <>
      <label className="block px-2 font-semibold" htmlFor={close ? "dialog-org" : "rail-org"}>Organization</label>
      <select id={close ? "dialog-org" : "rail-org"} value={membership.organization.id}
        onChange={e => { close?.(); switchOrg(e.target.value); }}
        className="mt-2 mb-1 w-full rounded-md bg-panel p-2 shadow-card">
        {me.memberships.map(({ organization }) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
      </select>
      <p className="mb-4 px-2 text-xs text-slate-500">{me.display_name || me.email} · {membership.role_name}</p>
      {me.is_staff && <Link href="/staff/" onClick={close} className="action mb-3 soft">Staff</Link>}
      <nav aria-label="Main" className="space-y-4">
        {NAV.map(group => {
          const links = group.items.filter(visible);
          return links.length > 0 && (
            <section key={group.label}>
              <h2 className="mb-1 px-2 text-[17px] font-semibold text-slate-500">{group.label}</h2>
              {links.map(({ href, label }) => {
                const Icon = icons[href!] ?? Folder;
                return (
                  <Link key={href} href={href!} onClick={close} aria-current={(pathname.startsWith(href!) || (pathname.startsWith("/app/link-slack/") && href === "/app/integrations/")) ? "page" : undefined}
                    className="flex items-center gap-3 rounded-lg px-2 py-1 font-semibold hover:bg-slate-100 aria-[current=page]:bg-brand-50 aria-[current=page]:text-link dark:hover:bg-slate-800 dark:aria-[current=page]:bg-brand-700/20">
                    <span className={clsx("grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white shadow-sm", tiles[href!] ?? "from-slate-500 to-slate-600")}><Icon size={18} /></span>
                    {label}
                  </Link>
                );
              })}
            </section>
          );
        })}
        <details className="px-2 text-xs text-slate-500">
          <summary className="font-semibold">Coming later</summary>
          {NAV.flatMap(group => group.items).filter(item => !item.href).map(item =>
            <p key={item.label} className="py-1">{item.label}</p>)}
        </details>
      </nav>
    </>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 bg-panel px-2 shadow-card sm:px-4">
        <div className="flex items-center gap-2">
          <Link href="/app/dashboard/" aria-label={BRAND}><Mark /></Link>
          <Dialog title="Search" trigger={open => (
            <button className="round-control" aria-label="Search pages and projects" onClick={() => { setQuery(""); setSearching(true); open(); }}><Search size={20} /></button>
          )}>
            {close => <>
              <Input type="search" aria-label="Page or project name" placeholder="Search pages and projects" value={query} onChange={e => setQuery(e.target.value)} />
              <div className="mt-2 max-h-[55dvh] overflow-y-auto">
                {results.length + foundProjects.length === 0 && (searchingProjects ? <Loading label="Searching" /> : <p className="mt-4 text-center">No matching pages or projects</p>)}
                {foundProjects.length > 0 && <h3 className="px-2 pt-2 text-xs font-semibold text-slate-500">Projects</h3>}
                {foundProjects.map(p => <Link key={p.id} href={`/app/projects/detail/?id=${p.id}`} onClick={close} className="flex items-center gap-3 rounded-md p-2 hover:bg-slate-100 dark:hover:bg-slate-800"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-100 text-blue-700 dark:bg-slate-700 dark:text-blue-200"><Folder size={18} aria-hidden /></span><span className="min-w-0"><span className="block truncate font-semibold">{p.name}</span>{p.description && <span className="block truncate text-xs text-slate-500">{p.description}</span>}</span></Link>)}
                {foundProjects.length > 0 && !!projects.data?.next_cursor && <p className="px-2 py-1 text-xs text-slate-500">{foundProjects.length} of {pageTotal(projects.data)} matching projects. Type more of the name to narrow them down.</p>}
                {term && projects.error && <ErrorNotice error={projects.error} onRetry={() => projects.refetch()} />}
                {results.length > 0 && <h3 className="px-2 pt-2 text-xs font-semibold text-slate-500">Pages</h3>}
                {results.map(item => { const Icon = icons[item.href!] ?? Folder; return <Link key={item.href} href={item.href!} onClick={close} className="flex items-center gap-3 rounded-md p-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"><span className={clsx("grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white", tiles[item.href!] ?? "from-slate-500 to-slate-600")}><Icon size={18} aria-hidden /></span>{item.label}</Link>; })}
              </div>
            </>}
          </Dialog>
          <span className="hidden text-lg font-bold xl:inline">{BRAND}</span>
        </div>
        <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 flex justify-center bg-panel pb-[env(safe-area-inset-bottom)] shadow-card lg:absolute lg:inset-y-0 lg:left-1/2 lg:w-[480px] lg:-translate-x-1/2 lg:pb-0 lg:shadow-none">
          {tabs.map(path => {
            const Icon = icons[path];
            const label = pages.find(item => item.href === path)?.label;
            return <Link key={path} href={path} title={label} aria-label={label} aria-current={pathname.startsWith(path) ? "page" : undefined}
              className={clsx("flex h-14 min-w-0 flex-1 flex-col items-center justify-center border-b-[3px]", pathname.startsWith(path) ? "border-brand-600 text-link" : "border-transparent text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800")}>
              <span className={clsx("grid size-7 place-items-center rounded-full bg-gradient-to-br text-white", tiles[path])}><Icon size={16} /></span>
              <span aria-hidden className="max-w-full truncate text-[11px] font-semibold leading-4">{shortLabels[path] ?? label}</span>
            </Link>;
          })}
          <Dialog title="Menu" trigger={open => <button className="flex h-14 min-w-0 flex-1 flex-col items-center justify-center lg:hidden" aria-label="Open menu" onClick={open}><Menu size={24} /><span aria-hidden className="text-[11px] leading-4">Menu</span></button>}>
            {close => navigation(close)}
          </Dialog>
        </nav>
        <div className="flex items-center gap-2">
          <button onClick={toggleTheme} className="round-control" aria-label="Toggle colour theme">
            <Sun className="hidden size-5 dark:block" /><Moon className="size-5 dark:hidden" />
          </button>
          <button onClick={signOut} className="round-control" aria-label="Sign out"><LogOut size={20} /></button>
          <Link href="/select/" className="round-control bg-gradient-to-br from-brand-500 to-violet-500 font-bold text-white dark:bg-gradient-to-br" aria-label={`Choose organization, ${me.display_name}, ${membership.role_name}`} title={`${me.display_name} · ${membership.role_name}`}>
            {(me.display_name || me.email).slice(0, 1).toUpperCase()}
          </Link>
        </div>
      </header>
      <div className="mx-auto flex max-w-[1600px]">
        <aside className="sticky top-14 hidden h-[calc(100dvh-56px)] w-[300px] shrink-0 overflow-y-auto p-4 lg:block xl:w-80">
          {navigation()}
        </aside>
        <main key={membership.organization.id} className="flex min-h-[calc(100dvh-56px)] flex-1 flex-col px-3 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6 lg:pb-6">
          {authMode === "demo" && <div role="status" className="mb-4 rounded-md bg-amber-100 px-3 py-2 text-center text-xs text-amber-900 dark:bg-amber-900 dark:text-amber-100">Demo environment. Data is shared and may be reset.</div>}
          {error && <ErrorNotice error={error} onRetry={() => refetch()} />}
          {access.suspended ? (
            <section role="alert" className="panel flex max-w-2xl gap-4 p-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white"><PauseCircle size={20} aria-hidden /></span>
              <div className="space-y-2">
                <h1 className="text-xl font-bold">{membership.organization.name} is suspended</h1>
                <p>Projects, reviews and settings are closed until support restores this organization.{me.memberships.length > 1 && " You can still switch to another organization."}</p>
                <div className="flex flex-wrap gap-2 pt-1"><a className="action bg-brand-600 text-white hover:bg-brand-700" href={`mailto:${SUPPORT}`}>Contact support</a><Button variant="secondary" onClick={() => qc.invalidateQueries()}>Check again</Button></div>
              </div>
            </section>
          ) : children}
        </main>
      </div>
    </>
  );
}
