"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Dialog } from "@/components/Dialog";
import { Suspense, useState } from "react";
import { Badge, Button, Card, ErrorNotice, Field, Input, Loading, PageHeader, Select, SuccessNotice, Table, Td, fmtDate } from "@/components/ui";
import { Repository } from "@/components/Repository";
import { MigrationPlan } from "@/components/MigrationPlan";
import { ProjectCloud } from "@/components/cloud/ProjectCloud";
import { ProductReview } from "@/components/review/ProductReview";
import { GitHubLinkCard } from "@/components/GitHubLinkCard";
import { api, type Environment, type Page, type Project, type Review, type Workspace } from "@/lib/api";
import { useAccess } from "@/lib/access";
import { highRisk } from "@/lib/reviewDetails";
import { StatTiles } from "@/components/StatTiles";
import { FileSearch, Gauge, Layers3, TriangleAlert } from "lucide-react";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

function Detail() {
  const id = useSearchParams().get("id") ?? "";
  const qc = useQueryClient();
  const project = useQuery({ queryKey: ["project", id], queryFn: () => api<Project>(`/api/v1/projects/${id}`), enabled: !!id });
  const envs = useQuery({
    queryKey: ["project", id, "envs"],
    queryFn: () => api<Environment[]>(`/api/v1/projects/${id}/environments`),
    enabled: !!id,
  });
  const reviews = useQuery({ queryKey: ["reviews", id], queryFn: () => api<Page<Review>>(`/api/v1/projects/${id}/reviews`), enabled: !!id });
  const workspaces = useQuery({ queryKey: ["workspaces"], queryFn: () => api<Page<Workspace>>("/api/v1/workspaces?limit=200") });
  const access = useAccess();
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
    onSuccess: () => qc.invalidateQueries({ queryKey: ["project", id] }),
  });

  if (project.isLoading) return <Loading />;
  if (project.error || !project.data) return <ErrorNotice error={project.error ?? new Error("Project not found")} onRetry={() => project.refetch()} />;
  const p = project.data;
  const can = (permission: string) => access.can(permission, p.workspace_id, p.id);
  const latest = reviews.data?.items.find((r) => r.status === "completed");
  const workspace = workspaces.data?.items.find((w) => w.id === p.workspace_id)?.name;
  const figure = (value: string | number | undefined, query: { data?: unknown; error: unknown }) => (query.data ? value ?? "–" : query.error ? "–" : "…");

  return (
    <>
      <PageHeader
        crumbs={[["Projects", "/app/projects/"]]}
        title={p.name}
        actions={!can("project:update") ? null : p.archived_at ? <Button variant="secondary" loading={archive.isPending} onClick={() => archive.mutate()}>Restore project</Button> : (
          <Dialog title="Archive project?" trigger={open => <Button variant="secondary" onClick={open}>Archive project</Button>}>
            {close => <div className="space-y-4"><p>Archive <strong>{p.name}</strong>? The project and its review history will remain available, and you can restore it later.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="primary" loading={archive.isPending} onClick={() => { close(); archive.mutate(); }}>Archive project</Button></div></div>}
          </Dialog>
        )}
      />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Project overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-100">Project overview</p><h2 className="mt-1 text-xl font-bold">{p.description || "Add code or requirements, then run a review"}</h2><p className="mt-1 text-sm text-blue-50">{workspace ? `In ${workspace} · ` : ""}Created {fmtDate(p.created_at)}</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{p.slug}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{p.archived_at ? "Archived" : "Active"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{envs.data ? `${envs.data.length} environments` : "Environments loading"}</span></div></div><CloudIllustration tone="green" scene="projects"/></section>
      <StatTiles items={[
        { icon: Gauge, tone: "green", label: "Latest score", value: figure(latest?.overall_score == null ? "–" : `${Math.round(latest.overall_score)} / 100`, reviews) },
        { icon: TriangleAlert, tone: "red", label: "High risks", value: figure(latest ? highRisk(latest) : "–", reviews) },
        { icon: FileSearch, tone: "purple", label: "Reviews", value: figure(`${reviews.data?.items.length}${reviews.data?.next_cursor ? "+" : ""}`, reviews) },
        { icon: Layers3, tone: "blue", label: "Environments", value: figure(envs.data?.length, envs) },
      ]} />
      <ErrorNotice error={archive.error} />
      <nav className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5 [&>:last-child]:max-sm:col-span-2" aria-label="Project sections">{[["#repository", "Repository", "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200"], ["#review", "Review", "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200"], ["#migration", "Migration plan", "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200"], ["#connections", "Connections", "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200"], ["#environments", "Environments", "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200"]].map(([href, label, tone]) => <a key={href} href={href} className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition hover:brightness-95 dark:hover:brightness-125 ${tone}`}><span className="size-2 rounded-full bg-current" aria-hidden/>{label}</a>)}</nav>
      <section id="repository" className="scroll-mt-20"><Repository projectId={id} /></section>
      <section id="review" className="mt-3 scroll-mt-20"><ProductReview projectId={id} canRun={can("repository:analyze")} /></section>
      <section id="migration" className="mt-3 scroll-mt-20"><MigrationPlan key={id} projectId={id} /></section>
      <div id="connections" className="my-3 grid scroll-mt-20 items-start gap-3 lg:grid-cols-2">
        <ProjectCloud projectId={id} canEdit={can("project:update")} />
        <GitHubLinkCard project={p} canEdit={can("project:update")} />
      </div>
      <div id="environments" className="grid scroll-mt-20 items-start gap-3 xl:grid-cols-3">
        <Card title="Environments" className={can("environment:manage") ? "xl:col-span-2" : "xl:col-span-3"}>
          {envs.isLoading ? (
            <Loading />
          ) : envs.error ? <ErrorNotice error={envs.error} onRetry={() => envs.refetch()} /> : !envs.data?.length ? <IllustratedEmpty title="No environments yet" tone="purple"><p>Add development, staging or production environments to describe where this project runs.</p></IllustratedEmpty> : (
            <Table responsive head={["Key", "Name", "Tier", "Created", ""]}>
              {envs.data?.map((e) => (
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
      </div>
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
