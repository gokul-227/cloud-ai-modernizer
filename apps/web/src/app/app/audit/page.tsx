"use client";

import { useMemberNames } from "@/components/RecentChanges";
import { auditKeys, auditTarget } from "@/lib/organization";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorNotice, Input, Loading, PageHeader, Table, Td, fmtDate, sentence } from "@/components/ui";
import { api, type AuditEvent } from "@/lib/api";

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

export default function Audit() {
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
    retry: false,
  });
  const verify = useQuery({
    queryKey: auditKeys.verify,
    queryFn: () => api<{ valid: boolean; events_checked: number; first_broken_event_id: number | null }>("/api/v1/audit-events/verify"),
    enabled: false,
  });
  const nameOf = useMemberNames();
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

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
      <ErrorNotice error={verify.error} />
      <div className="page-grid">
      <div>
      <Card
        title="Events"
        actions={<div className="grid w-full gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <Input aria-label="Filter by action" placeholder="Action" value={action} onChange={e => setAction(e.target.value)} />
          <Input aria-label="Filter by actor ID" placeholder="Actor ID" value={actor} onChange={e => setActor(e.target.value)} />
          <Input aria-label="Filter by resource type" placeholder="Resource type" value={resource} onChange={e => setResource(e.target.value)} />
          <Button variant="secondary" onClick={() => { setAction(""); setActor(""); setResource(""); }}>Clear filters</Button>
        </div>}
      >
        {list.isLoading ? (
          <Loading />
        ) : list.error ? (
          <ErrorNotice error={list.error} />
        ) : items.length === 0 ? (
          <Empty title="No events">{filters.size ? "Clear the filters to see all events." : <Button variant="secondary" onClick={() => list.refetch()}>Refresh</Button>}</Empty>
        ) : (
          <>
            <Table responsive head={["Time", "Actor", "Action", "Resource", "Details"]}>
              {items.map((e) => (
                <tr key={e.id}>
                  <Td label="Time" className="text-slate-500">{fmtDate(e.occurred_at)}<span className="block text-xs">Event #{e.id}</span></Td>
                  <Td label="Actor">
                    {nameOf(e.actor_id) ? <span title={e.actor_id}>{nameOf(e.actor_id)}</span> : <><Badge>{e.actor_type}</Badge> <span className="font-mono text-xs">{e.actor_id.slice(0, 8)}</span></>}
                  </Td>
                  <Td label="Action" className="font-mono text-xs">{e.action}</Td>
                  <Td label="Resource">
                    {sentence(e.resource_type)} <span className="text-xs text-slate-500">{auditTarget(e) ?? e.resource_id?.slice(0, 8)}</span>
                  </Td>
                  <Td label="Details" className="text-xs"><details><summary className="font-semibold text-link">View details</summary><code>{JSON.stringify(e.details)}</code></details></Td>
                </tr>
              ))}
            </Table>
            {list.hasNextPage && (
              <Button variant="secondary" className="mt-4" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
                Load more
              </Button>
            )}
          </>
        )}
      </Card>
      </div>
      <div>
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
      </div>
      </div>
    </>
  );
}
