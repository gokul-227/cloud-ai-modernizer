"use client";

import { ArrowRight, BookOpen, CircleHelp, House, Layers, LogOut, Moon, Search, ShieldCheck, Sun, Tag } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BRAND, Brand } from "@/components/Brand";
import { Dialog } from "@/components/Dialog";
import { session } from "@/lib/api";
import { GUIDES } from "@/lib/guides";
import { LANDING_INTEGRATIONS } from "@/lib/landing";
import { PRODUCT_CAPABILITIES } from "@/lib/productPages";
import { CONTACT_EMAIL } from "@/lib/publicPages";

const primaryNav = [
  { href: "/", label: "Home", icon: House },
  { href: "/product/", label: "Product", icon: Layers },
  { href: "/guides/", label: "Guides", icon: BookOpen },
  { href: "/security/", label: "Security", icon: ShieldCheck },
  { href: "/faq/", label: "FAQ", icon: CircleHelp },
];

const landingAnchors = [
  { href: "/#how", label: "How it works" },
  { href: "/#report", label: "What you get" },
  { href: "/#integrations", label: "Integrations" },
  { href: "/#security", label: "Security and privacy" },
  { href: "/#faq", label: "FAQ" },
];

function SearchLinks({ close }: { close: () => void }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const links = [
    ...primaryNav.map((item) => ({ href: item.href, label: item.label })),
    { href: "/quick-scan/", label: "Legacy code quick scan" },
    { href: "/pricing/", label: "Pricing" },
    ...PRODUCT_CAPABILITIES.map((cap) => ({ href: cap.path, label: cap.label })),
    ...GUIDES.map((guide) => ({ href: guide.path, label: guide.headline })),
    ...landingAnchors,
    ...LANDING_INTEGRATIONS.map((item) => ({ href: `/#${item.key}`, label: item.name })),
  ].filter((item) => item.label.toLowerCase().includes(needle));
  return (
    <div role="search">
      <input
        type="search"
        aria-label="Search pages, guides and integrations"
        placeholder="Search pages, guides and integrations"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="mb-2 w-full rounded-md bg-slate-50 p-3 dark:bg-slate-800"
      />
      <div className="max-h-[45dvh] overflow-auto">
        {links.length ? (
          links.map(({ href, label }) =>
            href.startsWith("/#") ? (
              <a
                key={`${href}-${label}`}
                href={href}
                onClick={close}
                className="block rounded-md p-3 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {label}
              </a>
            ) : (
              <Link
                key={`${href}-${label}`}
                href={href}
                onClick={close}
                className="block rounded-md p-3 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {label}
              </Link>
            ),
          )
        ) : (
          <p role="status" className="p-3">
            No matches. Try a topic, guide or tool name.
          </p>
        )}
      </div>
    </div>
  );
}

function SignOut() {
  return (
    <button
      type="button"
      className="action bg-slate-100 hover:brightness-95 dark:bg-slate-800"
      onClick={async () => {
        await session.logout();
        session.setOrg(null);
        location.replace("/login/"); // A full load also clears the query cache.
      }}
    >
      <LogOut size={18} aria-hidden /> Sign out
    </button>
  );
}

function isCurrent(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href);
}

