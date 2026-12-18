"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { RoleForm } from "@/components/RoleForm";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, PageHeader, Select, Table, Td, fmtDate } from "@/components/ui";
import { api, type Invitation, type Member, type Page, type Role } from "@/lib/api";
import { useMe } from "@/lib/hooks";

export default function Members() {
  const qc = useQueryClient();
  const me = useMe();
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members") });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Role[]>("/api/v1/roles") });
  const invites = useQuery({ queryKey: ["invitations"], queryFn: () => api<Page<Invitation>>("/api/v1/invitations"), retry: false });
  const [invite, setInvite] = useState({ email: "", role_key: "developer" });
  const [created, setCreated] = useState<Invitation | null>(null);
  const roleName = (k: string) => roles.data?.find((r) => r.key === k)?.name ?? k;
  const refresh = () => ["members", "invitations", "me"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const changeRole = useMutation({
    mutationFn: ({ user_id, role_key }: { user_id: string; role_key: string }) =>
      api(`/api/v1/members/${user_id}`, { method: "PATCH", body: { role_key } }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/v1/members/${id}`, { method: "DELETE" }), onSuccess: refresh });
  const sendInvite = useMutation({
    mutationFn: () => api<Invitation>("/api/v1/invitations", { body: invite }),
    onSuccess: (inv) => {
      setCreated(inv);
      setInvite({ email: "", role_key: invite.role_key });
      refresh();
    },
  });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/api/v1/invitations/${id}`, { method: "DELETE" }), onSuccess: refresh });
  const inviteLink = created?.accept_token ? `${window.location.origin}/accept/?token=${created.accept_token}` : null;

  const [search, setSearch] = useState("");
  const visible = members.data?.filter(item =>
    [item.display_name,item.email,roleName(item.role_key)].some(value => value.toLowerCase().includes(search.trim().toLowerCase())));

  return (
    <>
      <PageHeader title="Members & roles" description="Who can access this organization, and what they can do. You can only grant roles with permissions you hold yourself." />
      <div className="space-y-3">
        <Card title="Invite a member">
          <form
            className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              sendInvite.mutate();
            }}
          >
            <Field label="Email">
              <Input type="email" required value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
            </Field>
            <Field label="Role">
              <Select value={invite.role_key} onChange={(e) => setInvite({ ...invite, role_key: e.target.value })}>
                {roles.data?.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={!roles.data?.length} loading={sendInvite.isPending}>
              Create invitation
            </Button>
            <div className="col-span-full empty:hidden">
              {roles.isLoading && <Loading label="Loading roles" />}
              {roles.data?.length === 0 && <p>No roles available</p>}
              <ErrorNotice error={roles.error ?? sendInvite.error} />
            </div>
          </form>
          {inviteLink && (
            <div className="mt-4 space-y-1 text-xs">
              <p className="font-medium">Share this link with {created?.email}. It is shown only once and expires in 7 days.</p>
              <code className="block break-all rounded bg-slate-100 p-2 dark:bg-slate-800">{inviteLink}</code>
              <p className="text-slate-500">Send the link yourself. Email delivery is unavailable.</p>
            </div>
          )}
        </Card>
        <Card title="Members" actions={<Input type="search" className="sm:max-w-xs" aria-label="Search members"
          placeholder="Search members" value={search} onChange={e => setSearch(e.target.value)} />}>
          {members.isLoading ? (
            <Loading />
          ) : members.error ? null : !members.data?.length ? <Empty title="No members">Use the form above to invite someone.</Empty> : (
            !visible?.length ? <Empty title="No matches"><Button variant="secondary" onClick={() => setSearch("")}>Clear search</Button></Empty> :
            <Table responsive head={["Member", "Role", "Joined", ""]}>
              {visible?.map((m) => (
                <tr key={m.user_id}>
                  <Td label="Member">
                    <span className="font-medium">{m.display_name}</span>
                    <p className="text-xs text-slate-500">{m.email}</p>
                  </Td>
                  <Td label="Role">
                    <Select
                      aria-label={`Role for ${m.email}`}
                      value={m.role_key}
                      onChange={(e) => changeRole.mutate({ user_id: m.user_id, role_key: e.target.value })}
                      className="py-1"
                    >
                      {roles.data?.map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  </Td>
                  <Td label="Joined" className="text-slate-500">{fmtDate(m.joined_at)}</Td>
                  <Td className="text-right">
                    {m.user_id !== me.data?.id && (
                      <Button variant="ghost" onClick={() => remove.mutate(m.user_id)}>
                        Remove
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <ErrorNotice error={members.error ?? changeRole.error ?? remove.error} />
        </Card>
        <Card title="Pending invitations">
          {invites.isLoading ? <Loading /> : invites.error ? null : invites.data?.items.filter((i) => !i.accepted_at && !i.revoked_at).length ? (
            <ul className="space-y-2 text-sm">
              {invites.data.items
                .filter((i) => !i.accepted_at && !i.revoked_at)
                .map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2">
                    <span>
                      {i.email} <Badge>{roleName(i.role_key)}</Badge>
                    </span>
                    <Button variant="ghost" onClick={() => revoke.mutate(i.id)}>
                      Revoke
                    </Button>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No pending invitations.</p>
          )}
          <ErrorNotice error={invites.error ?? revoke.error} />
        </Card>
      </div>
      <div className="mt-3 grid items-start gap-3 xl:grid-cols-2">
        <Card title="Roles">
          {roles.isLoading ? <Loading /> : roles.error ? <ErrorNotice error={roles.error} /> : !roles.data?.length ? <Empty title="No roles" /> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {roles.data.map((r) => (
                <li key={r.key}>
                  <details className="py-2">
                    <summary className="font-semibold">
                      <span className="ml-1 mr-2">{r.name}</span>
                      <Badge tone={r.builtin ? "slate" : "brand"}>{r.builtin ? "Built-in" : "Custom"}</Badge>
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        {r.permissions.length} {r.permissions.length === 1 ? "permission" : "permissions"}
                      </span>
                    </summary>
                    <ul className="flex flex-wrap gap-1 pb-1 pt-2" aria-label={`Permissions for ${r.name}`}>
                      {r.permissions.map((permission) => <li key={permission}><Badge>{permission}</Badge></li>)}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <RoleForm />
      </div>
    </>
  );
}
