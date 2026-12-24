"use client";

import { X } from "lucide-react";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";

export function Dialog({ title, trigger, children, placement }: {
  title: string;
  /** "search": anchored under the top bar on the left, like a search results popover. */
  placement?: "search";
  trigger: (open: () => void) => ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const dialogId = useId();
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else { dialog.removeAttribute("open"); setIsOpen(false); }
  }, []);
  const open = useCallback(() => {
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    if (dialog && typeof dialog.showModal === "function") dialog.showModal();
    else dialog?.setAttribute("open", "");
    setIsOpen(true);
  }, []);
  const trapFocus = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter(element => !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
      !element.matches('input[type="hidden"], :disabled, [tabindex="-1"]') &&
      getComputedStyle(element).display !== "none" && getComputedStyle(element).visibility !== "hidden");
    if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  };
  return (
    <>
      {/* Render-prop callbacks are created here but only execute from user events. */}
      {/* eslint-disable-next-line react-hooks/refs */}
      {trigger(open)}
      <dialog ref={dialogRef} id={dialogId} aria-labelledby={id} tabIndex={-1} onKeyDown={trapFocus} data-placement={placement}
        onCancel={event => { event.preventDefault(); close(); }}
        onClose={() => { setIsOpen(false); if (returnFocusRef.current?.isConnected) returnFocusRef.current.focus(); }}>
        <div className={placement === "search" ? "relative mb-2 flex min-h-11 items-center pr-12" : "relative -mx-4 -mt-4 mb-4 flex min-h-14 items-center justify-center border-b border-divider px-14"}>
          <h2 id={id} className={placement === "search" ? "text-xl font-bold" : "text-center text-xl font-bold"}>{title}</h2>
          <button type="button" className={placement === "search" ? "round-control absolute right-0" : "round-control absolute right-3"} aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {/* eslint-disable-next-line react-hooks/refs */}
        {isOpen && children(close)}
      </dialog>
    </>
  );
}
