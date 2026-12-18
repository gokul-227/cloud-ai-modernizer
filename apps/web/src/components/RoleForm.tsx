"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Role } from "@/lib/api";
import { Button, Card, Empty, ErrorNotice, Field, Input, Loading } from "./ui";

export function roleRequest(form: FormData) {
  return {
    key: `custom_${form.get("key")}`,
    name: String(form.get("name")).trim(),
    permissions: form.getAll("permission").map(String),
  };
}

export function RoleForm() {
  const client = useQueryClient();
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: () => api<string[]>("/api/v1/permissions"),
  });
  const create = useMutation({
    mutationFn: (body: ReturnType<typeof roleRequest>) => api<Role>("/api/v1/roles", { body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["roles"] }),
  });

  return (
    <Card title="Create a role" className="mt-4">
      <p className="mb-3 text-slate-500">You need permission to manage roles. You can only grant permissions you have.</p>
      {permissions.isLoading ? <Loading /> : permissions.error ? <ErrorNotice error={permissions.error} /> :
        !permissions.data?.length ? <Empty title="No permissions available" /> : (
          <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            create.mutate(roleRequest(new FormData(form)), { onSuccess: () => form.reset() });
          }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Role name"><Input required name="name" minLength={2} maxLength={120} /></Field>
              <Field label="Role key" hint="Use 2 to 50 lowercase letters, numbers or underscores. We add custom_ at the start.">
                <Input required name="key" pattern="[a-z0-9_]{2,50}" />
              </Field>
            </div>
            <fieldset className="grid gap-x-3 sm:grid-cols-2 xl:grid-cols-3">
              <legend className="mb-2 font-semibold">Permissions</legend>
              {permissions.data.map(permission => (
                <label key={permission} className="flex min-h-11 items-center gap-2 sm:min-h-9">
                  <input type="checkbox" className="size-5 shrink-0" name="permission" value={permission} />
                  {permission}
                </label>
              ))}
            </fieldset>
            <ErrorNotice error={create.error} />
            {create.isSuccess && <p role="status">Created {create.data.name}</p>}
            <Button type="submit" loading={create.isPending}>Create role</Button>
          </form>
        )}
    </Card>
  );
}
