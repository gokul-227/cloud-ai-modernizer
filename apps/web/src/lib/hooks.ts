"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, session, type Me } from "./api";

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/v1/me", { org: false }), enabled: !!session.token() });
}

/** A network or service error loading /me does not invalidate a session. */
export function useRequireSession(error: unknown) {
  const router = useRouter();
  const client = useQueryClient();
  const expired = error instanceof ApiError && error.status === 401;
  useEffect(() => {
    if (expired) {
      session.setToken(null);
      session.setOrg(null);
      client.clear();
    }
    if (!session.token()) router.replace("/login/");
  }, [expired, client, router]);
  return !expired && !!session.token();
}

export function useCurrentMembership() {
  const me = useMe();
  const orgId = session.org();
  const membership = me.data?.memberships.find((m) => m.organization.id === orgId) ?? null;
  return { ...me, membership };
}

export function newIdempotencyKey() {
  return crypto.randomUUID();
}

/** Sign-in flow the API is configured for ("dev" | "workos" | "demo"). */
export function useAuthMode(): string | undefined {
  const { data, isError } = useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api<{ mode: string }>("/api/v1/auth/config", { org: false }),
    staleTime: Infinity,
    retry: 1,
  });
  return isError ? process.env.NEXT_PUBLIC_AUTH_MODE ?? "unavailable" : data?.mode;
}
