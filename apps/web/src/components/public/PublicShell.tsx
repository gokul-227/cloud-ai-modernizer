"use client";

import { ArrowRight, BookOpen, CircleHelp, FileSearch, House, Layers, LogIn, LogOut, Menu, Moon, Search, ShieldCheck, Sun, Tag } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BRAND, Brand, Mark } from "@/components/Brand";
import { Dialog } from "@/components/Dialog";
import { session } from "@/lib/api";
import { GUIDES } from "@/lib/guides";
import { LANDING_INTEGRATIONS } from "@/lib/landing";
import { PRODUCT_CAPABILITIES } from "@/lib/productPages";
import { CONTACT_EMAIL, LINKEDIN_URL, STATUS_URL } from "@/lib/publicPages";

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
        className="mb-2 w-full rounded-full bg-field px-4 py-2.5"
      />
      <div className="max-h-[45dvh] overflow-auto">
        {links.length ? (
          links.map(({ href, label }) =>
            href.startsWith("/#") ? (
              <a
                key={`${href}-${label}`}
                href={href}
                onClick={close}
                className="block rounded-md p-3 font-semibold hover:bg-hover"
              >
                {label}
              </a>
            ) : (
              <Link
                key={`${href}-${label}`}
                href={href}
                onClick={close}
                className="block rounded-md p-3 font-semibold hover:bg-hover"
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
      className="action bg-pressed hover:brightness-95"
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
  onSignIn,
  compact = false,
}: {
  children: ReactNode;
  /** Sign-in and account setup: a one-line legal footer instead of the full site map. */
  compact?: boolean;
  /** Set on account setup pages, where the visitor is already signed in. */
  account?: boolean;
  onSignIn?: () => void;
  landing?: boolean;
  currentPath?: string;
}) {
  const pathname = currentPath ?? (landing ? "/" : null);

  const links = [...primaryNav.slice(1), { href: "/pricing/", label: "Pricing", icon: Tag }];
  const themeButton = (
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
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-panel focus:p-3">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 bg-surface shadow-[0_2px_4px_rgba(0,0,0,.1)]">
        <div className="flex h-14 items-center justify-between gap-2 px-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-1">
            <Link href="/" aria-label={`${BRAND} home`} className="mr-2 rounded-full"><Brand compact /></Link>
            <nav aria-label="Public navigation" className="hidden items-center lg:flex">
              {links.map(({ href, label }) => (
                <Link key={href} href={href}
                  aria-current={!landing && isCurrent(pathname, href) ? "page" : undefined}
                  className="relative flex h-14 items-center px-3 font-semibold text-fg-muted hover:text-fg aria-[current]:text-link aria-[current]:after:absolute aria-[current]:after:inset-x-2 aria-[current]:after:bottom-0 aria-[current]:after:h-[3px] aria-[current]:after:rounded-t aria-[current]:after:bg-brand-600">
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Dialog
              title="Search product information"
              trigger={(open) => (
                <button type="button" className="round-control" aria-label="Search product information" onClick={open}>
                  <Search size={20} />
                </button>
              )}
            >
              {(close) => <SearchLinks close={close} />}
            </Dialog>
            <span className="max-sm:hidden">{themeButton}</span>
            {account ? <SignOut /> : <>
              <Link href="/login/" onClick={onSignIn} className="hidden h-9 items-center rounded-md px-3 font-semibold text-link hover:bg-hover lg:flex">Sign in</Link>
              <Link href="/login/" onClick={onSignIn} className="action hidden bg-brand-600 text-white hover:bg-brand-700 lg:inline-flex">Start free</Link>
              <Link href="/login/" onClick={onSignIn} aria-label="Start free" className="action bg-brand-600 px-3 text-white lg:hidden">Start free</Link>
            </>}
            <Dialog title="Menu" trigger={(open) => (
              <button type="button" className="round-control lg:hidden" aria-label="Open menu" onClick={open}><Menu size={20} /></button>
            )}>
              {(close) => (
                <nav aria-label="Site sections" className="space-y-1">
                  {primaryNav.concat({ href: "/pricing/", label: "Pricing", icon: Tag }, { href: "/quick-scan/", label: "Legacy code quick scan", icon: FileSearch }).map(({ href, label, icon: Icon }) => (
                    <Link key={href} href={href} onClick={close} aria-current={isCurrent(pathname, href) ? "page" : undefined}
                      className="flex min-h-11 items-center gap-3 rounded-lg px-2 font-semibold hover:bg-hover aria-[current]:bg-tint aria-[current]:text-link">
                      <span className="grid size-9 place-items-center rounded-full bg-pressed"><Icon size={18} aria-hidden /></span>{label}
                    </Link>
                  ))}
                  {!account && <Link href="/login/" onClick={() => { onSignIn?.(); close(); }} className="flex min-h-11 items-center gap-3 rounded-lg px-2 font-semibold hover:bg-hover"><span className="grid size-9 place-items-center rounded-full bg-pressed"><LogIn size={18} aria-hidden /></span>Sign in</Link>}
                  <div className="pt-2 sm:hidden">{themeButton}</div>
                </nav>
              )}
            </Dialog>
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">{children}</main>

      {compact ? <footer className="border-t border-divider bg-surface px-4 py-4 text-xs text-fg-muted">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 sm:px-6">
          <Mark />
          <nav aria-label="Legal" className="flex flex-wrap gap-x-4 [&_a]:inline-flex [&_a]:items-center [&_a]:min-h-11 [&_a]:min-w-11 sm:[&_a]:min-h-6 sm:[&_a]:min-w-6">
            {[["/privacy/", "Privacy"], ["/terms/", "Terms"], ["/impressum/", "Contact and legal notice"], ["/security/", "Security"], ["/faq/", "FAQ"]].map(([href, label]) =>
              <Link key={href} href={href} className="hover:underline">{label}</Link>)}
            <a href="/.well-known/security.txt" className="hover:underline">security.txt</a>
            <a href={STATUS_URL} className="hover:underline" rel="noopener">Service status</a>
            <Link href="/contact/" className="hover:underline">Contact</Link>
          </nav>
          <span className="sm:ml-auto">© {process.env.NEXT_PUBLIC_BUILD_YEAR} {BRAND}</span>
        </div>
      </footer> :
      <footer className="mt-8 border-t border-divider bg-surface px-4 py-8 text-xs sm:px-6">
        {!account && <div className="mx-auto mb-7 max-w-[1232px] rounded-lg bg-app p-5 sm:flex sm:items-center sm:justify-between"><div><p className="text-[17px] font-bold text-fg">Modernize with evidence, not guesswork.</p><p className="mt-1 text-sm text-fg-muted">Free during launch. Bring your own AI key or start with the 3-review trial.</p></div><Link href="/login/" onClick={onSignIn} className="action mt-3 bg-brand-600 text-white hover:bg-brand-700 sm:mt-0">Start free <ArrowRight size={16}/></Link></div>}
        <div className="mx-auto grid max-w-[1232px] grid-cols-2 [&_li_a]:flex [&_li_a]:items-center [&_li_a]:min-h-11 sm:[&_li_a]:min-h-6 [overflow-wrap:anywhere] gap-x-4 gap-y-6 lg:grid-cols-4">
          <div>
            <div className="mb-3"><Mark /></div>
            <p className="font-bold text-fg">Product</p>
            <ul className="mt-2 text-link">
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
            <p className="font-bold text-fg">Guides</p>
            <ul className="mt-2 text-link">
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
            <p className="font-bold text-fg">Checklists & planning</p>
            <ul className="mt-2 text-link">
              {GUIDES.slice(4).map((guide) => (
                <li key={guide.slug}>
                  <Link href={guide.path} className="hover:underline">{guide.title}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-bold text-fg">Resources</p>
            <ul className="mt-2 text-link">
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
              <li><Link href="/contact/" className="hover:underline">Contact</Link></li>
              <li><Link href="/impressum/" className="hover:underline">Contact and legal notice</Link></li>
              <li><a href="/.well-known/security.txt" className="hover:underline">security.txt</a></li>
              <li><a href={STATUS_URL} className="hover:underline" rel="noopener">Service status</a></li>
              {!account && <li>
                <Link href="/login/" onClick={onSignIn} className="hover:underline">Workspace sign-in</Link>
              </li>}
              <li>
                <a href={`mailto:${CONTACT_EMAIL}`} className="hover:underline">
                  {CONTACT_EMAIL}
                </a>
              </li>
            </ul>
          </div>
        </div>
        <p className="mx-auto mt-8 max-w-[1232px] border-t border-divider pt-4 text-fg-muted">© {process.env.NEXT_PUBLIC_BUILD_YEAR} {BRAND} · <a href={LINKEDIN_URL} target="_blank" rel="noopener" className="text-link hover:underline">LinkedIn<span className="sr-only"> (opens in a new tab)</span></a></p>
      </footer>}
    </div>
  );
}
