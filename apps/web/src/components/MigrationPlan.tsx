"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import styles from "./MigrationPath.module.css";
import { Columns3, FileCode, List, Route } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { useProjectReviews } from "@/lib/lists";
import { providerName } from "@/lib/providers";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, Select, Table, Td, sentence } from "./ui";

type Item = {
  id: string; name: string; kind: string; wave: number; cycle: string[];
  target: string; strategy: string; suggested: string; reason: string; effort: string;
  rule: string; risk: string; check: string; evidence: string; notes: string;
  risk_score?: number; risk_level?: RiskLevel; risk_reasons?: string[];
};
type RiskLevel = "low" | "medium" | "high";
type WaveRisk = {wave: number; risk_score: number; risk_level: RiskLevel; high_components: number; components: number};
type Plan = {
  version: number; revision: number; cloud: string; status: string; reason?: string;
  cost: string; components: Item[]; truncated: boolean; proposed: boolean;
  edges: {source: string; target: string; basis: string; evidence: string}[];
  wave_risk?: WaveRisk[];
  effort_ranges?: EffortRanges;
};
type Range = {low: number; high: number};
type EffortRanges = {unit: string; label: string; components: Record<string, Range>; waves: ({wave: number} & Range)[]; total: Range; unsized: number};
export const days = (r: Range, unit = "person-days") => `${r.low === r.high ? r.low : `${r.low}–${r.high}`} ${unit}`;
const RISK_TONE: Record<RiskLevel, "green" | "amber" | "red"> = {low: "green", medium: "amber", high: "red"};

/** Migration risk chip; the reasons behind the score are always one click away (ASM-F-070). */
export function RiskChip({item}: {item: Pick<Item, "risk_score" | "risk_level" | "risk_reasons">}) {
  if (item.risk_level === undefined || item.risk_score === undefined) return null;
  return <details className="text-sm">
    <summary className="cursor-pointer"><Badge tone={RISK_TONE[item.risk_level]}>{sentence(item.risk_level)} migration risk · {item.risk_score}/100</Badge></summary>
    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-slate-600 dark:text-slate-300">{(item.risk_reasons ?? []).map(r=><li key={r}>{r}</li>)}</ul>
  </details>;
}
type Result = {versions: number[]; can_edit: boolean; can_approve: boolean; can_track?: boolean; plan: Plan | null};
type ItemStatus = "not_started" | "in_progress" | "done" | "blocked";
type ProgressEvent = {component: string; status: ItemStatus; note: string | null; actor: string | null; at: string};
export type Progress = {
  version: number; tracking: boolean; percent: number; items: Record<string, ProgressEvent>;
  waves: {wave: number; total: number; done: number; in_progress: number; blocked: number; percent: number}[];
  history: ProgressEvent[];
};
const ITEM_STATUSES: ItemStatus[] = ["not_started", "in_progress", "done", "blocked"];
const STATUS_TONE: Record<ItemStatus, "slate" | "blue" | "green" | "red"> = {not_started: "slate", in_progress: "blue", done: "green", blocked: "red"};

/** Status of one approved-plan component, editable by people with migration:manage (ASM-F-073). */
function ItemProgress({root, version, item, progress, canTrack}: {root: string; version: number; item: Item; progress: Progress; canTrack: boolean}) {
  const qc = useQueryClient();
  const current = progress.items[item.id];
  const status = current?.status ?? "not_started";
  const [note, setNote] = useState("");
  const set = useMutation({
    mutationFn: (body: {status: ItemStatus; note?: string}) => api<Progress>(`${root}/${version}/items/${encodeURIComponent(item.id)}`, {method: "PATCH", body}),
    onSuccess: (p) => { setNote(""); qc.setQueryData([root, version, "progress"], p); },
  });
  return <div className="space-y-1 rounded-md bg-app p-2">
    <div className="flex flex-wrap items-center gap-2">
      {canTrack ? <Select aria-label={`Progress of ${item.name}`} className="w-auto!" value={status} disabled={set.isPending}
        onChange={e=>set.mutate({status: e.target.value as ItemStatus, ...(note.trim() ? {note: note.trim()} : {})})}>
        {ITEM_STATUSES.map(s=><option key={s} value={s}>{sentence(s.replace("_", " "))}</option>)}
      </Select> : <Badge tone={STATUS_TONE[status]}>{sentence(status.replace("_", " "))}</Badge>}
      {current && <span className="text-xs text-slate-500">{current.actor ?? "Former member"} · {new Date(current.at).toLocaleDateString()}</span>}
    </div>
    {current?.note && <p className="text-xs text-slate-600 dark:text-slate-300">{current.note}</p>}
    {canTrack && <Input aria-label={`Note for ${item.name}`} placeholder="Optional note, saved with the next status change" maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/>}
    <ErrorNotice error={set.error}/>
  </div>;
}
const tabs = [["Waves", Columns3], ["Components", List], ["Terraform", FileCode]] as const;
const strategies = ["rehost", "replatform", "refactor", "repurchase", "retire", "retain"];

