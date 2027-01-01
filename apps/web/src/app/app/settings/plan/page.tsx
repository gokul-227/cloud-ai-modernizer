"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FileSearch, Folder, KeyRound, MessageSquare, Sparkles, Upload, Users, type LucideIcon } from "lucide-react";
import { Badge, Button, Card, ErrorNotice, Loading, PageHeader } from "@/components/ui";
import "../settings.css";
import { api, session } from "@/lib/api";
import { useCurrentMembership } from "@/lib/hooks";

type Limits = {
  trial_ai_reviews: number; platform_explore_per_day: number; max_upload_mb: number; ai_providers: number;
  projects: number | null; members: number | null; api_keys: number | null;
};
export type Entitlements = { billing_enabled: boolean; plan: { key: string; name: string }; limits: Limits };
export type BillingPlans = {
  currency: string; test_mode: boolean; configured: boolean;
  subscription: { plan_key: string; status: string; current_period_end: string | null } | null;
  plans: { key: string; name: string; price_monthly: string | null; purchasable: boolean; limits: Limits }[];
};

const CRUMBS: [string, string][] = [["Settings", "/app/settings/"]];
const ROWS: [keyof Limits, string, LucideIcon, string?][] = [
  ["projects", "Projects", Folder],
  ["members", "Members, including pending invitations", Users],
  ["api_keys", "Active API keys", KeyRound],
  ["ai_providers", "Own AI providers", Sparkles],
  ["trial_ai_reviews", "Free trial AI reviews on platform AI", FileSearch],
  ["platform_explore_per_day", "Repository answers on platform AI per day", MessageSquare],
  ["max_upload_mb", "Largest archive upload", Upload, "MB"],
];
const show = (v: number | null, unit?: string) => (v === null ? "Unlimited" : `${v.toLocaleString()}${unit ? ` ${unit}` : ""}`);

function go(url: string) { window.location.assign(url); }

export default function PlanPage() {
  const [expectedOrg] = useState(session.org);
  const { membership } = useCurrentMembership();
  const admin = ["org_owner", "org_admin"].includes(membership?.role_key ?? "");
  const ent = useQuery({ queryKey: ["entitlements"], queryFn: () => api<Entitlements>("/api/v1/entitlements", { expectedOrg }), retry: false });
  // Prices and payment exist only while billing is switched on; otherwise this request is never made.
  const billing = useQuery({
    queryKey: ["billing-plans"],
    queryFn: () => api<BillingPlans>("/api/v1/billing/plans", { expectedOrg }),
    retry: false,
    enabled: !!ent.data?.billing_enabled && admin,
  });
  const checkout = useMutation({
    mutationFn: (plan: string) => api<{ url: string }>("/api/v1/billing/checkout", { method: "POST", body: { plan }, expectedOrg }),
    onSuccess: (r) => go(r.url),
  });
  const portal = useMutation({
    mutationFn: () => api<{ url: string }>("/api/v1/billing/portal", { method: "POST", expectedOrg }),
    onSuccess: (r) => go(r.url),
  });
  const description = "What this organization's plan includes. Limits are checked by the server.";
  if (!ent.data) return (
    <>
      <PageHeader scene="pricing" crumbs={CRUMBS} title="Plan" description={description} />
      {ent.isLoading ? <Loading /> : <ErrorNotice error={ent.error} onRetry={() => ent.refetch()} />}
    </>
  );
  const { plan, limits, billing_enabled } = ent.data;
  return (
    <>
      <PageHeader scene="pricing" crumbs={CRUMBS} title="Plan" description={description} />
      <Card title={`${plan.name} plan`} actions={!billing_enabled && <Badge tone="green">Free during launch</Badge>}>
        {!billing_enabled && (
          <p className="mb-3 text-sm text-fg-muted">Everything below is free during launch. Paid plans are not available yet.</p>
        )}
        <ul className="st-limits" aria-label="Included">
          {ROWS.map(([key, label, Icon, unit], i) => (
            <li key={key} data-tone={["orange", "teal", "plum", "gold"][i % 4]}>
              <span aria-hidden><Icon /></span>
              <b>{show(limits[key], unit)}</b>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </Card>
      {billing_enabled && admin && (
        <Card title="Change plan" className="mt-4" actions={<Badge tone="amber">Test mode: no real payments</Badge>}>
          {billing.isLoading && <Loading />}
          {billing.error && <ErrorNotice error={billing.error} onRetry={() => billing.refetch()} />}
          {billing.data && !billing.data.configured && <p className="text-sm text-fg-muted">Billing needs setup: Stripe test keys are not configured.</p>}
          {billing.data?.configured && (
            <div className="space-y-3">
              {billing.data.plans.filter((p) => p.purchasable).map((p) => (
                <div key={p.key} className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{p.name} · {p.price_monthly} {billing.data.currency} per month</span>
                  <Button size="sm" disabled={p.key === plan.key} loading={checkout.isPending && checkout.variables === p.key} onClick={() => checkout.mutate(p.key)}>
                    {p.key === plan.key ? "Current plan" : `Choose ${p.name}`}
                  </Button>
                </div>
              ))}
              {billing.data.subscription && (
                <Button variant="secondary" size="sm" loading={portal.isPending} onClick={() => portal.mutate()}>Manage subscription</Button>
              )}
              {(checkout.error || portal.error) && <ErrorNotice error={checkout.error ?? portal.error} />}
            </div>
          )}
        </Card>
      )}
    </>
  );
}
