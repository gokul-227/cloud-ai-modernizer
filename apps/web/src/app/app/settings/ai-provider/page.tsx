"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "@/components/Dialog";
import Link from "next/link";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Button, Card, ErrorNotice, Field, Input, Loading, PageHeader, Select } from "@/components/ui";
import { api, session } from "@/lib/api";
import { NoAccess } from "@/components/NoAccess";
import { StatTiles } from "@/components/StatTiles";
import { useCurrentMembership } from "@/lib/hooks";
import { KeyRound, LifeBuoy, ListOrdered, Plus } from "lucide-react";

const presets = {
  openai: ["OpenAI", "https://api.openai.com/v1"],
  groq: ["Groq", "https://api.groq.com/openai/v1"],
  openrouter: ["OpenRouter", "https://openrouter.ai/api/v1"],
  together: ["Together", "https://api.together.xyz/v1"],
  mistral: ["Mistral", "https://api.mistral.ai/v1"],
  azure: ["Azure OpenAI", "https://your-resource.openai.azure.com/openai/v1"],
  gemini: ["Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai"],
  ollama: ["Ollama / self-hosted", "https://your-host.example/v1"],
  custom: ["Custom (OpenAI compatible)", ""],
};
type Kind = keyof typeof presets;
type Entry = { id: string; kind: Kind; base_url: string; model: string; key_set: boolean; last_four: string | null };
type List = { items: Entry[]; platform_fallback: boolean };
const path = "/api/v1/ai-providers";
const queryKey = ["ai-providers"];

