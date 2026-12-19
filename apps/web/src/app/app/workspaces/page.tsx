"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { RecentChanges } from "@/components/RecentChanges";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, PageHeader, Table, Td, fmtDate } from "@/components/ui";
import { api, type Page, type Project, type Workspace } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/hooks";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 63);

export default function Workspaces() {
  const qc = useQueryClient();
  const [archived, setArchived] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [idem, setIdem] = useState(newIdempotencyKey);

  const list = useInfiniteQuery({
    queryKey: ["workspaces", "list", archived],
    queryFn: ({ pageParam }) =>
      api<Page<Workspace>>(`/api/v1/workspaces?limit=50&include_archived=${archived}${pageParam ? `&cursor=${pageParam}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (p) => p.next_cursor ?? undefined,
  });
  const create = useMutation({
    mutationFn: () => api<Workspace>("/api/v1/workspaces", { body: { name, slug: slug || slugify(name) }, idempotencyKey: idem }),
    onSuccess: () => {
      setName("");
      setSlug("");
      setIdem(newIdempotencyKey());
      qc.invalidateQueries({ queryKey: ["workspaces"] });
    },
  });
  const toggleArchive = useMutation({
    mutationFn: (w: Workspace) => api(`/api/v1/workspaces/${w.id}`, { method: "PATCH", body: { archived: !w.archived_at } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workspaces"] }),
  });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api<Page<Project>>("/api/v1/projects?limit=200") });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      <PageHeader title="Workspaces" description="Group projects by team, product or client." />
      <div className="page-grid">
        <div>
        <Card title="New workspace">
          <form
            className="grid items-start gap-3 md:grid-cols-[1fr_1fr_auto] md:[&>button]:mt-7"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <Field label="Name">
              <Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Slug" hint="Lowercase letters, numbers and dashes.">
              <Input value={slug} placeholder={slugify(name)} onChange={(e) => setSlug(e.target.value)} />
            </Field>
            <Button type="submit" loading={create.isPending}>
              Create workspace
            </Button>
            <div className="col-span-full empty:hidden"><ErrorNotice error={create.error} /></div>
          </form>
        </Card>
        <Card
          title="All workspaces"
          actions={
            <label className="flex min-h-11 items-center gap-2 text-xs text-slate-500">
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
            </label>
          }
        >
          {list.isLoading ? (
            <Loading />
          ) : list.error ? (
            <ErrorNotice error={list.error} />
          ) : items.length === 0 ? (
            <Empty title="No workspaces yet">Create one to start organizing projects.</Empty>
          ) : (
            <>
              <Table responsive head={["Name", "Slug", "Created", ""]}>
                {items.map((w) => (
                  <tr key={w.id}>
                    <Td label="Name">
                      <span className="font-medium">{w.name}</span> {w.archived_at && <Badge tone="amber">Archived</Badge>}
                    </Td>
                    <Td label="Slug" className="font-mono text-xs">{w.slug}</Td>
                    <Td label="Created" className="text-slate-500">{fmtDate(w.created_at)}</Td>
                    <Td className="text-right">
                      <Button variant="ghost" onClick={() => toggleArchive.mutate(w)}>
                        {w.archived_at ? "Restore" : "Archive"}
                      </Button>
                    </Td>
                  </tr>
                ))}
              </Table>
              {list.hasNextPage && (
                <Button variant="secondary" className="mt-4" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
                  Load more
                </Button>
              )}
              <ErrorNotice error={toggleArchive.error} />
            </>
          )}
        </Card>
        </div>
        <div>
          <Card title="Projects in each workspace" actions={<Link className="font-semibold text-link" href="/app/projects/">Projects</Link>}>
            {projects.isLoading || list.isLoading ? <Loading /> : projects.error ? <ErrorNotice error={projects.error} /> : !items.length ? (
              <p className="text-slate-500">Add a workspace to start grouping projects.</p>
            ) : (
              <ul className="space-y-3">
                {items.map((w) => {
                  const inside = projects.data?.items.filter((p) => p.workspace_id === w.id) ?? [];
                  return (
                    <li key={w.id}>
                      <p className="flex justify-between gap-3"><span className="font-semibold">{w.name}</span><span className="text-slate-500">{inside.length}{projects.data?.next_cursor ? "+" : ""}</span></p>
                      {inside.slice(0, 4).map((p) => <Link key={p.id} className="block text-link hover:underline" href={`/app/projects/detail/?id=${p.id}`}>{p.name}</Link>)}
                      {inside.length > 4 && <span className="text-xs text-slate-500">and {inside.length - 4} more</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <RecentChanges title="Recent workspace changes" resource="workspace" none="No workspace changes recorded." />
        </div>
      </div>
    </>
  );
}
