"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button, Card, ErrorNotice, Field, Input, Loading, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/api";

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

function Editor({ entry }: { entry?: Entry }) {
  const qc = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<Kind>(entry?.kind ?? "openai");
  const [url, setUrl] = useState(entry?.base_url ?? presets.openai[1]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const keep = entry?.key_set && entry.kind === kind && entry.base_url === url.trim().replace(/\/+$/, "");
  return (
    <>
      <Button variant={entry ? "secondary" : "primary"} onClick={() => dialog.current?.showModal()}>
        {entry ? "Edit" : "Add provider"}
      </Button>
      <dialog ref={dialog} aria-label="AI provider" onClose={() => {
        dialog.current?.querySelector("form")?.reset();
        setKind(entry?.kind ?? "openai");
        setUrl(entry?.base_url ?? presets.openai[1]);
        setError(undefined);
      }}>
        <form className="grid gap-4" onSubmit={async (event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setSaving(true);
          setError(undefined);
          try {
            await api(entry ? path + "/" + entry.id : path, {
              method: entry ? "PUT" : "POST",
              body: { kind, base_url: url, model: fields.get("model"), api_key: fields.get("key") || null },
            });
            dialog.current?.close();
            await qc.invalidateQueries({ queryKey });
            await qc.invalidateQueries({ queryKey: ["review-capabilities"] });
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
            <Input required name="model" defaultValue={entry?.model} maxLength={200} />
          </Field>
          <Field label="API key" hint={keep ? "Leave blank to keep your saved key." : kind === "ollama" ? "Optional for Ollama." : "Use a new key if you change the provider or address."}>
            <Input key={kind + (keep ? "saved" : "new")} type="password" autoComplete="new-password" name="key" minLength={5} maxLength={4096} required={!keep && kind !== "ollama"} />
          </Field>
          <ErrorNotice error={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>Save</Button>
            <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>Cancel</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function ProviderRow({ entry, index, count }: { entry: Entry; index: number; count: number }) {
  const qc = useQueryClient();
  const item = path + "/" + entry.id;
  const change = useMutation({
    mutationFn: (action: "delete" | "up" | "down") => action === "delete"
      ? api(item, { method: "DELETE" })
      : api(item + "/move?direction=" + action, { method: "POST" }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey });
      await qc.invalidateQueries({ queryKey: ["review-capabilities"] });
    },
  });
  const test = useMutation({ mutationFn: () => api<{ result: string }>(item + "/test", { method: "POST" }) });
  return (
    <Card title={`${index + 1}. ${presets[entry.kind][0]}`}>
      <p className="break-all">{entry.model} · {entry.base_url}</p>
      <p className="my-2">{entry.key_set ? "Key set ••••" + entry.last_four : "No key"}</p>
      <div className="flex flex-wrap gap-2">
        <Button loading={test.isPending} onClick={() => test.mutate()}>Test connection</Button>
        <Editor entry={entry} />
        <Button disabled={!index || change.isPending} variant="secondary" onClick={() => change.mutate("up")}>Move up</Button>
        <Button disabled={index === count - 1 || change.isPending} variant="secondary" onClick={() => change.mutate("down")}>Move down</Button>
        <Button variant="danger" disabled={change.isPending} onClick={() => {
          if (window.confirm(`Delete ${entry.model} and its saved key?`)) change.mutate("delete");
        }}>Delete</Button>
      </div>
      <p role="status">{test.data && "Connection test — " + test.data.result}</p>
      <ErrorNotice error={test.error ?? change.error} />
    </Card>
  );
}

export default function AIProviders() {
  const list = useQuery({ queryKey, queryFn: () => api<List>(path), retry: false });
  if (list.isLoading) return <Loading />;
  if (!list.data) return <ErrorNotice error={list.error} />;
  const { items, platform_fallback } = list.data;
  return (
    <div className="grid gap-4">
      <Link href="/app/settings/" className="text-link">Back to settings</Link>
      <PageHeader title="AI provider" description="Add up to three providers. We try them in order. Your provider may charge for tests and reviews." />
      <Link href="/app/get-started/" className="action soft justify-self-start">Create your first project</Link>
      <p>{platform_fallback
        ? "If your providers fail or none are set, a platform provider may also receive your code. Pick providers whose terms say they do not train on your data."
        : "Your code is sent only to the provider you choose. Pick one whose terms say it does not train on your data."}</p>
      {!items.length && <p>No AI provider saved yet.</p>}
      {items.map((entry, index) => <ProviderRow key={JSON.stringify(entry)} entry={entry} index={index} count={items.length} />)}
      {items.length < 3 && <div><Editor /></div>}
    </div>
  );
}
