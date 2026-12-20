"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "@/components/Dialog";
import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { RoleForm } from "@/components/RoleForm";
import { Badge, Button, Card, Empty, ErrorNotice, Field, Input, Loading, PageHeader, Select, SuccessNotice, Table, Td, fmtDate } from "@/components/ui";
import { api, session, type Invitation, type Member, type Page } from "@/lib/api";
import { useInviteAccess } from "@/components/InviteTeam";
import { invitationPath, pendingInvitation } from "@/lib/invitations";
import { UserRound, Mail, ShieldCheck } from "lucide-react";
import { PermissionList } from "@/components/PermissionList";
import { StatTiles } from "@/components/StatTiles";
import { Avatar } from "@/components/Avatar";
import { useAccess } from "@/lib/access";
import { ListFooter } from "@/components/ListFooter";
import { useSteps } from "@/lib/lists";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

function subscribeOrganization(notify: () => void) {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
}

// Background tabs can delay timers. Recheck the deadline when the tab regains focus.
function watchExpiry(deadline: number, notify: () => void) {
  if (!Number.isFinite(deadline)) return;
  let timer: number | undefined;
  function checkTime() {
    window.clearTimeout(timer);
    const remaining = deadline - Date.now();
    if (remaining <= 0) notify();
    else timer = window.setTimeout(checkTime, Math.min(remaining, 2_147_483_647));
  }
  checkTime();
  window.addEventListener("focus", checkTime);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("focus", checkTime);
  };
}

function useInvitationTotal(status: "pending" | "accepted", expectedOrg: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["invitations", "total", status, expectedOrg], enabled, retry: false,
    queryFn: () => api<Page<Invitation>>(`/api/v1/invitations?limit=1&status=${status}`, { expectedOrg }).then(page => page.total ?? null),
  }).data;
}

