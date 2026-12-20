"use client";

import clsx from "clsx";
import { AlertTriangle, ChevronRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { ApiError } from "@/lib/api";
import { permissionLabel } from "@/lib/permissions";

export function Button({
  variant = "primary",
  loading,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "soft" | "danger" | "ghost"; loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={clsx(
        "action max-w-full transition disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-brand-600 text-white hover:bg-brand-700",
        variant === "secondary" &&
          "bg-slate-100 hover:brightness-95 dark:bg-slate-800",
        variant === "soft" && "soft hover:brightness-95",
        variant === "danger" && "bg-red-600 text-white hover:bg-red-700",
        variant === "ghost" && "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

const inputCls =
  "h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-500 focus:border-brand-500 dark:border-slate-700 dark:bg-panel";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx(inputCls, props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={clsx(inputCls, props.className)} />;
}

export function Card({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("panel", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          {title && <h2 className="text-[17px] font-semibold">{title}</h2>}
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "amber" | "red" | "brand" }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium",
        tone === "slate" && "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
        tone === "green" && "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
        tone === "amber" && "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        tone === "red" && "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300",
        tone === "brand" && "soft",
      )}
    >
      {children}
    </span>
  );
}

/** Label and value rows for context columns. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-100 dark:divide-slate-800">
      {items.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-slate-500">{label}</dt>
          <dd className="text-right font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** `crumbs` are the pages above this one, outermost first. */
export function PageHeader({ title, description, actions, crumbs }: { title: string; description?: string; actions?: ReactNode; crumbs?: [string, string][] }) {
  return (
    <>
    {crumbs && (
      <nav aria-label="Breadcrumb" className="mb-1">
        <ol className="flex flex-wrap items-center gap-1 text-xs">
          {crumbs.map(([label, href]) => (
            <li key={href} className="flex items-center gap-1">
              <Link href={href} className="inline-flex items-center font-semibold text-link hover:underline max-sm:min-h-11 max-sm:min-w-11">{label}</Link>
              <ChevronRight size={14} className="text-slate-500" aria-hidden />
            </li>
          ))}
          <li aria-current="page" className="text-slate-500">{title}</li>
        </ol>
      </nav>
    )}
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {actions}
    </div>
    </>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-4 text-sm text-slate-500">
      <Loader2 className="size-4 animate-spin" aria-hidden /> {label}…
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="panel px-4 py-5 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function SuccessNotice({ children }: { children: ReactNode }) {
  return <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{children}</p>;
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const e = error instanceof ApiError ? error : null;
  const plainText = (value: string | null | undefined) => {
    if (!value) return null;
    const text = value.trim();
    if (!/^[\[{]/.test(text)) return value;
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        for (const candidate of [record.detail, record.title, record.message]) {
          if (typeof candidate === "string" && candidate.trim() && !/^[\[{]/.test(candidate.trim())) return candidate;
        }
      }
    } catch { /* Treat malformed JSON shaped text as an opaque server response. */ }
    return null;
  };
  const message =
    e?.status === 403 && !["suspended", "sharing_paused"].includes(e.code)
      ? `Access denied. ${typeof e.body?.permission === "string" ? `Your role does not include “${permissionLabel(e.body.permission)}”. Ask an owner or admin for access.` : "Ask your organization owner for access."}`
      : plainText(e?.detail) || plainText(e?.title) || (error instanceof Error ? plainText(error.message) : null) || "Something went wrong. Please try again.";
  return (
    <div role="alert" className="flex gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {message}
        {e?.body?.request_id ? <span className="ml-1 font-mono text-xs">ref {String(e.body.request_id).slice(0, 8)}</span> : null}
        {onRetry && <button type="button" onClick={onRetry} className="ml-3 font-semibold underline underline-offset-2">Retry</button>}
      </span>
    </div>
  );
}

/** Content that may be wider than the page. It joins the tab order only while it overflows, so arrow keys can scroll it. */
export function ScrollArea({ className = "overflow-x-auto", label = "Scrollable content", children }: { className?: string; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setOverflows(element.scrollWidth > element.clientWidth + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // Positioned, so that screen-reader-only text inside is clipped here and cannot widen the page.
  return <div ref={ref} className={clsx("relative", className)} {...(overflows && { tabIndex: 0, role: "region", "aria-label": label })}>{children}</div>;
}

export function Table({ head, children, responsive }: { responsive?: boolean; head: string[]; children: ReactNode }) {
  return (
    <ScrollArea className={responsive ? "admin-table" : undefined}>
      <table className="w-full text-left text-sm [overflow-wrap:normal]">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium">
                {h || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{children}</tbody>
      </table>
    </ScrollArea>
  );
}

export const Td = ({ children, className, label }: { label?: string; children: ReactNode; className?: string }) => (
  <td data-label={label} className={clsx("px-3 py-2.5 align-top", className)}>{children}</td>
);

/** "api_key.created" -> "API key created"; "completed" -> "Completed". */
export function sentence(text: string) {
  const words = text.replace(/[._]+/g, " ").replace(/\bapi\b/g, "API");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
