"use client";

import { X } from "lucide-react";
import { useId, type ReactNode } from "react";

export function Dialog({ title, trigger, children }: {
  title: string;
  trigger: (open: () => void) => ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const dialogId = useId();
  const dialog = () => document.getElementById(dialogId) as HTMLDialogElement;
  const id = useId();
  return (
    <>
      {trigger(() => dialog().showModal())}
      <dialog id={dialogId} aria-labelledby={id}>
        <header className="relative mb-4 flex min-h-11 items-center justify-center px-12">
          <h2 id={id} className="text-center text-xl font-bold">{title}</h2>
          <button type="button" className="round-control absolute right-0" aria-label="Close" onClick={() => dialog().close()}>
            <X size={20} />
          </button>
        </header>
        {children(() => dialog().close())}
      </dialog>
    </>
  );
}
