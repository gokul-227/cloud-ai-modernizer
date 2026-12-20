"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Archive, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { RecentChanges } from "@/components/RecentChanges";
import { Dialog } from "@/components/Dialog";
import { Badge, Button, Card, ErrorNotice, Field, Input, Loading, PageHeader, SuccessNotice, Table, Td, fmtDate } from "@/components/ui";
import { PagesFooter } from "@/components/ListFooter";
import { api, type Workspace } from "@/lib/api";
import { pageTotal, useDebounced, usePages, useRecentProjects } from "@/lib/lists";
import { InfoTiles } from "@/components/StatTiles";
import { useAccess } from "@/lib/access";
import { newIdempotencyKey } from "@/lib/hooks";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

import { slugify, invalidSlug } from "@/lib/firstRun";

export default function Workspaces() {
  const qc = useQueryClient();
  const { can } = useAccess();
  const canCreate = can("workspace:create");
  const [archived, setArchived] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [idem, setIdem] = useState(newIdempotencyKey);

  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim());
  const query = new URLSearchParams({ limit: "50", include_archived: String(archived), ...(term && { q: term }) });
  const list = usePages<Workspace>(["workspaces", "list", query.toString()], `/api/v1/workspaces?${query}`);
  const create = useMutation({
    mutationFn: () => api<Workspace>("/api/v1/workspaces", { body: { name, slug: slug || slugify(name) }, idempotencyKey: idem }),
    onSuccess: () => {
      setName("");
      setSlug("");
      setSubmitted(false);
      setIdem(newIdempotencyKey());
      qc.invalidateQueries({ queryKey: ["workspaces"] });
    },
  });
  const toggleArchive = useMutation({
    mutationFn: (w: Workspace) => api(`/api/v1/workspaces/${w.id}`, { method: "PATCH", body: { archived: !w.archived_at } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workspaces"] }),
  });
  const projects = useRecentProjects();
  const items = list.items ?? [];

  return (
    <>
      <PageHeader title="Workspaces" description="Group projects by team, product or client." />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-teal-700 to-green-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Workspace overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-teal-100">Organization structure</p><h2 className="mt-1 text-xl font-bold">Group work around your teams</h2><p className="mt-1 max-w-2xl text-sm text-teal-50">Workspaces keep related projects together. Archive a workspace when it is no longer active; projects remain available.</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{list.total ?? "…"} {term ? "found" : archived ? "archived and active" : "active"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{projects.data ? `${pageTotal(projects.data)} projects` : "Projects loading"}</span></div></div><CloudIllustration tone="green" scene="workspaces"/></section>
      <InfoTiles items={[
        { icon: Users, tone: "purple", title: "Team structure", text: "Keep projects grouped by product or team." },
        { icon: ShieldCheck, tone: "blue", title: "Project access", text: "Members work within their organization role, plus any role given on a workspace." },
        { icon: Archive, tone: "green", title: "Flexible lifecycle", text: "Archive and restore workspaces as needs change." },
      ]} />
      <div className="page-grid">
        <div>
        {canCreate && <Card title="New workspace">
          <form
            id="new-workspace"
            className="grid items-start gap-3 md:grid-cols-[1fr_1fr_auto] md:[&>button]:mt-7"
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
              if (name.trim().length < 2 || (invalidSlug(slug))) return;
              create.mutate();
            }}
          >
            <Field label="Name">
              <Input required minLength={2} maxLength={200} aria-invalid={submitted && name.trim().length < 2} value={name} onChange={(e) => setName(e.target.value)} />
              {submitted && name.trim().length < 2 && <span className="text-sm text-red-700 dark:text-red-300" role="alert">Enter a name with at least 2 characters.</span>}
            </Field>
            <Field label="Slug" hint="Lowercase letters, numbers and dashes.">
              <Input aria-invalid={submitted && invalidSlug(slug)} value={slug} placeholder={slugify(name)} onChange={(e) => setSlug(e.target.value)} />
              {submitted && invalidSlug(slug) && <span className="text-sm text-red-700 dark:text-red-300" role="alert">Use 3–63 lowercase letters, numbers and single dashes.</span>}
            </Field>
            <Button type="submit" disabled={create.isPending} loading={create.isPending}>
              Create workspace
            </Button>
            {create.isSuccess && <div className="col-span-full"><SuccessNotice>Workspace created.</SuccessNotice></div>}
            <div className="col-span-full empty:hidden"><ErrorNotice error={create.error} /></div>
          </form>
        </Card>}
        <Card
          title="All workspaces"
          actions={
            <label className="flex min-h-11 items-center gap-2 text-xs text-slate-500">
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
            </label>
          }
        >
          <Input type="search" className="mb-3" aria-label="Search workspaces" placeholder="Search workspaces" value={search} onChange={(e) => setSearch(e.target.value)} />
          {list.isLoading ? (
            <Loading />
          ) : list.error && !list.items ? (
            <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
          ) : items.length === 0 && term ? (
            <div className="py-4 text-center"><p className="mb-3 font-semibold">No workspaces match</p><Button variant="secondary" onClick={() => setSearch("")}>Clear search</Button></div>
          ) : items.length === 0 ? (
            <IllustratedEmpty title="No workspaces yet" tone="green" scene="workspaces"><p>{canCreate ? "Create one to organize projects. Your projects will appear here after you add them." : "An owner or admin creates workspaces. Yours will appear here."}</p>{canCreate && <a className="action soft mt-3" href="#new-workspace">Create a workspace</a>}</IllustratedEmpty>
          ) : (
            <>
              <Table responsive head={["Name", "Projects", "Slug", "Created", ""]}>
                {items.map((w) => (
                  <tr key={w.id}>
                    <Td label="Name">
                      <span className="font-medium">{w.name}</span> {w.archived_at && <Badge tone="amber">Archived</Badge>}
                      {w.description && <span className="block text-xs text-slate-500">{w.description}</span>}
                    </Td>
                    <Td label="Projects" className="tabular-nums">{w.project_count ?? "–"}</Td>
                    <Td label="Slug" className="font-mono text-xs">{w.slug}</Td>
                    <Td label="Created" className="text-slate-500">{fmtDate(w.created_at)}</Td>
                    <Td className="text-right">
                      {!can("workspace:update", w.id) ? null : w.archived_at ? <Button variant="ghost" loading={toggleArchive.isPending} onClick={() => toggleArchive.mutate(w)}>Restore</Button> : (
                        <Dialog title="Archive workspace?" trigger={open => <Button variant="ghost" onClick={open}>Archive</Button>}>
                          {close => <div className="space-y-4">
                            <p>Archive <strong>{w.name}</strong>? Its projects will remain available, and you can restore this workspace later.</p>
                            <div className="flex justify-end gap-2">
                              <Button variant="secondary" onClick={close}>Cancel</Button>
                              <Button variant="primary" loading={toggleArchive.isPending} onClick={() => { close(); toggleArchive.mutate(w); }}>Archive workspace</Button>
                            </div>
                          </div>}
                        </Dialog>
                      )}
                    </Td>
                  </tr>
                ))}
              </Table>
              <PagesFooter list={list} />
              <ErrorNotice error={toggleArchive.error} />
            </>
          )}
        </Card>
        </div>
        <div>
          <Card title="Projects in each workspace" actions={<Link className="font-semibold text-link" href="/app/projects/">Projects</Link>}>
            {projects.isLoading || list.isLoading ? <Loading /> : projects.error ? <ErrorNotice error={projects.error} onRetry={() => projects.refetch()} /> : list.error && !list.items ? <ErrorNotice error={list.error} onRetry={() => list.refetch()} /> : !items.length ? (
              <p className="text-slate-500">Add a workspace to start grouping projects.</p>
            ) : (
              <ul className="space-y-3">
                {items.slice(0, 12).map((w) => {
                  const inside = projects.data?.items.filter((p) => p.workspace_id === w.id).slice(0, 4) ?? [];
                  const total = w.project_count ?? inside.length;
                  return (
                    <li key={w.id}>
                      <p className="flex justify-between gap-3"><span className="font-semibold">{w.name}</span><span className="text-slate-500">{total}</span></p>
                      {inside.map((p) => <Link key={p.id} className="block text-link hover:underline" href={`/app/projects/detail/?id=${p.id}`}>{p.name}</Link>)}
                      {total > inside.length && <span className="text-xs text-slate-500">{inside.length ? `and ${total - inside.length} more` : "Find them on the Projects page"}</span>}
                    </li>
                  );
                })}
                {items.length > 12 && <li className="text-xs text-slate-500">The first 12 workspaces in the list. The table shows the count for every workspace.</li>}
              </ul>
            )}
          </Card>
          <RecentChanges title="Recent workspace changes" resource="workspace" none="No workspace changes recorded." />
        </div>
      </div>
    </>
  );
}
