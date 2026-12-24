"use client";

import { slugify } from "@/lib/firstRun";
import { chooseOrganization } from "@/lib/organization";

import { useQueryClient } from "@tanstack/react-query";
import { Setup } from "@/components/public/Setup";
import Link from "next/link";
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
  const [createdOrg, setCreatedOrg] = useState<Org | null>(null);
  const [wsName, setWsName] = useState("Default");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [keys] = useState(() => ({ org: newIdempotencyKey(), ws: newIdempotencyKey() }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || orgName.trim().length < 2 || wsName.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      const org = createdOrg ?? await api<Org>("/api/v1/organizations", {
        body: { name: orgName.trim() }, org: false, idempotencyKey: keys.org,
      });
      setCreatedOrg(org);
      if (!createdOrg) chooseOrganization(qc, org.id);
      await api<Workspace>("/api/v1/workspaces", {
        expectedOrg: org.id,
        body: { name: wsName.trim(), slug: slugify(wsName) }, idempotencyKey: keys.ws,
      });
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
          <Input required minLength={2} maxLength={200} disabled={busy || !!createdOrg} autoComplete="organization" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
        </Field>
        <Field label="First workspace" hint="A workspace groups projects by team, client or department.">
          <Input required minLength={2} maxLength={200} disabled={busy} value={wsName} onChange={(e) => setWsName(e.target.value)} />
        </Field>
        <ErrorNotice error={error} />
        <Button type="submit" disabled={orgName.trim().length < 2 || wsName.trim().length < 2} loading={busy} className="w-full">
          {createdOrg ? "Finish workspace setup" : busy ? "Creating organization…" : "Create organization"}
        </Button>
      </form>
      <p className="border-t border-divider pt-4 text-sm text-fg-muted">
        Not setting up a team? You can <Link href="/app/settings/account/" className="inline font-semibold text-link underline">download your data or delete your account</Link> at any time.
      </p>
    </Setup>
  );
}
