"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Activity, Gift, Server, Sparkles } from "lucide-react";
import { Card, ErrorNotice, Loading, PageHeader, Select, Table, Td, sentence } from "@/components/ui";
import { IllustratedEmpty } from "@/components/CloudIllustration";
import { NoAccess } from "@/components/NoAccess";
import { StatTiles } from "@/components/StatTiles";
import { api, session } from "@/lib/api";
import { useCurrentMembership } from "@/lib/hooks";

type Sums = { calls: number; tokens_in: number; tokens_out: number };
export type Usage = {
  period: { start: string; end: string };
  totals: Sums & { platform_calls: number };
  by_stage: (Sums & { stage: string })[];
  by_provider: (Sums & { provider: string; model: string; platform: boolean; estimated_calls: number })[];
  trial: { limit: number; used: number; remaining: number; applies: boolean };
};

const CRUMBS: [string, string][] = [["Settings", "/app/settings/"]];
const STAGES: Record<string, string> = {
  review: "Review summary and findings",
  cloud_options: "Cloud options",
  narrative: "Architecture narrative",
  ask: "Repository questions",
  wiki: "Repository wiki",
};
const n = (v: number) => v.toLocaleString();

function months(count = 6): { value: string; label: string }[] {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    return { value: d.toISOString().slice(0, 7), label: d.toLocaleString(undefined, { month: "long", year: "numeric", timeZone: "UTC" }) };
  });
}

export default function UsagePage() {
  const [expectedOrg] = useState(session.org);
  const choices = months();
  const [month, setMonth] = useState(choices[0].value);
  const { membership } = useCurrentMembership();
  // Same rule as the API: only owners and admins see the organization's AI usage.
  const blocked = !!membership && !["org_owner", "org_admin"].includes(membership.role_key);
  const usage = useQuery({
    queryKey: ["usage", month],
    queryFn: () => api<Usage>(`/api/v1/usage?month=${month}`, { expectedOrg }),
    retry: false,
    enabled: !blocked,
  });
  const description = "AI calls and tokens used by this organization's reviews. Counts only: no code or prompts are kept.";
  if (blocked) return (
    <>
      <PageHeader scene="usage" crumbs={CRUMBS} title="Usage" description={description} />
      <NoAccess title="Usage is visible to owners and admins" permission="org:update" />
    </>
  );
  const picker = (
    <label className="flex items-center gap-2 text-sm">
      <span className="shrink-0 text-fg-muted">Month</span>
      <Select className="w-auto" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
        {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </Select>
    </label>
  );
  if (!usage.data) return (
    <>
      <PageHeader scene="usage" crumbs={CRUMBS} title="Usage" description={description} actions={picker} />
      {usage.isLoading ? <Loading /> : <ErrorNotice error={usage.error} onRetry={() => usage.refetch()} />}
    </>
  );
  const { totals, by_stage, by_provider, trial } = usage.data;
  return (
    <>
      <PageHeader scene="usage" crumbs={CRUMBS} title="Usage" description={description} actions={picker} />
      <StatTiles items={[
        { icon: Activity, tone: "purple", label: "AI calls", value: n(totals.calls) },
        { icon: Sparkles, tone: "blue", label: "Tokens in / out", value: `${n(totals.tokens_in)} / ${n(totals.tokens_out)}` },
        { icon: Server, tone: "slate", label: "Calls on platform AI", value: n(totals.platform_calls) },
        { icon: Gift, tone: "green", label: "Free trial reviews left",
          value: trial.applies ? `${trial.remaining} of ${trial.limit}` : "Not used" },
      ]} />
      {!trial.applies && <p className="mb-3 text-sm text-fg-muted">
        Your organization uses its own AI provider, so reviews do not use the free trial. <Link className="text-link underline" href="/app/settings/ai-provider/">Manage AI providers</Link>
      </p>}
      {totals.calls === 0 ? (
        <IllustratedEmpty title="No AI calls this month">
          <p>Reviews with AI analysis and repository questions appear here once they run.</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Link className="action bg-brand-600 text-white hover:bg-brand-700" href="/app/get-started/">Start a review</Link>
            <Link className="action soft" href="/app/settings/ai-provider/">Add your AI key</Link>
          </div>
        </IllustratedEmpty>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card title="By stage">
            <Table head={["Stage", "Calls", "Tokens in", "Tokens out"]}>
              {by_stage.map((s) => (
                <tr key={s.stage}>
                  <Td>{STAGES[s.stage] ?? sentence(s.stage)}</Td><Td>{n(s.calls)}</Td><Td>{n(s.tokens_in)}</Td><Td>{n(s.tokens_out)}</Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="By provider">
            <Table head={["Provider", "Calls", "Tokens in", "Tokens out"]}>
              {by_provider.map((p) => (
                <tr key={`${p.provider}:${p.model}:${p.platform}`}>
                  <Td>
                    <span className="font-medium">{p.provider}</span> <span className="text-fg-muted">{p.model}</span>
                    <span className="block text-xs text-fg-muted">{p.platform ? "Platform AI (trial)" : "Your provider"}
                      {p.estimated_calls > 0 && ` · ${p.estimated_calls} estimated`}</span>
                  </Td>
                  <Td>{n(p.calls)}</Td><Td>{n(p.tokens_in)}</Td><Td>{n(p.tokens_out)}</Td>
                </tr>
              ))}
            </Table>
            {by_provider.some((p) => p.estimated_calls > 0) && <p className="mt-2 text-xs text-fg-muted">
              Estimated counts are about four characters per token, for providers that do not report usage.</p>}
          </Card>
        </div>
      )}
    </>
  );
}
