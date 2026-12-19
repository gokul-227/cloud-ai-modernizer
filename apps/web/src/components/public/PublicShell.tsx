"use client";

import { CircleHelp, FileSearch, House, ListChecks, Moon, Plug, Search, ShieldCheck, Sun, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Brand } from "@/components/Brand";
import { Dialog } from "@/components/Dialog";
import { LANDING_INTEGRATIONS } from "@/lib/landing";

const sections = [
  { id: "main", label: "Home", icon: House },
  { id: "how", label: "How it works", icon: ListChecks },
  { id: "report", label: "What you get", icon: FileSearch },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "security", label: "Security and privacy", icon: ShieldCheck },
  { id: "faq", label: "FAQ", icon: CircleHelp },
];

function SearchLinks({ close }: { close: () => void }) {
  const [query, setQuery] = useState("");
  const links = [
    ...sections,
    ...LANDING_INTEGRATIONS.map(item => ({ id: item.key, label: item.name })),
  ].filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div role="search">
      <input type="search" aria-label="Search sections and integrations" placeholder="Search sections and integrations"
        value={query} onChange={event => setQuery(event.target.value)} className="mb-2 w-full rounded-md bg-slate-50 p-3 dark:bg-slate-800" />
      <div className="max-h-[45dvh] overflow-auto">
        {links.length ? links.map(({ id, label }) => (
          <a key={id} href={`/#${id}`} onClick={close} className="block rounded-md p-3 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">{label}</a>
        )) : <p role="status" className="p-3">No matches. Try a section or tool name.</p>}
      </div>
    </div>
  );
}

export function PublicShell({ children, landing = false }: { children: ReactNode; landing?: boolean }) {
  const [active, setActive] = useState("main");
  useEffect(() => {
    if (!landing) return;
    const elements = sections.map(({ id }) => document.getElementById(id));
    function update() {
      const current = elements.filter(el => el && el.getBoundingClientRect().top <= window.innerHeight * 0.4).at(-1);
      setActive(current?.id ?? "main");
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [landing]);

  return (
    <div className="min-h-dvh pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-panel focus:p-3">Skip to content</a>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-1 bg-panel px-2 shadow-card sm:px-4">
        <div className="flex items-center gap-2">
          <Link href="/" className="max-sm:[&>span]:text-sm"><Brand /></Link>
          <Dialog title="Search product information" trigger={open => (
            <button type="button" className="round-control" aria-label="Search product information" onClick={open}><Search size={20} /></button>
          )}>{close => <SearchLinks close={close} />}</Dialog>
        </div>
        <nav aria-label="Product information" className="fixed inset-x-0 bottom-0 flex justify-center bg-panel pb-[env(safe-area-inset-bottom)] shadow-card lg:absolute lg:left-1/2 lg:w-[40%] lg:-translate-x-1/2 lg:pb-0 lg:shadow-none">
          {sections.map(({ id, label, icon: Icon }) => (
            <a key={id} href={`/#${id}`} title={label} aria-label={label}
              aria-current={landing && active === id ? "location" : undefined}
              className="flex h-14 max-w-24 flex-1 items-center justify-center border-b-[3px] border-transparent text-slate-600 hover:bg-slate-50 aria-[current]:border-brand-600 aria-[current]:text-link dark:text-slate-400 dark:hover:bg-slate-800">
              <Icon size={24} aria-hidden />
            </a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button type="button" aria-label="Switch light or dark theme" className="round-control" onClick={() => {
            const dark = document.documentElement.classList.toggle("dark");
            localStorage.setItem("acf.theme", dark ? "dark" : "light");
          }}>
            <Moon className="dark:hidden" size={20} /><Sun className="hidden dark:block" size={20} />
          </button>
          {landing && <Link href="/login/" aria-label="Sign in" className="round-control sm:w-auto sm:gap-2 sm:rounded-md sm:px-3 sm:font-semibold">
            <UserRound size={20} /><span className="hidden sm:inline">Sign in</span>
          </Link>}
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="flex flex-wrap justify-center gap-x-4 px-4 py-5 text-xs text-link">
        <Link href="/pricing/">Pricing</Link>
        <Link href="/terms/">Terms</Link>
        <Link href="/privacy/">Privacy</Link>
        <a href="mailto:contact@ai-software-modernizer.com">contact@ai-software-modernizer.com</a>
      </footer>
    </div>
  );
}
