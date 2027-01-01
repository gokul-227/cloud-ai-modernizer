"use client";

import { useCurrentMembership } from "@/lib/hooks";
import { History } from "./History";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, GitBranch, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, Select, fmtDate, sentence } from "@/components/ui";
import { api, uploadArchive, type Integration, type Review, type Source } from "@/lib/api";
import { ListFooter, PagesFooter } from "@/components/ListFooter";
import { isActive, useProjectReviews, useSteps } from "@/lib/lists";

const KIND_ICON = { requirements: FileText, archive: Upload, git: GitBranch, github: GitBranch };

export function statusTone(s: Review["status"]) {
  return s === "completed" ? "green" : s === "failed" ? "red" : "amber";
}

/** Sources (requirements, code upload, public Git) and review launcher for one project. */
export function ProductReview({ projectId, canRun = true }: { projectId: string; canRun?: boolean }) {
  const days = useCurrentMembership().membership?.organization.archive_days;
  const qc = useQueryClient();
  const sources = useQuery({
    queryKey: ["sources", projectId],
    queryFn: () => api<Source[]>(`/api/v1/projects/${projectId}/sources`),
    refetchInterval: (q) => (q.state.data?.some((s) => s.status === "pending") ? 2000 : false),
  });
  const sourceRows = useSteps(sources.data);
  const reviews = useProjectReviews(projectId);
  const { data: capabilities } = useQuery({
    queryKey: ["review-capabilities"],
    queryFn: () => api<{ trial_exhausted?: boolean; has_org_provider: boolean; platform_fallback: boolean; ai_providers: string[] }>("/api/v1/review-capabilities"),
  });
  const lastAI = reviews.items?.find((r) => r.status === "completed" && r.coverage?.ai)?.coverage.ai;
  const failed = lastAI?.used === false && lastAI.reason !== "no sources" && !lastAI.review_retry?.pending;
  const refresh = () => qc.invalidateQueries({ queryKey: ["sources", projectId] });

  const [tab, setTab] = useState<"requirements" | "github" | "git" | "archive">("requirements");
  const githubs = useQuery({
    queryKey: ["integrations"],
    queryFn: () => api<Integration[]>("/api/v1/integrations"),
    select: (d) => d.filter((i) => i.provider === "github" && i.status === "active"),
  });
  const [ghInt, setGhInt] = useState("");
  const [ghRepo, setGhRepo] = useState("");
  const ghId = ghInt || githubs.data?.[0]?.id || "";
  const ghRepos = useQuery({
    queryKey: ["gh-repos", ghId],
    queryFn: () => api<{ full_name: string; private: boolean }[]>(`/api/v1/integrations/${ghId}/repositories`),
    enabled: tab === "github" && !!ghId,
  });
  const addGh = useMutation({
    mutationFn: () => api<Source>(`/api/v1/projects/${projectId}/sources/github`, { body: { integration_id: ghId, repository: ghRepo } }),
    onSuccess: refresh,
  });
  const [req, setReq] = useState({ name: "Product requirements", content: "" });
  const [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const addReq = useMutation({
    mutationFn: () => api<Source>(`/api/v1/projects/${projectId}/sources/requirements`, { body: req }),
    onSuccess: () => {
      setReq({ ...req, content: "" });
      refresh();
    },
  });
  const addGit = useMutation({
    mutationFn: () => api<Source>(`/api/v1/projects/${projectId}/sources/git`, { body: { url } }),
    onSuccess: () => {
      setUrl("");
      refresh();
    },
  });
  const addZip = useMutation({
    mutationFn: (f: File) => uploadArchive(projectId, f),
    onSuccess: () => {
      if (fileRef.current) fileRef.current.value = "";
      refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/v1/sources/${id}`, { method: "DELETE" }), onSuccess: refresh });

  const [opts, setOpts] = useState({ product_stage: "early", target_cloud: "undecided" });
  const start = useMutation({
    mutationFn: () => api<Review>(`/api/v1/projects/${projectId}/reviews`, { body: opts }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reviews"] }),
  });
  const busy = reviews.items?.some(isActive);

  return (
    <div className="grid items-start gap-3 xl:grid-cols-3">
      {capabilities && !capabilities.has_org_provider && (!capabilities.platform_fallback || !capabilities.ai_providers.length || failed) && (
        <aside className="soft rounded-xl p-4 xl:col-span-3">
          {capabilities.trial_exhausted ? "Your free AI reviews are used, so AI areas are skipped." : failed ? "AI was unavailable in the last review." : "AI review needs a provider."} An owner or admin can add a key in{" "}
          <Link className="text-link underline" href="/app/settings/ai-provider/">Settings → AI provider</Link>. Other checks still work.
        </aside>
      )}
      <Card title={canRun ? "What should we review?" : "What has been added"} className="xl:col-span-2">
        {canRun && <>
        <p className="mb-4 text-sm text-fg-muted">
          Add anything you have: an idea or requirements document, a public repository, or a zip of your code. Code is read, never executed.
        </p>
        <div className="mb-4 flex flex-wrap gap-2">
          {(["requirements", "github", "git", "archive"] as const).map((t) => (
            <Button key={t} variant={tab === t ? "primary" : "secondary"} onClick={() => setTab(t)} type="button">
              {t === "requirements" ? "Requirements / idea" : t === "github" ? "Your GitHub repos" : t === "git" ? "Public GitHub repo" : "Upload code (.zip)"}
            </Button>
          ))}
        </div>
        {tab === "requirements" && (
          <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), addReq.mutate())}>
            <Field label="Title">
              <Input required value={req.name} onChange={(e) => setReq({ ...req, name: e.target.value })} />
            </Field>
            <Field label="Requirements, product brief or idea" hint="Paste a PRD, user stories, or a few paragraphs describing the product.">
              <textarea
                required
                minLength={20}
                rows={7}
                value={req.content}
                onChange={(e) => setReq({ ...req, content: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-panel"
              />
            </Field>
            <ErrorNotice error={addReq.error} />
            <Button type="submit" loading={addReq.isPending}>Add requirements</Button>
          </form>
        )}
        {tab === "github" && (
          githubs.isLoading ? <Loading /> : githubs.error ? <ErrorNotice error={githubs.error} /> : !githubs.data?.length ? (
            <p className="text-sm text-fg-muted">
              Connect GitHub in the <Link className="text-link hover:underline" href="/app/integrations/">Integrations hub</Link> to review private repositories.
            </p>
          ) : (
            <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), addGh.mutate())}>
              {githubs.data.length > 1 && (
                <Field label="GitHub account">
                  <Select value={ghId} onChange={(e) => setGhInt(e.target.value)}>
                    {githubs.data.map((g) => <option key={g.id} value={g.id}>{g.display_name}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="Repository">
                <Select required value={ghRepo} onChange={(e) => setGhRepo(e.target.value)}>
                  <option value="">{ghRepos.isLoading ? "Loading…" : "Choose a repository"}</option>
                  {ghRepos.data?.map((r) => <option key={r.full_name} value={r.full_name}>{r.full_name}{r.private ? " (private)" : ""}</option>)}
                </Select>
              </Field>
              <ErrorNotice error={ghRepos.error ?? addGh.error} />
              <Button type="submit" loading={addGh.isPending}>Import snapshot</Button>
            </form>
          )
        )}
        {tab === "git" && (
          <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), addGit.mutate())}>
            <Field label="Repository URL" hint="Public repositories only. For a private one, use Your GitHub repos or upload a .zip.">
              <Input required type="url" placeholder="https://github.com/owner/repo" value={url} onChange={(e) => setUrl(e.target.value)} />
            </Field>
            <ErrorNotice error={addGit.error} />
            <Button type="submit" loading={addGit.isPending}>Import snapshot</Button>
          </form>
        )}
        {tab !== "requirements" && <p className="my-2 text-sm text-fg-muted">{days == null ? "Check organization settings for code retention." : days === 0 ? "New archives and indexes are kept until deleted." : "New archives and indexes expire after " + days + " days. Review reports are kept."}</p>}
        {tab === "archive" && (
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const f = fileRef.current?.files?.[0];
            if (f) addZip.mutate(f);
          }}>
            <Field label="Code archive" hint="A .zip of your repository, up to 50 MB. node_modules, build output and .git are ignored.">
              <input ref={fileRef} required type="file" accept=".zip,application/zip" className="text-sm" />
            </Field>
            <ErrorNotice error={addZip.error} />
            <Button type="submit" loading={addZip.isPending}>Upload</Button>
          </form>
        )}

        <h3 className="mt-6 mb-2 text-sm font-semibold">Sources</h3>
        </>}
        {sources.isLoading ? <Loading /> : sources.error ? null : !sources.data?.length ? (
          <p className="text-sm text-slate-500">No sources yet.</p>
        ) : (
          <>
          <ul className="divide-y divide-divider">
            {sourceRows.items?.map((s) => {
              const Icon = KIND_ICON[s.kind];
              return (
                <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                  <Icon className="size-4 text-slate-500" aria-hidden />
                  <span className="flex-1 truncate">{s.name}</span>
                  <span className="text-xs text-slate-500">
                    {s.status === "pending"
                      ? "Importing…"
                      : s.status === "failed"
                        ? `Import failed${s.stats.error ? `: ${s.stats.error}` : ""}`
                        : s.kind === "requirements"
                          ? `${s.stats.words ?? 0} words`
                          : `${s.stats.files ?? 0} files`}
                  </span>
                  {canRun && (
                    <Dialog title="Remove source?" trigger={open => <Button variant="ghost" aria-label={`Remove ${s.name}`} onClick={open}><Trash2 className="size-4" /></Button>}>
                      {close => <div className="space-y-4"><p>Remove <strong>{s.name}</strong>? Finished reviews keep their findings, but new reviews will not include it.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" onClick={() => { close(); remove.mutate(s.id); }}>Remove source</Button></div></div>}
                    </Dialog>
                  )}
                </li>
              );
            })}
          </ul>
          <ListFooter {...sourceRows.footer} />
          </>
        )}
        <ErrorNotice error={sources.error ?? remove.error} />
      </Card>

      <div className="space-y-3">
        {canRun && <Card title="Run a product review">
          <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), start.mutate())}>
            <Field label="Product stage">
              <Select value={opts.product_stage} onChange={(e) => setOpts({ ...opts, product_stage: e.target.value })}>
                <option value="idea">Idea / planning</option>
                <option value="early">Early build / MVP</option>
                <option value="growth">Live and growing</option>
                <option value="mature">Mature / finishing</option>
              </Select>
            </Field>
            <Field label="Target cloud">
              <Select value={opts.target_cloud} onChange={(e) => setOpts({ ...opts, target_cloud: e.target.value })}>
                <option value="undecided">Not decided — recommend one</option>
                <option value="aws">AWS</option>
                <option value="azure">Azure</option>
                <option value="gcp">Google Cloud</option>
              </Select>
            </Field>
            <ErrorNotice error={start.error} />
            <Button type="submit" className="w-full" loading={start.isPending || busy} disabled={!sources.data?.length}>
              {busy ? "Review running…" : "Start review"}
            </Button>
          </form>
        </Card>}
        <Card title="Reviews">
          {reviews.isLoading ? <Loading /> : reviews.error && !reviews.items ? <ErrorNotice error={reviews.error} onRetry={() => reviews.refetch()} /> : !reviews.items?.length ? (
            <Empty title="No reviews yet" />
          ) : (
            <>
            <History rows={reviews.items} />
            <ul className="space-y-2 text-sm">

              {reviews.items.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link className="text-link hover:underline" href={`/app/reviews/detail/?id=${r.id}`}>
                    {fmtDate(r.created_at)}
                  </Link>
                  <span className="flex items-center gap-2">
                    {r.overall_score != null && <span className="font-semibold">{Math.round(r.overall_score)}</span>}
                    <Badge tone={statusTone(r.status)}>{sentence(r.status === "running" && r.stage ? r.stage : r.status)}</Badge>
                  </span>
                </li>
              ))}
            </ul>
            <PagesFooter list={reviews} />
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
