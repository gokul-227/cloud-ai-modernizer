"use client";

import Link from "next/link";
import { useState } from "react";
import { PublicShell } from "@/components/public/PublicShell";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { api, session } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/hooks";
import { slugify } from "@/lib/firstRun";

export default function FirstWorkspace() {
  const [expectedOrg] = useState(session.org);
  const [name, setName] = useState("");
  const [key] = useState(() => newIdempotencyKey());
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  return <PublicShell>
    <section className="panel mx-auto my-6 w-[calc(100%-2rem)] max-w-md space-y-4 p-5">
      <p className="text-sm text-slate-500">Step {created ? 2 : 1} of 2 · Workspace setup</p>
      {created ? <>
        <h1 className="text-2xl font-bold">Add your AI key</h1>
        <p>Use your own provider for AI reviews. Your provider may charge for use.</p>
        <Link className="action w-full bg-brand-600 text-white" href="/app/settings/ai-provider/">Settings → AI provider</Link>
        <Link className="action soft w-full" href="/app/get-started/">Skip — try a review without a key</Link>
        <p className="text-sm">Next, create your first project. Static checks work without a key. Trial AI depends on availability.</p>
      </> : <>
        <h1 className="text-2xl font-bold">Name your workspace</h1>
        <form className="space-y-4" onSubmit={async event => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/v1/workspaces", { expectedOrg, body: { name: name.trim(), slug: slugify(name.trim()) }, idempotencyKey: key });
            setCreated(true);
          } catch (e) { setError(e); }
          finally { setBusy(false); }
        }}>
          <Field label="Workspace name" hint="Choose a name for your team or project.">
            <Input required minLength={2} maxLength={200} value={name} onChange={e => setName(e.target.value)} />
          </Field>
          <ErrorNotice error={error} />
          <Button type="submit" className="w-full" disabled={name.trim().length < 2} loading={busy}>Continue</Button>
        </form>
      </>}
    </section>
  </PublicShell>;
}
