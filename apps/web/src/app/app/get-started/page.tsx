"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Cloud, Coins, FileText, FolderGit2, Gauge, GitBranch, Lock, Network, ShieldCheck, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CloudIllustration } from "@/components/CloudIllustration";
import { Button, Card, ErrorNotice, Field, Input, Loading, PageHeader, Select } from "@/components/ui";
import { api, session, uploadArchive, type Integration, type Page, type Project, type Review, type Source, type Workspace } from "@/lib/api";
import {
  CLOUDS,
  SOURCE_KINDS,
  STAGES,
  STEPS,
  STEP_LABEL,
  canAdvance,
  defaultStage,
  emptySource,
  reviewHref,
  slugify,
  sourceError,
  sourceRequest,
  type SourceDraft,
  type Step,
} from "@/lib/firstRun";
import { newIdempotencyKey } from "@/lib/hooks";
import { useAccess } from "@/lib/access";
import { NoAccess } from "@/components/NoAccess";
import { InfoTiles } from "@/components/StatTiles";

const STEP_HEADING: Record<Step, string> = {
  project: "What do you want to review?",
  source: "What can you share?",
  options: "A few last details",
};
const KIND_ICON = { requirements: FileText, git: GitBranch, github: FolderGit2, archive: Upload };
function KindIcon({ kind }: { kind: SourceDraft["kind"] }) {
  const Icon = KIND_ICON[kind];
  return <span className="grid size-10 shrink-0 place-items-center rounded-full bg-panel text-link"><Icon size={20} aria-hidden /></span>;
}
const OUTCOMES = [
  { icon: Gauge, text: "A score for each area we could check" },
  { icon: ShieldCheck, text: "Security and quality findings with the file and line" },
  { icon: Network, text: "A map of your current architecture" },
  { icon: Cloud, text: "Matching services on AWS, Azure and Google Cloud" },
  { icon: Coins, text: "What drives cost, and how to lower it" },
];

