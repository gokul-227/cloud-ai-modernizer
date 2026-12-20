"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Card, ErrorNotice, Facts, Loading, PageHeader } from "@/components/ui";
import { api, session, type Integration, type Role } from "@/lib/api";
import { useCurrentMembership, useMe } from "@/lib/hooks";
import { linkTokenOrg, type SlackUserLink } from "@/lib/slack";
import { PermissionList } from "@/components/PermissionList";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

// Sign-in is enforced by the /app layout; the token comes from the bot's direct message.
function LinkSlack() {
  const token = useSearchParams().get("token") ?? "";
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<SlackUserLink | null>(null);
  const org = linkTokenOrg(token);
  const membership = me?.memberships.find((m) => m.organization.id === org);

  if (!token || !org) {
    return <GetLink />;
  }
  if (me && !membership) {
    return (
      <IllustratedEmpty title="This organization is not available to your account" tone="orange"><p>This link is for an organization you are not a member of. Sign in with the account that belongs to it, or ask an admin to invite you.</p><Link className="action soft mt-3" href="/app/members/">Review organization access</Link></IllustratedEmpty>
    );
  }
  if (done) {
    return (
      <div className="space-y-2 text-sm">
        <p className="rounded-md bg-emerald-50 p-3 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Linked Slack user <code>{done.slack_user_id}</code>{done.workspace ? ` in ${done.workspace}` : ""}. Go back to Slack and try your command again.
        </p>
        <Link className="text-link hover:underline" href="/app/integrations/">Manage your Slack link</Link>
      </div>
    );
  }
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (session.org() !== org) {
        session.setOrg(org);
        qc.clear();
      }
      setDone(await api<SlackUserLink>("/api/v1/integrations/slack/link", { body: { token } }));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm sm:[&>p]:flex-1">
      <p>
        Link your Slack account to <strong>{me?.display_name}</strong> in <strong>{membership?.organization.name}</strong>?
        The bot will then act with your permissions in this organization.
      </p>
      <ErrorNotice error={error} />
      <Button onClick={confirm} loading={busy}>Link Slack account</Button>
    </div>
  );
}

const STEPS = [
  ["Open a direct message with the bot", "In Slack, find the app under Apps and open a chat with it."],
  ["Send the word “link”", "The bot replies to you in private with a link to this page."],
  ["Open the link and confirm", "It works once and stops working after 15 minutes."],
];

function GetLink() {
  return (
    <>
      <h2 className="text-xl font-bold">Get your personal link from Slack</h2>
      <p className="mt-1 text-slate-600 dark:text-slate-400">This page opens from a link that the Slack bot sends you. The address you used does not contain one.</p>
      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="panel flex flex-col gap-3 p-4">
            <span className={`grid size-10 shrink-0 place-items-center rounded-full ${["bg-purple-100 text-purple-800", "bg-blue-100 text-blue-700", "bg-green-100 text-green-800"][i]} font-bold`} aria-hidden>{i + 1}</span>
            <span><span className="block font-semibold">{title}</span><span className="mt-1 block text-sm text-slate-600 dark:text-slate-400">{text}</span></span>
          </li>
        ))}
      </ol>
    </>
  );
}

function SlackStatus() {
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: () => api<Integration[]>("/api/v1/integrations"), retry: false });
  const links = useQuery({ queryKey: ["slack-link"], queryFn: () => api<SlackUserLink[]>("/api/v1/integrations/slack/link"), retry: false });
  const slack = integrations.data?.filter((i) => i.provider === "slack" && i.status === "active") ?? [];
  return (
    <Card title="Slack in this organization">
      {integrations.isLoading || links.isLoading ? <Loading /> : integrations.error || links.error ? <ErrorNotice error={integrations.error ?? links.error} onRetry={integrations.error ? () => integrations.refetch() : () => links.refetch()} /> : (
        <>
          <Facts items={[
            ["Slack workspace", slack.length ? slack.map((i) => i.display_name).join(", ") : "Not connected"],
            ["Your account", links.data?.length ? "Linked" : "Not linked"],
          ]} />
          {!slack.length && <p className="mt-3 text-slate-600 dark:text-slate-400">An admin must connect Slack before the bot can answer.</p>}
          <Link className="action soft mt-3" href="/app/integrations/">Open integrations</Link>
        </>
      )}
    </Card>
  );
}

export default function LinkSlackPage() {
  const { membership } = useCurrentMembership();
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Role[]>("/api/v1/roles"), retry: false });
  const role = roles.data?.find((r) => r.key === membership?.role_key);
  return (
    <>
      <PageHeader crumbs={[["Integrations hub", "/app/integrations/"]]} title="Link your Slack account" description="Ask about projects and start reviews from Slack, with your own permissions." />
      <div className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-700 to-violet-600 p-4 text-white sm:grid-cols-[1fr_auto]"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-100">Personal connection</p><h2 className="mt-1 text-lg font-bold">Slack follows your organization access</h2><p className="mt-1 text-sm text-blue-50">Commands run with your permissions, and linking can be removed at any time.</p></div><CloudIllustration tone="purple" scene="integrations"/></div>
      <div className="page-grid">
        <div>
          <Card>
            <Suspense fallback={<Loading />}>
              <LinkSlack />
            </Suspense>
          </Card>
          <Card title="What the bot may do for you">
            <p className="mb-3 text-slate-600 dark:text-slate-400">
              After linking, the bot acts as you{membership ? ` (${membership.role_name})` : ""}. It can do nothing that you cannot do here.
            </p>
            {role && <PermissionList permissions={role.permissions} label="Permissions the bot uses" columns />}
          </Card>
        </div>
        <div>
          <SlackStatus />
        </div>
      </div>
    </>
  );
}
