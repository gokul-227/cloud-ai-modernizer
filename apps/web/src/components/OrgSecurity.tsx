"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Card, ErrorNotice, Switch } from "@/components/ui";
import { api } from "@/lib/api";

export type Security = { require_mfa: boolean; available: boolean; session_has_mfa: boolean };

/** Organisation MFA requirement (ASM-F-014). Honest about setup: off and disabled until the service supports it. */
export function OrgSecurity({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const state = useQuery({ queryKey: ["org-security"], queryFn: () => api<Security>("/api/v1/organizations/current/security") });
  const save = useMutation({
    mutationFn: (require_mfa: boolean) => api<Security>("/api/v1/organizations/current/security", { method: "PUT", body: { require_mfa } }),
    onSuccess: (s) => qc.setQueryData(["org-security"], s),
  });
  const s = state.data;
  return (
    <Card title="Sign-in security" actions={s && !s.available && <Badge tone="amber">Needs setup</Badge>}>
      {state.error ? <ErrorNotice error={state.error} onRetry={() => state.refetch()} /> : s && (
        <div className="space-y-2 text-sm">
          <Switch
            label="Require multi-factor sign-in for every member"
            checked={s.require_mfa}
            disabled={!canManage || save.isPending || (!s.require_mfa && (!s.available || !s.session_has_mfa))}
            onChange={(e) => save.mutate(e.target.checked)}
          />
          <p className="text-fg-muted">
            {!s.available
              ? "Multi-factor sign-in is not set up on this service yet, so this cannot be switched on."
              : s.require_mfa
                ? "Members who signed in without a second factor are asked to sign in again. API keys are not affected."
                : s.session_has_mfa
                  ? "Members who signed in without a second factor will be asked to sign in again. API keys are not affected."
                  : "Sign in with your second factor first, so that turning this on cannot lock you out."}
          </p>
          {!canManage && <p className="text-xs text-fg-muted">Owners, admins and security engineers can change this.</p>}
          <ErrorNotice error={save.error} />
        </div>
      )}
    </Card>
  );
}
