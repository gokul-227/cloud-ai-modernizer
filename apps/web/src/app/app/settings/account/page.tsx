"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Dialog } from "@/components/Dialog";
import { Button, Card, ErrorNotice, Facts, Field, Input, Loading, PageHeader, SuccessNotice } from "@/components/ui";
import { api, session } from "@/lib/api";
import { DELETE_PHRASE, deleteErrorMessage, deleteMyAccount, downloadMyData } from "@/lib/account";
import { useMe } from "@/lib/hooks";
import { AccountSuspended, isUserSuspended } from "@/components/AccountSuspended";

/** Personal account settings: the person's own data, not the organization's. */
export default function AccountPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const [deleted, setDeleted] = useState(false);
  // Leave before clearing the cache, or every query on the page refetches for a user that no longer exists.
  useEffect(() => {
    if (!deleted) return;
    let cancelled = false;
    void session.logout().finally(() => {
      if (cancelled) return;
      session.setOrg(null);
      qc.clear();
      router.replace("/");
    });
    return () => { cancelled = true; };
  }, [deleted, qc, router]);
  return deleted ? <Loading label="Your account was deleted. Signing you out" /> : <Account onDeleted={() => setDeleted(true)} />;
}

function Account({ onDeleted }: { onDeleted: () => void }) {
  const me = useMe();
  const [confirm, setConfirm] = useState("");
  const download = useMutation({ mutationFn: downloadMyData });
  const remove = useMutation({ mutationFn: () => deleteMyAccount(confirm), onSuccess: onDeleted });

  if (me.isLoading) return <Loading />;
  if (isUserSuspended(me.error)) return <AccountSuspended />;
  if (!me.data) return <ErrorNotice error={me.error} onRetry={() => me.refetch()} />;
  const user = me.data;
  const name = user.display_name || user.email;

  return (
    <>
      <PageHeader title="Your account" description="Your personal sign-in details and data. Organization settings are managed separately." />
      <div className="page-grid">
        <div>
          <Card title="Profile">
            <div className="flex items-center gap-3">
              <Avatar name={name} id={user.id ?? user.email} size="lg" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{name}</p>
                <p className="truncate text-sm text-fg-muted">{user.email}</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-fg-muted">Your name and email come from your sign-in provider. Change them there and they update the next time you sign in.</p>
          </Card>

          <EmailPreferences />

          <Card title="Download my data">
            <p className="text-sm text-fg-muted">
              A JSON file with your account details, your memberships and roles, linked Slack accounts, any platform staff role, the API keys and invitations you created and
              your recorded activity in each organization. Projects, reviews and reports belong to the organization; its owners can export them.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button variant="secondary" loading={download.isPending} onClick={() => download.mutate()}>
                <Download size={16} aria-hidden />Download my data
              </Button>
            </div>
            {download.isSuccess && <div className="mt-3"><SuccessNotice>Saved as {download.data}.</SuccessNotice></div>}
            <div className={download.error ? "mt-3" : undefined}><ErrorNotice error={download.error} onRetry={() => download.mutate()} /></div>
          </Card>

          <section aria-labelledby="danger-zone" className="panel border border-danger">
            <header className="px-4 pt-3"><h2 id="danger-zone" className="text-[17px] font-bold text-danger-fg">Delete my account</h2></header>
            <div className="p-4 pt-2 text-sm">
              <p>Deleting your account cannot be undone. When you delete it:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-fg-muted">
                <li>You leave every organization at once: {user.memberships.length ? user.memberships.map((m) => m.organization.name).join(", ") : "you are not in any organization"}.</li>
                <li>Your name and email are replaced with an anonymous placeholder. Your sign-in at our sign-in provider is deleted, which ends your sessions on every device.</li>
                <li>Invitations in your organizations that were addressed to your email get the placeholder address too.</li>
                <li>Organizations keep their audit history. It refers to you by an anonymous ID, but may still contain your email address (from invitations) and the IP addresses you used. These records are kept for security.</li>
                <li>If you are the only owner of an organization, make someone else an owner or delete that organization first.</li>
                {user.is_staff && <li>You are platform staff: another staff owner must close your staff role in the staff console first.</li>}
              </ul>
              <div className="mt-4">
                <Dialog title="Delete your account?" trigger={(open) => (
                  <Button variant="danger" onClick={() => { setConfirm(""); remove.reset(); open(); }}><Trash2 size={16} aria-hidden />Delete my account</Button>
                )}>
                  {(close) => (
                    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (confirm === DELETE_PHRASE) remove.mutate(); }}>
                      <p>This removes you from every organization and anonymizes your name and email. Type <strong>{DELETE_PHRASE}</strong> to confirm.</p>
                      <Field label="Confirmation">
                        <Input autoFocus autoComplete="off" aria-label={`Type ${DELETE_PHRASE} to confirm`} placeholder={DELETE_PHRASE} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                      </Field>
                      {remove.error ? <p role="alert" className="rounded-md bg-danger-tint px-3 py-2 text-sm text-danger-fg">{deleteErrorMessage(remove.error)}</p> : null}
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
                        <Button type="submit" variant="danger" disabled={confirm !== DELETE_PHRASE} loading={remove.isPending}>Delete my account</Button>
                      </div>
                    </form>
                  )}
                </Dialog>
              </div>
            </div>
          </section>
        </div>
        <div>
          <Card title="Your organizations">
            {user.memberships.length ? (
              <Facts items={user.memberships.map((m) => [m.organization.name, m.role_name] as [string, string])} />
            ) : <p className="text-fg-muted">You are not a member of any organization yet.</p>}
            <p className="mt-3 text-sm">
              {user.memberships.length
                ? <Link className="font-semibold text-link hover:underline" href="/app/settings/">Organization settings</Link>
                : <Link className="font-semibold text-link hover:underline" href="/onboarding/">Set up an organization</Link>}
            </p>
          </Card>
          <Card title="Your rights">
            <p className="text-sm text-fg-muted">
              How your data is used is described in the <Link className="text-link underline" href="/privacy/">privacy notice</Link>.
            </p>
            <p className="mt-2 text-sm text-fg-muted">Questions about your data:</p>
            <a className="break-words text-sm text-link underline" href="mailto:contact@ai-software-modernizer.com">contact@ai-software-modernizer.com</a>
          </Card>
        </div>
      </div>
    </>
  );
}

type Preferences = { review_ready: boolean; email_available: boolean };

/** Opt-in "review ready" email. While the platform has no email provider the choice is saved and says so. */
function EmailPreferences() {
  const qc = useQueryClient();
  const prefs = useQuery({ queryKey: ["me", "preferences"], queryFn: () => api<Preferences>("/api/v1/me/preferences", { org: false }), retry: false });
  const save = useMutation({
    mutationFn: (review_ready: boolean) => api<Preferences>("/api/v1/me/preferences", { method: "PUT", body: { review_ready }, org: false }),
    onSuccess: (data) => qc.setQueryData(["me", "preferences"], data),
  });
  return (
    <Card title="Email">
      {!prefs.data ? (prefs.isLoading ? <Loading /> : <ErrorNotice error={prefs.error} onRetry={() => prefs.refetch()} />) : <>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={prefs.data.review_ready} disabled={save.isPending}
            onChange={(e) => save.mutate(e.target.checked)} />
          <span>Email me when a review in one of my organizations is ready</span>
        </label>
        {!prefs.data.email_available && <p className="mt-2 text-xs text-fg-muted">Email delivery is not set up on this platform yet, so no emails are sent. Your choice is saved for when it is.</p>}
        <ErrorNotice error={save.error} />
      </>}
    </Card>
  );
}
