"use client";

import { McpSetup } from "@/components/McpSetup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import "./integrations.css";
import { Dialog } from "@/components/Dialog";
import { Activity, Bot, Cloud, Code2, MessageSquare, Ticket } from "lucide-react";
import Link from "next/link";
import { Badge, Button, Card, ErrorNotice, Loading, fmtDate } from "@/components/ui";
import { CloudConnect } from "@/components/cloud/CloudConnect";
import { api, isTracker, needsReconnect, skippedSites, type Connector, type Integration, type Tracker } from "@/lib/api";
import { useAccess } from "@/lib/access";
import { ListFooter } from "@/components/ListFooter";
import { useSteps } from "@/lib/lists";
import { integrationStatus, providerName } from "@/lib/providers";
import { ConnectorIcon } from "@/components/ConnectorIcon";
import { CLOUD_PROVIDERS, type CloudProvider } from "@/lib/cloud";
import type { SlackUserLink } from "@/lib/slack";
import { IllustratedEmpty } from "@/components/CloudIllustration";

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
      <ErrorNotice error={unlink.error} />
    </Card>
  );
}

export default function IntegrationsHub() {
  const qc = useQueryClient();
  const canManage = useAccess().can("integration:manage");
  const catalogue = useQuery({ queryKey: ["catalogue"], queryFn: () => api<Connector[]>("/api/v1/integrations/catalogue") });
  const installed = useQuery({ queryKey: ["integrations"], queryFn: () => api<Integration[]>("/api/v1/integrations") });
  const rows = useSteps(installed.data);
  const [group, setGroup] = useState<Connector["category"] | "all">("all");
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
  // Slack returns here with code and state in the fragment; the signed-in member finishes the install.
  const completeSlack = useMutation({
    mutationFn: (body: { code: string; state: string }) =>
      api("/api/v1/integrations/slack/complete", { method: "POST", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations"] });
      window.history.replaceState(null, "", "?connected=slack");
    },
  });
  const { mutate: finishSlack } = completeSlack;
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const code = hash.get("slack_code");
    const state = hash.get("slack_state");
    if (!code || !state) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    finishSlack({ code, state });
  }, [finishSlack]);
  const disconnect = useMutation({
    mutationFn: (id: string) => api(`/api/v1/integrations/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integrations"] }),
  });

  return (
    <>
      <section className="tool-head" aria-labelledby="ig-title">
        <div>
          <h1 id="ig-title">Integrations</h1>
          <p className="tool-counts" aria-label="Integrations overview">
            <span data-tone="teal">{installed.data ? `${installed.data.length} connected` : installed.error ? "Connections unavailable" : "Connections loading"}</span>
            <span data-tone="orange">{catalogue.data ? `${catalogue.data.filter((c) => c.status === "available").length} ready to connect` : "Catalogue loading"}</span>
            <span data-tone="plum">Read-only by default</span>
          </p>
        </div>
      </section>
      <div className="space-y-3">
        {params?.get("connected") && <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{providerName(params.get("connected")!)} is connected.</p>}
        {skippedSites(params).length > 0 && (
          <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Skipped {skippedSites(params).join(", ")}: already connected to another organization. Disconnect it there first, then reconnect here.
          </p>
        )}
        {params?.get("error") && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{params.get("error") === "no_repository_access" ? "GitHub did not confirm that you can see every repository in this installation, so nothing was connected. Start again with Connect GitHub, or ask the repository owner to do it." : `Connection failed: ${params.get("error")?.replaceAll("_", " ")}.`}</p>}
        {completeSlack.isPending && <Loading />}
        <ErrorNotice error={connectGithub.error ?? connectSlack.error ?? connectTracker.error ?? completeSlack.error} />
        <Card title="Connected" className="ig-block">
          {installed.isLoading ? <Loading /> : installed.error ? <ErrorNotice error={installed.error} onRetry={() => installed.refetch()} /> : !installed.data?.length ? (
            <IllustratedEmpty title="No services connected yet" tone="blue" scene="integrations"><p>Connect a provider to link code, tickets or cloud accounts. You can also <Link className="font-semibold text-link hover:underline" href="/app/projects/">add uploads and public repositories to a project</Link> without connecting a service.</p></IllustratedEmpty>
          ) : (
            <ul className="ig-connected">
              {rows.items?.map((i) => (
                <li key={i.id}>
                  <ConnectorIcon name={i.provider} />
                  <span className="min-w-0 flex-1"><b>{providerName(i.provider)}</b><span>{i.display_name} · since {fmtDate(i.created_at)}</span></span>
                  {needsReconnect(i) ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone="amber">Reconnect</Badge>
                      {canManage && isTracker(i.provider) && (
                        <Button variant="secondary" onClick={() => connectTracker.mutate(i.provider as Tracker)} disabled={connectTracker.isPending}>Reconnect</Button>
                      )}
                    </span>
                  ) : <Badge tone={integrationStatus(i.status)[1]}>{integrationStatus(i.status)[0]}</Badge>}
                  {canManage && <Dialog title="Disconnect integration?" trigger={open => <Button variant="ghost" onClick={open}>Disconnect</Button>}>
                    {close => <div className="space-y-4"><p>Disconnect <strong>{i.display_name}</strong> ({providerName(i.provider)})? Features that rely on this connection will stop working until it is connected again.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={disconnect.isPending} onClick={() => { close(); disconnect.mutate(i.id); }}>Disconnect integration</Button></div></div>}
                  </Dialog>}
                </li>
              ))}
            </ul>
          )}
          <ListFooter {...rows.footer} />
          <ErrorNotice error={disconnect.error} />
          {disconnect.isSuccess && <p role="status" className="rv-result mt-3">Disconnected. Connect it again from the list below at any time.</p>}
        </Card>

        {installed.data?.some((i) => i.provider === "slack") && <MySlackLink />}

        {catalogue.isLoading ? <Loading /> : catalogue.error ? <ErrorNotice error={catalogue.error} onRetry={() => catalogue.refetch()} /> : !catalogue.data?.length ? <p className="panel p-4">No integrations are available in the catalogue right now. You can still <Link className="font-semibold text-link hover:underline" href="/app/projects/">add a repository to a project</Link>.</p> : (
          <>
          <nav className="ig-filter" aria-label="Integration groups">
            <button type="button" aria-pressed={group === "all"} onClick={() => setGroup("all")}>All</button>
            {CATEGORIES.filter(({ key }) => catalogue.data?.some((c) => c.category === key)).map(({ key, label, icon: Icon }) =>
              <button key={key} type="button" data-group={key} aria-pressed={group === key} onClick={() => setGroup(key)}><Icon size={18} aria-hidden />{label}</button>)}
          </nav>
          {CATEGORIES.filter(({ key }) => group === "all" || group === key).map(({ key, label, icon: Icon }) => {
            const items = catalogue.data?.filter((c) => c.category === key) ?? [];
            if (!items.length) return null;
            return (
              <section key={key}>
                <h2 className="ig-group" data-group={key}>
                  <span aria-hidden><Icon /></span> {label}
                </h2>
                <div className="ig-cards">
                  {items.map((c) => (
                    <div key={c.key} data-card data-group={key} className="ig-card">
                      
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2.5 font-semibold"><ConnectorIcon name={c.key} />{c.name}</span>
                        <span className="flex flex-wrap gap-1">
                          {c.extra?.verification === "unverified" && <Badge tone="amber">Unverified</Badge>}
                          <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                        </span>
                      </div>
                      <p className="text-sm text-fg-muted">{c.description}</p>
                      {(!!c.reads.length || !!c.actions.length) && <details className="ig-fold">
                        <summary>What it reads and can do</summary>
                        {!!c.reads.length && <p>Reads: {c.reads.join(", ")}</p>}
                        {!!c.actions.length && <p>Can: {c.actions.join(", ")}</p>}
                      </details>}
                      {canManage && c.key === "github" && c.status === "available" && (
                        <Button className="mt-3" loading={connectGithub.isPending} onClick={() => connectGithub.mutate()}>Connect GitHub</Button>
                      )}
                      {canManage && c.key === "slack" && c.status === "available" && (
                        <Button className="mt-3" loading={connectSlack.isPending} onClick={() => connectSlack.mutate()}>Connect Slack</Button>
                      )}
                      {canManage && isTracker(c.key) && c.status === "available" && (
                        <Button
                          className="mt-3"
                          loading={connectTracker.isPending && connectTracker.variables === c.key}
                          onClick={() => connectTracker.mutate(c.key as Tracker)}
                        >
                          Connect {c.name}
                        </Button>
                      )}
                      {canManage && (CLOUD_PROVIDERS as readonly string[]).includes(c.key) && c.status === "available" && (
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
          })}
          </>
        )}
        <McpSetup />
      </div>
    </>
  );
}
