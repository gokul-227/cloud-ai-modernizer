"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, FileCode, Folder, ListTree, MessageCircle } from "lucide-react";
import { Fragment, useEffect, useState, useSyncExternalStore, type MouseEvent } from "react";
import { api, type Source } from "@/lib/api";
import { Button, Card, Empty, ErrorNotice, Input, Loading, Select } from "./ui";

type FileInfo = { path: string; size: number; language: string; readable: boolean };
type Tree = { truncated: boolean; files: FileInfo[]; modules: string[]; can_rebuild: boolean };
type Fact = { path: string; line: number; kind: string; name: string; section?: string };
type Result = { answers: Fact[]; items: Fact[]; status: string };
type Context = { root: string; source: string; link: string };

const tabs = [
  ["Files", Folder], ["Code map", ListTree], ["Wiki", BookOpen], ["Ask", MessageCircle],
] as const;

function subscribe(change: () => void) {
  window.addEventListener("popstate", change);
  window.addEventListener("hashchange", change);
  return () => {
    window.removeEventListener("popstate", change);
    window.removeEventListener("hashchange", change);
  };
}

function follow(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  history.pushState(null, "", event.currentTarget.href);
  window.dispatchEvent(new Event("popstate"));
}

function Facts({ rows, link }: { rows: Fact[]; link: string }) {
  return <div className="grid gap-x-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map((row, i) => (
    <Fragment key={i}>
      {row.section && row.section !== rows[i-1]?.section && <h3 className="col-span-full mt-4 text-[17px] font-semibold">{row.section}</h3>}
      <a href={link + "&file=" + encodeURIComponent(row.path) + "#L" + row.line} onClick={follow}
        className="block min-w-0 rounded-md p-2 [overflow-wrap:anywhere] hover:bg-hover">
        <span className="font-medium">{row.name}</span>
        <span className="block text-xs text-link">{row.kind} · {row.path} · L{row.line}</span>
      </a>
    </Fragment>
  ))}</div>;
}

function Viewer({ ctx, path, hash }: { ctx: Context; path: string; hash: string }) {
  const file = useQuery({
    queryKey: ["repo", ctx.source, "file", path],
    queryFn: () => api<{ text: string | null }>(ctx.root + "/file?source=" + ctx.source + "&path=" + encodeURIComponent(path)),
    gcTime: 0,
  });
  const range = /^#L(\d+)(?:-L(\d+))?$/.exec(hash);
  const start = Number(range?.[1] || 1);
  const end = Number(range?.[2] || start);
  const offset = Math.floor((start - 1) / 300) * 300;
  const stop = Math.min(offset + 600, Math.max(offset + 300, end));
  useEffect(() => {
    if (file.data) document.getElementById("L"+start)?.scrollIntoView?.({ block: "center" });
  }, [start, file.data]);
  if (file.error) return <ErrorNotice error={file.error} />;
  if (!file.data) return <Loading />;
  if (file.data.text === null) return <p>Binary, compressed or large file. Preview unavailable.</p>;
  if (!file.data.text) return <p>This file is empty.</p>;
  const lines = file.data.text.split(/\r\n?|\n/);
  const href = ctx.link + "&file=" + encodeURIComponent(path) + "#L";
  if (start < 1 || start > lines.length || end < start || end > lines.length) return <p>Line range outside this file.</p>;
  return <>
    {end > stop && <p>Showing the first part of this range. Select Next lines to continue.</p>}
    <div className="max-h-[55vh] overflow-auto rounded-md bg-slate-50 font-mono text-xs dark:bg-slate-950" tabIndex={0}>
      <div className="w-max min-w-full">
        {lines.slice(offset, stop).map((text, i) => {
          const n = offset+i+1;
          return <div key={n} id={"L"+n} className={range && n >= start && n <= end ? "soft" : ""}>
            <a className="mr-3 w-16 pr-2 text-right text-link hover:underline" href={href+n} onClick={follow}>{n}</a>
            <code className="whitespace-pre">{text}</code>
          </div>;
        })}
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {offset > 0 && <a className="action soft" href={href+(offset-299)} onClick={follow}>Previous lines</a>}
      {stop < lines.length && <a className="action soft" href={href+(stop+1)+(end > stop ? "-L"+end : "")} onClick={follow}>Next lines</a>}
    </div>
  </>;
}

