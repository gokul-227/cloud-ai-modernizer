import { useQuery } from "@tanstack/react-query";
import { Card, ErrorNotice, Loading, sentence } from "@/components/ui";
import { api } from "@/lib/api";

type Count = { day?: string; week?: string; count: number };
type Cohort = { week: string; size: number; d1: number | null; d7: number | null; d30: number | null };
export type Growth = {
  signups_daily: Count[]; signups_weekly: Count[];
  activation: { window_days: number; signups: number; activated: number };
  cohorts: Cohort[];
  funnel: { window_days: number; visits: number; signups: number; activated: number; returning: number };
  features: { feature: string; events: number; people: number }[];
  actions: { name: string; events: number; people: number }[];
  integrations: { integration: string; events: number }[];
  sources: { source: string; signups: number }[];
  campaigns: { campaign: string; medium: string | null; signups: number }[];
  referrers: { referrer: string; visits: number }[];
  support: { window_days: number; requests: number; by_channel: Record<string, number> };
  subscriptions: { window_days: number; started: number; converted: number; cancelled: number };
};

const pct = (part: number, whole: number) => whole ? `${Math.round((100 * part) / whole)}%` : "No data yet";
const num = (n: number) => n.toLocaleString("en-US");

function Empty({ children }: { children: string }) {
  return <p className="rounded-lg bg-slate-50 p-3 text-center text-sm text-fg-muted dark:bg-slate-800">{children}</p>;
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return <li className="panel p-3"><span className="block text-2xl font-bold tabular-nums">{value}</span>
    <span className="block text-xs text-fg-muted">{label}</span>{note && <span className="block text-xs text-fg-muted">{note}</span>}</li>;
}

