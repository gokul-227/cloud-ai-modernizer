"use client";

import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { Folder, Plus } from "lucide-react";
import "./projects.css";

const TONES = ["orange", "teal", "plum", "gold", "coral"] as const;
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, Select, SuccessNotice, fmtDate } from "@/components/ui";
import { ReviewResult } from "@/components/review/ReviewRow";
import { ScoreRing } from "@/components/review/Score";
import { PagesFooter } from "@/components/ListFooter";
import { api, type Page, type Project, type Review } from "@/lib/api";
import { pageTotal, useDebounced, usePages, useReviewSummary, useWorkspaces } from "@/lib/lists";
import { useAccess } from "@/lib/access";
import { track } from "@/lib/analytics";
import { newIdempotencyKey } from "@/lib/hooks";
import { IllustratedEmpty } from "@/components/CloudIllustration";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 63);

export default function Projects() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [form, setForm] = useState({ workspace_id: "", name: "", slug: "", description: "" });
  const [submitted, setSubmitted] = useState(false);
  const [adding, setAdding] = useState(false);
  // Links elsewhere open the form with #new-project.
  useEffect(() => { if (location.hash === "#new-project") queueMicrotask(() => setAdding(true)); }, []);
  const [idem, setIdem] = useState(newIdempotencyKey);

  const workspaces = useWorkspaces();
  const term = useDebounced(q.trim());
  const query = new URLSearchParams({ limit: "50", ...(filter && { workspace_id: filter }), ...(term && { q: term }), ...(archived && { include_archived: "true" }) });
  const projects = usePages<Project>(["projects", query.toString()], `/api/v1/projects?${query}`);
  const found = projects.isPlaceholderData ? undefined : projects.data?.pages[0]?.items.length;
  // Search analytics: counts and how many filters, never the words typed.
  useEffect(() => {
    if (term && found !== undefined) track("search_performed", { area: "projects", results: found, filters: (filter ? 1 : 0) + (archived ? 1 : 0) });
  }, [term, found, filter, archived]);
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
      <section className="tool-head" aria-labelledby="pj-title">
        <div>
          <h1 id="pj-title">Projects</h1>
          <p className="tool-counts" aria-label="Project portfolio overview">
            <span data-tone="orange">{projects.total != null ? `${projects.total} ${projects.total === 1 ? "project" : "projects"}${term || filter ? " found" : ""}` : "Projects loading"}</span>
            <span data-tone="teal">{workspaces.data ? `${pageTotal(workspaces.data)} ${workspaces.data.items.length === 1 ? "workspace" : "workspaces"}` : "Workspaces loading"}</span>
            <span data-tone="plum">{summary.data ? `${summary.data.total} ${summary.data.total === 1 ? "review" : "reviews"}` : summary.error ? "Reviews unavailable" : "Reviews loading"}</span>
          </p>
        </div>
        <div className="tool-actions">
          {canCreate && <Button variant="secondary" aria-expanded={adding} aria-controls="new-project" onClick={() => setAdding(!adding)}><Plus size={18} aria-hidden />New project</Button>}
          {canAnywhere("repository:analyze") && <Link href="/app/get-started/" className="action bg-brand-600 text-white hover:bg-brand-700">Start a review</Link>}
        </div>
      </section>
      {adding && <Card title="New project" className="pj-new" actions={<Button variant="ghost" onClick={() => setAdding(false)}>Close</Button>}><div id="new-project" className="-mt-1" />
          {workspaces.isLoading || loading ? <Loading /> : workspaces.error ? <ErrorNotice error={workspaces.error} onRetry={() => workspaces.refetch()} /> : workspaces.data?.items.length === 0 ? (
            <Empty title="Create a workspace first">
              <Link href="/app/workspaces/" className="text-link hover:underline">
                Go to workspaces
              </Link>
            </Empty>
          ) : !canCreate ? (
            <p className="text-fg-muted">Your role can open projects but not create them. Ask an owner or admin, or someone with a project role in the workspace.</p>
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
        </Card>}
      <section className="pj-list" aria-label="Project list">
          {reviews.error && <div className="mb-3"><ErrorNotice error={reviews.error} onRetry={() => reviews.refetch()} /></div>}
          <div className="pj-filters">
            <Input type="search" aria-label="Search projects" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select aria-label="Filter by workspace" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All workspaces</option>
              {workspaces.data?.items.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
            <label>
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
            </label>
          </div>
          {projects.isLoading ? (
            <Loading label="Loading projects" />
          ) : projects.error && !projects.items ? (
            <ErrorNotice error={projects.error} onRetry={() => projects.refetch()} />
          ) : !projects.items?.length ? (
            <div className="panel py-3 text-center">
              <IllustratedEmpty title={q || filter ? "No matching projects" : "Your project list is ready"} tone="purple" scene="projects"><p>{q || filter ? "Try another name or workspace." : canCreate ? "Create a project to organize code, track findings and start a modernization review." : "Projects you can open will appear here once a teammate creates one."}</p>
              {(q || filter) && <Button variant="secondary" className="mt-3" onClick={() => { setQ(""); setFilter(""); }}>Clear filters</Button>}
              {!q && !filter && canCreate && <Button variant="secondary" className="mt-3" onClick={() => setAdding(true)}>Add your first project</Button>}</IllustratedEmpty>
            </div>
          ) : (
            <>
            <ul className="pj-cards">
              {projects.items.map((p, i) => {
                const review = reviews.latest.get(p.id);
                return (
                  <li key={p.id} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                    <Link href={`/app/projects/detail/?id=${p.id}`} data-tone={TONES[i % TONES.length]}>
                      <span className="pj-card-top">
                        <span className="pj-icon" aria-hidden><Folder /></span>
                        {review && review.overall_score != null && <ScoreRing score={review.overall_score} size={60} warn={!!review.finding_counts?.critical} />}
                      </span>
                      <span className="pj-name">{p.name}{p.archived_at && <> <Badge tone="amber">Archived</Badge></>}</span>
                      {p.description && <span className="pj-desc">{p.description}</span>}
                      <span className="pj-meta">{wsName(p.workspace_id)} · Created {fmtDate(p.created_at)}</span>
                      <span className="pj-result">
                        {review ? <ReviewResult review={review} /> : reviews.error ? <span>Review status unavailable</span> : !reviews.loading && <span>Not reviewed yet</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <PagesFooter list={projects} />
            </>
          )}
      </section>
    </>
  );
}
