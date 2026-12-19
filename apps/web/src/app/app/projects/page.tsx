"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Folder } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, Empty, ErrorNotice, Field, Input, Loading, PageHeader, Select, fmtDate } from "@/components/ui";
import { ReviewResult } from "@/components/review/ReviewRow";
import { ScoreRing } from "@/components/review/Score";
import { api, type Page, type Project, type Review, type Workspace } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/hooks";
import { latestByProject } from "@/lib/reviewDetails";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 63);

export default function Projects() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [form, setForm] = useState({ workspace_id: "", name: "", slug: "", description: "" });
  const [idem, setIdem] = useState(newIdempotencyKey);

  const workspaces = useQuery({ queryKey: ["workspaces"], queryFn: () => api<Page<Workspace>>("/api/v1/workspaces?limit=200") });
  const projects = useQuery({
    queryKey: ["projects", filter, q],
    queryFn: () =>
      api<Page<Project>>(`/api/v1/projects?limit=200${filter ? `&workspace_id=${filter}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`),
  });
  const wsName = (id: string) => workspaces.data?.items.find((w) => w.id === id)?.name ?? "—";
  const create = useMutation({
    mutationFn: () =>
      api<Project>("/api/v1/projects", {
        body: {
          workspace_id: form.workspace_id || workspaces.data?.items[0]?.id,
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
    },
  });

  const reviews = useQuery({ queryKey: ["reviews", "all"], queryFn: () => api<Page<Review>>("/api/v1/reviews"), retry: false });
  const latest = new Map(latestByProject(reviews.data?.items ?? []).map((r) => [r.project_id, r]));

  return (
    <>
      <PageHeader title="Projects" description="A project is one application or system you want to understand, modernize or migrate."
        actions={<Link href="/app/get-started/" className="action bg-brand-600 text-white hover:bg-brand-700">Start a review</Link>} />
      <div className="page-grid">
        <div><section className="panel p-4" aria-label="Project list">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <Input type="search" aria-label="Search projects" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select aria-label="Filter by workspace" value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:w-56">
              <option value="">All workspaces</option>
              {workspaces.data?.items.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </div>
          {projects.isLoading ? (
            <Loading label="Loading projects" />
          ) : projects.error ? (
            <div className="space-y-3"><ErrorNotice error={projects.error} /><Button variant="secondary" onClick={() => projects.refetch()}>Try again</Button></div>
          ) : !projects.data?.items.length ? (
            <div className="py-8 text-center">
              <p className="text-[17px] font-semibold">{q || filter ? "No matching projects" : "No projects yet"}</p>
              <p className="mt-1 text-slate-500">{q || filter ? "Try another name or workspace." : "Use the form to add the first one, then start a review."}</p>
              {(q || filter) && <Button variant="secondary" className="mt-3" onClick={() => { setQ(""); setFilter(""); }}>Clear filters</Button>}
            </div>
          ) : (
            <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
              {projects.data.items.map((p) => {
                const review = latest.get(p.id);
                return (
                  <li key={p.id} className="py-1">
                    <Link href={`/app/projects/detail/?id=${p.id}`} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                      {review ? <ScoreRing score={review.overall_score} /> :
                        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-slate-100 dark:bg-slate-800"><Folder size={22} aria-hidden /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{p.name}</span>
                        {p.description && <span className="line-clamp-2 block text-slate-600 dark:text-slate-400">{p.description}</span>}
                        <span className="block text-xs text-slate-500">{wsName(p.workspace_id)} · Created {fmtDate(p.created_at)}</span>
                        {review && <span className="mt-1 block md:hidden"><ReviewResult review={review} /></span>}
                      </span>
                      <span className="hidden shrink-0 md:block">
                        {review ? <ReviewResult review={review} /> : reviews.data && <span className="text-xs text-slate-500">{reviews.data.next_cursor ? "No recent review" : "Not reviewed yet"}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section></div>
        <div><Card title="New project">
          {workspaces.isLoading ? <Loading /> : workspaces.error ? <ErrorNotice error={workspaces.error} /> : workspaces.data?.items.length === 0 ? (
            <Empty title="Create a workspace first">
              <Link href="/app/workspaces/" className="text-link hover:underline">
                Go to workspaces
              </Link>
            </Empty>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                create.mutate();
              }}
            >
              <Field label="Workspace">
                <Select value={form.workspace_id} onChange={(e) => setForm({ ...form, workspace_id: e.target.value })}>
                  {workspaces.data?.items.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Name">
                <Input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="Slug">
                <Input value={form.slug} placeholder={slugify(form.name)} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
              </Field>
              <Field label="Description">
                <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </Field>
              <p className="text-xs text-slate-500">Development, staging and production environments are created automatically.</p>
              <ErrorNotice error={create.error} />
              <Button type="submit" className="w-full" loading={create.isPending}>
                Create project
              </Button>
            </form>
          )}
        </Card></div>
      </div>
    </>
  );
}
