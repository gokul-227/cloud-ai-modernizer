"use client";

import { setDisplay } from "@/lib/display";
import { chooseOrganization } from "@/lib/organization";

import clsx from "clsx";
import {
  Activity, Building2, ChevronDown, CircleHelp, ClipboardList, FileSearch, Folder, FolderPlus, Gauge, House, KeyRound, LogOut, Menu as MenuIcon,
  Grid3X3, MessageSquare, Moon, PauseCircle, Plug, Plus, Search, Settings, ShieldCheck, Sparkles, UserPlus, UserRound, Users, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { SECTIONS, TABS, activeItem, searchPages, sectionFor } from "@/components/nav";
import { Dialog } from "@/components/Dialog";
import { Avatar } from "@/components/Avatar";
import { Mark, BRAND } from "@/components/Brand";
import { Menu, MenuDivider, MenuItem } from "@/components/Menu";
import { UpdatesMenu } from "@/components/UpdatesMenu";
import { Button, ErrorNotice, Input, Loading } from "@/components/ui";
import { AccountSuspended, isUserSuspended } from "@/components/AccountSuspended";
import { api, session, type Page, type Project } from "@/lib/api";
import { useAccess } from "@/lib/access";
import { pageTotal, useDebounced } from "@/lib/lists";
import { useAuthMode, useCurrentMembership, useRequireSession } from "@/lib/hooks";

const SUPPORT = "contact@ai-software-modernizer.com";
const ACCOUNT_PAGE = "/app/settings/account/";
/** The personal account page works without a chosen organization and while one is suspended, so everyone can export or delete their data. */
const isAccountPage = (path: string | null) => !!path && path.replace(/\/?$/, "/") === ACCOUNT_PAGE;
const RECENT_KEY = "acf.recent-search";
const icons: Record<string, LucideIcon> = {
  "/app/dashboard/": House, "/app/get-started/": Sparkles, "/app/projects/": Folder, "/app/reviews/": FileSearch,
  "/app/integrations/": Plug, "/app/link-slack/": MessageSquare, "/app/workspaces/": Building2, "/app/members/": Users,
  "/app/api-keys/": KeyRound, "/app/audit/": ClipboardList, "/app/settings/": Settings, "/app/settings/ai-provider/": Sparkles,
  "/app/settings/usage/": Activity, "/app/settings/plan/": Gauge, "/app/settings/account/": UserRound,
};
const sectionIcons: Record<string, LucideIcon> = { home: House, projects: Folder, reviews: FileSearch, connections: Plug, people: Users, settings: Settings };
// Pages the API only answers for holders of a permission.
const needs: Record<string, string> = { "/app/api-keys/": "apikeys:manage", "/app/audit/": "audit:read" };

function readRecent(): string[] {
  try { const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, 5) : []; } catch { return []; }
}
function remember(term: string) {
  const value = term.trim().slice(0, 80);
  if (!value) return;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([value, ...readRecent().filter(x => x !== value)].slice(0, 5))); } catch { /* Private mode: no history. */ }
}