function Download({ root, plan, format }: { root: string; plan: Plan; format: string }) {
  const download = useMutation({mutationFn: async () => {
    const blob = await api<Blob>(root + "/" + plan.version + "/export/" + format, {blob:true});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "plan-" + plan.version + "." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }});
  return <div>
    <Button variant={format === "zip" ? "primary" : "secondary"} loading={download.isPending}
      onClick={() => download.mutate()}>{format === "zip" ? "Download ZIP" : format === "md" ? "Markdown" : "CSV"}</Button>
    <ErrorNotice error={download.error} />
  </div>;
}

function Terraform({ root, plan }: {root: string; plan: Plan}) {
  const [file,setFile] = useState("README.md");
  const files = useQuery({ queryKey:[root,plan.version,plan.revision,"files"],
    queryFn:()=>api<Record<string,string>>(root+"/"+plan.version+"/terraform") });
  return <div className="space-y-3">
    <h3 className="text-[17px] font-semibold">Starter code – review before use</h3>
    <p>These examples use container and PostgreSQL templates. Check the service choices and connections before use.</p>
    {files.error ? <ErrorNotice error={files.error}/> : !files.data ? <Loading/> :
      !Object.keys(files.data).length ? <Empty title="No files available"/> : <>
        <div className="flex flex-wrap gap-2">
          {Object.keys(files.data).map(f=><Button key={f} aria-pressed={file===f}
            variant={file===f?"soft":"secondary"} onClick={()=>setFile(f)}>{f}</Button>)}
        </div>
        <pre className="max-h-96 overflow-auto rounded-md bg-slate-50 p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere] dark:bg-slate-950">{files.data[file]}</pre>
        <Download root={root} plan={plan} format="zip"/>
      </>}
  </div>;
}

const count = (n: number) => n === 1 ? "1 component" : n + " components";

function Board({plan, editable, save, busy, progress, canTrack = false, root = ""}: {
  plan: Plan; editable: boolean; save:(body:object)=>void; busy:boolean;
  progress?: Progress; canTrack?: boolean; root?: string;
}) {
  const waves = Array.from(new Set(plan.components.map(c=>c.wave))).sort((a,b)=>a-b);
  const items = new Map(plan.components.map(c=>[c.id,c]));
  return <div className="space-y-4">
    {waves.map(w=><section key={w} aria-label={"Wave "+w} className="min-w-0 space-y-2">
      <h3 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold"><span className="rounded-md bg-brand-600 px-2 py-0.5 text-sm text-white">Wave {w}</span><span className="text-sm font-normal text-slate-500">{count(plan.components.filter(c=>c.wave===w).length)}</span>{(()=>{const r=plan.wave_risk?.find(x=>x.wave===w); return r && <Badge tone={RISK_TONE[r.risk_level]}>{sentence(r.risk_level)} risk{r.high_components ? ` · ${r.high_components} high-risk` : ""}</Badge>;})()}{(()=>{const e=plan.effort_ranges?.waves.find(x=>x.wave===w); return e && <span className="text-sm font-normal text-slate-500">Estimate {days(e, plan.effort_ranges!.unit)}</span>;})()}{(()=>{const p=progress?.tracking ? progress.waves.find(x=>x.wave===w) : undefined; return p && <Badge tone={p.percent===100 ? "green" : p.blocked ? "red" : "brand"}>{p.percent}% done{p.blocked ? ` · ${p.blocked} blocked` : ""}</Badge>;})()}</h3>
      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">{plan.components.filter(c=>c.wave===w).map(c=><Card key={c.id} title={c.name}>
        <div className="space-y-2">
          <p className="text-xs text-slate-500">{c.kind} · {c.evidence}</p>
          <p className="font-semibold text-link">{c.target}</p>
          <p>{sentence(c.strategy)} · Effort {c.effort}{plan.effort_ranges?.components[c.id] ? ` (estimate ${days(plan.effort_ranges.components[c.id], plan.effort_ranges.unit)})` : ""} · {c.rule}</p>
          <p>Suggested {c.suggested}. {c.reason}</p>
          {progress?.tracking && <ItemProgress root={root} version={plan.version} item={c} progress={progress} canTrack={canTrack}/>}
          <RiskChip item={c}/>
          <p><strong>Risk</strong> · {c.risk}</p>
          <p><strong>Before moving</strong> · {c.check}</p>
          {!!c.cycle.length && <p className="font-semibold">Move together with {c.cycle.filter(id=>id!==c.id).map(id=>items.get(id)?.name).join(", ")}</p>}
          {plan.edges.filter(e=>e.source===c.id).map(e=>{
            const dep=items.get(e.target);
            return <p key={e.target} className="text-xs">Needs {dep?.name} · {e.basis} · {e.evidence}
              {dep && dep.wave>=w && !c.cycle.includes(dep.id) && <strong> · Check wave order</strong>}</p>;
          })}
          {c.notes && <p className="whitespace-pre-wrap">{c.notes}</p>}
          {editable && <details>
            <summary className="min-h-11 font-semibold text-link">Edit component</summary>
            <form className="space-y-2" onSubmit={event=>{
              event.preventDefault();
              const data=new FormData(event.currentTarget);
              save({component:c.id,wave:Number(data.get("wave")),strategy:data.get("strategy"),notes:data.get("notes")});
            }}>
              <Field label="Wave"><Input required type="number" min={1} max={100} name="wave" defaultValue={c.wave}/></Field>
              <Field label="Strategy"><Select name="strategy" defaultValue={c.strategy}>
                {strategies.map(s=><option key={s}>{s}</option>)}
              </Select></Field>
              <Field label="Notes"><Input name="notes" maxLength={2000} defaultValue={c.notes}/></Field>
              <Button loading={busy}>Save changes</Button>
            </form>
          </details>}
        </div>
      </Card>)}</div>
    </section>)}
  </div>;
}

