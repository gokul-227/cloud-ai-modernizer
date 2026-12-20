"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError, session } from "./api";

export type EffectiveAccess = { organization: string[]; scopes: Record<string, string[]> };

/** True when the organization role, or a role on one of the given workspaces or projects, holds the permission. */
export function allows(access: EffectiveAccess, permission: string, scopes: (string | null | undefined)[] = []) {
  return access.organization.includes(permission) || scopes.some((id) => !!id && !!access.scopes?.[id]?.includes(permission));
}

/**
 * What the signed-in person may do here, so a page can hide actions the API would refuse.
 * While loading the answer is "no", so controls do not flash and vanish. If the lookup fails the answer
 * is "yes": the API still checks every request, and a failed lookup must not lock people out.
 */
export function useAccess() {
  const enabled = !!session.org();
  const query = useQuery({
    queryKey: ["access"],
    queryFn: () => api<EffectiveAccess>("/api/v1/access/effective"),
    enabled,
    staleTime: 60_000,
    retry: (count, error) => count < 1 && !(error instanceof ApiError && error.status === 403),
  });
  const loading = enabled && query.isPending;
  const access = Array.isArray(query.data?.organization) ? query.data : null;
  return {
    loading,
    /** Platform staff have paused this organization, so every request in it is refused. */
    suspended: query.error instanceof ApiError && query.error.code === "suspended",
    /** A role can only be given by someone who holds every permission in it. */
    canGrant: (role: { permissions?: string[] }) => (access ? (role.permissions ?? []).every((key) => access.organization.includes(key)) : !loading),
    can: (permission: string, ...scopes: (string | null | undefined)[]) => (loading ? false : access ? allows(access, permission, scopes) : true),
    /** Held on the organization or on any workspace or project. */
    canAnywhere: (permission: string) => (loading ? false : access ? allows(access, permission, Object.keys(access.scopes ?? {})) : true),
  };
}