/** `openerRef` lets other controls open this add dialog with a provider already chosen. */
function Editor({ entry, expectedOrg, openerRef }: { entry?: Entry; expectedOrg: string | null; openerRef?: RefObject<((kind: Kind) => void) | null> }) {
  const qc = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<Kind>(entry?.kind ?? "openai");
  const [url, setUrl] = useState(entry?.base_url ?? presets.openai[1]);
  const [model, setModel] = useState(entry?.model ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const endpoint = url.trim().replace(/\/+$/, "");
  const keep = entry?.key_set && entry.kind === kind && entry.base_url === endpoint;
  useEffect(() => {
    if (!openerRef) return;
    openerRef.current = (chosen: Kind) => { setKind(chosen); setUrl(presets[chosen][1]); setSaved(false); dialog.current?.showModal(); };
    return () => { openerRef.current = null; };
  }, [openerRef]);
  return (
    <>
      <Button variant={entry ? "secondary" : "primary"} onClick={() => { setSaved(false); dialog.current?.showModal(); }}>
        {entry ? "Edit" : "Add provider"}
      </Button>
      <dialog ref={dialog} aria-label="AI provider" onClose={() => {
        dialog.current?.querySelector("form")?.reset();
        setKind(entry?.kind ?? "openai");
        setUrl(entry?.base_url ?? presets.openai[1]);
        setModel(entry?.model ?? "");
        setError(undefined);
        setSubmitted(false);
      }}>
        <form className="grid gap-4" onSubmit={async (event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setSubmitted(true);
          const model = String(fields.get("model") ?? "").trim();
          const key = String(fields.get("key") ?? "");
          if (model.length < 2 || (!keep && kind !== "ollama" && key.trim().length < 5)) return;
          setSaving(true);
          setError(undefined);
          setSaved(false);
          try {
            await api(entry ? path + "/" + entry.id : path, {
              expectedOrg,
              method: entry ? "PUT" : "POST",
              body: { kind, base_url: url, model: fields.get("model"), api_key: fields.get("key") || null },
            });
            dialog.current?.close();
            await qc.invalidateQueries({ queryKey });
            await qc.invalidateQueries({ queryKey: ["review-capabilities"] });
            setSaved(true);
          } catch (e) {
            setError(e);
          } finally {
            setSaving(false);
          }
        }}>
          <h2 className="text-xl font-bold">{entry ? "Edit provider" : "Add provider"}</h2>
          <Field label="Provider">
            <Select value={kind} onChange={(event) => {
              const next = event.target.value as Kind;
              setKind(next);
              setUrl(presets[next][1]);
            }}>
              {Object.entries(presets).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Base URL" hint="Check the address before saving. Your key and code go here. Leave out /chat/completions.">
            <Input required type="url" maxLength={512} value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
          <Field label="Model name" hint="Use the exact model or deployment name from your provider.">
            <Input required name="model" value={model} onChange={(event) => setModel(event.target.value)} maxLength={200} aria-invalid={submitted && model.trim().length < 2} />
            {submitted && model.trim().length < 2 && <span className="text-sm text-red-700" role="alert">Enter a model name with at least 2 characters.</span>}
          </Field>
          <Field label="API key" hint={keep ? "Leave blank to keep your saved key." : kind === "ollama" ? "Optional for Ollama." : "Use a new key if you change the provider or address."}>
            <Input key={kind + ":" + endpoint} type="password" autoComplete="new-password" name="key" minLength={5} maxLength={4096} required={!keep && kind !== "ollama"} />
          </Field>
          <ErrorNotice error={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving} loading={saving}>Save</Button>
            <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>Cancel</Button>
          </div>
        </form>
      </dialog>
      {saved && <p role="status" className="text-sm text-green-800 dark:text-green-200">Provider settings saved.</p>}
    </>
  );
}

function ProviderRow({ entry, index, count, expectedOrg }: { expectedOrg: string | null; entry: Entry; index: number; count: number }) {
  const qc = useQueryClient();
  const item = path + "/" + entry.id;
  const change = useMutation({
    mutationFn: (action: "delete" | "up" | "down") => action === "delete"
      ? api(item, { expectedOrg, method: "DELETE" })
      : api(item + "/move?direction=" + action, { expectedOrg, method: "POST" }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey });
      await qc.invalidateQueries({ queryKey: ["review-capabilities"] });
    },
  });
  const test = useMutation({ mutationFn: () => api<{ result: string }>(item + "/test", { expectedOrg, method: "POST" }) });
  return (
    <Card title={`${index + 1}. ${presets[entry.kind][0]}`}>
      <p className="break-all">{entry.model} · {entry.base_url}</p>
      <p className="my-2">{entry.key_set ? "Key set ••••" + entry.last_four : "No key"}</p>
      <div className="flex flex-wrap gap-2">
        <Button loading={test.isPending} disabled={test.isPending} onClick={() => test.mutate()}>Test connection</Button>
        <Editor expectedOrg={expectedOrg} entry={entry} />
        <Button disabled={!index || change.isPending} variant="secondary" onClick={() => change.mutate("up")}>Move up</Button>
        <Button disabled={index === count - 1 || change.isPending} variant="secondary" onClick={() => change.mutate("down")}>Move down</Button>
        <Dialog title="Delete AI provider?" trigger={open => <Button variant="danger" disabled={change.isPending} onClick={open}>Delete</Button>}>
          {close => <div className="space-y-4"><p>Delete <strong>{entry.model}</strong> and its saved key from this organization?</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={change.isPending} onClick={() => { close(); change.mutate("delete"); }}>Delete provider</Button></div></div>}
        </Dialog>
      </div>
      {test.data && <p role={test.data.result === "ok" ? "status" : "alert"} className={test.data.result === "ok" ? "mt-2 text-sm text-green-800 dark:text-green-200" : "mt-2 text-sm text-red-800 dark:text-red-200"}>{test.data.result === "ok" ? "Connection works." : `Connection test failed: ${test.data.result}`}</p>}
      <ErrorNotice error={test.error ?? change.error} />
    </Card>
  );
}

const CRUMBS: [string, string][] = [["Settings", "/app/settings/"]];
const STEPS = [
  ["Pick a provider", "Any service with an OpenAI-compatible address works, including one you host."],
  ["Add the model name and key", "The key is encrypted before it is stored. Only its last four characters are shown."],
  ["Test the connection", "We send one short message to check the address, key and model."],
];

