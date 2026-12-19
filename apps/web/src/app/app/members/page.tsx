"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "@/components/Dialog";
import { useState } from "react";
import { RoleForm } from "@/components/RoleForm";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, PageHeader, Select, SuccessNotice, Table, Td, fmtDate } from "@/components/ui";
import { api, type Invitation, type Member, type Page, type Role } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { UserRound, Mail, ShieldCheck } from "lucide-react";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

export default function Members() {
  const qc = useQueryClient();
  const me = useMe();
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members") });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Role[]>("/api/v1/roles") });
  const invites = useQuery({ queryKey: ["invitations"], queryFn: () => api<Page<Invitation>>("/api/v1/invitations"), retry: false });
  const [invite, setInvite] = useState({ email: "", role_key: "developer" });
  const [inviteSubmitted, setInviteSubmitted] = useState(false);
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
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-violet-700 to-blue-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Access overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-violet-100">Organization access</p><h2 className="mt-1 text-xl font-bold">Manage people and permissions</h2><p className="mt-1 max-w-2xl text-sm text-violet-50">Invite teammates with the least access they need. Role changes and membership removals are scoped to this organization.</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{members.data ? `${members.data.length} ${members.data.length === 1 ? "member" : "members"}` : "Members loading"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{invites.data ? `${invites.data.items.filter((item) => !item.accepted_at && !item.revoked_at).length} pending` : "Invitations loading"}</span></div></div><CloudIllustration tone="purple" scene="members"/></section>
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        {[[UserRound, "Organization members", members.data ? String(members.data.length) : "Loading", "bg-blue-100 text-blue-700"], [Mail, "Pending invitations", invites.data ? String(invites.data.items.filter((item) => !item.accepted_at && !item.revoked_at).length) : "Loading", "bg-orange-100 text-orange-900"], [ShieldCheck, "Available roles", roles.data ? String(roles.data.length) : "Loading", "bg-purple-100 text-purple-800"]].map((item) => { const [Icon, label, value, color] = item as [typeof UserRound, string, string, string]; return <div key={label} className="panel flex items-center gap-3 p-3"><span className={`grid size-10 shrink-0 place-items-center rounded-full ${color}`}><Icon size={20} aria-hidden/></span><div><p className="text-xs text-slate-500">{label}</p><p className="font-semibold">{value}</p></div></div>; })}
      </div>
      <div className="space-y-3">
        <Card title="Invite a member">
          <form
            className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              setInviteSubmitted(true);
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim())) return;
              sendInvite.mutate();
            }}
          >
            <Field label="Email">
              <Input type="email" required aria-invalid={inviteSubmitted && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim())} value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
              {inviteSubmitted && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim()) && <span className="text-sm text-red-700" role="alert">Enter a valid email address.</span>}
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
            <Button type="submit" disabled={!roles.data?.length || sendInvite.isPending} loading={sendInvite.isPending}>
              Create invitation
            </Button>
            <div className="col-span-full empty:hidden">
              {roles.isLoading && <Loading label="Loading roles" />}
              {roles.data?.length === 0 && <p>No roles available</p>}
              <ErrorNotice error={roles.error ?? sendInvite.error} onRetry={roles.error ? () => roles.refetch() : undefined} />
            </div>
          </form>
          {inviteLink && (
            <div className="mt-4 space-y-1 text-xs">
              <SuccessNotice>Invitation created for {created?.email}.</SuccessNotice>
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
          ) : members.error ? <ErrorNotice error={members.error} onRetry={() => members.refetch()} /> : !members.data?.length ? <IllustratedEmpty title="No members listed" tone="purple"><p>Invite teammates to collaborate on projects and reviews.</p></IllustratedEmpty> : (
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
                      <Dialog title="Remove member?" trigger={open => <Button variant="ghost" onClick={open}>Remove</Button>}>
                        {close => <div className="space-y-4"><p>Remove <strong>{m.display_name || m.email}</strong> from this organization? They will lose access to its workspaces and projects.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => { close(); remove.mutate(m.user_id); }}>Remove member</Button></div></div>}
                      </Dialog>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <ErrorNotice error={members.error ?? changeRole.error ?? remove.error} />
          {changeRole.isSuccess && <SuccessNotice>Member role updated.</SuccessNotice>}
          {remove.isSuccess && <SuccessNotice>Member removed from the organization.</SuccessNotice>}
        </Card>
        <Card title="Pending invitations">
          {invites.isLoading ? <Loading /> : invites.error ? <ErrorNotice error={invites.error} onRetry={() => invites.refetch()} /> : invites.data?.items.filter((i) => !i.accepted_at && !i.revoked_at).length ? (
            <ul className="space-y-2 text-sm">
              {invites.data.items
                .filter((i) => !i.accepted_at && !i.revoked_at)
                .map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2">
                    <span>
                      {i.email} <Badge>{roleName(i.role_key)}</Badge>
                    </span>
                    <Dialog title="Revoke invitation?" trigger={open => <Button variant="ghost" onClick={open}>Revoke</Button>}>
                      {close => <div className="space-y-4"><p>Revoke the invitation sent to <strong>{i.email}</strong>?</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={revoke.isPending} onClick={() => { close(); revoke.mutate(i.id); }}>Revoke invitation</Button></div></div>}
                    </Dialog>
                  </li>
                ))}
            </ul>
          ) : (
            <IllustratedEmpty title="No pending invitations" tone="orange" scene="members"><p>When you invite someone, their email and selected role will appear here until they accept.</p></IllustratedEmpty>
          )}
          <ErrorNotice error={invites.error ?? revoke.error} />
          {revoke.isSuccess && <SuccessNotice>Invitation revoked.</SuccessNotice>}
        </Card>
      </div>
      <div className="mt-3 space-y-3">
        <Card title="Roles">
          {roles.isLoading ? <Loading /> : roles.error ? <ErrorNotice error={roles.error} onRetry={() => roles.refetch()} /> : !roles.data?.length ? <Empty title="No roles" /> : (
            <ul className="grid items-start gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
              {roles.data.map((r) => (
                <li key={r.key} className="border-b border-slate-100 dark:border-slate-800">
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
