"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Button, Card, ErrorNotice, Facts, Field, Input, Loading, PageHeader, SuccessNotice, fmtDate, sentence } from "@/components/ui";
import { RecentChanges } from "@/components/RecentChanges";
import { api, session, type Member, type Org, type Page, type Project, type Role, type Workspace } from "@/lib/api";
import { useCurrentMembership } from "@/lib/hooks";
import { leaveErrorMessage, leaveOrganization } from "@/lib/membership";
import { Building2, ChevronRight, ClipboardList, Folder, KeyRound, Layers, Sparkles, Users } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { IconTile, StatTiles, type Tone } from "@/components/StatTiles";
import { useAccess } from "@/lib/access";
import { CloudIllustration } from "@/components/CloudIllustration";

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
  const [submitted, setSubmitted] = useState(false);
  const [confirm, setConfirm] = useState("");

  const save = useMutation({
    mutationFn: () => api<Org>("/api/v1/organizations/current", { method: "PATCH", body: { name } }),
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
  const workspaces = useQuery({ queryKey: ["workspaces"], queryFn: () => api<Page<Workspace>>("/api/v1/workspaces?limit=200") });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api<Page<Project>>("/api/v1/projects?limit=200") });
  const access = useAccess();
  const canEdit = access.can("org:update");
  const shortcuts = [
    { href: "/app/members/", icon: Users, tone: "purple" as Tone, title: "People and roles", text: access.can("members:manage") ? "Invite members and manage access" : "See who can access this organization" },
    ["org_owner", "org_admin"].includes(membership?.role_key ?? "") && { href: "/app/settings/ai-provider/", icon: Sparkles, tone: "amber" as Tone, title: "AI provider", text: "Add your own AI key and set the order" },
    { href: "/app/workspaces/", icon: Layers, tone: "green" as Tone, title: "Workspaces", text: "Group the organization’s projects" },
    access.can("apikeys:manage") && { href: "/app/api-keys/", icon: KeyRound, tone: "blue" as Tone, title: "API keys", text: "Give automation its own access" },
    access.can("audit:read") && { href: "/app/audit/", icon: ClipboardList, tone: "slate" as Tone, title: "Audit log", text: "See who changed what, and when" },
  ].filter((item) => !!item);
  const count = (n: number | undefined, more?: string | null) => (n == null ? "–" : `${n}${more ? "+" : ""}`);

  return (
    <>
      <PageHeader title="Organization settings" description="Name, ownership and the people in charge of this organization." />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-blue-800 to-indigo-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Organization administration"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-200">Administration</p><h2 className="mt-1 text-xl font-bold">Organization profile and access</h2><p className="mt-1 max-w-2xl text-sm text-blue-100">The organization’s name, its people and where to change how it works.</p><div className="mt-3 flex flex-wrap gap-2"><Link href="/app/members/" className="rounded-full bg-white/15 px-3 py-1 text-xs hover:bg-white/25">{access.can("members:manage") ? "Manage members" : "View members"}</Link>{access.can("audit:read") && <Link href="/app/audit/" className="rounded-full bg-white/15 px-3 py-1 text-xs hover:bg-white/25">View audit history</Link>}</div></div><CloudIllustration tone="blue" scene="settings"/></section>
      <StatTiles items={[
        { icon: Users, tone: "purple", label: "Members", value: count(members.data?.length) },
        { icon: Layers, tone: "green", label: "Workspaces", value: count(workspaces.data?.items.length, workspaces.data?.next_cursor) },
        { icon: Folder, tone: "amber", label: "Projects", value: count(projects.data?.items.length, projects.data?.next_cursor) },
        { icon: Building2, tone: "blue", label: "Your role", value: membership?.role_name ?? "–" },
      ]} />
      <div className="page-grid">
        <div>
        <section className="grid gap-3 sm:grid-cols-2" aria-label="Organization shortcuts">
          {shortcuts.map(({ href, icon, tone, title, text }) => (
            <Link key={href} href={href} className="panel flex items-center gap-3 p-3 transition hover:-translate-y-0.5">
              <IconTile icon={icon} tone={tone} />
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-slate-500">{text}</span></span>
              <ChevronRight size={18} className="shrink-0 text-slate-500" aria-hidden />
            </Link>
          ))}
        </section>
        <Card title="General">
          <form
            className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]"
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
            <Field label="Short name (slug)">
              <Input value={current.slug} disabled />
            </Field>
            {canEdit && <Button type="submit" disabled={save.isPending || name.trim() === current.name} loading={save.isPending}>
              Save
            </Button>}
          </form>
          {!access.loading && !canEdit && <p className="mt-3 text-xs text-slate-500">Only owners and admins can change the name.</p>}
          {save.isSuccess && <div className="mt-3"><SuccessNotice>Organization settings saved.</SuccessNotice></div>}
          <ErrorNotice error={save.error} />
        </Card>
        <Card title="People by role" className="xl:flex-1" actions={<Link className="font-semibold text-link" href="/app/members/">{access.can("members:manage") ? "Manage members" : "View members"}</Link>}>
          {members.isLoading ? <Loading /> : members.error ? <ErrorNotice error={members.error} onRetry={() => members.refetch()} /> : (
            members.data?.length ? <ul className="divide-y divide-slate-100 dark:divide-slate-800">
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
        <div className="grid gap-3 md:grid-cols-2 xl:!flex-none">
        <Card title="Leave organization">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            You lose access to {current.name} immediately. An owner can invite you again. The last owner cannot leave.
          </p>
          <div className="mt-4">
            <Dialog title="Leave organization?" trigger={open =>
              <Button variant="danger" loading={leave.isPending} onClick={open}>Leave organization</Button>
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
          {leave.error ? (
            <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
              {leaveErrorMessage(leave.error)}
            </p>
          ) : null}
        </Card>
        {access.can("org:delete") && <Card title="Delete organization">
          <p className="text-sm text-slate-600 dark:text-slate-400">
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
        <div>
          <Card title="About this organization">
            <Facts items={[
              ["Created", fmtDate(current.created_at)],
              ["Your role", membership?.role_name ?? "–"],
              ["Members", count(members.data?.length)],
              ["Workspaces", count(workspaces.data?.items.length, workspaces.data?.next_cursor)],
              ["Projects", count(projects.data?.items.length, projects.data?.next_cursor)],
            ]} />
            {workspaces.error && <ErrorNotice error={workspaces.error} onRetry={() => workspaces.refetch()} />}
            {projects.error && <ErrorNotice error={projects.error} onRetry={() => projects.refetch()} />}
            <p className="mt-3 text-slate-500">Organization ID</p>
            <code className="text-xs">{current.id}</code>
          </Card>
          <RecentChanges title="Recent organization changes" resource="organization" none="No organization changes recorded." />
        </div>
      </div>
    </>
  );
}
