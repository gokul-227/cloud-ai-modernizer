"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Dialog } from "@/components/Dialog";
import { Suspense, useState } from "react";
import { Badge, Button, Card, ErrorNotice, Field, Input, Loading, PageHeader, Select, SuccessNotice, Table, Td, fmtDate } from "@/components/ui";
import { projectTabs } from "@/components/ProjectLinks";
import { Avatar } from "@/components/Avatar";
import Link from "next/link";
import { Repository } from "@/components/Repository";
import { MigrationPlan } from "@/components/MigrationPlan";
import { ProjectCloud } from "@/components/cloud/ProjectCloud";
import { ProductReview } from "@/components/review/ProductReview";
import { GitHubLinkCard } from "@/components/GitHubLinkCard";
import { api, type Environment, type Member, type Project } from "@/lib/api";
import { ListFooter } from "@/components/ListFooter";
import { useProjectReviews, useSteps, useWorkspaces } from "@/lib/lists";
import { useAccess } from "@/lib/access";
import { highRisk } from "@/lib/reviewDetails";
import { TabBar, useHashTab } from "@/components/Tabs";
import { ScoreRing } from "@/components/review/Score";
import { IllustratedEmpty } from "@/components/CloudIllustration";

const PROJECT_TABS = [
  { key: "repository", label: "Repository" }, { key: "review", label: "Review" }, { key: "migration", label: "Migration plan" },
  { key: "connections", label: "Connections" }, { key: "environments", label: "Environments" },
] as const;