export default function Members() {
  const qc = useQueryClient();
  const { me, roles, canInvite, grantable } = useInviteAccess();
  const canCreateRoles = useAccess().can("roles:manage");
  const mayChange = (roleKey: string) => canInvite && !!grantable?.some((role) => role.key === roleKey);
  // Another tab can switch organizations without unmounting this form.
  const [organizationId] = useState(session.org);
  const selectedOrg = useSyncExternalStore(subscribeOrganization, session.org, () => null);
  const changedOrg = selectedOrg !== organizationId;
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members", { expectedOrg: organizationId }), enabled: !changedOrg });
  const invites = useInfiniteQuery({
    queryKey: ["invitations", "history", organizationId],
    enabled: !!me.membership && !changedOrg,
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<Page<Invitation>>("/api/v1/invitations" + (pageParam ? "?cursor=" + encodeURIComponent(pageParam) : ""), { expectedOrg: organizationId }),
    getNextPageParam: page => page.next_cursor,
    retry: false,
    staleTime: 0,
  });
  const history = invites.data?.pages.flatMap(page => page.items) ?? [];
  const pending = history.filter(pendingInvitation);
  const accepted = history.filter(item => item.accepted_at);
  // While older pages are not loaded, the number of invitations comes from the API.
  const pendingTotal = useInvitationTotal("pending", organizationId, !changedOrg && invites.hasNextPage);
  const acceptedTotal = useInvitationTotal("accepted", organizationId, !changedOrg && invites.hasNextPage);
  const figure = (loaded: number, total?: number | null) => !invites.hasNextPage ? String(loaded) : total == null ? `${loaded}+` : String(total);
  const [copyStatus, setCopyStatus] = useState("");
  const [invite, setInvite] = useState({ email: "", role_key: "developer" });
  const [inviteSubmitted, setInviteSubmitted] = useState(false);
  const [created, setCreated] = useState<Invitation | null>(null);
  const roleName = (k: string) => roles.data?.find((r) => r.key === k)?.name ?? k;
  const refresh = () => ["members", "invitations", "me"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const changeRole = useMutation({
    mutationFn: ({ user_id, role_key }: { user_id: string; role_key: string }) =>
      api(`/api/v1/members/${user_id}`, { method: "PATCH", body: { role_key }, expectedOrg: organizationId }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/v1/members/${id}`, { method: "DELETE", expectedOrg: organizationId }), onSuccess: refresh });
  const sendInvite = useMutation({
    mutationFn: () => {
      if (!organizationId) throw new Error("Choose an organization before inviting a teammate.");
      return api<Invitation>("/api/v1/invitations", {
        body: { ...invite, email: invite.email.trim() },
        expectedOrg: organizationId,
      });
    },
    onSuccess: (inv) => {
      setCreated(inv);
      setCopyStatus("");
      setInviteSubmitted(false);
      setInvite({ email: "", role_key: invite.role_key });
      refresh();
    },
  });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/api/v1/invitations/${id}`, { method: "DELETE", expectedOrg: organizationId }), onSuccess: (_, id) => {
    if (created?.id === id) setCreated(null);
    refresh();
  } });
  const current = history.find(item => item.id === created?.id) ?? created;
  const inviteLink = created?.accept_token && current && pendingInvitation(current)
    ? window.location.origin + invitationPath(created.accept_token) : null;
  // History may not include a just-created invitation until the next refetch.
  const nextExpiry = pending.reduce(
    (next, item) => Math.min(next, Date.parse(item.expires_at)),
    inviteLink && current ? Date.parse(current.expires_at) : Infinity,
  );
  const [, updateExpiry] = useReducer((tick: number) => tick + 1, 0);
  useEffect(() => watchExpiry(nextExpiry, updateExpiry), [nextExpiry]);
  const pendingCount = invites.data ? figure(pending.length, pendingTotal) + " pending" : invites.error ? "Invitations unavailable" : "Invitations loading";

  const [search, setSearch] = useState("");
  const visible = members.data?.filter(item =>
    [item.display_name,item.email,roleName(item.role_key)].some(value => value.toLowerCase().includes(search.trim().toLowerCase())));
  const rows = useSteps(visible, search);
  const roleRows = useSteps(roles.data);

  if (changedOrg) return (
    <section className="panel space-y-3 p-4">
      <p role="alert">Your organization changed in another tab. Reload before managing invitations.</p>
      <Button onClick={() => location.reload()}>Reload members</Button>
    </section>
  );

  return (
    <>
      <PageHeader title="Members & roles" description={canInvite ? "Who can access this organization, and what they can do. You can only grant roles with permissions you hold yourself." : "Who can access this organization, and what each role can do."} />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-violet-700 to-blue-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="Access overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-violet-100">Organization access</p><h2 className="mt-1 text-xl font-bold">Manage people and permissions</h2><p className="mt-1 max-w-2xl text-sm text-violet-50">Invite teammates with the least access they need. Role changes and membership removals are scoped to this organization.</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{members.data ? `${members.data.length} ${members.data.length === 1 ? "member" : "members"}` : "Members loading"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{pendingCount}</span></div></div><CloudIllustration tone="purple" scene="members"/></section>
      <StatTiles items={[
        { icon: UserRound, tone: "blue", label: "Organization members", value: members.data ? members.data.length : members.error ? "–" : "…" },
        { icon: Mail, tone: "amber", label: "Pending invitations", value: invites.data ? figure(pending.length, pendingTotal) : invites.error ? "–" : "…" },
        { icon: ShieldCheck, tone: "purple", label: "Available roles", value: roles.data ? roles.data.length : roles.error ? "–" : "…" },
      ]} />
      <div className="space-y-3">
        <div id="invite" className="scroll-mt-20">
        {canInvite && <div className="rounded-xl border-t-4 border-violet-500">
        <Card title="Invite a teammate">
          <p className="mb-3 text-sm">Create a private link for one email address. Send it yourself to the teammate who will sign in with that address.</p>
          <form
            className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              if (sendInvite.isPending) return;
              setInviteSubmitted(true);
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim())) return;
              if (grantable?.some(role => role.key === invite.role_key)) sendInvite.mutate();
            }}
          >
            <Field label="Email">
              <Input type="email" disabled={sendInvite.isPending} required aria-invalid={inviteSubmitted && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim())} value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
              {inviteSubmitted && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim()) && <span className="text-sm text-red-700" role="alert">Enter a valid email address.</span>}
            </Field>
            <Field label="Role">
              <Select disabled={sendInvite.isPending} value={invite.role_key} onChange={(e) => setInvite({ ...invite, role_key: e.target.value })}>
                {!grantable?.some(role => role.key === invite.role_key) && <option value={invite.role_key} disabled>Choose a role</option>}
                {grantable?.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={!grantable?.some(role => role.key === invite.role_key) || sendInvite.isPending} loading={sendInvite.isPending}>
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
              <p className="font-medium">Share this link with {created?.email}. It is shown only once and expires {current && fmtDate(current.expires_at)}.</p>
              <code className="block break-all rounded bg-slate-100 p-2 dark:bg-slate-800">{inviteLink}</code>
              <Button onClick={async () => {
                try {
                  if (!current || !pendingInvitation(current) || session.org() !== organizationId) {
                    setCreated(null);
                    return;
                  }
                  await navigator.clipboard.writeText(inviteLink);
                  setCopyStatus("Invitation link copied.");
                } catch { setCopyStatus("Select the link above to copy it manually."); }
              }}>Copy invitation link</Button>
              <Button variant="ghost" onClick={() => setCreated(null)}>Hide link</Button>
              <p role="status">{copyStatus}</p>
            </div>
          )}
        </Card></div>}
        </div>
        <Card title="Members" actions={<Input type="search" className="sm:max-w-xs" aria-label="Search members"
          placeholder="Search members" value={search} onChange={e => setSearch(e.target.value)} />}>
          {members.isLoading ? (
            <Loading />
          ) : members.error ? <ErrorNotice error={members.error} onRetry={() => members.refetch()} /> : !members.data?.length ? <IllustratedEmpty title="No members listed" tone="purple"><p>Invite teammates to collaborate on projects and reviews.</p></IllustratedEmpty> : (
            !visible?.length ? <Empty title="No matches"><Button variant="secondary" onClick={() => setSearch("")}>Clear search</Button></Empty> :
            <Table responsive head={["Member", "Role", "Joined", ""]}>
              {rows.items?.map((m) => (
                <tr key={m.user_id}>
                  <Td label="Member">
                    <span className="flex items-center gap-3">
                      <Avatar name={m.display_name || m.email} id={m.user_id} />
                      <span className="min-w-0"><span className="block font-semibold">{m.display_name || m.email}</span><span className="block text-xs text-slate-500">{m.email}</span></span>
                    </span>
                  </Td>
                  <Td label="Role">
                    {!mayChange(m.role_key) ? <Badge>{roleName(m.role_key)}</Badge> : <Select
                      aria-label={`Role for ${m.email}`}
                      value={m.role_key}
                      onChange={(e) => changeRole.mutate({ user_id: m.user_id, role_key: e.target.value })}
                      className="py-1"
                    >
                      {grantable?.map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.name}
                        </option>
                      ))}
                    </Select>}
                  </Td>
                  <Td label="Joined" className="text-slate-500">{fmtDate(m.joined_at)}</Td>
                  <Td className="text-right">
                    {m.user_id === me.data?.id ? <Badge tone="brand">You</Badge> : mayChange(m.role_key) && (
                      <Dialog title="Remove member?" trigger={open => <Button variant="ghost" onClick={open}>Remove</Button>}>
                        {close => <div className="space-y-4"><p>Remove <strong>{m.display_name || m.email}</strong> from this organization? They will lose access to its workspaces and projects.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => { close(); remove.mutate(m.user_id); }}>Remove member</Button></div></div>}
                      </Dialog>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <ListFooter {...rows.footer} />
          <ErrorNotice error={changeRole.error ?? remove.error} />
          {changeRole.isSuccess && <SuccessNotice>Member role updated.</SuccessNotice>}
          {remove.isSuccess && <SuccessNotice>Member removed from the organization.</SuccessNotice>}
        </Card>
        <Card title="Pending invitations" actions={<Button variant="secondary" disabled={invites.isFetching} onClick={() => invites.refetch()}>Refresh invitations</Button>}>
          {invites.isLoading ? <Loading /> : invites.error ? <ErrorNotice error={invites.error} onRetry={() => invites.refetch()} /> : pending.length ? (
            <ul className="space-y-2 text-sm">
              {pending
                .map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2">
                    <span>
                      {i.email} <Badge>{roleName(i.role_key)}</Badge>
                    </span>
                    {canInvite && <Dialog title="Revoke invitation?" trigger={open => <Button variant="ghost" onClick={open}>Revoke</Button>}>
                      {close => <div className="space-y-4"><p>Revoke the invitation sent to <strong>{i.email}</strong>?</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={revoke.isPending} onClick={() => { close(); revoke.mutate(i.id); }}>Revoke invitation</Button></div></div>}
                    </Dialog>}
                  </li>
                ))}
            </ul>
          ) : (
            <IllustratedEmpty title={invites.hasNextPage ? "No pending invitations in loaded history" : "No pending invitations"} tone="orange" scene="members"><p>When you invite someone, their email and selected role will appear here until they accept.</p></IllustratedEmpty>
          )}
          <ErrorNotice error={revoke.error} />
          {revoke.isSuccess && <SuccessNotice>Invitation revoked.</SuccessNotice>}
          {invites.data && <div className="mt-4 border-t border-slate-300 pt-3">
            <h3 className="font-semibold">Accepted invitations ({figure(accepted.length, acceptedTotal)})</h3>
            <ul className="space-y-2 text-sm">{accepted.map(item => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2">
                <span className="break-all">{item.email}</span>
                <time dateTime={item.accepted_at!}>{fmtDate(item.accepted_at!)}</time>
              </li>
            ))}</ul>
            {invites.hasNextPage && <p role="status" className="my-2 text-xs text-slate-500">Showing the newest {history.length}{invites.data.pages.at(-1)?.total != null && ` of ${invites.data.pages.at(-1)!.total}`} invitations, including expired and revoked ones.</p>}
            {invites.hasNextPage && <Button variant="secondary" loading={invites.isFetchingNextPage} onClick={() => invites.fetchNextPage()}>Load older invitations</Button>}
          </div>}
        </Card>
      </div>
      <div className="mt-3 space-y-3">
        <Card title="Roles">
          {roles.isLoading ? <Loading /> : roles.error ? <ErrorNotice error={roles.error} onRetry={() => roles.refetch()} /> : !roles.data?.length ? <Empty title="No roles" /> : (
            <ul className="grid items-start gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
              {roleRows.items?.map((r) => (
                <li key={r.key} className="border-b border-slate-100 dark:border-slate-800">
                  <details className="py-2">
                    <summary className="font-semibold">
                      <span className="ml-1 mr-2">{r.name}</span>
                      <Badge tone={r.builtin ? "slate" : "brand"}>{r.builtin ? "Built-in" : "Custom"}</Badge>
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        {r.permissions.length} {r.permissions.length === 1 ? "permission" : "permissions"}
                      </span>
                    </summary>
                    <div className="pb-2 pt-3"><PermissionList permissions={r.permissions} label={`Permissions for ${r.name}`} /></div>
                  </details>
                </li>
              ))}
            </ul>
          )}
          <ListFooter {...roleRows.footer} />
        </Card>
        {canCreateRoles && <RoleForm />}
      </div>
    </>
  );
}
