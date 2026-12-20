"use client";

import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api, type Member } from "@/lib/api";
import { useCurrentMembership } from "@/lib/hooks";
import { permissionLabel } from "@/lib/permissions";

/** Shown in place of content or a form the signed-in person's role does not cover. Says who can change that. */
export function NoAccess({ title, permission, children }: { title: string; permission: string; children?: React.ReactNode }) {
  const { membership } = useCurrentMembership();
  const members = useQuery({ queryKey: ["members"], queryFn: () => api<Member[]>("/api/v1/members"), retry: false });
  const admins = (Array.isArray(members.data) ? members.data : []).filter((m) => ["org_owner", "org_admin"].includes(m.role_key));
  return (
    <section className="panel flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white"><Lock size={20} aria-hidden /></span>
      <div className="space-y-2">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        <p className="text-slate-600 dark:text-slate-400">
          {membership ? <>Your role, {membership.role_name}, does</> : "Your role does"} not include “{permissionLabel(permission)}”. {children}
        </p>
        {admins.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-500">People who can change your access</p>
            <ul className="mt-1 flex flex-wrap gap-2">
              {admins.slice(0, 6).map((m) => (
                <li key={m.user_id}><a className="action soft" href={`mailto:${m.email}`}>{m.display_name || m.email}</a></li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
