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
import { api, type Environment, type Project } from "@/lib/api";
import { Cloud, FolderKanban, Layers3 } from "lucide-react";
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

  return (
    <>
      <PageHeader
        title={p.name}
        description={p.description ?? undefined}
        actions={p.archived_at ? <Button variant="secondary" loading={archive.isPending} onClick={() => archive.mutate()}>Restore project</Button> : (
          <Dialog title="Archive project?" trigger={open => <Button variant="secondary" onClick={open}>Archive project</Button>}>
            {close => <div className="space-y-4"><p>Archive <strong>{p.name}</strong>? The project and its review history will remain available, and you can restore it later.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="primary" loading={archive.isPending} onClick={() => { close(); archive.mutate(); }}>Archive project</Button></div></div>}
          </Dialog>
        )}
      />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Project overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-100">Application workspace</p><h2 className="mt-1 text-xl font-bold">{p.name}</h2><p className="mt-1 text-sm text-blue-50">{p.description || "Connect source code, environment details and cloud context to build a project review."}</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{p.slug}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{p.archived_at ? "Archived" : "Active"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{envs.data ? `${envs.data.length} environments` : "Environments loading"}</span></div></div><CloudIllustration tone="green" scene="projects"/></section>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[[FolderKanban, "Project", p.slug, "bg-blue-100 text-blue-700"], [Layers3, "Environments", envs.data ? String(envs.data.length) : "Loading", "bg-purple-100 text-purple-800"], [Cloud, "Lifecycle", p.archived_at ? "Archived" : "Active", p.archived_at ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-800"]].map((item) => { const [Icon, label, value, color] = item as [typeof FolderKanban, string, string, string]; return <div key={label} className="panel flex items-center gap-3 p-3"><span className={`grid size-10 shrink-0 place-items-center rounded-full ${color}`}><Icon size={20} aria-hidden/></span><div className="min-w-0"><p className="text-xs text-slate-500">{label}</p><p className="truncate font-semibold">{value}</p></div></div>; })}
      </div>
      <ErrorNotice error={archive.error} />
      <nav className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Project sections">{[["#repository", "Repository", "bg-blue-100 text-blue-800"], ["#review", "Review", "bg-purple-100 text-purple-800"], ["#migration", "Migration plan", "bg-orange-100 text-orange-900"], ["#environments", "Environments", "bg-green-100 text-green-800"]].map(([href, label, tone]) => <a key={href} href={href} className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition hover:brightness-95 ${tone}`}><span className="size-2 rounded-full bg-current" aria-hidden/>{label}</a>)}</nav>
      <section id="repository" className="scroll-mt-20"><h2 className="mb-2 text-lg font-bold">Repository and source</h2><Repository projectId={id} /></section>
      <section id="review" className="mt-4 scroll-mt-20"><h2 className="mb-2 text-lg font-bold">Review and findings</h2><ProductReview projectId={id} /></section>
      <section id="migration" className="mt-4 scroll-mt-20"><h2 className="mb-2 text-lg font-bold">Migration planning</h2><MigrationPlan key={id} projectId={id} /></section>
      <h2 className="mt-6 mb-3 text-lg font-semibold">Connections</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <ProjectCloud projectId={id} />
        <GitHubLinkCard project={p} />
      </div>
      <h2 id="environments" className="mt-6 mb-3 scroll-mt-20 text-lg font-semibold">Environments</h2>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Environments" className="xl:col-span-2">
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
                    <Dialog title="Remove environment?" trigger={open => <Button variant="ghost" onClick={open}>Remove</Button>}>
                      {close => <div className="space-y-4"><p>Remove the <strong>{e.name}</strong> environment ({e.key}) from <strong>{p.name}</strong>?</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={removeEnv.isPending} onClick={() => { close(); removeEnv.mutate(e.id); }}>Remove environment</Button></div></div>}
                    </Dialog>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <ErrorNotice error={envs.error ?? removeEnv.error} />
        </Card>
        <Card title="Add environment">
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
            <Field label="Tier" hint="Production environments require critical approvals for changes in later phases.">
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
        </Card>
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