/** First-run wizard: workspace + project -> source -> stage/cloud -> start review -> review page. */
export default function GetStarted() {
  const router = useRouter();
  const qc = useQueryClient();
  const [expectedOrg] = useState(session.org);
  const workspaces = useQuery({ queryKey: ["workspaces"], queryFn: () => api<Page<Workspace>>("/api/v1/workspaces?limit=200", { expectedOrg }) });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api<Page<Project>>("/api/v1/projects?limit=200", { expectedOrg }) });
  const access = useAccess();
  const githubs = useQuery({
    queryKey: ["integrations"],
    queryFn: () => api<Integration[]>("/api/v1/integrations", { expectedOrg }),
    select: (d) => d.filter((i) => i.provider === "github" && i.status === "active"),
  });

  const [step, setStep] = useState<Step>("project");
  const [wsChoice, setWorkspaceId] = useState<string | null>(null); // null = default to first workspace
  const [workspaceName, setWorkspaceName] = useState("");
  const [newName, setProjectName] = useState("");
  const [projectChoice, setProjectChoice] = useState<string | null>(null); // null = not chosen yet, "" = new project
  const [source, setSource] = useState<SourceDraft>(emptySource);
  const [file, setFile] = useState<File | null>(null);
  const [opts, setOpts] = useState<{ product_stage: string; target_cloud: string }>({ product_stage: "idea", target_cloud: "undecided" });
  const [stageTouched, setStageTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [keys] = useState(() => ({ ws: newIdempotencyKey(), project: newIdempotencyKey() }));
  // Resources already created, so a retry after a failure never duplicates them.
  const created = useRef<{ workspace?: string; project?: string; source?: boolean }>({});
  const [done, setDone] = useState({ workspace: false, project: false, source: false });

  // Only offer places where this person may both reach a project and review it.
  const canCreateIn = (id?: string) => access.can("project:create", id) && access.can("repository:analyze", id);
  const existing = (projects.data?.items ?? []).filter((p) => !p.archived_at && access.can("repository:analyze", p.workspace_id, p.id));
  const usable = (workspaces.data?.items ?? []).filter((w) => canCreateIn(w.id) || existing.some((p) => p.workspace_id === w.id));
  const canAddWorkspace = access.can("workspace:create") && canCreateIn();
  const workspaceId = wsChoice ?? usable[0]?.id ?? "";
  const choices = existing.filter((p) => p.workspace_id === workspaceId);
  const canCreate = canCreateIn(workspaceId || undefined);
  const projectId = workspaceId ? projectChoice ?? (canCreate ? "" : choices[0]?.id ?? "") : "";
  const chosen = choices.find((p) => p.id === projectId);
  const projectName = chosen?.name ?? (canCreate ? newName : "");

  const ghId = source.githubIntegration || githubs.data?.[0]?.id || "";
  const ghRepos = useQuery({
    queryKey: ["gh-repos", ghId],
    queryFn: () => api<{ full_name: string; private: boolean }[]>(`/api/v1/integrations/${ghId}/repositories`, { expectedOrg }),
    enabled: source.kind === "github" && !!ghId,
  });

  const draft = { ...source, githubIntegration: ghId };
  const state = { workspaceId, workspaceName, projectName, source: draft };
  const idx = STEPS.indexOf(step);
  const headingRef = useRef<HTMLHeadingElement>(null);

  function go(to: Step) {
    setError(null);
    setStep(to);
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  function next(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !canAdvance(step, state)) return;
    if (step === "source" && !stageTouched) setOpts((o) => ({ ...o, product_stage: defaultStage(source.kind) }));
    if (step !== "options") return go(STEPS[idx + 1]);
    void finish();
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      const c = created.current;
      if (!workspaceId && !c.workspace) {
        const workspace = await api<Workspace>("/api/v1/workspaces", {
          body: { name: workspaceName.trim(), slug: slugify(workspaceName) },
          expectedOrg,
          idempotencyKey: keys.ws,
        });
        c.workspace = workspace.id;
        setWorkspaceId(workspace.id);
        setDone(d => ({ ...d, workspace: true }));
      }
      if (!c.project && chosen) c.project = chosen.id;
      if (!c.project) {
        const p = await api<Project>("/api/v1/projects", {
          body: { workspace_id: c.workspace ?? workspaceId, name: projectName.trim(), slug: slugify(projectName), description: null },
          expectedOrg,
          idempotencyKey: keys.project,
        });
        c.project = p.id;
        setDone((d) => ({ ...d, project: true }));
      }
      if (!c.source) {
        const req = sourceRequest(c.project, draft);
        if (req) await api<Source>(req.path, { expectedOrg, body: req.body });
        else {
          if (!file) throw new Error("Choose a .zip file.");
          await uploadArchive(c.project, file, expectedOrg);
        }
        c.source = true;
        setDone((d) => ({ ...d, source: true }));
      }
      const review = await api<Review>(`/api/v1/projects/${c.project}/reviews`, { expectedOrg, body: opts });
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["workspaces"] });
      router.push(reviewHref(review.id));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <PageHeader title="Start a product review" description="Pick or name a project, share its code or requirements, and get a report. Your code is read, never run."
      actions={<Link href="/app/projects/" className="action bg-slate-100 dark:bg-slate-800">Go to projects</Link>} />
  );
  if (!workspaces.error && !workspaces.isLoading && !projects.isLoading && !access.loading && !usable.length && !canAddWorkspace)
    return <>{header}<NoAccess title="You cannot start reviews yet" permission="repository:analyze">You can still open the projects and reports your team has shared.</NoAccess></>;
  if (workspaces.isLoading || projects.isLoading || access.loading || workspaces.error)
    return (
      <>
        {header}
        <section className="panel flex-1 space-y-3 p-4" aria-label="Review setup">
          {workspaces.error
            ? <><ErrorNotice error={workspaces.error} /><Button variant="secondary" onClick={() => workspaces.refetch()}>Try again</Button></>
            : <Loading label="Loading workspaces" />}
        </section>
      </>
    );
  const problem = step === "source" ? sourceError(draft) : null;
  const locked = done.project || done.source;

  return (
    <>
      {header}
      <div className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-700 to-violet-600 p-4 text-white sm:grid-cols-[1fr_auto]"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-100">Guided setup</p><h2 className="mt-1 text-lg font-bold">From context to useful findings</h2><p className="mt-1 max-w-2xl text-sm text-blue-50">Provide requirements, a public repository or a connected source. The review uses your input to create an evidence-based report.</p></div><CloudIllustration tone="purple" scene="guide"/></div>
      <div className="page-grid">
      <div><div className="panel">
        <ol aria-label="Progress" className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-800">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={s === step ? "step" : undefined}
              className={clsx("flex flex-col items-center gap-1 border-b-[3px] px-2 py-3 text-center sm:flex-row sm:gap-2 sm:px-4 sm:text-left", i === idx ? "border-brand-600" : "border-transparent")}>
              <span className={clsx("grid size-8 shrink-0 place-items-center rounded-full font-semibold", i <= idx ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800")}>
                {i < idx ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              <span className={clsx("text-xs sm:text-sm", i === idx ? "font-semibold" : "text-slate-500")}>
                {STEP_LABEL[s]}
                {i < idx && <span className="sr-only"> (done)</span>}
              </span>
            </li>
          ))}
        </ol>

        <form onSubmit={next} className="space-y-4 p-4 sm:p-5" noValidate={step === "source"}>
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">
            {STEP_HEADING[step]}
          </h2>

          {step === "project" && (
            <>
              {done.workspace && <p>Workspace created · {workspaceName.trim()}</p>}
              {workspaces.data?.items.length && !done.workspace ? (
                <Field label="Workspace">
                  <Select disabled={locked} value={workspaceId} onChange={(e) => { setWorkspaceId(e.target.value); setWorkspaceName(""); setProjectChoice(null); }}>
                    {usable.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                    {canAddWorkspace && <option value="">New workspace…</option>}
                  </Select>
                </Field>
              ) : null}
              {!workspaceId && (
                <Field label="New workspace name" hint="Workspaces group projects, for example by team or client.">
                  <Input required minLength={2} maxLength={200} disabled={locked} value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} placeholder="Product team" />
                </Field>
              )}
              {choices.length > 0 && (
                <Field label="Project" hint={chosen ? "The review also uses the sources this project already has." : undefined}>
                  <Select disabled={locked} value={projectId} onChange={(e) => setProjectChoice(e.target.value)}>
                    {canCreate && <option value="">New project…</option>}
                    {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </Field>
              )}
              {!chosen && <Field label="Project name" hint="The product or system you want reviewed.">
                <Input required minLength={2} maxLength={200} disabled={locked} value={newName} onChange={(e) => setProjectName(e.target.value)} placeholder="Customer portal" />
              </Field>}
            </>
          )}

          {step === "source" && (
            <>
              <fieldset disabled={done.source}>
                <legend className="sr-only">What can you share?</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {SOURCE_KINDS.map((k) => (
                    <label
                      key={k.kind}
                      className={clsx(
                        "flex cursor-pointer items-center gap-3 rounded-lg p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500",
                        source.kind === k.kind ? "bg-brand-50 ring-2 ring-brand-600 dark:bg-brand-700/20" : "bg-slate-50 hover:brightness-95 dark:bg-slate-800",
                      )}
                    >
                      <input
                        type="radio"
                        name="kind"
                        className="sr-only"
                        checked={source.kind === k.kind}
                        disabled={done.source}
                        onChange={() => setSource({ ...source, kind: k.kind })}
                      />
                      <KindIcon kind={k.kind} />
                      <span>
                        <span className="block font-semibold">{k.label}</span>
                        <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">{k.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset disabled={done.source} className="space-y-2">
              {source.kind === "requirements" && (
                <Field label="Requirements or product description" hint="Who it is for, what it does, expected scale, constraints. At least 20 characters.">
                  <textarea
                    rows={8}
                    value={source.requirements}
                    onChange={(e) => setSource({ ...source, requirements: e.target.value })}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand-500 dark:border-slate-700 dark:bg-panel"
                  />
                </Field>
              )}
              {source.kind === "git" && (
                <div className="space-y-2"><Field label="Repository URL" hint="Public repositories only. The repository is read as a snapshot; code is not executed.">
                  <Input type="url" placeholder="https://github.com/owner/repo" value={source.url} onChange={(e) => setSource({ ...source, url: e.target.value })} />
                </Field><p className="text-xs text-slate-500">Try a public example:</p><div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setSource({ ...source, url: "https://github.com/expressjs/express" })}>Express</Button><Button type="button" variant="secondary" onClick={() => setSource({ ...source, url: "https://github.com/pallets/flask" })}>Flask</Button></div></div>
              )}
              {source.kind === "github" &&
                (githubs.isLoading ? (
                  <p className="text-sm text-slate-500">Checking GitHub connection…</p>
                ) : githubs.error ? <ErrorNotice error={githubs.error} onRetry={() => githubs.refetch()} /> : !githubs.data?.length ? (
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    GitHub is not connected yet. Connect it in the{" "}
                    <Link className="text-link hover:underline" href="/app/integrations/">Integrations hub</Link>, or choose another option.
                  </p>
                ) : (
                  <>
                    {githubs.data.length > 1 && (
                      <Field label="GitHub account">
                        <Select value={ghId} onChange={(e) => setSource({ ...source, githubIntegration: e.target.value, githubRepo: "" })}>
                          {githubs.data.map((g) => <option key={g.id} value={g.id}>{g.display_name}</option>)}
                        </Select>
                      </Field>
                    )}
                    <Field label="Repository">
                      <Select value={source.githubRepo} onChange={(e) => setSource({ ...source, githubRepo: e.target.value })}>
                        <option value="">{ghRepos.isLoading ? "Loading…" : "Choose a repository"}</option>
                        {ghRepos.data?.map((r) => (
                          <option key={r.full_name} value={r.full_name}>{r.full_name}{r.private ? " (private)" : ""}</option>
                        ))}
                      </Select>
                    </Field>
                    <ErrorNotice error={ghRepos.error} onRetry={() => ghRepos.refetch()} />
                  </>
                ))}
              {source.kind === "archive" && (
                <Field label="Code archive" hint="A .zip up to 50 MB. node_modules, build output and .git are ignored.">
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    className="text-sm"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      setFile(f ?? null);
                      setSource({ ...source, file: f ? { name: f.name, size: f.size } : null });
                    }}
                  />
                  {file && <span className="block text-xs text-slate-500">Selected: {file.name}</span>}
                </Field>
              )}
              </fieldset>
              {done.source && <p role="status">Source already added. Retrying will reuse it.</p>}
              {problem && <p className="text-xs text-slate-500" aria-live="polite">{problem}</p>}
            </>
          )}

          {step === "options" && (
            <>
              <Field label="Product stage">
                <Select
                  value={opts.product_stage}
                  onChange={(e) => {
                    setStageTouched(true);
                    setOpts({ ...opts, product_stage: e.target.value });
                  }}
                >
                  {STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Preferred cloud">
                <Select value={opts.target_cloud} onChange={(e) => setOpts({ ...opts, target_cloud: e.target.value })}>
                  {CLOUDS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </Select>
              </Field>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {chosen ? "Starting adds your source to" : "Starting creates the project"} <strong>{projectName.trim()}</strong>{chosen ? " and queues the review." : ", adds your source and queues the review."} You will land on the
                review page while it runs.
              </p>
              <p className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">
                Your source will be stored in this organization. Review context may go to your configured AI provider or a platform provider if enabled. Remove secrets before starting.
                {" "}<Link href="/privacy/" className="font-semibold text-link underline" target="_blank" rel="noopener noreferrer">Privacy notice (new tab)</Link>
              </p>
            </>
          )}

          <ErrorNotice error={error} />
          <div className="flex justify-between gap-3 pt-2">
            {idx > 0 ? (
              <Button type="button" variant="secondary" onClick={() => go(STEPS[idx - 1])} disabled={busy}>
                Back
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" loading={busy} disabled={!canAdvance(step, state)}>
              {step === "options" ? "Start review" : "Continue"}
            </Button>
          </div>
        </form>
      </div>
      <InfoTiles items={[
        { icon: Lock, tone: "blue", title: "Read, never run", text: "We read your code to find problems. Nothing in it is executed." },
        { icon: FileText, tone: "purple", title: "Only what matters", text: "Build output, node_modules and .git are left out." },
        { icon: Trash2, tone: "green", title: "Yours to remove", text: "Delete a source from its project at any time." },
      ]} />
      </div>
      <div>
        <Card title="What you get">
          <ul className="space-y-3">
            {OUTCOMES.map(({ icon: Icon, text }, index) => (
              <li key={text} className="flex items-center gap-3">
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${["bg-blue-100 text-blue-700", "bg-purple-100 text-purple-800", "bg-green-100 text-green-800", "bg-orange-100 text-orange-900", "bg-teal-100 text-teal-800"][index % 5]} dark:bg-slate-700`}><Icon size={18} aria-hidden /></span>
                <span className="text-sm">{text}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Review inputs"><dl className="grid gap-2 text-sm"><div className="rounded-lg bg-blue-50 p-3 dark:bg-slate-800"><dt className="text-xs text-slate-500">Project</dt><dd className="mt-1 truncate font-semibold">{projectName || "Not named yet"}</dd></div><div className="rounded-lg bg-purple-50 p-3 dark:bg-slate-800"><dt className="text-xs text-slate-500">Source</dt><dd className="mt-1 font-semibold">{source.kind === "requirements" ? "Requirements" : SOURCE_KINDS.find((kind) => kind.kind === source.kind)?.label ?? source.kind}</dd></div><div className="rounded-lg bg-green-50 p-3 dark:bg-slate-800"><dt className="text-xs text-slate-500">Product stage</dt><dd className="mt-1 font-semibold">{STAGES.find((stage) => stage.value === opts.product_stage)?.label ?? opts.product_stage}</dd></div><div className="rounded-lg bg-orange-50 p-3 dark:bg-slate-800"><dt className="text-xs text-slate-500">Preferred cloud</dt><dd className="mt-1 font-semibold">{CLOUDS.find((cloud) => cloud.value === opts.target_cloud)?.label ?? "No preference"}</dd></div></dl></Card>
      </div>
      </div>
    </>
  );
}
