"use client";

import { McpSetup } from "@/components/McpSetup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "@/components/Dialog";
import { Activity, Bot, Bug, ChartLine, Cloud, CloudCog, Code2, FileArchive, FolderGit2, GitBranch, GitMerge, KanbanSquare, MessageSquare, MessagesSquare, Network, Plug, Ticket, Workflow } from "lucide-react";
import Link from "next/link";
import { Badge, Button, Card, ErrorNotice, Loading, PageHeader, Table, Td, fmtDate } from "@/components/ui";
import { CloudConnect } from "@/components/cloud/CloudConnect";
import { api, isTracker, needsReconnect, skippedSites, type Connector, type Integration, type Tracker } from "@/lib/api";
import { CLOUD_PROVIDERS, type CloudProvider } from "@/lib/cloud";
import type { SlackUserLink } from "@/lib/slack";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

const CONNECTOR_ICONS: Record<string, [typeof Bot, string]> = {
  upload: [FileArchive, "from-blue-500 to-cyan-400"], public_git: [FolderGit2, "from-emerald-500 to-teal-500"], github: [GitBranch, "from-slate-700 to-slate-900"],
  gitlab: [GitMerge, "from-orange-500 to-amber-500"], bitbucket: [FolderGit2, "from-blue-600 to-indigo-500"], mcp: [Bot, "from-violet-500 to-indigo-500"],
  slack: [MessageSquare, "from-pink-500 to-fuchsia-500"], teams: [MessagesSquare, "from-indigo-500 to-violet-500"], jira: [KanbanSquare, "from-blue-500 to-blue-700"],
  linear: [Workflow, "from-violet-600 to-slate-700"], aws: [Cloud, "from-amber-500 to-orange-500"], azure: [CloudCog, "from-sky-500 to-blue-600"],
  gcp: [Network, "from-emerald-500 to-green-600"], sentry: [Bug, "from-purple-600 to-pink-500"], datadog: [ChartLine, "from-violet-500 to-purple-700"],
};
function ConnectorIcon({ name }: { name: string }) {
  const [Icon, tile] = CONNECTOR_ICONS[name] ?? [Plug, "from-slate-500 to-slate-600"];
  return <span className={`grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white ${tile}`}><Icon size={20} aria-hidden /></span>;
}

const CATEGORIES: { key: Connector["category"]; label: string; icon: typeof Bot }[] = [
  { key: "code", label: "Code", icon: Code2 },
  { key: "agent", label: "AI agents & IDEs", icon: Bot },
  { key: "chat", label: "Chat", icon: MessageSquare },
  { key: "tickets", label: "Tickets", icon: Ticket },
  { key: "cloud", label: "Cloud accounts", icon: Cloud },
  { key: "observability", label: "Observability", icon: Activity },
];
const STATUS = {
  available: { label: "Available", tone: "green" },
  needs_platform_setup: { label: "Awaiting app registration", tone: "amber" },
  planned: { label: "Planned", tone: "slate" },
} as const;

function MySlackLink() {
  const qc = useQueryClient();
  const links = useQuery({ queryKey: ["slack-link"], queryFn: () => api<SlackUserLink[]>("/api/v1/integrations/slack/link") });
  const unlink = useMutation({
    mutationFn: () => api("/api/v1/integrations/slack/link", { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["slack-link"] }),
  });
  return (
    <Card title="Your Slack link">
      {links.isLoading ? <Loading /> : links.error ? <ErrorNotice error={links.error} onRetry={() => links.refetch()} /> : !links.data?.length ? (
        <p className="text-sm text-slate-500">
          Not linked. Message the Slack bot (say <code>link</code>) to get a one-time link; the bot only runs commands for linked users.
        </p>
      ) : (
        <div className="flex items-center justify-between gap-4 text-sm">
          <span>
            {links.data.map((l) => `${l.slack_user_id}${l.workspace ? ` in ${l.workspace}` : ""}`).join(", ")} · the bot acts with your permissions
          </span>
          <Dialog title="Unlink your Slack account?" trigger={open => <Button variant="secondary" onClick={open}>Unlink</Button>}>
            {close => <div className="space-y-4"><p>Remove your Slack account link? The bot will no longer run commands as your user until you link again.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={unlink.isPending} onClick={() => { close(); unlink.mutate(); }}>Unlink account</Button></div></div>}
          </Dialog>
        </div>
      )}
      <ErrorNotice error={links.error ?? unlink.error} />
    </Card>
  );
}

