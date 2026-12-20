"use client";

import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { Boxes, FileSearch, Folder, Route } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, PageHeader, Select, SuccessNotice, fmtDate } from "@/components/ui";
import { ReviewResult } from "@/components/review/ReviewRow";
import { ScoreRing } from "@/components/review/Score";
import { PagesFooter } from "@/components/ListFooter";
import { api, type Page, type Project, type Review } from "@/lib/api";
import { pageTotal, useDebounced, usePages, useReviewSummary, useWorkspaces } from "@/lib/lists";
import { InfoTiles } from "@/components/StatTiles";
import { useAccess } from "@/lib/access";
import { newIdempotencyKey } from "@/lib/hooks";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 63);

export default function Projects() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [form, setForm] = useState({ workspace_id: "", name: "", slug: "", description: "" });
  const [submitted, setSubmitted] = useState(false);
  const [idem, setIdem] = useState(newIdempotencyKey);

  const workspaces = useWorkspaces();
  const term = useDebounced(q.trim());
  const query = new URLSearchParams({ limit: "50", ...(filter && { workspace_id: filter }), ...(term && { q: term }), ...(archived && { include_archived: "true" }) });
  const projects = usePages<Project>(["projects", query.toString()], `/api/v1/projects?${query}`);
  const { can, canAnywhere, loading } = useAccess();
  const targets = workspaces.data?.items.filter((w) => can("project:create", w.id)) ?? [];
  const canCreate = targets.length > 0 || can("project:create");
  const wsName = (id: string) => workspaces.data?.items.find((w) => w.id === id)?.name ?? "—";
  const create = useMutation({
    mutationFn: () =>
      api<Project>("/api/v1/projects", {
        body: {
          workspace_id: form.workspace_id || targets[0]?.id,
          name: form.name,
          slug: form.slug || slugify(form.name),
          description: form.description || null,
        },
        idempotencyKey: idem,
      }),
    onSuccess: () => {
      setForm({ workspace_id: form.workspace_id, name: "", slug: "", description: "" });
      setIdem(newIdempotencyKey());
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["workspaces"] }); // their project counts
    },
  });

  const summary = useReviewSummary();
  // One request for each loaded page of projects, so every row can show its own latest review.
  const reviews = useQueries({
    queries: (projects.data?.pages ?? []).filter((p) => p.items.length).map((p) => {
      const ids = p.items.map((item) => item.id);
      return {
        queryKey: ["reviews", "latest", ids],
        queryFn: () => api<Page<Review>>(`/api/v1/reviews?latest=true&limit=${ids.length}&${ids.map((id) => `project_id=${id}`).join("&")}`),
        retry: false,
      };
    }),
    combine: (results) => ({
      latest: new Map(results.flatMap((r) => r.data?.items ?? []).map((r) => [r.project_id, r])),
      error: results.find((r) => r.error)?.error,
      loading: results.some((r) => r.isLoading),
      refetch: () => results.filter((r) => r.error).forEach((r) => r.refetch()),
    }),
  });
  const projectNameError = submitted && form.name.trim().length < 2 ? "Enter a project name with at least 2 characters." : "";
  const slugError = submitted && form.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug)
    ? "Use lowercase letters, numbers and single hyphens in the slug." : "";

  return (
    <>
      <PageHeader title="Projects" description="A project is one application or system you want to understand, modernize or migrate."
        actions={canAnywhere("repository:analyze") && <Link href="/app/get-started/" className="action bg-brand-600 text-white hover:bg-brand-700">Start a review</Link>} />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-700 via-indigo-700 to-violet-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Project portfolio overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-100">Project portfolio</p><h2 className="mt-1 text-xl font-bold">Applications you can modernize</h2><p className="mt-1 max-w-2xl text-sm text-blue-50">Keep project context, source connections and review history together. Use search and workspace filters to find an application quickly.</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{projects.total != null ? `${projects.total} ${projects.total === 1 ? "project" : "projects"}${term || filter ? " found" : ""}` : "Projects loading"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{workspaces.data ? `${pageTotal(workspaces.data)} ${workspaces.data.items.length === 1 ? "workspace" : "workspaces"}` : "Workspaces loading"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{summary.data ? `${summary.data.total} ${summary.data.total === 1 ? "review" : "reviews"}` : summary.error ? "Reviews unavailable" : "Reviews loading"}</span></div></div><CloudIllustration tone="purple" scene="projects"/></section>
      <InfoTiles items={[
        { icon: Boxes, tone: "blue", title: "Organize applications", text: "Group related services in workspaces." },
        { icon: FileSearch, tone: "purple", title: "Review with evidence", text: "See findings connected to files and lines." },
        { icon: Route, tone: "green", title: "Plan modernization", text: "Use review results to guide the next step." },
      ]} />
      <div className="page-grid">
        <div><section className="panel p-4" aria-label="Project list">
          {reviews.error && <div className="mb-3"><ErrorNotice error={reviews.error} onRetry={() => reviews.refetch()} /></div>}
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <Input type="search" aria-label="Search projects" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select aria-label="Filter by workspace" value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:w-56">
              <option value="">All workspaces</option>
              {workspaces.data?.items.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
            <label className="flex min-h-11 shrink-0 items-center gap-2 text-xs text-slate-500 sm:min-h-10">
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
            </label>
          </div>
          {projects.isLoading ? (
            <Loading label="Loading projects" />
          ) : projects.error && !projects.items ? (
            <ErrorNotice error={projects.error} onRetry={() => projects.refetch()} />
          ) : !projects.items?.length ? (
            <div className="py-3 text-center">
              <IllustratedEmpty title={q || filter ? "No matching projects" : "Your project list is ready"} tone="purple" scene="projects"><p>{q || filter ? "Try another name or workspace." : canCreate ? "Create a project to organize code, track findings and start a modernization review." : "Projects you can open will appear here once a teammate creates one."}</p>
              {(q || filter) && <Button variant="secondary" className="mt-3" onClick={() => { setQ(""); setFilter(""); }}>Clear filters</Button>}
              {!q && !filter && canCreate && <Link href="#new-project" className="action soft mt-3">Add your first project</Link>}</IllustratedEmpty>
            </div>
          ) : (
            <>
            <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
              {projects.items.map((p) => {
                const review = reviews.latest.get(p.id);
                return (
                  <li key={p.id} className="py-1">
                    <Link href={`/app/projects/detail/?id=${p.id}`} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                {review ? <ScoreRing score={review.overall_score} /> :
                        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-blue-100 text-blue-700 dark:bg-slate-800"><Folder size={22} aria-hidden /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{p.name}{p.archived_at && <> <Badge tone="amber">Archived</Badge></>}</span>
                        {p.description && <span className="line-clamp-2 block text-slate-600 dark:text-slate-400">{p.description}</span>}
                        <span className="block text-xs text-slate-500">{wsName(p.workspace_id)} · Created {fmtDate(p.created_at)}</span>
                        {review && <span className="mt-1 block md:hidden"><ReviewResult review={review} /></span>}
                      </span>
                      <span className="hidden shrink-0 md:block">
                        {review ? <ReviewResult review={review} /> : reviews.error ? <span className="text-xs text-slate-500">Review status unavailable</span> : !reviews.loading && <span className="text-xs text-slate-500">Not reviewed yet</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <PagesFooter list={projects} />
            </>
          )}
        </section></div>
        <div><Card title="New project" ><div id="new-project" className="-mt-1" />
          {workspaces.isLoading || loading ? <Loading /> : workspaces.error ? <ErrorNotice error={workspaces.error} onRetry={() => workspaces.refetch()} /> : workspaces.data?.items.length === 0 ? (
            <Empty title="Create a workspace first">
              <Link href="/app/workspaces/" className="text-link hover:underline">
                Go to workspaces
              </Link>
            </Empty>
          ) : !canCreate ? (
            <p className="text-slate-600 dark:text-slate-400">Your role can open projects but not create them. Ask an owner or admin, or someone with a project role in the workspace.</p>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                setSubmitted(true);
                if (form.name.trim().length < 2 || (form.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug))) return;
                create.mutate();
              }}
            >
              <Field label="Workspace">
                <Select value={form.workspace_id} onChange={(e) => setForm({ ...form, workspace_id: e.target.value })}>
                  {targets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Name">
                <Input required minLength={2} aria-invalid={Boolean(projectNameError)} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                {projectNameError && <span className="text-sm text-red-700" role="alert">{projectNameError}</span>}
              </Field>
              <Field label="Slug" hint="Used in links and the API. Filled in from the name if left empty.">
                <Input aria-invalid={Boolean(slugError)} value={form.slug} placeholder={slugify(form.name)} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
                {slugError && <span className="text-sm text-red-700" role="alert">{slugError}</span>}
              </Field>
              <Field label="Description">
                <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </Field>
              <p className="text-xs text-slate-500">Development, staging and production environments are created automatically.</p>
              {create.isSuccess && <SuccessNotice>Project created. It is now in the project list.</SuccessNotice>}
              <ErrorNotice error={create.error} />
              <Button type="submit" className="w-full" loading={create.isPending} disabled={create.isPending}>
                Create project
              </Button>
            </form>
          )}
        </Card></div>
      </div>
    </>
  );
}