export function MigrationPlan({projectId}:{projectId:string}) {
  const root="/api/v1/projects/"+projectId+"/plans";
  const qc=useQueryClient();
  const [version,setVersion]=useState<number>();
  const [cloud,setCloud]=useState("");
  const [tab,setTab]=useState<string>("Waves");
  const result=useQuery({queryKey:[root,version],queryFn:()=>api<Result>(root+(version?"?version="+version:""))});
  const reviews=useProjectReviews(projectId);
  const reviewed=reviews.items?.some(r=>r?.status==="completed");
  const data=result.data;
  const plan=data?.plan;
  const write=useMutation({
    mutationFn:({action,body}:{action:"generate"|"edit"|"approve";body:object})=>{
      const path=action==="generate"?"":"/"+plan?.version+(action==="approve"?"/approve":"");
      return api<Plan>(root+path,{method:action==="edit"?"PATCH":"POST",body:action==="generate"?body:{...body,revision:plan?.revision}});
    },
    onSuccess:async updated=>{
      if (data) qc.setQueryData([root,updated.version],{...data, plan:updated,
        versions:data.versions.includes(updated.version)?data.versions:[updated.version,...data.versions]});
      setVersion(updated.version);
      setCloud("");
      await qc.invalidateQueries({queryKey:[root]});
    }
  });
  const draft=plan?.status==="draft";
  const progress=useQuery({
    queryKey:[root, plan?.version, "progress"],
    queryFn:()=>api<Progress>(root+"/"+plan!.version+"/progress"),
    enabled:plan?.status==="approved",
  });
  const controls = (
        <div className="flex flex-wrap items-end gap-2">
          {plan && <Field label="Version"><Select value={plan.version} disabled={write.isPending} onChange={e=>{
            setVersion(Number(e.target.value));setCloud("");write.reset();
          }}>{data?.versions.map(v=><option key={v}>{v}</option>)}</Select></Field>}
          {data?.can_edit && <>
            <Field label="Target cloud"><Select value={cloud||plan?.cloud||""} onChange={e=>setCloud(e.target.value)}>
              <option value="" disabled>Choose a cloud</option>
              <option value="aws">AWS</option><option value="azure">Azure</option><option value="gcp">Google Cloud</option>
            </Select></Field>
            <Button disabled={!cloud&&!plan} loading={write.isPending}
              onClick={()=>write.mutate({action:"generate",body:{cloud:cloud||plan?.cloud}})}>
              {plan?"Generate new version":"Create plan"}
            </Button>
          </>}
          {plan && <><Download root={root} plan={plan} format="md"/><Download root={root} plan={plan} format="csv"/></>}
        </div>
  );
  return <section className="min-w-0 space-y-3" aria-label="Migration plan">
    <Card title="Migration plan">
      {result.error ? <ErrorNotice error={result.error}/> : !data ? <Loading/> : <div className="space-y-3">
        {!plan && <div className="flex items-center gap-4 rounded-lg bg-app p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-tint text-link"><Route size={20} aria-hidden/></span>
          <div><p className="font-semibold">{reviewed ? data.can_edit ? "Choose a destination" : "No plan yet" : "Run a review first"}</p>
            <p className="text-fg-muted">{!reviewed ? "The plan is built from what a review finds, or from an uploaded code archive." : data.can_edit ? "We’ll look for services and dependencies in the latest review or indexed archive." : "Someone who can run reviews on this project can create one."}</p></div>
        </div>}
        {plan && <ol className={styles.path} aria-label="Migration order">
          {Array.from(new Set(plan.components.map(c=>c.wave))).sort((a,b)=>a-b).map(w=>{
            const estimate=plan.effort_ranges?.waves.find(e=>e.wave===w);
            const group=plan.components.filter(c=>c.wave===w);
            return <li key={w}><strong>Step {w} → {group[0].name}{group.length>1 && ` +${group.length-1}`}</strong>
              <span>{estimate ? days(estimate,plan.effort_ranges!.unit) : count(group.length)}</span></li>;
          })}
        </ol>}
        {plan ? <details><summary className="cursor-pointer font-semibold">Versions and downloads</summary>{controls}</details> : controls}
        {write.error?.message.includes("No components found") && <Link className="action soft" href={`/app/projects/detail/?id=${projectId}#review`}>Add deployment files and review again</Link>}
        <ErrorNotice error={write.error}/>
        {plan && <>
          <p><strong>{providerName(plan.cloud)} · {sentence(plan.status)}</strong> · Relative cost compared with other clouds is {plan.cost}.</p>
          {progress.data?.tracking && <div className="space-y-1">
            <p><strong>Progress: {progress.data.percent}% of components done.</strong> {data.can_track ? "Set each component's status on the Waves tab." : "People who manage migrations on this project update the status."}</p>
            {progress.data.history.length > 0 && <details><summary className="cursor-pointer text-sm">Recent changes ({progress.data.history.length})</summary>
              <ul className="mt-1 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">{progress.data.history.slice(0, 50).map((e,i)=><li key={i}>
                {new Date(e.at).toLocaleString()} · {plan.components.find(c=>c.id===e.component)?.name ?? e.component} → {sentence(e.status.replace("_", " "))} · {e.actor ?? "Former member"}{e.note ? ` · ${e.note}` : ""}
              </li>)}</ul></details>}
          </div>}
          <ErrorNotice error={progress.error}/>
          {plan.effort_ranges && plan.effort_ranges.total.high > 0 && <p>Effort estimate for the whole plan: <strong>{days(plan.effort_ranges.total, plan.effort_ranges.unit)}</strong>. {plan.effort_ranges.label}; it follows each component&apos;s size, migration risk and strategy.{plan.effort_ranges.unsized ? ` ${plan.effort_ranges.unsized} component${plan.effort_ranges.unsized === 1 ? " has" : "s have"} no size and ${plan.effort_ranges.unsized === 1 ? "is" : "are"} not counted.` : ""}</p>}
          {cloud && cloud!==plan.cloud && <p>Generate a new version to switch clouds. Downloads still use {providerName(plan.cloud)}.</p>}
          {plan.truncated && <p>The review graph reached its limit. Check for missing components.</p>}
          {plan.proposed && <p>Proposed from requirements. Verify these components against the source.</p>}
          {plan.reason && <p>Approval reason · {plan.reason}</p>}
          <div className="flex flex-wrap gap-1">
            {tabs.map(([name,Icon])=><button key={name} aria-pressed={tab===name} onClick={()=>setTab(name)}
              className={"flex min-h-11 items-center gap-1 px-2 font-semibold "+(tab===name?"border-b-[3px] border-brand-600 text-link":"text-slate-500")}>
              <Icon size={18}/>{name}</button>)}
          </div>
          {tab==="Terraform" && <Terraform key={plan.version+"-"+plan.revision} root={root} plan={plan}/>}
          {tab==="Components" && <Table responsive head={["Component","Target","Strategy","Effort","Risk"]}>
            {plan.components.map((c,index)=><tr key={c.id} className="[overflow-wrap:anywhere]">
              <Td label="Component">{index+1}. {c.name} · Wave {c.wave}</Td><Td label="Target">{c.target}</Td>
              <Td label="Strategy">{sentence(c.strategy)}</Td><Td label="Effort">{c.effort} · {c.rule}</Td><Td label="Risk">{c.risk}</Td>
            </tr>)}
          </Table>}
        </>}
      </div>}
    </Card>
    {plan && tab==="Waves" && !result.error && <Board key={plan.version+"-"+plan.revision} plan={plan}
      editable={!!data?.can_edit&&draft} busy={write.isPending} save={body=>write.mutate({action:"edit",body})}
      progress={progress.data} canTrack={!!data?.can_track} root={root}/>}
          {plan && draft && data?.can_approve && !result.error && <form key={plan.version} className="flex flex-wrap items-end gap-2" onSubmit={e=>{
            e.preventDefault();
            write.mutate({action:"approve",body:{reason:new FormData(e.currentTarget).get("reason")}});
          }}>
            <Field label="Reason for approval"><Input name="reason" required pattern=".*\S.*" maxLength={500}/></Field>
            <Button loading={write.isPending}>Approve and lock</Button>
          </form>}
  </section>;
}