export default function IntegrationsHub() {
  const qc = useQueryClient();
  const catalogue = useQuery({ queryKey: ["catalogue"], queryFn: () => api<Connector[]>("/api/v1/integrations/catalogue") });
  const installed = useQuery({ queryKey: ["integrations"], queryFn: () => api<Integration[]>("/api/v1/integrations") });
  const connectGithub = useMutation({
    mutationFn: () => api<{ url: string }>("/api/v1/integrations/github/install"),
    onSuccess: (d) => {
      window.location.href = d.url;
    },
  });
  const connectSlack = useMutation({
    mutationFn: () => api<{ url: string }>("/api/v1/integrations/slack/install"),
    onSuccess: (d) => {
      window.location.href = d.url;
    },
  });
  const connectTracker = useMutation({
    mutationFn: (provider: Tracker) => api<{ url: string }>(`/api/v1/integrations/${provider}/install`),
    onSuccess: (d) => {
      window.location.href = d.url;
    },
  });
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const disconnect = useMutation({
    mutationFn: (id: string) => api(`/api/v1/integrations/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integrations"] }),
  });

  return (
    <>
      <PageHeader
        title="Integrations hub"
        description="Connect where your product lives. Every connection is read-only by default; anything that changes your systems needs an approval."
      />
      <section className="mb-3 grid items-center gap-3 overflow-hidden rounded-xl bg-gradient-to-r from-teal-700 via-blue-700 to-violet-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Integration overview">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-teal-100">Connected ecosystem</p><h2 className="mt-1 text-xl font-bold">Bring your engineering tools together</h2><p className="mt-1 max-w-2xl text-sm text-blue-50">Connect repositories, cloud accounts and collaboration tools. Review each connector’s access before you authorize it.</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">Read-only by default</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">Approval for changes</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">Unverified services labeled</span></div></div><CloudIllustration tone="green" scene="integrations"/>
      </section>
      <div className="space-y-3">
        {params?.get("connected") && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Connected {params.get("connected")}.</p>}
        {skippedSites(params).length > 0 && (
          <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Skipped {skippedSites(params).join(", ")}: already connected to another organization. Disconnect it there first, then reconnect here.
          </p>
        )}
        {params?.get("error") && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">Connection failed: {params.get("error")?.replaceAll("_", " ")}.</p>}
        <ErrorNotice error={connectGithub.error ?? connectSlack.error ?? connectTracker.error} />
        <Card title="Connected">
          {installed.isLoading ? <Loading /> : installed.error ? <ErrorNotice error={installed.error} onRetry={() => installed.refetch()} /> : !installed.data?.length ? (
            <IllustratedEmpty title="No services connected yet" tone="blue" scene="integrations"><p>Connect a provider to link code, tickets or cloud accounts. You can also <Link className="font-semibold text-link hover:underline" href="/app/projects/">add uploads and public repositories to a project</Link> without connecting a service.</p></IllustratedEmpty>
          ) : (
            <Table responsive head={["Connector", "Account", "Status", "Connected", ""]}>
              {installed.data.map((i) => (
                <tr key={i.id}>
                  <Td label="Connector">{i.provider}</Td>
                  <Td label="Account">{i.display_name}</Td>
                  <Td label="Status">
                    {needsReconnect(i) ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge tone="amber">Reconnect</Badge>
                        {isTracker(i.provider) && (
                          <Button variant="ghost" onClick={() => connectTracker.mutate(i.provider as Tracker)} disabled={connectTracker.isPending}>
                            Reconnect
                          </Button>
                        )}
                      </span>
                    ) : (
                      <Badge tone={i.status === "active" ? "green" : "amber"}>{i.status}</Badge>
                    )}
                  </Td>
                  <Td label="Connected" className="text-slate-500">{fmtDate(i.created_at)}</Td>
                  <Td className="text-right"><Dialog title="Disconnect integration?" trigger={open => <Button variant="ghost" onClick={open}>Disconnect</Button>}>
                    {close => <div className="space-y-4"><p>Disconnect <strong>{i.provider}</strong>? Features that rely on this connection will stop working until it is connected again.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={disconnect.isPending} onClick={() => { close(); disconnect.mutate(i.id); }}>Disconnect integration</Button></div></div>}
                  </Dialog></Td>
                </tr>
              ))}
            </Table>
          )}
          <ErrorNotice error={installed.error ?? disconnect.error} />
        </Card>

        {installed.data?.some((i) => i.provider === "slack") && <MySlackLink />}



        {catalogue.isLoading ? <Loading /> : catalogue.error ? <ErrorNotice error={catalogue.error} onRetry={() => catalogue.refetch()} /> : !catalogue.data?.length ? <p className="panel p-4">No integrations are available in the catalogue right now. You can still <Link className="font-semibold text-link hover:underline" href="/app/projects/">add a repository to a project</Link>.</p> : (
          CATEGORIES.map(({ key, label, icon: Icon }) => {
            const items = catalogue.data?.filter((c) => c.category === key) ?? [];
            if (!items.length) return null;
            return (
              <section key={key}>
                <h2 className="mb-2 flex flex-wrap items-center gap-2 text-[17px] font-semibold">
                  <span className="grid size-9 place-items-center rounded-full bg-blue-100 text-blue-700 dark:bg-slate-700 dark:text-blue-200"><Icon className="size-5" aria-hidden /></span> {label}
                </h2>
                <div className="flex flex-wrap gap-3">
                  {items.map((c) => (
                    <div key={c.key} className="panel relative min-w-0 flex-[1_1_18rem] overflow-hidden p-4 transition hover:-translate-y-0.5 hover:shadow-card">
                      <span className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-brand-500 to-purple-500" aria-hidden="true"/>
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2.5 font-semibold"><ConnectorIcon name={c.key} />{c.name}</span>
                        <span className="flex flex-wrap gap-1">
                          {c.extra?.verification === "unverified" && <Badge tone="amber">Unverified</Badge>}
                          <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-400">{c.description}</p>
                      {!!c.reads.length && <p className="mt-2 text-xs text-slate-500">Reads: {c.reads.join(", ")}</p>}
                      {!!c.actions.length && <p className="text-xs text-slate-500">Can: {c.actions.join(", ")}</p>}
                      {c.key === "github" && c.status === "available" && (
                        <Button className="mt-3" loading={connectGithub.isPending} onClick={() => connectGithub.mutate()}>Connect GitHub</Button>
                      )}
                      {c.key === "slack" && c.status === "available" && (
                        <Button className="mt-3" loading={connectSlack.isPending} onClick={() => connectSlack.mutate()}>Connect Slack</Button>
                      )}
                      {isTracker(c.key) && c.status === "available" && (
                        <Button
                          className="mt-3"
                          loading={connectTracker.isPending && connectTracker.variables === c.key}
                          onClick={() => connectTracker.mutate(c.key as Tracker)}
                        >
                          Connect {c.name}
                        </Button>
                      )}
                      {(CLOUD_PROVIDERS as readonly string[]).includes(c.key) && c.status === "available" && (
                        <CloudConnect provider={c.key as CloudProvider} />
                      )}
                      {c.key === "upload" || c.key === "public_git" ? (
                        <Link className="mt-3 inline-block text-sm text-link hover:underline" href="/app/projects/">Add on a project →</Link>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            );
          })
        )}
        <ErrorNotice error={catalogue.error} onRetry={() => catalogue.refetch()} />
        <McpSetup />
      </div>
    </>
  );
}
