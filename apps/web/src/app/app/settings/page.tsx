"use client";

import "./settings.css";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Button, Card, ErrorNotice, Field, Input, Loading, Select, fmtDate, sentence } from "@/components/ui";
import { RecentChanges } from "@/components/RecentChanges";
import { api, session, type Member, type Org, type Page, type Role } from "@/lib/api";
import { pageTotal, useRecentProjects, useWorkspaces } from "@/lib/lists";
import { useCurrentMembership } from "@/lib/hooks";
import { leaveErrorMessage, leaveOrganization } from "@/lib/membership";
import { Activity, ChevronRight, ClipboardList, Gauge, KeyRound, Layers, Sparkles, Users } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { IconTile, type Tone } from "@/components/StatTiles";
import { useAccess } from "@/lib/access";
import { OrgSecurity } from "@/components/OrgSecurity";

/** Once the organization is left or deleted, its page must be gone before the cache is cleared, or every query refetches. */
export default function SettingsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!gone) return;
    session.setOrg(null);
    qc.clear();
    router.replace("/select/");
  }, [gone, qc, router]);
  return gone ? <Loading label="Opening your organizations" /> : <Settings onGone={() => setGone(true)} />;
}

function Settings({ onGone }: { onGone: () => void }) {
  const org = useQuery({ queryKey: ["org"], queryFn: () => api<Org>("/api/v1/organizations/current") });
  if (org.isLoading) return <Loading />;
  if (!org.data) return <ErrorNotice error={org.error} onRetry={() => org.refetch()} />;
  return <SettingsForm org={org.data} onGone={onGone} />;
}

