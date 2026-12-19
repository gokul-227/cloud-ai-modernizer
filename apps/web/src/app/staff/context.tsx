"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, ErrorNotice, Facts, Loading, fmtDate, sentence } from "@/components/ui";
import { api } from "@/lib/api";
import type { Row } from "./actions";
import { IllustratedEmpty } from "@/components/CloudIllustration";
import { ShieldCheck } from "lucide-react";

type Page = { items: Row[]; more: boolean };
/** Views that get a context column. The others use the full width for their table. */
export const CONTEXT_VIEWS = ["flags", "operators", "audit"];

/** Mirrors the checks in the staff database function (migration 0012). */
const ROLES = [
  ["Support", "Can look things up and reveal an email address with a reason. Cannot change anything."],
  ["Admin", "Support, plus suspend or restore users and organizations, and switch features."],
  ["Owner", "Admin, plus give, change and remove staff access. One active owner must always remain."],
];

const FILTERS: Record<string, string> = { flags: "new_report_links", operators: "operators." };

function useEvents(actor: string, q: string) {
  return useQuery({
    queryKey: ["staff", actor, "context", q], retry: false, gcTime: 0,
    queryFn: () => api<Page>("/api/v1/staff/audit?" + new URLSearchParams({ q, page: "1" }), { org: false }),
  });
}

function describe(event: Row) {
  const [subject, change] = String(event.action ?? "").split(".");
  if (subject === "new_report_links") return `New report links turned ${change}`;
  const noun = { users: "User", organizations: "Organization", email: "Email", operators: "Staff access" }[subject] ?? sentence(subject);
  const verb = { suspend: "suspended", restore: "restored", reveal: "revealed", disable: "disabled" }[change] ?? `set to ${change}`;
  return `${noun} ${verb}`;
}

function Events({ actor, view, title, none }: { actor: string; view: string; title: string; none: string }) {
  const { data, error, isLoading, refetch } = useEvents(actor, FILTERS[view] ?? "");
  return (
    <Card title={title}>
      {isLoading ? <Loading /> : error ? <ErrorNotice error={error} onRetry={() => refetch()} /> : !data?.items.length ? <IllustratedEmpty title={none} tone="orange"><p>New staff activity for this area will appear here.</p></IllustratedEmpty> : (
        <ul className="space-y-3">
          {data.items.slice(0, 6).map((event) => (
            <li key={event.id}>
              <p className="font-semibold">{describe(event)}</p>
              <p>{String(event.reason ?? "")}</p>
              <p className="text-xs text-slate-500">{fmtDate(event.occurred_at as string)}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Roles() {
  return (
    <Card title="What each staff role can do">
      <dl className="space-y-3">
        {ROLES.map(([role, text], index) => <div key={role} className="flex gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><span className={`grid size-9 shrink-0 place-items-center rounded-full ${["bg-blue-100 text-blue-700", "bg-purple-100 text-purple-800", "bg-amber-100 text-amber-900"][index]}`}><ShieldCheck size={18}/></span><div><dt className="font-semibold">{role}</dt><dd className="text-sm text-slate-600 dark:text-slate-400">{text}</dd></div></div>)}
      </dl>
    </Card>
  );
}

function AuditSummary({ actor }: { actor: string }) {
  const { data, error, isLoading, refetch } = useEvents(actor, "");
  const counts = new Map<string, number>();
  for (const event of data?.items ?? []) counts.set(describe(event), (counts.get(describe(event)) ?? 0) + 1);
  return (
    <Card title="Latest activity by type">
      {isLoading ? <Loading /> : error ? <ErrorNotice error={error} onRetry={() => refetch()} /> : !counts.size ? <p className="text-slate-500">No staff changes recorded yet.</p> : (
        <>
          <Facts items={[...counts].sort((a, b) => b[1] - a[1])} />
          <p className="mt-3 text-xs text-slate-500">From the latest {data!.items.length} events.</p>
        </>
      )}
    </Card>
  );
}

export function Context({ view, actor }: { view: string; actor: string }) {
  if (view === "flags") return <div>
    <Card title="What this switch does">
      <p><strong>New report links</strong> lets customers create read-only links to a finished review.</p>
      <p className="mt-2 text-slate-600 dark:text-slate-400">When it is off, nobody can create a new link. Links that already exist keep working until they expire or are revoked.</p>
    </Card>
    <Events actor={actor} view={view} title="Recent switch changes" none="This switch has not been changed." />
  </div>;
  if (view === "operators") return <div>
    <Roles />
    <Events actor={actor} view={view} title="Recent access changes" none="No staff access changes recorded." />
  </div>;
  return <div>
    <AuditSummary actor={actor} />
    <Card title="What gets recorded">
      <ul className="list-disc space-y-2 pl-5 text-slate-600 dark:text-slate-400">
        <li>Suspending or restoring a user or organization</li>
        <li>Revealing an email address</li>
        <li>Changing staff access</li>
        <li>Turning a feature on or off</li>
      </ul>
      <p className="mt-3 text-xs text-slate-500">Each event keeps the reason that the staff member gave.</p>
    </Card>
  </div>;
}
