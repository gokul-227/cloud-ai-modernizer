"use client";

import { useSyncExternalStore } from "react";

/** An item with href links elsewhere (another page or query) instead of switching the section here. */
export type TabItem = { key: string; label: string; count?: number; href?: string };

function subscribe(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

/** The open section lives in the address (#findings), so links, refresh and Back all work. */
export function useHashTab(items: readonly TabItem[], fallback: string): string {
  const hash = useSyncExternalStore(subscribe, () => location.hash.slice(1), () => "");
  return items.some((item) => item.key === hash) ? hash : fallback;
}

export function TabBar({ items, active, label }: { items: readonly TabItem[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="flex overflow-x-auto border-t border-slate-200 px-2 dark:border-slate-800">
      {items.map(({ key, label: text, count, href }) => (
        <a key={key} href={href ?? `#${key}`} aria-current={key === active ? "page" : undefined}
          className="flex h-12 shrink-0 items-center gap-1.5 border-b-[3px] border-transparent px-3 font-semibold text-slate-500 -outline-offset-2 hover:bg-slate-50 aria-[current=page]:border-brand-600 aria-[current=page]:text-link dark:hover:bg-slate-800">
          {text}{count != null && <span className="text-xs font-medium">{count}</span>}
        </a>
      ))}
    </nav>
  );
}