function Detail() {
  const id = useSearchParams().get("id") ?? "";
  const qc = useQueryClient();
  const project = useQuery({ queryKey: ["project", id], queryFn: () => api<Project>(`/api/v1/projects/${id}`), enabled: !!id });
  const envs = useQuery({
    queryKey: ["project", id, "envs"],
    queryFn: () => api<Environment[]>(`/api/v1/projects/${id}/environments`),
    enabled: !!id,
  });
  const envRows = useSteps(envs.data);
  const reviews = useProjectReviews(id);
  const workspaces = useWorkspaces();
  const access = useAccess();
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members"), retry: false });
  const tab = useHashTab(PROJECT_TABS, "repository");
  const [env, setEnv] = useState({ key: "", name: "", tier: "non_production" });
  const addEnv = useMutation({
    mutationFn: () => api<Environment>(`/api/v1/projects/${id}/environments`, { body: env }),
    onSuccess: () => {
      setEnv({ key: "", name: "", tier: "non_production" });
      qc.invalidateQueries({ queryKey: ["project", id, "envs"] });
    },
  });
  const removeEnv = useMutation({
    mutationFn: (envId: string) => api(`/api/v1/environments/${envId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["project", id, "envs"] }),
  });
  const archive = useMutation({
    mutationFn: () => api(`/api/v1/projects/${id}`, { method: "PATCH", body: { archived: !project.data?.archived_at } }),
    onSuccess: () => ["project", "projects", "workspaces"].forEach((key) => qc.invalidateQueries({ queryKey: [key] })),
  });

  if (project.isLoading) return <Loading />;
  if (project.error || !project.data) return <ErrorNotice error={project.error ?? new Error("Project not found")} onRetry={() => project.refetch()} />;
  const p = project.data;
  const can = (permission: string) => access.can(permission, p.workspace_id, p.id);
  const latest = reviews.items?.find((r) => r.status === "completed");
  const workspace = workspaces.data?.items.find((w) => w.id === p.workspace_id)?.name;
  const figure = (value: string | number | undefined, query: { data?: unknown; error: unknown }) => (query.data ? value ?? "–" : query.error ? "–" : "…");

  return (
    <>
      <section className="panel mb-3 overflow-hidden" aria-label="Project overview">
        <div aria-hidden className="h-20 bg-brand-600 sm:h-32" />
        <div className="px-4 pt-4">
          <PageHeader scene="code"
        crumbs={[["Projects", "/app/projects/"]]}
        title={p.name}
        actions={!can("project:update") ? null : p.archived_at ? <Button variant="secondary" loading={archive.isPending} onClick={() => archive.mutate()}>Restore project</Button> : (
          <Dialog title="Archive project?" trigger={open => <Button variant="secondary" onClick={open}>Archive project</Button>}>
            {close => <div className="space-y-4"><p>Archive <strong>{p.name}</strong>? The project and its review history will remain available, and you can restore it later.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="primary" loading={archive.isPending} onClick={() => { close(); archive.mutate(); }}>Archive project</Button></div></div>}
          </Dialog>
        )}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 p-4">
          <ScoreRing score={latest?.overall_score} size={56} />
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold">{p.description || "Add code or requirements, then run a review"}</p>
            <p className="text-sm text-fg-muted">{workspace ? `In ${workspace} · ` : ""}Created {fmtDate(p.created_at)}</p>
            <div className="mt-2 flex flex-wrap gap-2"><Badge><span className="font-mono">{p.slug}</span></Badge><Badge tone={p.archived_at ? "amber" : "green"}>{p.archived_at ? "Archived" : "Active"}</Badge></div>
          </div>
          <dl className="grid grid-cols-3 gap-x-6 text-sm">
            <div><dt className="text-xs text-fg-muted">Critical + high</dt><dd className="text-xl font-bold tabular-nums">{figure(latest ? highRisk(latest) : "–", reviews)}</dd></div>
            <div><dt className="text-xs text-fg-muted">Reviews</dt><dd className="text-xl font-bold tabular-nums">{figure(reviews.total, reviews)}</dd></div>
            <div><dt className="text-xs text-fg-muted">Environments</dt><dd className="text-xl font-bold tabular-nums">{figure(envs.data?.length, envs)}</dd></div>
          </dl>
        </div>
        {!!members.data?.length && <Link href="/app/members/" className="mx-4 mb-3 flex w-fit items-center gap-2 rounded-md px-1 text-sm font-semibold text-fg-muted hover:underline">
          <span className="flex -space-x-2" aria-hidden>{members.data.slice(0, 5).map(m => <Avatar key={m.user_id} size="sm" name={m.display_name || m.email} id={m.user_id} />)}</span>
          {members.data.length === 1 ? "1 member" : `${members.data.length} members`} in this organization
        </Link>}
        <TabBar label="Project sections" active={tab} items={projectTabs(p.id, latest?.id)} />
      </section>
      
      <ErrorNotice error={archive.error} />
      
      {tab === "repository" && <section id="repository"><Repository projectId={id} /></section>}
      {tab === "review" && <section id="review"><ProductReview projectId={id} canRun={can("repository:analyze")} /></section>}
      {tab === "migration" && <section id="migration"><MigrationPlan key={id} projectId={id} /></section>}
      {tab === "connections" && <div id="connections" className="grid items-start gap-3 lg:grid-cols-2">
        <ProjectCloud projectId={id} canEdit={can("project:update")} />
        <GitHubLinkCard project={p} canEdit={can("project:update")} />
      </div>}
      {tab === "environments" && <div id="environments" className="grid items-start gap-3 xl:grid-cols-3">
        <Card title="Environments" className={can("environment:manage") ? "xl:col-span-2" : "xl:col-span-3"}>
          {envs.isLoading ? (
            <Loading />
          ) : envs.error ? <ErrorNotice error={envs.error} onRetry={() => envs.refetch()} /> : !envs.data?.length ? <IllustratedEmpty title="No environments yet" tone="purple"><p>Add development, staging or production environments to describe where this project runs.</p></IllustratedEmpty> : (
            <Table responsive head={["Key", "Name", "Tier", "Created", ""]}>
              {envRows.items?.map((e) => (
                <tr key={e.id}>
                  <Td label="Key" className="font-mono text-xs">{e.key}</Td>
                  <Td label="Name">{e.name}</Td>
                  <Td label="Tier">
                    <Badge tone={e.tier === "production" ? "red" : "slate"}>{e.tier === "production" ? "Production" : "Non-production"}</Badge>
                  </Td>
                  <Td label="Created" className="text-slate-500">{fmtDate(e.created_at)}</Td>
                  <Td className="text-right">
                    {can("environment:manage") && <Dialog title="Remove environment?" trigger={open => <Button variant="ghost" onClick={open}>Remove</Button>}>
                      {close => <div className="space-y-4"><p>Remove the <strong>{e.name}</strong> environment ({e.key}) from <strong>{p.name}</strong>?</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={removeEnv.isPending} onClick={() => { close(); removeEnv.mutate(e.id); }}>Remove environment</Button></div></div>}
                    </Dialog>}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <ListFooter {...envRows.footer} />
          <ErrorNotice error={removeEnv.error} />
        </Card>
        {can("environment:manage") && <Card title="Add environment">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              addEnv.mutate();
            }}
          >
            <Field label="Key" hint="e.g. qa, uat">
              <Input required pattern="[a-z][a-z0-9-]{1,31}" value={env.key} onChange={(e) => setEnv({ ...env, key: e.target.value })} />
            </Field>
            <Field label="Name">
              <Input required minLength={2} value={env.name} onChange={(e) => setEnv({ ...env, name: e.target.value })} />
            </Field>
            <Field label="Tier" hint="Production is where your real users are.">
              <Select value={env.tier} onChange={(e) => setEnv({ ...env, tier: e.target.value })}>
                <option value="non_production">Non-production</option>
                <option value="production">Production</option>
              </Select>
            </Field>
            {addEnv.isSuccess && <SuccessNotice>Environment added.</SuccessNotice>}
            <ErrorNotice error={addEnv.error} />
            <Button type="submit" loading={addEnv.isPending}>
              Add environment
            </Button>
          </form>
        </Card>}
      </div>}
    </>
  );
}

export default function ProjectDetail() {
  return (
    <Suspense fallback={<Loading />}>
      <Detail />
    </Suspense>
  );
}
