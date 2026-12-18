"use client";

import { chooseOrganization } from "@/lib/organization";

import { useQueryClient } from "@tanstack/react-query";
import { Brand } from "@/components/Brand";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, ErrorNotice, Loading } from "@/components/ui";
import { api, session } from "@/lib/api";

function Accept() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (!session.token()) {
    return (
      <p className="text-sm">
        Sign in with the invited email address first, then open this link again.{" "}
        <a className="text-link hover:underline" href="/login/">
          Sign in
        </a>
      </p>
    );
  }
  const accept = async () => {
    setBusy(true);
    try {
      const r = await api<{ organization_id: string }>("/api/v1/invitations/accept", { body: { token }, org: false });
      chooseOrganization(qc, r.organization_id);
      router.replace("/app/dashboard/");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="panel space-y-4 p-4">
      <h1 className="text-2xl font-bold">Join organization</h1>
      <ErrorNotice error={error} />
      <Button onClick={accept} loading={busy} disabled={!token}>
        Accept invitation
      </Button>
    </div>
  );
}

export default function AcceptPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="mb-5"><Brand /></div>
      <Suspense fallback={<Loading />}>
        <Accept />
      </Suspense>
    </div>
  );
}
