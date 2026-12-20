"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "@/components/Dialog";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button, Card, ErrorNotice, Field, Input, Loading, PageHeader, Select } from "@/components/ui";
import { api, session } from "@/lib/api";
import { CloudIllustration } from "@/components/CloudIllustration";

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

function Editor({ entry, expectedOrg }: { entry?: Entry; expectedOrg: string | null }) {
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
      {test.data && <p role={test.data.result === "ok" ? "status" : "alert"} className={test.data.result === "ok" ? "mt-2 text-sm text-green-800 dark:text-green-200" : "mt-2 text-sm text-red-800 dark:text-red-200"}>Connection test: {test.data.result}</p>}
      <ErrorNotice error={test.error ?? change.error} />
    </Card>
  );
}

export default function AIProviders() {
  const [expectedOrg] = useState(session.org);
  const list = useQuery({ queryKey, queryFn: () => api<List>(path, { expectedOrg }), retry: false });
  if (list.isLoading) return <Loading />;
  if (!list.data) return <ErrorNotice error={list.error} onRetry={() => list.refetch()} />;
  const { items, platform_fallback } = list.data;
  return (
    <div className="grid gap-4">
      <Link href="/app/settings/" className="text-link">Back to settings</Link>
      <PageHeader title="AI provider" description="Add up to three providers. We try them in order. Your provider may charge for tests and reviews." />
      <div className="grid gap-3 sm:grid-cols-3">
        {[["bg-purple-100 text-purple-800", "Provider priority", items.length ? `${items.length} of 3 configured` : "No provider configured"], ["bg-blue-100 text-blue-700", "Fallback", platform_fallback ? "Platform fallback enabled" : "Organization providers only"], ["bg-green-100 text-green-800", "Key handling", "Encrypted by the service"]].map(([color, label, value]) => <div key={label} className="panel flex items-center gap-3 p-3"><span className={`size-3 shrink-0 rounded-full ${color.split(" ")[0]}`} aria-hidden/><div><p className="text-xs text-slate-500">{label}</p><p className="text-sm font-semibold">{value}</p></div></div>)}
      </div>
      <Link href="/app/get-started/" className="action soft justify-self-start">Start a review</Link>
      <p>{platform_fallback
        ? "If your providers fail or none are set, a platform provider may also receive your code. Pick providers whose terms say they do not train on your data."
        : "Your code is sent only to the provider you choose. Pick one whose terms say it does not train on your data."}</p>
      {!items.length && <div className="panel grid items-center gap-3 bg-gradient-to-r from-purple-50 to-blue-50 p-4 dark:from-slate-800 dark:to-slate-900 sm:grid-cols-[1fr_auto]"><div><CloudIllustration tone="purple" scene="ai"/><h2 className="text-center font-semibold">No AI provider saved yet</h2><p className="mt-1 text-center text-sm text-slate-600 dark:text-slate-300">Add a provider to control where review code and context are sent.</p><div className="mt-3 text-center"><Editor expectedOrg={expectedOrg} /></div></div><div className="rounded-lg bg-white/80 p-3 text-sm dark:bg-slate-800"><p className="font-semibold">Before you connect</p><p className="mt-1 text-slate-600 dark:text-slate-300">Choose a model name and review your provider’s data terms. Connection tests may incur provider charges.</p></div></div>}
      {items.length > 0 && <section aria-label="Configured providers"><h2 className="mb-2 text-lg font-bold">Provider priority</h2><p className="mb-3 text-sm text-slate-600 dark:text-slate-400">Providers are tried in the order shown. Use the move controls to change priority.</p><div className="grid gap-3 xl:grid-cols-2">{items.map((entry, index) => <ProviderRow expectedOrg={expectedOrg} key={JSON.stringify(entry)} entry={entry} index={index} count={items.length} />)}</div></section>}
      {items.length > 0 && <section className="grid gap-3 sm:grid-cols-3" aria-label="Provider configuration summary">{items.map((entry, index) => <div key={entry.id} className={`panel border-l-4 p-3 ${["border-blue-500", "border-purple-500", "border-teal-500"][index]}`}><p className="text-xs text-slate-500">Priority {index + 1}</p><p className="mt-1 font-semibold">{presets[entry.kind][0]}</p><p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-400">{entry.model}</p><p className="mt-2 text-xs">{entry.key_set ? `Key set ····${entry.last_four}` : "No API key stored"}</p></div>)}</section>}
      {items.length > 0 && items.length < 3 && <section className="panel flex flex-wrap items-center justify-between gap-3 border-l-4 border-purple-500 p-4"><div><h2 className="font-semibold">Add another provider</h2><p className="text-sm text-slate-600 dark:text-slate-400">Add a fallback to continue if the first provider is unavailable.</p></div><Editor expectedOrg={expectedOrg} /></section>}
    </div>
  );
}