const railRow = "flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-1 font-medium text-fg hover:bg-hover aria-[current=page]:bg-hover aria-[current=page]:text-link";
const railIcon = "rail-tile grid size-9 shrink-0 place-items-center";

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
  const [recent, setRecent] = useState<string[]>([]);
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
  const accountPage = isAccountPage(pathname);
  useEffect(() => {
    if (!signedIn || changedOrg || error || !me || isFetching || accountPage) return;
    if (me.memberships.length === 0) router.replace("/onboarding/");
    else if (!membership) router.replace("/select/");
  }, [signedIn, changedOrg, error, me, membership, isFetching, accountPage, router]);

  if (changedOrg) return (
    <main className="panel mx-auto mt-8 max-w-lg space-y-3 p-5">
      <p role="alert">Your organization changed in another tab. Reload to continue with the selected organization.</p>
      <Button onClick={() => location.reload()}>Reload workspace</Button>
    </main>
  );

  if (signedIn && isUserSuspended(error)) {
    const leave = async () => { await session.logout(); session.setOrg(null); qc.clear(); router.replace("/login/"); };
    return <main id="app-main" className="mx-auto mt-8 max-w-2xl p-4"><AccountSuspended onSignOut={() => void leave()} /></main>;
  }
  if (signedIn && error && (!membership || !me)) {
    return <main className="mx-auto mt-8 max-w-lg p-4"><ErrorNotice error={error} onRetry={() => refetch()} /></main>;
  }
  if (signedIn && !isLoading && me && !membership && accountPage) return <BareAccountFrame hasOrganizations={me.memberships.length > 0}>{children}</BareAccountFrame>;
  if (!signedIn || isLoading || !me || !membership) return <Loading label="Loading your workspace" />;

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

  const name = me.display_name || me.email;
  // Hidden only once the answer is known, so the menu does not jump for people who have access.
  const visible = (item: { href?: string }) => !!item.href && (access.loading || !needs[item.href] || access.can(needs[item.href]));
  const results = searchPages(query).filter(visible);
  const term = query.trim();
  const foundProjects = term && lookup ? projects.data?.items ?? [] : [];
  const searchingProjects = !!term && !projects.error && (term.slice(0, 200) !== lookup || projects.isFetching);
  const section = sectionFor(pathname) ?? SECTIONS[0];
  const current = activeItem(section, pathname);
  const isActive = (key: string) => sectionFor(pathname)?.key === key;

  const orgPicker = (id: string, close?: () => void) => (
    <div className="px-2">
      <label className="block text-xs font-semibold text-fg-muted" htmlFor={id}>Organization</label>
      <select id={id} value={membership.organization.id}
        onChange={e => { close?.(); switchOrg(e.target.value); }}
        className="mt-1 h-10 w-full rounded-md border border-divider bg-surface px-2 font-semibold">
        {me.memberships.map(({ organization }) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
      </select>
    </div>
  );
  const sectionLinks = (target: typeof section, close?: () => void) => target.items.filter(visible).map(({ href, label }) => {
    const Icon = icons[href] ?? Folder;
    return (
      <Link key={href} href={href} onClick={close} aria-current={(target === section && current === href) ? "page" : undefined} className={railRow}>
        <span className={railIcon}><Icon size={20} aria-hidden /></span>{label}
      </Link>
    );
  });
  const legal = (
    <p className="px-2 text-xs leading-5 text-fg-muted">
      <Link href="/privacy/" className="hover:underline">Privacy</Link> · <Link href="/terms/" className="hover:underline">Terms</Link> · <Link href="/impressum/" className="hover:underline">Contact and legal notice</Link> · <Link href="/security/" className="hover:underline">Security</Link> · <Link href="/guides/" className="hover:underline">Guides</Link><br />{BRAND} © {new Date().getFullYear()}
    </p>
  );
  // The mobile menu sheet carries every section, since phones have no left rail.
  const fullNavigation = (close: () => void) => (
    <div className="space-y-4">
      <div className="flex items-center gap-3 px-2"><Avatar name={name} id={me.id ?? me.email} size="lg" /><div className="min-w-0"><p className="truncate font-semibold">{name}</p><p className="truncate text-xs text-fg-muted">{membership.role_name}</p></div></div>
      {orgPicker("dialog-org", close)}
      {me.is_staff && <Link href="/staff/" onClick={close} className={railRow}><span className={railIcon}><ShieldCheck size={20} aria-hidden /></span>Staff console</Link>}
      <nav aria-label="Main" className="space-y-3">
        {SECTIONS.map(group => (
          <section key={group.key}>
            <h2 className="mb-1 px-2 text-xs font-semibold text-fg-muted">{group.label}</h2>
            {sectionLinks(group, close)}
          </section>
        ))}
      </nav>
      <div className="flex flex-wrap gap-2 px-2">
        {(["light", "dark", "auto"] as const).map(mode =>
          <Button key={mode} variant="secondary" onClick={() => { close(); setDisplay(mode); }}>Display: {mode}</Button>)}
        <Button variant="secondary" onClick={() => { close(); void signOut(); }}><LogOut size={18} aria-hidden />Sign out</Button>
      </div>
      {legal}
    </div>
  );

  const searchTrigger = (open: () => void) => {
    const start = () => { setQuery(""); setRecent(readRecent()); setSearching(true); open(); };
    return <>
      {/* One focusable control: a round icon button on phones, the search pill from 768px. */}
      <button type="button" aria-label={`Search ${BRAND}: pages and projects`} onClick={start}
        className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full bg-pressed text-fg hover:brightness-95 sm:size-10 md:w-60 md:min-w-0 md:shrink md:justify-start md:bg-field md:px-3 md:text-left md:text-fg-muted dark:hover:brightness-125">
        <Search size={18} aria-hidden className="shrink-0" /><span className="truncate max-md:sr-only" aria-hidden>Search {BRAND}</span>
      </button>
    </>;
  };
  const createItems = (close: () => void) => {
    const items: [string, string, LucideIcon, string, boolean][] = [
      ["Start a review", "Add code or requirements, then review", FileSearch, "/app/get-started/", access.canAnywhere("repository:analyze")],
      ["New project", "Group sources and reviews for one application", FolderPlus, "/app/projects/#new-project", access.canAnywhere("project:create")],
      ["New workspace", "Group projects by team or portfolio", Building2, "/app/workspaces/#new-workspace", access.can("workspace:create")],
      ["Invite a teammate", "Share a private invitation link", UserPlus, "/app/members/#invite", access.can("members:manage")],
      ["Create an API key", "For CI, scripts and MCP clients", KeyRound, "/app/api-keys/", access.can("apikeys:manage")],
    ];
    const allowed = items.filter(([, , , , ok]) => ok);
    if (!allowed.length) return <p className="p-3 text-sm text-fg-muted">Your role cannot create anything here. Ask an organization owner or admin for access.</p>;
    return <>
      <p className="px-2 pt-1 pb-2 text-xl font-bold">Create</p>
      {allowed.map(([label, hint, Icon, href]) => <MenuItem key={label} close={close} href={href} hint={hint} icon={<Icon size={18} aria-hidden />}>{label}</MenuItem>)}
    </>;
  };

  return (
    <>
      <a href="#app-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:p-3 focus:shadow-menu">Skip to content</a>
      <header className="sticky top-0 z-30 grid h-12 grid-cols-[1fr_auto] items-center gap-2 bg-surface px-2 shadow-card sm:h-14 sm:px-4 lg:grid-cols-[1fr_auto_1fr]">
        <div className="flex min-w-0 items-center gap-2">
          <Link href="/app/dashboard/" aria-label={`${BRAND} home`} className="shrink-0 rounded-full"><span className="sm:hidden"><Mark size={36} /></span><span className="max-sm:hidden"><Mark /></span></Link>
          <Dialog title="Search" placement="search" trigger={searchTrigger}>
            {close => <>
              <Input type="search" aria-label="Page or project name" placeholder="Search pages and projects" value={query} autoFocus
                onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") remember(query); }} className="rounded-full bg-field border-transparent" />
              <div className="mt-2 max-h-[60dvh] overflow-y-auto">
                {!term && <>
                  <h3 className="px-2 pt-2 text-[17px] font-semibold">Recent</h3>
                  {recent.length === 0 ? <p className="px-2 py-2 text-sm text-fg-muted">No recent searches</p> :
                    recent.map(item => <button key={item} type="button" onClick={() => setQuery(item)} className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-hover"><span className="grid size-9 place-items-center rounded-full bg-pressed"><Search size={16} aria-hidden /></span>{item}</button>)}
                </>}
                {term && results.length + foundProjects.length === 0 && (searchingProjects ? <Loading label="Searching" /> : <p className="mt-4 text-center text-fg-muted">No matching pages or projects</p>)}
                {foundProjects.length > 0 && <h3 className="px-2 pt-2 text-xs font-semibold text-fg-muted">Projects</h3>}
                {foundProjects.map(p => <Link key={p.id} href={`/app/projects/detail/?id=${p.id}`} onClick={() => { remember(query); close(); }} className="flex items-center gap-3 rounded-md p-2 hover:bg-hover"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-pressed"><Folder size={18} aria-hidden /></span><span className="min-w-0"><span className="block truncate font-semibold">{p.name}</span>{p.description && <span className="block truncate text-xs text-fg-muted">{p.description}</span>}</span></Link>)}
                {foundProjects.length > 0 && !!projects.data?.next_cursor && <p className="px-2 py-1 text-xs text-fg-muted">{foundProjects.length} of {pageTotal(projects.data)} matching projects. Type more of the name to narrow them down.</p>}
                {term && projects.error && <ErrorNotice error={projects.error} onRetry={() => projects.refetch()} />}
                {term && results.length > 0 && <h3 className="px-2 pt-2 text-xs font-semibold text-fg-muted">Pages</h3>}
                {term && results.map(item => { const Icon = icons[item.href!] ?? Folder; return <Link key={item.href} href={item.href!} onClick={() => { remember(query); close(); }} className="flex items-center gap-3 rounded-md p-2 font-semibold hover:bg-hover"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-pressed"><Icon size={18} aria-hidden /></span>{item.label}</Link>; })}
              </div>
            </>}
          </Dialog>
        </div>
        <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 flex h-14 bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_2px_rgba(0,0,0,.15)] lg:static lg:h-14 lg:w-[610px] lg:gap-1 lg:pb-0 lg:shadow-none">
          {TABS.map(({ key, label, href }) => {
            const Icon = sectionIcons[key];
            const on = isActive(key);
            return <Link key={key} href={href} title={label} aria-label={label} aria-current={on ? "page" : undefined}
              className={clsx("group relative flex min-w-0 flex-1 flex-col items-center justify-center text-fg-muted lg:my-1 lg:flex-row lg:gap-2 lg:rounded-xl", on ? "text-link lg:bg-brand-600 lg:text-white" : "lg:hover:bg-hover")}>
              <Icon size={22} aria-hidden />
              <span aria-hidden className="text-[12px] max-[380px]:sr-only font-semibold leading-4 whitespace-nowrap lg:text-[15px]">{label}</span>
              {on && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] rounded-t bg-brand-600 lg:hidden" />}
            </Link>;
          })}
          <Dialog title="Menu" trigger={open => <button className="flex min-w-0 flex-1 flex-col items-center justify-center text-fg-muted lg:hidden" aria-label="Open menu" onClick={open}><MenuIcon size={24} /><span aria-hidden className="text-[12px] max-[380px]:sr-only font-semibold leading-4">Menu</span></button>}>
            {close => fullNavigation(close)}
          </Dialog>
        </nav>
        <div className="flex items-center justify-end gap-2">
          <div className="hidden lg:block">
            <Menu label="Menu" width="sm:w-[608px]" trigger={({ open, toggle, id }) => (
              <button type="button" className="round-control" aria-label="Menu" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={toggle}><Grid3X3 size={20} /></button>
            )}>
              {close => <div className="grid grid-cols-2 divide-x divide-divider">
                <div>{SECTIONS.map(group => <div key={group.key}>
                  <p className="px-2 py-1 font-semibold text-fg-muted">{group.label}</p>
                  {group.items.filter(visible).map(item => <MenuItem key={item.href} close={close} href={item.href}>{item.label}</MenuItem>)}
                </div>)}</div>
                <div className="pl-2">{createItems(close)}</div>
              </div>}
            </Menu>
          </div>
          <Menu width="sm:w-[360px]" label="Create" trigger={({ open, toggle, id }) => (
            <button type="button" className="round-control" aria-label="Create" title="Create" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={toggle}><Plus size={20} /></button>
          )}>{createItems}</Menu>
          {!access.suspended && <UpdatesMenu key={membership.organization.id} org={membership.organization.id} />}
          <Link href="/app/settings/" className="round-control max-lg:hidden" aria-label="Settings" title="Settings" aria-current={isActive("settings") ? "page" : undefined}><Settings size={20} aria-hidden /></Link>
          <Menu width="sm:w-[360px]" label="Account" trigger={({ open, toggle, id }) => (
            <button type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={toggle}
              className="relative rounded-full" aria-label={`Account, ${name}, ${membership.role_name}`} title={`${name} · ${membership.role_name}`}>
              <Avatar name={name} id={me.id ?? me.email} size="lg" />
              <span aria-hidden className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-pressed ring-2 ring-surface"><ChevronDown size={12} /></span>
            </button>
          )}>
            {close => <>
              <div className="mb-1 rounded-lg p-2 shadow-card">
                <div className="flex items-center gap-3 p-1"><Avatar name={name} id={me.id ?? me.email} size="lg" /><div className="min-w-0"><p className="truncate font-semibold">{name}</p><p className="truncate text-xs text-fg-muted">{me.email}</p></div></div>
                <MenuDivider />
                <MenuItem close={close} href="/select/" hint={`${membership.role_name}${me.memberships.length > 1 ? ` · ${me.memberships.length} organizations` : ""}`} icon={<Building2 size={18} aria-hidden />}>{membership.organization.name}</MenuItem>
              </div>
              {me.is_staff && <MenuItem close={close} href="/staff/" icon={<ShieldCheck size={18} aria-hidden />}>Staff console</MenuItem>}
              <MenuItem close={close} href="/app/settings/account/" icon={<UserRound size={18} aria-hidden />}>Your account</MenuItem>
              <MenuItem close={close} href="/app/settings/" icon={<Settings size={18} aria-hidden />}>Organization settings</MenuItem>
              <MenuItem close={close} href="/app/settings/ai-provider/" icon={<Sparkles size={18} aria-hidden />}>AI provider</MenuItem>
              <MenuItem close={close} href={`mailto:${SUPPORT}`} external hint={SUPPORT} icon={<CircleHelp size={18} aria-hidden />}>Help and support</MenuItem>
              <MenuDivider />
              <p className="px-2 pt-2 font-semibold">Display</p>
              {(["light", "dark", "auto"] as const).map(mode =>
                <MenuItem key={mode} close={close} onSelect={() => setDisplay(mode)} icon={<Moon size={18} aria-hidden />}>
                  {mode === "auto" ? "Use system theme" : mode === "dark" ? "Dark" : "Light"}
                </MenuItem>)}
              <MenuItem close={close} onSelect={() => void signOut()} icon={<LogOut size={18} aria-hidden />}>Sign out</MenuItem>
              <div className="mt-1 border-t border-divider pt-2">{legal}</div>
            </>}
          </Menu>
        </div>
      </header>
      <div className="mx-auto flex max-w-[1920px]">
        <aside aria-label={`${section.label} navigation`} className={clsx("sticky top-14 hidden h-[calc(100dvh-56px)] w-[360px] shrink-0 flex-col gap-3 overflow-y-auto px-2 py-4 min-[1100px]:flex [scrollbar-width:none] hover:[scrollbar-width:thin]", section.key !== "home" && "bg-surface")}>
          <Link href="/select/" className={railRow} title="Choose organization">
            <Avatar name={name} id={me.id ?? me.email} />
            <span className="min-w-0"><span className="block truncate">{name}</span><span className="block truncate text-xs font-normal text-fg-muted">{membership.role_name}</span></span>
          </Link>
          {orgPicker("rail-org")}
          {me.is_staff && <Link href="/staff/" className={railRow}><span className={railIcon}><ShieldCheck size={20} aria-hidden /></span>Staff console</Link>}
          <nav aria-label="Main" className="border-t border-divider pt-3">
            <h2 className="mb-1 px-2 text-2xl font-bold">{section.label}</h2>
            {sectionLinks(section)}
            {section.key === "home" && <>
              {SECTIONS.filter(group => group.key === "people").map(group => sectionLinks(group))}
              <details>
                <summary className="min-h-11 rounded-lg px-2 py-3 font-medium hover:bg-hover">See more</summary>
                {SECTIONS.filter(group => ["connections", "settings"].includes(group.key)).map(group => sectionLinks(group))}
              </details>
              <h3 className="mt-2 border-t border-divider px-2 pt-3 text-lg font-semibold text-fg-muted">Your shortcuts</h3>
              {SECTIONS.filter(group => ["projects", "reviews"].includes(group.key)).map(group => sectionLinks(group))}
            </>}
          </nav>
          <div className="mt-auto border-t border-divider pt-3">{legal}</div>
        </aside>
        <main id="app-main" key={membership.organization.id} className="flex min-h-[calc(100dvh-56px)] min-w-0 flex-1 flex-col px-3 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] min-[680px]:px-6 lg:pb-6">
          {authMode === "demo" && <div role="status" className="mb-4 rounded-md bg-[#fef4d6] px-3 py-2 text-center text-xs text-[#7a5300] dark:bg-[#3d3216] dark:text-[#f5cf6b]">Demo environment. Data is shared and may be reset.</div>}
          {error && <ErrorNotice error={error} onRetry={() => refetch()} />}
          {access.suspended && !accountPage ? (
            <section role="alert" className="panel flex max-w-2xl gap-4 p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fef4d6] text-[#7a5300] dark:bg-[#3d3216] dark:text-[#f5cf6b]"><PauseCircle size={20} aria-hidden /></span>
              <div className="space-y-2">
                <h1 className="text-xl font-bold">{membership.organization.name} is suspended</h1>
                <p>Projects, reviews and settings are closed until support restores this organization.{me.memberships.length > 1 && " You can still switch to another organization."}</p>
                <div className="flex flex-wrap gap-2 pt-1"><a className="action bg-brand-600 text-white hover:bg-brand-700" href={`mailto:${SUPPORT}`}>Contact support</a><Button variant="secondary" onClick={() => qc.invalidateQueries()}>Check again</Button></div>
                <p className="text-sm text-fg-muted">Your own account is not affected. You can still <Link href={ACCOUNT_PAGE} className="inline font-semibold text-link underline">download your data or delete your account</Link>.</p>
              </div>
            </section>
          ) : children}
        </main>
      </div>
    </>
  );
}

/** A plain frame for the account page when there is no organization to show the workspace shell for. */
function BareAccountFrame({ hasOrganizations, children }: { hasOrganizations: boolean; children: ReactNode }) {
  const back = hasOrganizations ? { href: "/select/", label: "Choose an organization" } : { href: "/onboarding/", label: "Set up an organization" };
  return (
    <>
      <header className="sticky top-0 z-30 flex h-12 items-center gap-3 bg-surface px-2 shadow-card sm:h-14 sm:px-4">
        <Link href={back.href} aria-label={`${BRAND}: ${back.label.toLowerCase()}`} className="shrink-0 rounded-full"><Mark size={36} /></Link>
        <Link href={back.href} className="action ml-auto text-link hover:bg-hover">{back.label}</Link>
      </header>
      <main id="app-main" className="mx-auto flex min-h-[calc(100dvh-56px)] w-full max-w-[1280px] min-w-0 flex-col px-3 pt-4 pb-6 min-[680px]:px-6">{children}</main>
    </>
  );
}
