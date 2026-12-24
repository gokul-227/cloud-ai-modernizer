"use client";

import clsx from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * Dropdown menu (v4 Menu/Popover). The trigger toggles it; Escape, a click outside or choosing an item
 * closes it and returns focus to the trigger. Arrow keys move between items.
 */
export function Menu({ trigger, label, align = "right", width = "w-80", children }: {
  trigger: (props: { open: boolean; toggle: () => void; id: string }) => ReactNode;
  label: string;
  align?: "left" | "right";
  width?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus) root.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) close(false); };
    document.addEventListener("mousedown", onDown);
    panel.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);
  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = [...(panel.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      {trigger({ open, toggle: () => setOpen(value => !value), id })}
      {open && (
        <div ref={panel} id={id} role="menu" aria-label={label}
          className={clsx("fixed inset-x-2 top-14 z-50 max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-lg bg-surface p-2 shadow-menu sm:absolute sm:inset-x-auto sm:top-12", width, align === "right" ? "sm:right-0" : "sm:left-0")}>
          {/* The callback only reads the ref when an item is chosen, never during render. */}
          {/* eslint-disable-next-line react-hooks/refs */}
          {children(() => close())}
        </div>
      )}
    </div>
  );
}

const itemCls = "flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left font-semibold text-fg hover:bg-hover focus-visible:bg-hover sm:min-h-10";

/** A menu row. Give `href` for a link, otherwise `onSelect`. */
export function MenuItem({ icon, children, hint, href, onSelect, close, external }: {
  icon?: ReactNode; children: ReactNode; hint?: ReactNode; href?: string; onSelect?: () => void; close: () => void; external?: boolean;
}) {
  const body = <>
    {icon && <span className="grid size-9 shrink-0 place-items-center rounded-full bg-pressed text-fg">{icon}</span>}
    <span className="min-w-0 flex-1"><span className="block">{children}</span>{hint && <span className="block text-xs font-normal text-fg-muted">{hint}</span>}</span>
  </>;
  if (href && external) return <a role="menuitem" tabIndex={-1} href={href} onClick={close} className={itemCls}>{body}</a>;
  if (href) return <Link role="menuitem" tabIndex={-1} href={href} onClick={close} className={itemCls}>{body}</Link>;
  return <button type="button" role="menuitem" tabIndex={-1} onClick={() => { close(); onSelect?.(); }} className={itemCls}>{body}</button>;
}

export const MenuDivider = () => <hr className="my-1 border-divider" />;