export default function AIProviders() {
  const [expectedOrg] = useState(session.org);
  const openerRef = useRef<((kind: Kind) => void) | null>(null);
  const { membership } = useCurrentMembership();
  // The API limits this page to these two roles, whatever permissions a custom role has.
  const blocked = !!membership && !["org_owner", "org_admin"].includes(membership.role_key);
  const list = useQuery({ queryKey, queryFn: () => api<List>(path, { expectedOrg }), retry: false, enabled: !blocked });
  const description = "Use your own AI key for reviews. Add up to three providers; they are tried in order.";
  if (blocked) return (
    <>
      <PageHeader scene="ai" crumbs={CRUMBS} title="AI provider" description="The AI service that reads your code during a review." />
      <NoAccess title="AI providers are managed by owners and admins" permission="org:update">Reviews still use the provider they have set up.</NoAccess>
    </>
  );
  if (!list.data) return (
    <>
      <PageHeader scene="ai" crumbs={CRUMBS} title="AI provider" description={description} />
      {list.isLoading ? <Loading /> : <ErrorNotice error={list.error} onRetry={() => list.refetch()} />}
    </>
  );
  const { items, platform_fallback } = list.data;
  return (
    <>
      <PageHeader scene="ai" crumbs={CRUMBS} title="AI provider" description={description}
        actions={<Link href="/app/get-started/" className="action soft">Start a review</Link>} />
      <section className="panel mb-3 px-4 py-3" aria-label="AI provider overview">
        <div>
          <p className="text-xs font-semibold text-fg-muted">Bring your own key</p>
          <h2 className="mt-0.5 text-[17px] font-semibold">You choose where your code is sent</h2>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">{items.length
            ? "Your code is sent only to the providers you set up. Platform AI is never used as a fallback, even if your providers fail."
            : platform_fallback
              ? "Until you add a provider, free trial reviews use the platform's AI providers. Once you add one, only yours is used."
              : "Add a provider to enable AI analysis. Your code is sent only to the provider you choose."} Pick one whose terms say it does not train on your data.</p>
        </div>
        
      </section>
      <StatTiles items={[
        { icon: ListOrdered, tone: "purple", label: "Providers set up", value: `${items.length} of 3` },
        { icon: LifeBuoy, tone: "blue", label: "Platform AI", value: items.length ? "Never used" : platform_fallback ? "Trial only" : "Off" },
        { icon: KeyRound, tone: "green", label: "Key storage", value: "Encrypted" },
      ]} />
      <div className="page-grid">
        <div>
          {!items.length ? (
            <Card title="Add your first provider">
              <ol className="mb-4 grid gap-3 md:grid-cols-3">
                {STEPS.map(([title, text], i) => (
                  <li key={title} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                    <span className={`grid size-8 place-items-center rounded-full font-bold bg-pressed text-fg`} aria-hidden>{i + 1}</span>
                    <p className="mt-2 font-semibold">{title}</p>
                    <p className="mt-1 text-xs text-fg-muted">{text}</p>
                  </li>
                ))}
              </ol>
              <Editor expectedOrg={expectedOrg} openerRef={openerRef} />
            </Card>
          ) : (
            <section aria-label="Configured providers" className="space-y-3">
              {items.map((entry, index) => <ProviderRow expectedOrg={expectedOrg} key={JSON.stringify(entry)} entry={entry} index={index} count={items.length} />)}
              {items.length < 3 && <div className="panel flex flex-wrap items-center justify-between gap-3 border-l-4 border-brand-600 p-4"><div><h2 className="font-semibold">Add another provider</h2><p className="text-sm text-fg-muted">It takes over if the one before it is unavailable.</p></div><Editor expectedOrg={expectedOrg} openerRef={openerRef} /></div>}
            </section>
          )}
          <Card title="Providers you can use">
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(presets).map(([kind, [label]]) => {
                const chip = <>
                  <span className="size-2.5 shrink-0 rounded-full bg-brand-600" aria-hidden />
                  <span className="font-semibold">{label}</span>
                </>;
                return <li key={kind}>{items.length < 3
                  ? <button type="button" aria-label={`Add ${label}`} onClick={() => openerRef.current?.(kind as Kind)}
                      className="flex w-full items-center gap-2.5 rounded-lg bg-slate-50 p-2.5 text-left hover:bg-pressed dark:bg-slate-800">
                      {chip}<Plus size={16} className="ml-auto shrink-0 text-fg-muted" aria-hidden />
                    </button>
                  : <span className="flex items-center gap-2.5 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800">{chip}</span>}</li>;
              })}
            </ul>
          </Card>
        </div>
        <div>
          <Card title="Before you connect">
            <ul className="list-disc space-y-2 pl-5 text-fg-muted">
              <li>Your provider bills you for tests and reviews.</li>
              <li>Use a key made only for this app, so you can revoke it on its own.</li>
              <li>Read the provider’s data terms first.</li>
            </ul>
          </Card>
          <Card title="Without your own key">
            <p className="text-fg-muted">Checks for security, dependencies, architecture and cost still run. They do not need AI.</p>
            <Link className="mt-2 inline-flex font-semibold text-link hover:underline" href="/product/bring-your-own-ai-key/">How your own key is used</Link>
          </Card>
        </div>
      </div>
    </>
  );
}
