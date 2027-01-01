"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Building2, LayoutDashboard, Sparkles } from "lucide-react";
import { Setup, type Step } from "@/components/public/Setup";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { api, session } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/hooks";
import { slugify } from "@/lib/firstRun";
import { trackOnce } from "@/lib/analytics";

const STEPS: Step[] = [
  [Building2, "Name your workspace", "A home for your first projects."],
  [Sparkles, "Add your AI key", "Optional. You can do this later."],
  [LayoutDashboard, "Get started", "Add your first project for review."],
];

export default function FirstWorkspace() {
  const [expectedOrg] = useState(session.org);
  const [name, setName] = useState("");
  const [key] = useState(() => newIdempotencyKey());
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => trackOnce("onboarding", "onboarding_started", { step: "workspace" }), []);

  return (
    <Setup title={created ? "Add your AI key" : "Name your workspace"} steps={STEPS} active={created ? 1 : 0}>
      {created ? <>
        <p>Use your own provider for AI reviews. Your provider may charge for use.</p>
        <Link className="action w-full bg-brand-600 text-white" href="/app/settings/ai-provider/">Settings → AI provider</Link>
        <Link className="action soft w-full" href="/app/get-started/">Skip — try a review without a key</Link>
        <p className="text-sm">Next, create your first project. Static checks work without a key. Trial AI depends on availability.</p>
      </> : <>
        <p>A workspace groups projects by team, client or department. You can add more later.</p>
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
    </Setup>
  );
}
