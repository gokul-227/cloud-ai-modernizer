"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "@/components/Dialog";
import { useState } from "react";
import Link from "next/link";
import { CopyBlock } from "@/components/McpSetup";
import { RecentChanges } from "@/components/RecentChanges";
import { Badge, Button, Card, Empty, ErrorNotice, Facts, Field, Input, Loading, PageHeader, Select, Table, Td, fmtDate, sentence } from "@/components/ui";
import { api, API_URL, type ApiKey, type Role } from "@/lib/api";
import { KeyRound, Clock3, ShieldCheck } from "lucide-react";
import { CloudIllustration, IllustratedEmpty } from "@/components/CloudIllustration";

export default function ApiKeys() {
  const qc = useQueryClient();
  const keys = useQuery({ queryKey: ["api-keys"], queryFn: () => api<ApiKey[]>("/api/v1/api-keys"), retry: false });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Role[]>("/api/v1/roles") });
  const [form, setForm] = useState({ name: "", role_key: "read_only", expires_in_days: 90 });
  const [submitted, setSubmitted] = useState(false);
  const [created, setCreated] = useState<ApiKey | null>(null);
  const create = useMutation({
    mutationFn: () => api<ApiKey>("/api/v1/api-keys", { body: form }),
    onSuccess: (k) => {
      setCreated(k);
      setForm({ ...form, name: "" });
      qc.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/api/v1/api-keys/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["api-keys"] }),
  });

  const [search, setSearch] = useState("");
  const roleName = (key: string) => roles.data?.find((r) => r.key === key)?.name ?? key;
  const role = roles.data?.find((r) => r.key === form.role_key);
  const state = (k: ApiKey) => k.revoked_at ? "revoked" : k.expires_at && Date.parse(k.expires_at) <= keys.dataUpdatedAt ? "expired" : "active";
  const tally = (wanted: string) => keys.data?.filter((k) => state(k) === wanted).length ?? 0;
  const live = keys.data?.filter((k) => state(k) === "active") ?? [];
  const visible = keys.data?.filter(item =>
    [item.name,item.prefix,item.role_key,roleName(item.role_key)].some(value => value.toLowerCase().includes(search.trim().toLowerCase())));

  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys authenticate automation against the REST API. Each key belongs to this organization and acts with the role you choose."
        actions={
          <a className="text-sm text-link hover:underline" href={`${API_URL}/api/docs`} target="_blank" rel="noreferrer">
            API reference
          </a>
        }
      />
      <section className="mb-3 grid items-center gap-3 rounded-xl bg-gradient-to-r from-indigo-800 to-blue-700 p-4 text-white shadow-card sm:grid-cols-[1fr_auto]" aria-label="API access overview"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-100">Automation access</p><h2 className="mt-1 text-xl font-bold">Scoped keys for your workflows</h2><p className="mt-1 max-w-2xl text-sm text-blue-50">Choose an organization role, set an expiry and store the key in your secret manager. The full key is shown once when created.</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{keys.data ? `${tally("active")} active` : "Keys loading"}</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{keys.data ? `${tally("expired")} expired` : "Status loading"}</span></div></div><CloudIllustration tone="blue" scene="keys"/></section>
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        {[[KeyRound, "Active keys", keys.data ? String(tally("active")) : "Loading", "bg-blue-100 text-blue-700"], [Clock3, "Expiring soon", keys.data ? String(live.filter((k) => k.expires_at && Date.parse(k.expires_at) - keys.dataUpdatedAt < 30 * 864e5).length) : "Loading", "bg-amber-100 text-amber-900"], [ShieldCheck, "Default access", role?.name ?? "Read only", "bg-green-100 text-green-800"]].map((item) => { const [Icon, label, value, color] = item as [typeof KeyRound, string, string, string]; return <div key={label} className="panel flex items-center gap-3 p-3"><span className={`grid size-10 shrink-0 place-items-center rounded-full ${color}`}><Icon size={20} aria-hidden/></span><div><p className="text-xs text-slate-500">{label}</p><p className="font-semibold">{value}</p></div></div>; })}
      </div>
      <div className="page-grid">
        <div>
        <Card title="Create key">
          <form
            className="grid items-end gap-3 md:grid-cols-[1fr_1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
              if (form.name.trim().length < 2 || !Number.isInteger(form.expires_in_days) || form.expires_in_days < 1 || form.expires_in_days > 365) return;
              create.mutate();
            }}
          >
            <Field label="Name">
              <Input required minLength={2} aria-invalid={submitted && form.name.trim().length < 2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="CI pipeline" />
              {submitted && form.name.trim().length < 2 && <span className="text-sm text-red-700" role="alert">Enter a name with at least 2 characters.</span>}
            </Field>
            <Field label="Role">
              <Select value={form.role_key} onChange={(e) => setForm({ ...form, role_key: e.target.value })}>
                {roles.data?.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Expires in (days)">
              <Input type="number" min={1} max={365} aria-invalid={submitted && (!Number.isInteger(form.expires_in_days) || form.expires_in_days < 1 || form.expires_in_days > 365)} value={form.expires_in_days} onChange={(e) => setForm({ ...form, expires_in_days: Number(e.target.value) })} />
              {submitted && (!Number.isInteger(form.expires_in_days) || form.expires_in_days < 1 || form.expires_in_days > 365) && <span className="text-sm text-red-700" role="alert">Choose a whole number from 1 to 365.</span>}
            </Field>
            <Button type="submit" disabled={!roles.data?.length || create.isPending} loading={create.isPending}>
              Create key
            </Button>
            <div className="col-span-full empty:hidden">
              {roles.isLoading && <Loading label="Loading roles" />}
              {roles.data?.length === 0 && <Empty title="No roles available" />}
              <ErrorNotice error={roles.error ?? create.error} onRetry={roles.error ? () => roles.refetch() : undefined} />
            </div>
          </form>
          {created?.key && (
            <div className="mt-4 space-y-1 text-xs">
              <p className="font-medium">Copy this key now. It will not be shown again.</p>
              <code className="block break-all rounded bg-slate-100 p-2 dark:bg-slate-800">{created.key}</code>
              <Button variant="secondary" onClick={() => {setCreated(null); create.reset();}}>Hide key</Button>
            </div>
          )}
        </Card>
        <Card title="Keys" actions={<Input type="search" className="sm:max-w-xs" aria-label="Search keys"
          placeholder="Search keys" value={search} onChange={e => setSearch(e.target.value)} />}>
          {keys.isLoading ? (
            <Loading />
          ) : keys.error ? (
            <ErrorNotice error={keys.error} onRetry={() => keys.refetch()} />
          ) : keys.data?.length ? (
            !visible?.length ? <IllustratedEmpty title="No keys match this search" tone="purple" scene="keys"><p>Try a key name, prefix or role.</p><Button variant="secondary" className="mt-3" onClick={() => setSearch("")}>Clear search</Button></IllustratedEmpty> :
            <Table responsive head={["Name", "Prefix", "Role", "Last used", "Expires", "Status", ""]}>
              {visible?.map((k) => (
                <tr key={k.id}>
                  <Td label="Name" className="font-medium">{k.name}</Td>
                  <Td label="Prefix" className="font-mono text-xs">{k.prefix}…</Td>
                  <Td label="Role">{roleName(k.role_key)}</Td>
                  <Td label="Last used" className="text-slate-500">{k.last_used_at ? fmtDate(k.last_used_at) : "Never"}</Td>
                  <Td label="Expires" className="text-slate-500">{fmtDate(k.expires_at)}</Td>
                  <Td label="Status"><Badge tone={{ revoked: "red", expired: "amber", active: "green" }[state(k)] as "red"}>{sentence(state(k))}</Badge></Td>
                  <Td className="text-right">
                    {!k.revoked_at && (
                      <Dialog title="Revoke API key?" trigger={open => <Button variant="ghost" onClick={open}>Revoke</Button>}>
                        {close => <div className="space-y-4"><p>Revoke the key <strong>{k.name}</strong>? Applications using it will no longer be able to authenticate.</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" loading={revoke.isPending} onClick={() => { close(); revoke.mutate(k.id); }}>Revoke key</Button></div></div>}
                      </Dialog>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          ) : (
            <IllustratedEmpty title="No API keys yet" tone="blue" scene="keys"><p>Create a scoped key above to let automation access this organization.</p></IllustratedEmpty>
          )}
          <ErrorNotice error={revoke.error} />
        </Card>
        </div>
        <div>
          <Card title="At a glance">
            {keys.isLoading ? <Loading /> : keys.error ? <ErrorNotice error={keys.error} onRetry={() => keys.refetch()} /> : (
              <Facts items={[
                ["Active keys", tally("active")],
                ["Expire within 30 days", live.filter((k) => k.expires_at && Date.parse(k.expires_at) - keys.dataUpdatedAt < 30 * 864e5).length],
                ["Never used", live.filter((k) => !k.last_used_at).length],
                ["Expired", tally("expired")],
                ["Revoked", tally("revoked")],
              ]} />
            )}
          </Card>
          {role && (
            <Card title={`What “${role.name}” can do`}>
              <ul className="flex flex-wrap gap-1">{role.permissions?.map((permission) => <li key={permission}><Badge>{permission}</Badge></li>)}</ul>
              <p className="mt-3 text-xs text-slate-500">A key made with the role chosen in the form gets these permissions and no others.</p>
            </Card>
          )}
          <Card title="Use a key">
            <p className="mb-3 text-slate-600 dark:text-slate-400">Send it as a bearer token with every request. Keep it out of your code.</p>
            <CopyBlock label="example" text={`curl ${API_URL}/api/v1/projects \\\n  -H "Authorization: Bearer $API_KEY"`} />
            <p className="mt-3">To use a key in Claude, Cursor or VS Code, see <Link className="text-link hover:underline" href="/app/integrations/">Integrations</Link>.</p>
          </Card>
          <RecentChanges title="Recent key changes" resource="api_key" none="No key changes recorded." />
        </div>
      </div>
    </>
  );
}
