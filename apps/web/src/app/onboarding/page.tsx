"use client";

import { chooseOrganization } from "@/lib/organization";

import { useQueryClient } from "@tanstack/react-query";
import { Setup } from "@/components/public/Setup";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { api, session, type Org, type Workspace } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/hooks";

export default function Onboarding() {
  const router = useRouter();
  const qc = useQueryClient();
  useEffect(() => { if (!session.token()) router.replace("/login/"); }, [router]);
  const [orgName, setOrgName] = useState("");
  const [wsName, setWsName] = useState("Default");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [keys] = useState(() => ({ org: newIdempotencyKey(), ws: newIdempotencyKey() }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const org = await api<Org>("/api/v1/organizations", { body: { name: orgName }, org: false, idempotencyKey: keys.org });
      chooseOrganization(qc, org.id);
      const slug = wsName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").padEnd(3, "0").slice(0, 63);
      await api<Workspace>("/api/v1/workspaces", { body: { name: wsName, slug }, idempotencyKey: keys.ws });
      router.replace("/app/get-started/");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Setup title="Set up your organization" create>
      <p>You’ll be the owner. You can invite your team after setup.</p>
      <form onSubmit={submit} aria-busy={busy} className="space-y-4">
        <Field label="Organization name" hint="Use a name your team will recognise.">
          <Input required minLength={2} autoComplete="organization" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
        </Field>
        <Field label="First workspace" hint="A workspace groups projects by team, client or department.">
          <Input required minLength={2} value={wsName} onChange={(e) => setWsName(e.target.value)} />
        </Field>
        <ErrorNotice error={error} />
        <Button type="submit" loading={busy} className="w-full">
          {busy ? "Creating organization…" : "Create organization"}
        </Button>
      </form>
    </Setup>
  );
}
