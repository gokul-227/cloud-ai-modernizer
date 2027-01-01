"use client";

import clsx from "clsx";
import { HeadScene, sceneTone, type ArtScene } from "@/components/Art";
import { AlertTriangle, ChevronRight, Loader2, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { ApiError } from "@/lib/api";
import { permissionLabel } from "@/lib/permissions";

type ButtonVariant = "primary" | "secondary" | "tertiary" | "danger" | "soft" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

/** v4 button. `soft` (brand tint) and `ghost` (text only) are kept as aliases used across the app. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return clsx(
    "action max-w-full transition-colors duration-100 ease-out disabled:cursor-not-allowed disabled:opacity-50",
    size === "sm" && "sm:min-h-8 px-3 text-xs",
    size === "lg" && "sm:min-h-11 px-5 text-[17px]",
    variant === "primary" && "bg-brand-600 text-white hover:bg-brand-700",
    variant === "secondary" && "bg-pressed text-fg hover:brightness-95 dark:hover:brightness-125",
    variant === "soft" && "soft hover:brightness-95 dark:hover:brightness-125",
    (variant === "tertiary" || variant === "ghost") && "text-link hover:bg-hover",
    variant === "danger" && "bg-danger text-white hover:brightness-90",
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button {...props} disabled={props.disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, className)}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Round icon button. The label is required: it is the accessible name and the tooltip. */
export function IconButton({ label, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...props} className={clsx("round-control", className)}>{children}</button>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-fg-muted">{hint}</span>}
      {error && <span role="alert" className="block text-xs font-semibold text-red-700 dark:text-red-300">{error}</span>}
    </label>
  );
}

/** File chooser drawn as a drop zone. The real input covers the zone, so clicking, dropping and keyboard all work natively. */
export function FilePicker({ prompt = "Choose a file", note, onChange, className, ref, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { prompt?: string; note?: string; ref?: Ref<HTMLInputElement> }) {
  const [names, setNames] = useState<string[]>([]);
  return (
    <span data-file-picker className={clsx("relative flex min-h-16 items-center gap-3 rounded-lg border-2 border-dashed border-divider bg-app px-4 py-3 text-sm transition-colors focus-within:border-brand-600 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--brand)] hover:border-brand-500", props.disabled && "opacity-60", className)}>
      <span aria-hidden className="brand-gradient grid size-10 shrink-0 place-items-center rounded-full"><Upload size={18} /></span>
      <span className="min-w-0">
        <span className="block font-semibold text-link">{names.length ? (names.length === 1 ? names[0] : `${names.length} files chosen`) : prompt}</span>
        <span className="block text-xs text-fg-muted">{names.length ? "Choose again to replace" : note ?? "Or drop it here"}</span>
      </span>
      <input {...props} ref={ref} type="file" className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onChange={(event) => { setNames(Array.from(event.target.files ?? [], file => file.name)); onChange?.(event); }} />
    </span>
  );
}

const inputCls =
  "h-10 w-full rounded-md border border-divider bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted hover:border-slate-400 focus:border-brand-600 aria-[invalid=true]:border-danger";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx(inputCls, props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={clsx(inputCls, props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={clsx(inputCls, "h-auto min-h-24", props.className)} />;
}

/** On/off control for a single setting. Renders a native checkbox with switch styling. */
export function Switch({ label, className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string }) {
  return (
    <label className={clsx("inline-flex cursor-pointer items-center gap-3", className)}>
      <input type="checkbox" role="switch" {...props}
        className="peer relative h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 transition-colors duration-100 before:absolute before:top-0.5 before:left-0.5 before:size-5 before:rounded-full before:bg-white before:shadow-card before:transition-transform checked:bg-brand-600 checked:before:translate-x-4 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-700" />
      <span className="text-sm">{label}</span>
    </label>
  );
}

/** Search field with the v4 pill shape. */
export function SearchInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className={clsx("relative block", className)}>
      <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-muted" aria-hidden />
      <input type="search" {...props} className="h-10 w-full rounded-full bg-field pr-3 pl-9 text-sm text-fg placeholder:text-fg-muted" />
    </span>
  );
}

export function Card({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("panel", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
          {title && <h2 className="text-[17px] font-bold">{title}</h2>}
          {actions}
        </header>
      )}
      <div className="p-4 pt-3">{children}</div>
    </section>
  );
}

export type BadgeTone = "slate" | "green" | "amber" | "red" | "brand" | "blue" | "purple" | "orange";