export function PublicShell({
  children,
  landing = false,
  currentPath,
  account = false,
}: {
  children: ReactNode;
  /** Set on account setup pages, where the visitor is already signed in. */
  account?: boolean;
  landing?: boolean;
  currentPath?: string;
}) {
  const pathname = currentPath ?? (landing ? "/" : null);

  return (
    <div className="min-h-dvh pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-panel focus:p-3">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-1 bg-panel px-2 shadow-card sm:px-4">
        <div className="flex items-center gap-2">
          <Link href="/" className="max-sm:[&>span]:text-sm">
            <Brand />
          </Link>
          <Dialog
            title="Search product information"
            trigger={(open) => (
              <button
                type="button"
                className="round-control"
                aria-label="Search product information"
                onClick={open}
              >
                <Search size={20} />
              </button>
            )}
          >
            {(close) => <SearchLinks close={close} />}
          </Dialog>
        </div>

        <nav
          aria-label="Public navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex justify-center bg-panel pb-[env(safe-area-inset-bottom)] shadow-card lg:static lg:w-auto lg:gap-1 lg:pb-0 lg:shadow-none"
        >
          {primaryNav.map(({ href, label, icon: Icon }, index) => {
            const active = landing ? href === "/" : isCurrent(pathname, href);
            const tiles = ["from-blue-500 to-cyan-400", "from-violet-500 to-indigo-500", "from-emerald-500 to-teal-400", "from-rose-500 to-orange-400", "from-amber-500 to-orange-400"];
            return (
              <Link
                key={href}
                href={href}
                title={label}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className="flex h-14 max-w-24 flex-1 flex-col items-center justify-center border-b-[3px] border-transparent text-xs font-semibold text-slate-600 transition hover:bg-slate-50 aria-[current]:border-brand-600 aria-[current]:text-link lg:h-14 lg:max-w-none lg:flex-none lg:flex-row lg:gap-2 lg:px-3 lg:text-sm dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <span className={`grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br ${tiles[index]} text-white shadow-sm`}><Icon size={17} aria-hidden /></span>
                <span>{label}</span>
              </Link>
            );
          })}
          <Link
            href="/pricing/"
            aria-current={!landing && isCurrent(pathname, "/pricing/") ? "page" : undefined}
            className="hidden h-14 items-center gap-2 border-b-[3px] border-transparent px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 aria-[current]:border-brand-600 aria-[current]:text-link lg:flex dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-pink-500 to-fuchsia-500 text-white shadow-sm"><Tag size={17} aria-hidden /></span>
            Pricing
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            aria-label="Switch light or dark theme"
            className="round-control"
            onClick={() => {
              const dark = document.documentElement.classList.toggle("dark");
              try { localStorage.setItem("acf.theme", dark ? "dark" : "light"); } catch { /* Tab-only theme. */ }
            }}
          >
            <Moon className="dark:hidden" size={20} />
            <Sun className="hidden dark:block" size={20} />
          </button>
          {account ? <SignOut /> : <>
          <div className="hidden items-center gap-2 lg:flex">
            <Link href="/login/" className="px-2 text-sm text-slate-600 hover:underline dark:text-slate-300">Sign in</Link>
            <Link href="/login/" className="rounded-md bg-brand-600 px-3 py-2 text-sm font-semibold text-white">Start free</Link>
          </div>
          <Link href="/login/" aria-label="Start free" className="rounded-md bg-brand-600 px-2 py-2 text-xs font-semibold text-white lg:hidden">Start free</Link>
          </>}
        </div>
      </header>

      <main id="main">{children}</main>

      <footer className="mt-8 border-t border-slate-200 bg-panel px-4 py-8 text-xs dark:border-slate-800">
        {!account && <div className="mx-auto mb-7 max-w-7xl rounded-2xl bg-gradient-to-r from-blue-700 via-indigo-700 to-violet-800 p-5 text-white sm:flex sm:items-center sm:justify-between"><div><p className="text-lg font-bold">Make your next move with evidence.</p><p className="mt-1 text-white">Free during launch. Bring your own AI key or start with the 3-review trial.</p></div><Link href="/login/" className="action mt-3 bg-white text-blue-700 hover:bg-blue-50 sm:mt-0">Start free <ArrowRight size={16}/></Link></div>}
        <div className="mx-auto grid max-w-7xl gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-bold text-slate-900 dark:text-slate-100">Product</p>
            <ul className="mt-2 space-y-1.5 text-link">
              <li>
                <Link href="/product/" className="hover:underline">Overview</Link>
              </li>
              <li><Link href="/quick-scan/" className="hover:underline">Legacy code quick scan</Link></li>
              {PRODUCT_CAPABILITIES.map((cap) => (
                <li key={cap.path}>
                  <Link href={cap.path} className="hover:underline">{cap.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-slate-100">Guides</p>
            <ul className="mt-2 space-y-1.5 text-link">
              <li>
                <Link href="/guides/" className="hover:underline">All guides</Link>
              </li>
              {GUIDES.slice(0, 4).map((guide) => (
                <li key={guide.slug}>
                  <Link href={guide.path} className="hover:underline">{guide.title}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-slate-100">Checklists & planning</p>
            <ul className="mt-2 space-y-1.5 text-link">
              {GUIDES.slice(4).map((guide) => (
                <li key={guide.slug}>
                  <Link href={guide.path} className="hover:underline">{guide.title}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-slate-100">Resources</p>
            <ul className="mt-2 space-y-1.5 text-link">
              <li>
                <Link href="/security/" className="hover:underline">Security</Link>
              </li>
              <li>
                <Link href="/pricing/" className="hover:underline">Pricing</Link>
              </li>
              <li>
                <Link href="/faq/" className="hover:underline">FAQ</Link>
              </li>
              <li>
                <Link href="/terms/" className="hover:underline">Terms</Link>
              </li>
              <li>
                <Link href="/privacy/" className="hover:underline">Privacy</Link>
              </li>
              <li><Link href="/legal/" className="hover:underline">Legal notice</Link></li>
              {!account && <li>
                <Link href="/login/" className="hover:underline">Workspace sign-in</Link>
              </li>}
              <li>
                <a href={`mailto:${CONTACT_EMAIL}`} className="hover:underline">
                  {CONTACT_EMAIL}
                </a>
              </li>
            </ul>
          </div>
        </div>
        <p className="mx-auto mt-8 max-w-7xl border-t border-slate-200 pt-4 text-slate-600 dark:border-slate-800 dark:text-slate-400">© {new Date().getFullYear()} {BRAND}</p>
      </footer>
    </div>
  );
}
