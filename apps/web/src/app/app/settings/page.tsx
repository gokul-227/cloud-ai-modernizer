"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Button, Card, ErrorNotice, Facts, Field, Input, Loading, PageHeader, fmtDate, sentence } from "@/components/ui";
import { RecentChanges } from "@/components/RecentChanges";
import { api, session, type Member, type Org, type Page, type Project, type Role, type Workspace } from "@/lib/api";
import { useCurrentMembership } from "@/lib/hooks";
import { leaveErrorMessage, leaveOrganization } from "@/lib/membership";

export default function Settings() {
  const org = useQuery({ queryKey: ["org"], queryFn: () => api<Org>("/api/v1/organizations/current") });
  if (org.isLoading) return <Loading />;
  if (!org.data) return <ErrorNotice error={org.error} />;
  return <SettingsForm org={org.data} />;
}

function SettingsForm({ org: current }: { org: Org }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [name, setName] = useState(current.name);
  const [confirm, setConfirm] = useState("");

  const save = useMutation({
    mutationFn: () => api<Org>("/api/v1/organizations/current", { method: "PATCH", body: { name } }),
    onSuccess: () => ["org", "me"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });
  const remove = useMutation({
    mutationFn: () => api("/api/v1/organizations/current", { method: "DELETE" }),
    onSuccess: () => {
      session.setOrg(null);
      qc.clear();
      router.replace("/select/");
    },
  });

  const leave = useMutation({
    mutationFn: leaveOrganization,
    onSuccess: () => {
      qc.clear();
      router.replace("/select/");
    },
  });

  const { membership } = useCurrentMembership();
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members"), retry: false });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Role[]>("/api/v1/roles"), retry: false });
  const workspaces = useQuery({ queryKey: ["workspaces"], queryFn: () => api<Page<Workspace>>("/api/v1/workspaces?limit=200") });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api<Page<Project>>("/api/v1/projects?limit=200") });
  const count = (n: number | undefined, more?: string | null) => (n == null ? "–" : `${n}${more ? "+" : ""}`);

  return (
    <>
      <PageHeader title="Organization settings" description="Name, ownership and the people in charge of this organization." />
      <div className="page-grid">
        <div>
        {["org_owner", "org_admin"].includes(membership?.role_key ?? "") && (
          <Link className="action soft mb-4" href="/app/settings/ai-provider/">AI provider</Link>
        )}
        <Card title="General">
          <form
            className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <Field label="Name">
              <Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Slug">
              <Input value={current.slug} disabled />
            </Field>
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
          </form>
          <ErrorNotice error={save.error} />
        </Card>
        <Card title="People by role" className="xl:flex-1" actions={<Link className="font-semibold text-link" href="/app/members/">Manage members</Link>}>
          {members.isLoading ? <Loading /> : members.error ? <ErrorNotice error={members.error} /> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {[...new Set(members.data?.map((m) => m.role_key))].map((key) => {
                const people = members.data!.filter((m) => m.role_key === key);
                return (
                  <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                    <span><span className="font-semibold">{roles.data?.find((r) => r.key === key)?.name ?? sentence(key)}</span>{" "}
                      <span className="text-slate-500">{people.slice(0, 5).map((m) => m.display_name).join(", ")}{people.length > 5 && ` and ${people.length - 5} more`}</span></span>
                    <span className="text-slate-500">{people.length} {people.length === 1 ? "person" : "people"}</span>
                  </li>
                );
              })}
            </ul>
          )}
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
        <Card title="Delete organization">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            The organization becomes inaccessible immediately. Its data is purged by the retention process. Only owners can do this.
          </p>
          <p className="mt-3 text-xs">Type the organization slug to confirm deletion.</p>
          <div className="mt-2 flex items-center gap-2">
            <Input aria-label="Type the organization slug to confirm" placeholder={current.slug} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            <Button variant="danger" disabled={confirm !== current.slug} loading={remove.isPending} onClick={() => remove.mutate()}>
              Delete
            </Button>
          </div>
          <ErrorNotice error={remove.error} />
        </Card>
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
            <p className="mt-3 text-slate-500">Organization ID</p>
            <code className="text-xs">{current.id}</code>
          </Card>
          <RecentChanges title="Recent organization changes" resource="organization" none="No organization changes recorded." />
        </div>
      </div>
    </>
  );
}