/** Status chip. Colour always comes with a text label, never alone. */
export function Badge({ children, tone = "slate", className }: { children: ReactNode; tone?: BadgeTone; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tone === "slate" && "bg-pressed text-[#4b4f56] dark:text-slate-100", // 6.6:1 on bg-pressed (fg-muted is 4.48:1)
        tone === "green" && "bg-[#e6f4ea] text-[#1e6b33] dark:bg-[#1f3a26] dark:text-[#8fd6a2]",
        (tone === "amber" || tone === "orange") && "bg-[#fef4d6] text-[#7a5300] dark:bg-[#3d3216] dark:text-[#f5cf6b]",
        tone === "red" && "bg-[#fde7eb] text-[#b0122e] dark:bg-[#4a1a23] dark:text-[#ff9aab]",
        (tone === "brand" || tone === "blue" || tone === "purple") && "soft",
        className,
      )}
    >
      {children}
    </span>
  );
}

export type Severity = "critical" | "high" | "medium" | "low" | "info";
const SEVERITY_TONE: Record<Severity, BadgeTone> = { critical: "red", high: "red", medium: "amber", low: "slate", info: "brand" };

/** Severity chip with a shape marker so it reads without colour. */
export function SeverityBadge({ severity, count }: { severity: Severity; count?: number }) {
  const marker = severity === "critical" ? "◆" : severity === "high" ? "▲" : severity === "medium" ? "●" : severity === "low" ? "○" : "i";
  return <Badge tone={SEVERITY_TONE[severity]}><span aria-hidden className="text-[10px]">{marker}</span>{count != null && <span className="tabular-nums">{count}</span>}{severity.charAt(0).toUpperCase() + severity.slice(1)}</Badge>;
}

/** Label and value rows for context columns. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-divider">
      {items.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-fg-muted">{label}</dt>
          <dd className="text-right font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Tinted head with the page picture on the right (hidden on phones). `crumbs` are the pages above this one, outermost first. */
export function PageHeader({ title, description, actions, crumbs, scene }: { title: string; description?: string; actions?: ReactNode; crumbs?: [string, string][]; scene?: ArtScene }) {
  return (
    <>
    {crumbs && (
      <nav aria-label="Breadcrumb" className="mb-1">
        <ol className="flex flex-wrap items-center gap-1 text-xs">
          {crumbs.map(([label, href]) => (
            <li key={href} className="flex items-center gap-1">
              <Link href={href} className="inline-flex items-center font-semibold text-fg-muted hover:text-link hover:underline max-sm:min-h-11 max-sm:min-w-11">{label}</Link>
              <ChevronRight size={14} className="text-fg-muted" aria-hidden />
            </li>
          ))}
          <li aria-current="page" className="text-fg-muted">{title}</li>
        </ol>
      </nav>
    )}
    <div data-page-head data-tone={scene ? sceneTone(scene) : "orange"} className="head-surface relative mb-4 flex items-center gap-4 overflow-hidden rounded-lg px-4 py-4 shadow-card sm:px-5 sm:py-5">
      <div className="flex min-w-0 flex-1 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-sm text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="flex basis-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {scene && <HeadScene scene={scene} className="-my-2 hidden shrink-0 md:block" />}
    </div>
    </>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-4 text-sm text-fg-muted">
      <Loader2 className="size-4 animate-spin" aria-hidden /> {label}…
    </div>
  );
}

export function Empty({ title, children, icon: Icon, action, bare }: { title: string; children?: ReactNode; icon?: LucideIcon; action?: ReactNode; bare?: boolean }) {
  return (
    <div className={clsx("flex flex-col items-center px-4 py-6 text-center", !bare && "panel")}>
      {Icon && <span className="mb-2 grid size-12 place-items-center rounded-full bg-pressed text-fg-muted"><Icon size={22} aria-hidden /></span>}
      <p className="text-[17px] font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-fg-muted">{children}</div>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
/** v4 name for the empty state. */
export const EmptyState = Empty;

/** Grey placeholder blocks while content loads. */
export function Skeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={clsx("space-y-2", className)}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-10 animate-pulse rounded-md bg-pressed motion-reduce:animate-none" />)}
    </div>
  );
}

export function SuccessNotice({ children }: { children: ReactNode }) {
  return <p role="status" className="rounded-md bg-[#e6f4ea] px-3 py-2 text-sm text-[#1e6b33] dark:bg-[#1f3a26] dark:text-[#8fd6a2]">{children}</p>;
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
    <div role="alert" className="flex gap-2 rounded-md bg-[#fde7eb] px-3 py-2 text-sm text-[#8c0e24] dark:bg-[#4a1a23] dark:text-[#ffc2cc]">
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
        <thead className="border-b border-divider text-xs font-semibold text-fg-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                {h || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-divider [&>tr:hover]:bg-hover">{children}</tbody>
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
