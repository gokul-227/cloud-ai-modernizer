"use client";

import { auditKeys } from "@/lib/organization";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorNotice, Input, Loading, PageHeader, Table, Td, fmtDate } from "@/components/ui";
import { api, type AuditEvent } from "@/lib/api";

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
            <Table responsive head={["#", "Time", "Actor", "Action", "Resource", "Details"]}>
              {items.map((e) => (
                <tr key={e.id}>
                  <Td label="#" className="tabular-nums text-slate-500">{e.id}</Td>
                  <Td label="Time" className="text-slate-500">{fmtDate(e.occurred_at)}</Td>
                  <Td label="Actor">
                    <Badge>{e.actor_type}</Badge> <span className="font-mono text-xs">{e.actor_id.slice(0, 8)}</span>
                  </Td>
                  <Td label="Action" className="font-mono text-xs">{e.action}</Td>
                  <Td label="Resource" className="text-xs">
                    {e.resource_type} <span className="font-mono text-slate-500">{e.resource_id?.slice(0, 8)}</span>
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
    </>
  );
}
