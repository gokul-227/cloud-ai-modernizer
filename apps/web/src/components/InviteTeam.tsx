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
    <section className="panel mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-tint text-link"><UserPlus size={18} aria-hidden /></span>
        <div>
        <h2 className="font-semibold">{review ? "Review the findings together" : "Bring your team into the workspace"}</h2>
        <p className="text-xs text-fg-muted">Choose an organization role and share a private invitation link.</p>
        </div>
      </div>
      <Link href="/app/members/#invite" className="action bg-pressed text-fg hover:brightness-95">Invite a teammate</Link>
    </section>
  );
}
