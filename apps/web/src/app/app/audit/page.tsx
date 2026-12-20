"use client";

import { useMemberNames } from "@/components/RecentChanges";
import { auditKeys, auditTarget } from "@/lib/organization";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Card, ErrorNotice, Input, Loading, PageHeader, Table, Td, fmtDate, sentence } from "@/components/ui";
import { api, type AuditEvent } from "@/lib/api";
import { Activity, Fingerprint, Users } from "lucide-react";
import { NoAccess } from "@/components/NoAccess";
import { StatTiles } from "@/components/StatTiles";
import { useAccess } from "@/lib/access";
import { ListFooter } from "@/components/ListFooter";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

const distinct = (values: string[]) => [...new Set(values)].sort();

/** The five most frequent values, most frequent first. */
function tally(values: string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
}

function Tally({ rows, format, label, active, onPick }: {
  rows: [string, number][]; format: (value: string) => string; label: string; active: string; onPick: (value: string) => void;
}) {
  if (!rows.length) return <p className="text-slate-500">Nothing in the list.</p>;
  return (
    <ul className="-mx-2">
      {rows.map(([value, count]) => (
        <li key={value}>
          <button type="button" aria-pressed={active === value} aria-label={`${label} ${format(value)}, ${count}`} onClick={() => onPick(active === value ? "" : value)}
            className="flex min-h-9 w-full items-center justify-between gap-3 rounded-md px-2 text-left hover:bg-slate-50 aria-pressed:soft dark:hover:bg-slate-800">
            <span>{format(value)}</span><span className="font-semibold tabular-nums">{count}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The values an event recorded, one per line. */
function EventDetails({ details }: { details: AuditEvent["details"] }) {
  const entries = Object.entries(details ?? {});
  if (!entries.length) return <span className="text-slate-500">None</span>;
  return (
    <details>
      <summary className="font-semibold text-link">View details</summary>
      <dl className="mt-1 space-y-1">
        {entries.map(([key, value]) => (
          <div key={key}><dt className="inline text-slate-500">{sentence(key)}: </dt><dd className="inline">{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>
        ))}
      </dl>
    </details>
  );
}

export default function Audit() {
  const access = useAccess();
  const allowed = access.can("audit:read");
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [resource, setResource] = useState("");
  const filters = new URLSearchParams();
  if (action) filters.set("action", action);
  if (actor) filters.set("actor_id", actor);
  if (resource) filters.set("resource_type", resource);
  const list = useInfiniteQuery({
    queryKey: auditKeys.events(filters.toString()),
    queryFn: ({ pageParam }) =>
      api<{ items: AuditEvent[]; next_cursor: number | null }>(
        `/api/v1/audit-events?limit=50&${filters}${pageParam ? `&cursor=${pageParam}` : ""}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (p) => p.next_cursor ?? undefined,
    enabled: allowed,
    retry: false,
  });
  const verify = useQuery({
    queryKey: auditKeys.verify,
    queryFn: () => api<{ valid: boolean; events_checked: number; first_broken_event_id: number | null }>("/api/v1/audit-events/verify"),
    enabled: false,
  });
  const nameOf = useMemberNames();
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const actors = new Set(items.map((event) => event.actor_id)).size;
  const figure = (value: number) => list.error && !list.data ? "–" : list.data ? `${value}${list.hasNextPage ? "+" : ""}` : "…";
  const clear = () => { setAction(""); setActor(""); setResource(""); };

  if (!allowed) return (
    <>
      <PageHeader title="Audit log" description="See who did what in this organization." />
      {access.loading ? <Loading /> : <NoAccess title="The audit log is limited to some roles" permission="audit:read">It records changes to members, projects, keys and connections.</NoAccess>}
    </>
  );

  return (
    <>
      <PageHeader
        title="Audit log"
        description="See who did what in this organization. Verify the log to check for changes to past entries."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {verify.data && (
              <Badge tone={verify.data.valid ? "green" : "red"}>
                {verify.data.valid ? `Chain intact · ${verify.data.events_checked} events` : `Chain broken at #${verify.data.first_broken_event_id}`}
              </Badge>
            )}
            <Button variant="secondary" loading={verify.isFetching} onClick={() => verify.refetch()}>
              Verify integrity
            </Button>
          </div>
        }
      />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-800 to-indigo-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Audit overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-200">Organization history</p><h2 className="mt-1 text-xl font-bold">A clear record of important changes</h2><p className="mt-1 text-sm text-blue-100">Filter activity by action, actor or resource. Integrity verification checks the event chain for edits or gaps.</p></div><CloudIllustration tone="blue" scene="audit"/></section>
      <StatTiles items={[
        { icon: Activity, tone: "blue", label: "Events loaded", value: figure(items.length) },
        { icon: Users, tone: "purple", label: "People and keys active", value: figure(actors) },
        { icon: Fingerprint, tone: verify.data ? (verify.data.valid ? "green" : "red") : "amber", label: "Integrity check", value: verify.data ? (verify.data.valid ? "Verified" : "Issue found") : "Not run yet" },
      ]} />
      <ErrorNotice error={verify.error} onRetry={() => verify.refetch()} />
      <div className="page-grid">
      <div>
      {(action || actor || resource) && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-blue-50 p-3 dark:bg-slate-800"><span className="text-sm font-semibold">Active filters</span>{action && <Badge tone="brand">Action: {sentence(action)}</Badge>}{actor && <Badge tone="brand">Actor: {nameOf(actor) ?? actor.slice(0, 8)}</Badge>}{resource && <Badge tone="brand">Resource: {sentence(resource)}</Badge>}<Button variant="secondary" className="ml-auto" onClick={clear}>Clear all</Button></div>}
      <Card
        title="Organization events"
        actions={<div className="grid w-full gap-2 sm:grid-cols-3">
          <Input aria-label="Filter by action" placeholder="Action, for example review.started" list="audit-actions" value={action} onChange={e => setAction(e.target.value)} />
          <Input aria-label="Filter by actor ID" placeholder="Member or actor ID" list="audit-actors" value={actor} onChange={e => setActor(e.target.value)} />
          <Input aria-label="Filter by resource type" placeholder="Resource type" list="audit-resources" value={resource} onChange={e => setResource(e.target.value)} />
          {/* Suggestions come from the events already in the list; the fields still accept any value. */}
          <datalist id="audit-actions">{distinct(items.map((e) => e.action)).map((value) => <option key={value} value={value}>{sentence(value)}</option>)}</datalist>
          <datalist id="audit-actors">{distinct(items.map((e) => e.actor_id)).map((value) => <option key={value} value={value}>{nameOf(value) ?? value}</option>)}</datalist>
          <datalist id="audit-resources">{distinct(items.map((e) => e.resource_type)).map((value) => <option key={value} value={value}>{sentence(value)}</option>)}</datalist>
        </div>}
      >
        {list.isLoading ? (
          <Loading />
        ) : list.error && !list.data ? (
          <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
        ) : items.length === 0 ? (
          <IllustratedEmpty title="No events to show" tone="blue" scene="audit"><p>{filters.size ? "Clear the filters to see all organization events." : "Changes to members, projects and integrations will be recorded here."}</p>{filters.size ? <Button variant="secondary" className="mt-3" onClick={clear}>Clear filters</Button> : <Button variant="secondary" className="mt-3" onClick={() => list.refetch()}>Refresh events</Button>}</IllustratedEmpty>
        ) : (
          <>
            <Table responsive head={["Time", "Actor", "Action", "Resource", "Details"]}>
              {items.map((e) => (
                <tr key={e.id}>
                  <Td label="Time" className="text-slate-500 xl:whitespace-nowrap">{fmtDate(e.occurred_at)}<span className="block text-xs">Event #{e.id}</span></Td>
                  <Td label="Actor">
                    {nameOf(e.actor_id) ? <span title={e.actor_id}>{nameOf(e.actor_id)}</span> : <><Badge>{e.actor_type}</Badge> <span className="font-mono text-xs">{e.actor_id.slice(0, 8)}</span></>}
                  </Td>
                  <Td label="Action"><span title={e.action} className="font-semibold">{sentence(e.action)}</span></Td>
                  <Td label="Resource" className="[overflow-wrap:anywhere]">
                    {sentence(e.resource_type)} <span className="text-xs text-slate-500">{auditTarget(e) ?? e.resource_id?.slice(0, 8)}</span>
                  </Td>
                  <Td label="Details" className="text-xs"><EventDetails details={e.details} /></Td>
                </tr>
              ))}
            </Table>
            <ListFooter shown={items.length} hasMore={list.hasNextPage} loading={list.isFetchingNextPage} error={list.isFetchNextPageError ? list.error : null} onMore={() => list.fetchNextPage()} />
          </>
        )}
        {nameOf.error && <p className="mt-3 text-xs text-slate-500">Actor names are unavailable. <button className="font-semibold underline" onClick={() => nameOf.refetch()}>Retry</button></p>}
      </Card>
      </div>
      <div className="space-y-3">
        <Card title="Log integrity">
          {verify.data ? (
            <p className={verify.data.valid ? "font-semibold text-emerald-700 dark:text-emerald-300" : "font-semibold text-red-700 dark:text-red-300"}>
              {verify.data.valid ? `All ${verify.data.events_checked} events are intact.` : `Event #${verify.data.first_broken_event_id} does not match the record.`}
            </p>
          ) : <p>Not checked in this visit.</p>}
          <p className="mt-2 text-xs text-slate-500">Each event carries a fingerprint of the one before it. Checking recomputes them all, so an edited or missing event shows up.</p>
        </Card>
        <Card title="Most common actions">
          <Tally rows={tally(items.map((e) => e.action))} format={sentence} label="Show only" onPick={(value) => setAction(value)} active={action} />
        </Card>
        <Card title="Most active">
          <Tally rows={tally(items.map((e) => e.actor_id))} format={(id) => nameOf(id) ?? id.slice(0, 8)} label="Show only events by" onPick={(value) => setActor(value)} active={actor} />
          {items.length > 0 && <p className="mt-3 text-xs text-slate-500">Counted from the {items.length} events loaded in the list.</p>}
        </Card>
        <Card title="How to use the log"><ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300"><li><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-blue-100 font-semibold text-blue-800">1</span>Filter by action, actor or resource.</li><li><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-purple-100 font-semibold text-purple-800">2</span>Open event details to inspect recorded context.</li><li><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-green-100 font-semibold text-green-800">3</span>Verify integrity to check the event chain.</li></ol></Card>
      </div>
      </div>
    </>
  );
}