function Files({ tree, ctx, url }: { tree: Tree; ctx: Context; url: URL }) {
  const path = url.searchParams.get("file");
  const folder = url.searchParams.get("folder") || "";
  const prefix = folder ? folder + "/" : "";
  const files = tree.files.filter(f => f.path.startsWith(prefix));
  const folders = new Set(files.map(f => f.path.slice(prefix.length)).filter(p => p.includes("/")).map(p => p.split("/")[0]));
  const parent = (path || folder).split("/").slice(0,-1).join("/");
  return <>
    {(folder || path) && <div className="flex flex-wrap items-center gap-2">
      <a href={ctx.link + "&folder=" + encodeURIComponent(parent)} className="action soft" onClick={follow}>Up a folder</a>
      <strong>{path || folder}</strong>
    </div>}
    {path ? <Viewer ctx={ctx} path={path} hash={url.hash} /> : !files.length ? <Empty title="No files here" /> :
      <div className="max-h-[50vh] overflow-y-auto">
        {[...folders].map(name => <a key={name} onClick={follow} href={ctx.link+"&folder="+encodeURIComponent(prefix+name)}
          className="flex min-h-11 items-center gap-3 text-link sm:min-h-9">
          <Folder size={20} className="shrink-0" />{name}
        </a>)}
        {files.filter(f => !f.path.slice(prefix.length).includes("/")).map(f =>
          <a key={f.path} onClick={follow} href={ctx.link+"&file="+encodeURIComponent(f.path)}
            className="flex min-h-11 items-center gap-3 py-1 sm:min-h-9">
            <FileCode size={20} className="shrink-0" />
            <span className="min-w-0 flex-1 text-link">{f.path.slice(prefix.length)}</span>
            <span className="max-w-1/2 text-right text-xs text-slate-500">{f.language} · {f.size.toLocaleString()} B</span>
          </a>)}
      </div>}
  </>;
}

function CodeMap({ ctx, allowed }: { ctx: Context; allowed: boolean }) {
  const [q, search] = useState("");
  const [offset, page] = useState(0);
  const qc = useQueryClient();
  const result = useQuery({
    queryKey: ["repo", ctx.source, "symbols", q, offset],
    queryFn: () => api<{items: Fact[]; total: number}>(ctx.root+"/symbols?"+new URLSearchParams({ source: ctx.source, q, offset: String(offset) })),
  });
  const rebuild = useMutation({
    mutationFn: () => api(ctx.root+"/rebuild?source="+ctx.source, {method:"POST"}),
    onSuccess: () => qc.invalidateQueries({queryKey:["repo",ctx.source]}),
  });
  return <>
    <div className="flex flex-wrap gap-2">
      <Input type="search" className="min-w-0 flex-auto sm:w-auto" aria-label="Search code map" placeholder="Search symbols or files"
        maxLength={120} value={q} onChange={e => {search(e.target.value); page(0);}} />
      {allowed && <Button variant="secondary" loading={rebuild.isPending} onClick={() => rebuild.mutate()}>Rebuild index</Button>}
    </div>
    <ErrorNotice error={rebuild.error} />
    {result.error ? <ErrorNotice error={result.error} /> : !result.data ? <Loading /> : !result.data.items.length ?
      <Empty title="No matching symbols" /> : <>
        <Facts link={ctx.link} rows={result.data.items} />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={!offset} onClick={() => page(offset-30)}>Previous</Button>
          {offset+1}–{offset+result.data.items.length} of {result.data.total}
          <Button variant="secondary" disabled={offset+30>=result.data.total} onClick={() => page(offset+30)}>Next</Button>
        </div>
      </>}
  </>;
}

function Evidence({ result, link, wiki=false }: { result: Result; link: string; wiki?: boolean }) {
  const noAi = result.status === "not analysed — add your AI key";
  return <>
    <p className="text-slate-500">{wiki && !result.answers.length && "Generated without AI. "}{noAi ? "AI did not look at this. Add your AI key to get a written answer." : result.status}</p>
    {noAi &&
      <a className="action soft" href="/app/settings/ai-provider/">Settings → AI provider</a>}
    <Facts rows={result.answers} link={link} />
    {!result.items.length ? <Empty title="No matching files or symbols" /> : <>
      {!wiki && <h3 className="font-semibold">Best matches</h3>}
      <Facts rows={result.items} link={link} />
    </>}
  </>;
}

