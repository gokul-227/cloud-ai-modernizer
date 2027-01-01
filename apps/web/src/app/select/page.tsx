"use client";

import { session } from "@/lib/api";
import { chooseOrganization } from "@/lib/organization";

import { useQueryClient } from "@tanstack/react-query";
import { Setup } from "@/components/public/Setup";
import { useRouter } from "next/navigation";
import { Building2, ChevronRight, Plus } from "lucide-react";
import { useEffect } from "react";
import { Button, ErrorNotice, Loading } from "@/components/ui";
import { useMe, useRequireSession } from "@/lib/hooks";

export default function SelectOrganization() {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: me, isLoading, isFetching, error, refetch } = useMe();
  const signedIn = useRequireSession(error);

  useEffect(() => {
    if (signedIn && !error && me && !isFetching && !me.is_staff && me.memberships.length === 0) router.replace("/onboarding/");
    if (signedIn && !error && !isFetching && me?.memberships.length === 1) {
      const id = me.memberships[0].organization.id;
      if (session.org() !== id) {
        chooseOrganization(qc, id);
        router.replace("/app/dashboard/");
      }
    }
  }, [signedIn, error, me, isFetching, router, qc]);

  const choose = (id: string) => {
    chooseOrganization(qc, id);
    router.replace("/app/dashboard/");
  };

  return (
    <Setup title="Choose an organization">
      <ErrorNotice error={error} onRetry={() => refetch()} />
      {!signedIn || isLoading || !me ? (
        !error && <Loading label="Loading organizations" />
      ) : (
        <>
          <p>Signed in as <strong>{me.email}</strong></p>
          {me.is_staff && <Button onClick={() => router.push("/staff/")}>Staff</Button>}
          {me.memberships.length === 0 ? (
            <p role="status">You have no organizations. Create one or use an invitation from your team.</p>
          ) : (
            <ul aria-label="Your organizations" className="divide-y divide-divider">
              {me.memberships.map(({ organization, role_name }) => (
                <li key={organization.id}>
                  <button onClick={() => choose(organization.id)}
                    className="flex w-full items-center gap-3 rounded-md px-2 py-3 text-left hover:bg-hover">
                    <span className="soft grid size-10 shrink-0 place-items-center rounded-full">
                      <Building2 size={20} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{organization.name}</span>
                      <span className="block text-xs text-fg-muted [overflow-wrap:break-word]">{role_name}</span>
                    </span>
                    <ChevronRight className="shrink-0" size={20} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button variant="secondary" className="w-full" onClick={() => router.push("/onboarding/")}>
            <Plus size={18} aria-hidden />
            {me.memberships.length ? "Create another organization" : "Create organization"}
          </Button>
        </>
      )}
    </Setup>
  );
}
