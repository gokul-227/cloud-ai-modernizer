"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccess } from "@/lib/access";
import { api, type Role } from "@/lib/api";
import { groupPermissions, permissionLabel } from "@/lib/permissions";
import { Button, Card, Empty, ErrorNotice, Field, Input, Loading, SuccessNotice } from "./ui";

export function roleRequest(form: FormData) {
  return {
    key: `custom_${form.get("key")}`,
    name: String(form.get("name")).trim(),
    permissions: form.getAll("permission").map(String),
  };
}

export function RoleForm() {
  const client = useQueryClient();
  const access = useAccess();
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: () => api<string[]>("/api/v1/permissions"),
  });
  const create = useMutation({
    mutationFn: (body: ReturnType<typeof roleRequest>) => api<Role>("/api/v1/roles", { body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["roles"] }),
  });

  return (
    <Card title="Your own roles">
      <p className="mb-3 text-slate-500">Combine permissions into a role of your own, then give it to members. Permissions you do not hold yourself are not listed.</p>
      <details className="role-new">
      <summary className="action soft w-fit cursor-pointer list-none">Create a role</summary>
      <div className="mt-4">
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
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {groupPermissions(permissions.data.filter(permission => access.can(permission))).map(([group, keys]) => (
                <fieldset key={group} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                  <legend className="float-left mb-1 w-full font-semibold">{group}</legend>
                  {keys.map(permission => (
                    <label key={permission} title={permission} className="clear-left flex min-h-11 items-center gap-2 sm:min-h-8">
                      <input type="checkbox" className="size-5 shrink-0" name="permission" value={permission} />
                      {permissionLabel(permission)}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <ErrorNotice error={create.error} />
            {create.isSuccess && <SuccessNotice>Created {create.data.name}. You can now choose it for members and invitations.</SuccessNotice>}
            <Button type="submit" loading={create.isPending}>Create role</Button>
          </form>
        )}
      </div>
      </details>
    </Card>
  );
}
