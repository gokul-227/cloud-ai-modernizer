"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, ErrorNotice, Loading, fmtDate, sentence } from "./ui";
import { useAccess } from "@/lib/access";
import { ApiError, api, type AuditEvent, type Member } from "@/lib/api";
import { auditKeys, auditTarget } from "@/lib/organization";

export function useMemberNames() {
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members"), retry: false });
  return Object.assign((id: string) => members.data?.find((m) => m.user_id === id)?.display_name, {
    error: members.error,
    refetch: members.refetch,
  });
}

/** The latest audit events for one kind of record. Hidden from people who may not read the audit log. */
export function RecentChanges({ title, resource, none }: { title: string; resource: string; none: string }) {
  const nameOf = useMemberNames();
  const readable = useAccess().can("audit:read");
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: auditKeys.resource(resource),
    queryFn: () => api<{ items: AuditEvent[] }>(`/api/v1/audit-events?limit=6&resource_type=${resource}`),
    enabled: readable,
    retry: false,
  });
  if (!readable) return null;
  if (error instanceof ApiError && error.status === 403) return null;
  return (
    <Card title={title}>
      {isLoading ? <Loading /> : error ? <ErrorNotice error={error} onRetry={() => refetch()} /> : !data?.items?.length ? <p className="text-slate-500">{none}</p> : (
        <ul className="space-y-3">
          {data.items.map((e) => (
            <li key={e.id}>
              <p className="font-semibold">{[sentence(e.action), auditTarget(e)].filter(Boolean).join(": ")}</p>
              <p className="text-xs text-slate-500">{[nameOf(e.actor_id), fmtDate(e.occurred_at)].filter(Boolean).join(" · ")}</p>
            </li>
          ))}
        </ul>
      )}
      {nameOf.error && <p className="mt-3 text-xs text-slate-500">Member names are unavailable. <button className="font-semibold underline" onClick={() => nameOf.refetch()}>Retry</button></p>}
    </Card>
  );
}
