"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, type Role } from "@/lib/api";
import { useCurrentMembership } from "@/lib/hooks";

export function useInviteAccess() {
  const me = useCurrentMembership();
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Role[]>("/api/v1/roles"), enabled: !!me.membership });
  const permissions = roles.data?.find(role => role.key === me.membership?.role_key)?.permissions ?? [];
  const canInvite = permissions.includes("members:manage");
  const grantable = roles.data?.filter(role => role.permissions.length && role.permissions.every(p => permissions.includes(p)));
  return { me, roles, canInvite, grantable };
}

export function InviteTeam({ review = false }: { review?: boolean }) {
  const { canInvite } = useInviteAccess();
  if (!canInvite) return null;
  return (
    <section className="panel mb-3 flex flex-wrap items-center justify-between gap-3 border-l-4 border-violet-500 p-4">
      <div>
        <h2 className="font-bold">{review ? "Review the findings together" : "Bring your team into the workspace"}</h2>
        <p className="text-sm">Choose an organization role and share a private invitation link.</p>
      </div>
      <Link href="/app/members/#invite" className="action bg-brand-700 text-white"><UserPlus size={18} /> Invite a teammate</Link>
    </section>
  );
}