function SettingsForm({ org: current, onGone }: { org: Org; onGone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(current.name);
  const [days, setDays] = useState(current.archive_days ?? 0);
  const [submitted, setSubmitted] = useState(false);
  const [confirm, setConfirm] = useState("");

  const save = useMutation({
    mutationFn: () => api<Org>("/api/v1/organizations/current", { method: "PATCH", body: { name, ...(days !== (current.archive_days ?? 0) ? { archive_days: days } : {}) } }),
    onSuccess: () => ["org", "me"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });
  const remove = useMutation({
    mutationFn: () => api("/api/v1/organizations/current", { method: "DELETE" }),
    onSuccess: onGone,
  });

  const leave = useMutation({
    mutationFn: leaveOrganization,
    onSuccess: onGone,
  });

  const { membership } = useCurrentMembership();
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members"), retry: false });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Role[]>("/api/v1/roles"), retry: false });
  const workspaces = useWorkspaces();
  const projects = useRecentProjects();
  const access = useAccess();
  const canEdit = access.can("org:update");
  const soleOwner = membership?.role_key === "org_owner" && members.data?.filter((m) => m.role_key === "org_owner").length === 1;
  const shortcuts = [
    { href: "/app/members/", icon: Users, tone: "slate" as Tone, title: "People and roles", text: access.can("members:manage") ? "Invite members and manage access" : "See who can access this organization" },
    ["org_owner", "org_admin"].includes(membership?.role_key ?? "") && { href: "/app/settings/ai-provider/", icon: Sparkles, tone: "slate" as Tone, title: "AI provider", text: "Add your own AI key and set the order" },
    ["org_owner", "org_admin"].includes(membership?.role_key ?? "") && { href: "/app/settings/usage/", icon: Activity, tone: "slate" as Tone, title: "Usage", text: "AI calls, tokens and free trial left" },
    { href: "/app/settings/plan/", icon: Gauge, tone: "slate" as Tone, title: "Plan", text: "What this organization's plan includes" },
    { href: "/app/workspaces/", icon: Layers, tone: "slate" as Tone, title: "Workspaces", text: "Group the organization’s projects" },
    access.can("apikeys:manage") && { href: "/app/api-keys/", icon: KeyRound, tone: "slate" as Tone, title: "API keys", text: "Give automation its own access" },
    access.can("audit:read") && { href: "/app/audit/", icon: ClipboardList, tone: "slate" as Tone, title: "Audit log", text: "See who changed what, and when" },
  ].filter((item) => !!item);
  const total = (p?: Page<unknown>) => (p ? pageTotal(p) : "–");

  return (
    <>
      <section className="tool-head" aria-labelledby="os-title"><div><h1 id="os-title">Organization settings</h1></div></section>
      <section className="st-profile" aria-label="About this organization">
        <span className="st-org-mark" aria-hidden>{current.name.slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0">
          <p className="st-name">{current.name}</p>
          <ul className="st-orgs">
            <li>Your role · <b>{membership?.role_name ?? "–"}</b></li>
            <li><b>{members.data?.length ?? "–"}</b> {members.data?.length === 1 ? "member" : "members"}</li>
            <li><b>{total(workspaces.data)}</b> {total(workspaces.data) === 1 ? "workspace" : "workspaces"}</li>
            <li><b>{total(projects.data)}</b> {total(projects.data) === 1 ? "project" : "projects"}</li>
            <li>Created {fmtDate(current.created_at)}</li>
          </ul>
          <details className="st-fold"><summary>Organization ID</summary><code className="text-sm break-all">{current.id}</code></details>
          {workspaces.error && <ErrorNotice error={workspaces.error} onRetry={() => workspaces.refetch()} />}
          {projects.error && <ErrorNotice error={projects.error} onRetry={() => projects.refetch()} />}
        </div>
      </section>
      <div className="st-grid mt-4">
        <div className="st-col">
        <section className="mb-3 grid gap-3 sm:grid-cols-2 min-[1100px]:hidden" aria-label="Organization shortcuts">
          {shortcuts.map(({ href, icon, tone, title, text }) => (
            <Link key={href} href={href} className="panel flex items-center gap-3 p-3 hover:bg-hover">
              <IconTile icon={icon} tone={tone} />
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-slate-500">{text}</span></span>
              <ChevronRight size={18} className="shrink-0 text-slate-500" aria-hidden />
            </Link>
          ))}
        </section>
        <Card title="General">
          <form
            aria-label="General settings"
            className="grid items-start gap-3 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
              if (name.trim().length < 2) return;
              save.mutate();
            }}
          >
            <Field label="Name">
              <Input required minLength={2} disabled={!canEdit} aria-invalid={submitted && name.trim().length < 2} value={name} onChange={(e) => setName(e.target.value)} />
              {submitted && name.trim().length < 2 && <span className="text-sm text-red-700" role="alert">Enter an organization name with at least 2 characters.</span>}
            </Field>
            <Field label="Keep new code archives" hint="Changes apply to future uploads and imports only. Expiry removes the archive and search index. Review reports remain available.">
              <Select value={days} disabled={!canEdit} onChange={e => setDays(Number(e.target.value))}>
                {[7, 30, 90, 0].map(n => <option key={n} value={n}>{n ? n + " days" : "Keep indefinitely"}</option>)}
              </Select>
            </Field>
            <Field label="Short name (slug)">
              <Input value={current.slug} disabled />
            </Field>
            {canEdit && <div className="md:col-span-2"><Button type="submit" disabled={save.isPending || (name.trim() === current.name && days === (current.archive_days ?? 0))} loading={save.isPending}>
              Save
            </Button></div>}
          </form>
          {!access.loading && !canEdit && <p className="mt-3 text-xs text-slate-500">Only owners and admins can change the name.</p>}
          {save.isSuccess && <p role="status" className="st-saved">Saved. {name.trim()} keeps new code archives {days ? `for ${days} days` : "until you delete them"}.</p>}
          <ErrorNotice error={save.error} />
        </Card>
        <Card title="People by role" className="xl:flex-1" actions={<Link className="font-semibold text-link" href="/app/members/">{access.can("members:manage") ? "Manage members" : "View members"}</Link>}>
          {members.isLoading ? <Loading /> : members.error ? <ErrorNotice error={members.error} onRetry={() => members.refetch()} /> : (
            members.data?.length ? <ul className="divide-y divide-divider">
              {[...new Set(members.data.map((m) => m.role_key))].map((key) => {
                const people = members.data!.filter((m) => m.role_key === key);
                return (
                  <li key={key} className="flex items-center gap-3 py-2">
                    <span className="flex shrink-0 -space-x-3">{people.slice(0, 3).map((m) => <Avatar key={m.user_id} name={m.display_name || m.email} id={m.user_id} />)}</span>
                    <span className="flex-1"><span className="block font-semibold">{roles.data?.find((r) => r.key === key)?.name ?? sentence(key)}</span>
                      <span className="block text-xs text-slate-500">{people.slice(0, 5).map((m) => m.display_name).join(", ")}{people.length > 5 && ` and ${people.length - 5} more`}</span></span>
                    <span className="shrink-0 text-xs text-slate-500">{people.length} {people.length === 1 ? "person" : "people"}</span>
                  </li>
                );
              })}
            </ul> : <p className="text-slate-500">No members are listed yet. <Link className="text-link hover:underline" href="/app/members/">Invite a member</Link>.</p>
          )}
          {roles.error && <ErrorNotice error={roles.error} onRetry={() => roles.refetch()} />}
        </Card>
        <OrgSecurity canManage={access.can("security:manage")} />
        <div className="st-danger-zone">
        <Card title="Leave organization">
          <p className="text-sm text-fg-muted">
            You lose access to {current.name} immediately. An owner can invite you again. The last owner cannot leave.
          </p>
          <div className="mt-4">
            <Dialog title="Leave organization?" trigger={open =>
              <Button variant="danger" loading={leave.isPending} onClick={open} disabled={soleOwner}
                aria-describedby={soleOwner ? "leave-sole-owner" : undefined}>Leave organization</Button>
            }>
              {close => <>
                <p>You will lose access to {current.name} immediately.</p>
                <div className="mt-4 flex justify-end gap-2">
                  <Button variant="secondary" onClick={close}>Cancel</Button>
                  <Button onClick={() => { close(); leave.mutate(); }}>Leave</Button>
                </div>
              </>}
            </Dialog>
          </div>
          {soleOwner && <p id="leave-sole-owner" className="mt-3 text-sm text-fg-muted">You are the only owner. <Link className="font-semibold text-link hover:underline" href="/app/members/">Make another member an owner</Link> first, or delete the organization.</p>}
          {leave.error ? (
            <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
              {leaveErrorMessage(leave.error)}
            </p>
          ) : null}
        </Card>
        {access.can("org:delete") && <Card title="Delete organization">
          <p className="text-sm text-fg-muted">
            Everyone loses access immediately, and the data is later erased for good. Only owners can do this.
          </p>
          <div className="mt-3">
            <Dialog title={`Delete ${current.name}?`} trigger={open => <Button variant="danger" onClick={() => { setConfirm(""); open(); }}>Delete organization</Button>}>
              {close => <div className="space-y-4">
                <p>This will make <strong>{current.name}</strong> inaccessible immediately, and its data will later be erased for good. Type <strong>{current.slug}</strong> to confirm.</p>
                <Field label="Organization slug">
                  <Input autoFocus aria-label="Type the organization slug to confirm" placeholder={current.slug} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </Field>
                <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" disabled={confirm !== current.slug} loading={remove.isPending} onClick={() => { close(); remove.mutate(); }}>Delete organization</Button></div>
              </div>}
            </Dialog>
          </div>
          <ErrorNotice error={remove.error} />
        </Card>}
        </div>
        </div>
        <div className="st-col">
          <RecentChanges title="Recent organization changes" resource="organization" none="No organization changes recorded." />
        </div>
      </div>
    </>
  );
}
