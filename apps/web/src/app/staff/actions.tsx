"use client";

import { AlertTriangle, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button, ErrorNotice, Field, Input, Select } from "@/components/ui";
import { api } from "@/lib/api";

export type Actor = { id: string; role: "owner" | "admin" | "support" };
export type Row = Record<string, unknown> & { id?: string; name?: string; email?: string };

const DONE: Record<string, string> = {
  suspend: "Suspended", restore: "Restored", on: "Turned on", off: "Turned off",
};

function Action({ label, path, value, refresh, target, onDone }: {
  label: string; path: string; value?: string; refresh: () => void; target: string; onDone?: (text: string) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [email, setEmail] = useState("");
  const assignment = path.startsWith("operators/");
  return <>
    <Button className="whitespace-nowrap" variant={value === "suspend" ? "danger" : "secondary"} disabled={busy} onClick={() => dialog.current?.showModal()}>{label}</Button>
    <dialog ref={dialog} aria-labelledby={title} onClose={() => {
      setEmail("");
      setError(undefined);
      dialog.current?.querySelector("form")?.reset();
    }}>
      <div className="relative mb-4 flex min-h-11 items-center justify-center px-12">
        <h2 id={title} className="text-center text-xl font-bold">{label}</h2>
        <button className="round-control absolute right-0" aria-label="Close" onClick={() => dialog.current?.close()}><X /></button>
      </div>
      {email ? <p role="status" className="text-center">{email}</p> :
        <form className="space-y-4" onSubmit={async event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setBusy(true);
          setError(undefined);
          try {
            const result = await api<{ email: string } | undefined>("/api/v1/staff/" + path, {
              org: false, body: { reason: String(fields.get("reason")).trim(), value: fields.get("role") ?? value },
            });
            if (result?.email) {
              if (dialog.current?.open) setEmail(result.email);
            } else {
              const chosen = fields.get("role");
              dialog.current?.close();
              onDone?.(`${value ? DONE[value] ?? label : chosen === "disable" ? "Staff access disabled" : `Staff access set to ${String(chosen)}`}. Saved in the platform audit with your reason.`);
              refresh();
            }
          } catch (e) {
            if (dialog.current?.open) setError(e);
          } finally {
            setBusy(false);
          }
        }}>
          <div className="flex items-start gap-3 rounded-lg bg-amber-50 p-3 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-100 dark:bg-amber-900"><AlertTriangle size={18}/></span><p className="pt-1">{target}</p></div>
          {assignment && <Field label="Staff access"><Select name="role" required defaultValue="">
            <option value="" disabled>Choose access</option>
            <option value="support">Support</option><option value="admin">Admin</option>
            <option value="owner">Owner</option><option value="disable">Disable access</option>
          </Select></Field>}
          <Field label="Reason" hint="Saved in the audit log. Leave out personal details and secrets.">
            <Input required maxLength={300} pattern=".*\S.*" name="reason" autoComplete="off" />
          </Field>
          {error != null && <ErrorNotice error={error} />}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>Cancel</Button>
            <Button variant={value === "suspend" ? "danger" : "primary"} loading={busy}>Confirm</Button>
          </div>
        </form>}
    </dialog>
  </>;
}

export function Actions({ view, actor, row, refresh }: {
  view: string; actor: Actor; row: Row; refresh: () => void;
}) {
  const target = [row.name || row.email, row.id].filter(Boolean).join(" · ");
  const user = view === "users";
  const canEdit = actor.id !== row.id && actor.role !== "support";
  const [done, setDone] = useState("");
  return <div className="flex flex-wrap items-center gap-2">
    {user && <Action label="Reveal email" target={target} path={`users/${row.id}/reveal`} refresh={refresh} />}
    {canEdit && (user || view === "organizations") &&
      <Action label={row.suspended ? "Restore" : "Suspend"} target={target} path={`${view}/${row.id}/status`}
        value={row.suspended ? "restore" : "suspend"} refresh={refresh} onDone={setDone} />}
    {canEdit && actor.role === "owner" && (user || view === "operators") &&
      <Action label="Manage staff access" target={target} path={`operators/${row.id}`} refresh={refresh} onDone={setDone} />}
    {canEdit && view === "flags" &&
      <Action label={row.enabled ? "Turn off" : "Turn on"} target="Creating new report links"
        path="flags/new_report_links" value={row.enabled ? "off" : "on"} refresh={refresh} onDone={setDone} />}
    <p role="status" className={done ? "basis-full text-sm font-semibold text-green-800 dark:text-green-300" : "sr-only"}>{done}</p>
  </div>;
}