/** One series, so no legend: each bar has its own hover label, and the table below holds the same numbers. */
function Bars({ rows, label }: { rows: Count[]; label: string }) {
  const max = Math.max(1, ...rows.map(r => r.count));
  if (!rows.some(r => r.count)) return <Empty>No sign-ups in this period.</Empty>;
  return <figure>
    <div role="img" aria-label={label} className="flex h-32 items-end gap-[2px] border-b border-divider">
      {rows.map(r => <div key={r.day ?? r.week} title={`${r.day ?? r.week}: ${num(r.count)}`}
        className="flex h-full min-w-0 flex-1 items-end hover:bg-hover">
        <div className="w-full rounded-t bg-brand-600" style={{ height: `${(100 * r.count) / max}%`, minHeight: r.count ? 2 : 0 }} />
      </div>)}
    </div>
    <figcaption className="mt-1 flex justify-between text-xs text-fg-muted"><span>{rows[0]?.day ?? rows[0]?.week}</span><span>{rows.at(-1)?.day ?? rows.at(-1)?.week}</span></figcaption>
  </figure>;
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <table className="w-full text-sm"><thead><tr>{head.map((h, i) => <th key={h} className={"py-1 text-xs font-semibold text-fg-muted " + (i ? "text-right" : "text-left")}>{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-divider">{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={"py-1 " + (j ? "text-right tabular-nums" : "")}>{typeof c === "number" ? num(c) : c}</td>)}</tr>)}</tbody></table>;
}

const retained = (n: number | null, size: number) => n == null ? "Not yet" : size ? `${num(n)} (${pct(n, size)})` : "–";

/** Founder growth view: real counts from this platform's own database, staff accounts excluded. */
export function GrowthView({ actor }: { actor: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", actor, "growth"], queryFn: () => api<Growth>("/api/v1/staff/growth", { org: false }),
    retry: false, gcTime: 0,
  });
  if (error) return <ErrorNotice error={error} onRetry={() => refetch()} />;
  if (!data) return <Loading />;
  const f = data.funnel;
  const last30 = data.signups_daily.reduce((n, d) => n + d.count, 0);
  return <div className="space-y-3">
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile label="Sign-ups, last 30 days" value={num(last30)} />
      <Tile label={`Activation (first completed review), sign-ups of the last ${data.activation.window_days} days`}
        value={pct(data.activation.activated, data.activation.signups)} note={`${num(data.activation.activated)} of ${num(data.activation.signups)}`} />
      <Tile label="Support requests, last 30 days" value={num(data.support.requests)} />
      <Tile label="Paid conversions, last 90 days" value={num(data.subscriptions.converted)} note="Billing is off during launch" />
    </ul>
    <Card title="Funnel, last 30 days">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["Visits", f.visits, null], ["Sign-ups", f.signups, f.visits], ["Activated", f.activated, f.signups], ["Returning", f.returning, f.signups]] as const).map(([label, n, of]) =>
          <li key={label} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800"><span className="block text-xl font-bold tabular-nums">{num(n)}</span>
            <span className="block text-xs text-fg-muted">{label}{of != null ? ` · ${pct(n, of)} of previous step` : ""}</span></li>)}
      </ol>
      <p className="mt-2 text-xs text-fg-muted">Visits are anonymous page views (one per browser tab session, none when Do Not Track or Global Privacy Control is on). Activated and returning count the people who signed up in the window.</p>
    </Card>
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <Card title="Sign-ups per day (UTC)"><Bars rows={data.signups_daily} label="Sign-ups per day for the last 30 days" /></Card>
      <Card title="Sign-ups per week (UTC)"><Bars rows={data.signups_weekly} label="Sign-ups per week for the last 12 weeks" />
        <Table head={["Week starting", "Sign-ups"]} rows={[...data.signups_weekly].reverse().map(w => [w.week ?? "", w.count])} empty="No sign-ups yet." /></Card>
    </div>
    <Card title="Retention by sign-up week">
      <Table head={["Week starting", "Sign-ups", "Back after 1 day", "After 7 days", "After 30 days"]}
        rows={data.cohorts.filter(c => c.size).map(c => [c.week, c.size, retained(c.d1, c.size), retained(c.d7, c.size), retained(c.d30, c.size)])}
        empty="No sign-ups in the last 12 weeks." />
      <p className="mt-2 text-xs text-fg-muted">A person counts as back after N days when they did anything in the product at least N days after signing up. &ldquo;Not yet&rdquo; means the week is too recent to know.</p>
    </Card>
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <Card title="Features used, last 30 days"><Table head={["Feature", "People", "Opens"]} rows={data.features.map(x => [sentence(x.feature.replaceAll("_", " ")), x.people, x.events])} empty="No feature use recorded yet." /></Card>
      <Card title="Key actions, last 30 days"><Table head={["Action", "People", "Times"]} rows={data.actions.map(x => [sentence(x.name.replaceAll("_", " ")), x.people, x.events])} empty="No actions recorded yet." /></Card>
      <Card title="Sign-up sources, last 90 days"><Table head={["Source", "Sign-ups"]} rows={data.sources.map(x => [x.source, x.signups])} empty="No sign-ups recorded yet." />
        {data.campaigns.length > 0 && <div className="mt-3"><Table head={["Campaign", "Medium", "Sign-ups"]} rows={data.campaigns.map(x => [x.campaign, x.medium ?? "–", x.signups])} empty="" /></div>}</Card>
      <Card title="Visits by referrer, last 30 days"><Table head={["Referrer", "Visits"]} rows={data.referrers.map(x => [sentence(x.referrer), x.visits])} empty="No visits recorded yet." /></Card>
      <Card title="Integrations, last 90 days"><Table head={["Integration", "Uses"]} rows={data.integrations.map(x => [x.integration, x.events])} empty="No integration use recorded yet." /></Card>
      <Card title="Support and subscriptions"><Table head={["Item", "Count"]} rows={[
        ...Object.entries(data.support.by_channel).map(([k, v]) => [`Support via ${k}, last 30 days`, v] as [string, number]),
        ["Checkouts started, last 90 days", data.subscriptions.started], ["Paid conversions, last 90 days", data.subscriptions.converted],
        ["Cancellations, last 90 days", data.subscriptions.cancelled]]} empty="" /></Card>
    </div>
    <p className="text-xs text-fg-muted">Every figure is counted from recorded events and accounts in this database; nothing is estimated. Staff accounts are left out.</p>
  </div>;
}
