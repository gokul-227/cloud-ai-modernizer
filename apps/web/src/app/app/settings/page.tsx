"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Button, Card, ErrorNotice, Field, Input, Loading, PageHeader } from "@/components/ui";
import { api, session, type Org } from "@/lib/api";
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

  return (
    <>
      <PageHeader title="Organization settings" />
      <div className="grid items-start gap-3 md:grid-cols-2">
        <Card title="General" className="md:col-span-2">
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
    </>
  );
}
