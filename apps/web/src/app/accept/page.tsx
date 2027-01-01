"use client";

import { noteJoined, rememberInvitation, validInvite } from "@/lib/invitations";
import { useMe } from "@/lib/hooks";
import { chooseOrganization } from "@/lib/organization";

import { useQueryClient } from "@tanstack/react-query";
import { Setup } from "@/components/public/Setup";
import { MailOpen } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useSyncExternalStore } from "react";
import { Button, ErrorNotice, Loading } from "@/components/ui";
import { api, ApiError, session } from "@/lib/api";

function subscribeHash(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

function Accept() {
  const legacyToken = useSearchParams().get("token");
  const hash = useSyncExternalStore(subscribeHash, () => location.hash, () => "");
  const raw = legacyToken ?? new URLSearchParams(hash.slice(1)).get("token") ?? "";
  const token = validInvite(raw) ? raw : "";
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const me = useMe();

  // The stored session is only known in the browser, so the server render assumes one.
  const signedOut = useSyncExternalStore(subscribeHash, () => !session.token(), () => false);
  async function switchAccount() {
    setBusy(true);
    await session.logout();
    session.setOrg(null);
    qc.clear();
    rememberInvitation(token);
    router.replace("/login/");
  }

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ organization_id: string }>("/api/v1/invitations/accept", { body: { token }, org: false });
      chooseOrganization(qc, r.organization_id);
      noteJoined(r.organization_id);
      router.replace("/app/dashboard/");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Setup title="Join organization" invite signedOut={signedOut} onSignIn={token ? () => rememberInvitation(token) : undefined}>
      <div className="flex items-start gap-3">
        <span className="soft grid size-10 shrink-0 place-items-center rounded-full">
          <MailOpen size={20} aria-hidden />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold">Team invitation</h2>
          <p>Accepting adds you to the team that invited you and opens its dashboard, with its projects and reviews.</p>
        </div>
      </div>
      {!token && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950 dark:text-red-200">
          This link is incomplete. Open the full link from your invitation or ask the sender for a new one.
        </p>
      )}
      {signedOut ? (
        <>
          <p>Sign in with the invited email address to return here and confirm. If needed, reopen your invitation.</p>
          <a className="action w-full bg-brand-600 text-white hover:bg-brand-700" href="/login/" onClick={() => rememberInvitation(token)}>Sign in</a>
        </>
      ) : (
        <>
          {me.data?.email && <p className="rounded-md bg-field px-3 py-2 text-sm">Signed in as <strong className="break-all">{me.data.email}</strong>. The invitation only works for the address it was sent to.</p>}
          <ErrorNotice error={error} />
          {!!error && (
            <p>{error instanceof ApiError && error.status === 404
              ? "This link may have expired, been cancelled or already been used. Ask the sender for a new invitation."
              : "Check your connection and make sure you signed in with the invited email address before trying again."}</p>
          )}
          <Button className="w-full" onClick={accept} loading={busy} disabled={!token}>
            {busy ? "Joining organization…" : "Accept invitation"}
          </Button>
          {token && <Button variant="secondary" className="w-full" disabled={busy} onClick={switchAccount}>
            Sign out and use the invited email
          </Button>}
        </>
      )}
    </Setup>
  );
}

export default function AcceptPage() {
  return (
    <Suspense fallback={<Setup title="Join organization" invite><Loading label="Loading invitation" /></Setup>}>
      <Accept />
    </Suspense>
  );
}