function Wiki({ ctx, modules }: { ctx: Context; modules: string[] }) {
  const [folder, select] = useState("");
  const wiki = useQuery({
    queryKey:["repo",ctx.source,"wiki",folder],
    queryFn:()=>api<Result>(ctx.root+"/wiki?source="+ctx.source+"&module="+encodeURIComponent(folder),{method:"POST"}),
    staleTime: Infinity, retry:false, refetchOnWindowFocus:false,
  });
  return <>
    <Select aria-label="Wiki page" value={folder} onChange={e => select(e.target.value)}>
      <option value="">Overview</option>
      {modules.map(m => <option key={m} value={m}>{m}/</option>)}
    </Select>
    {wiki.error ? <ErrorNotice error={wiki.error} /> : !wiki.data ? <Loading /> : <Evidence result={wiki.data} link={ctx.link} wiki />}
  </>;
}

function Ask({ ctx }: { ctx: Context }) {
  const [question, set] = useState("");
  const ask = useMutation({ mutationFn:(question:string)=>api<Result>(ctx.root+"/ask?source="+ctx.source,{body:{question}}) });
  return <>
    <form className="space-y-2" onSubmit={e=>{ e.preventDefault(); if(question.trim() && !ask.isPending) ask.mutate(question.trim()); }}>
      <Input required maxLength={500} aria-label="Question" placeholder="Where is an order created?" value={question} onChange={e=>set(e.target.value)} />
      <p className="text-xs text-slate-500">Leave out passwords and keys. A configured model may see your question and matching names.</p>
      <Button loading={ask.isPending} disabled={!question.trim()}>Ask about the code</Button>
    </form>
    <ErrorNotice error={ask.error} />
    {ask.data && <>
      <h3 className="font-semibold">{ask.variables}</h3>
      <Evidence result={ask.data} link={ctx.link} />
    </>}
  </>;
}

function Explorer({ projectId, source }: { projectId: string; source: Source }) {
  const href = useSyncExternalStore(subscribe, () => window.location.href, () => "");
  const url = new URL(href || "about:blank");
  const ctx = {
    source: source.id,
    root: "/api/v1/projects/" + projectId + "/repository",
    link: "?id=" + encodeURIComponent(projectId) + "&source=" + source.id,
  };
  const requested = Number(url.searchParams.get("tab"));
  const tab = tabs[requested] ? requested : 0;
  const tree = useQuery({
    queryKey: ["repo", source.id, "files"],
    queryFn: () => api<Tree>(ctx.root + "/files?source=" + source.id),
  });
  return <div className="space-y-3">
    <nav aria-label="Repository" className="flex gap-1 overflow-x-auto rounded-md bg-field p-1 sm:inline-flex">
      {tabs.map(([label,Icon],i)=><a key={label} href={ctx.link+"&tab="+i} onClick={follow}
        aria-current={tab===i ? "page" : undefined}
        className={"flex min-h-9 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-semibold sm:flex-none "+
          (tab===i ? "bg-surface text-link shadow-card" : "text-fg-muted hover:bg-hover")}>
        <Icon size={16} aria-hidden />{label}
      </a>)}
    </nav>
    <p className="text-xs text-slate-500">Latest source · {source.name}</p>
    {tree.data?.truncated && <p role="status">Large project. The code map, wiki and answers cover only the first 50,000 entries.</p>}
    {tree.error ? <ErrorNotice error={tree.error} /> : !tree.data ? <Loading /> :
      url.searchParams.has("source") && url.searchParams.get("source") !== source.id ?
        <p>This link is for an older source. Select Files to see the latest version.</p> :
      tab===1 ? <CodeMap ctx={ctx} allowed={tree.data.can_rebuild} /> :
      tab===2 ? <Wiki ctx={ctx} modules={tree.data.modules} /> :
      tab===3 ? <Ask ctx={ctx} /> : <Files tree={tree.data} ctx={ctx} url={url} />}
  </div>;
}

export function Repository({ projectId }: { projectId: string }) {
  const sources = useQuery({
    queryKey: ["sources", projectId],
    queryFn: () => api<Source[]>("/api/v1/projects/" + projectId + "/sources"),
  });
  const source = sources.data?.find(s => s.kind !== "requirements" && (!s.status || s.status==="ready"));
  return <Card title="Repository" className="mb-4">
    {sources.error ? <ErrorNotice error={sources.error} /> : !sources.data ? <Loading /> :
      source ? <Explorer key={source.id} source={source} projectId={projectId} /> :
      <Empty title="Add a code archive or Git repository below to explore files." />}
  </Card>;
}
