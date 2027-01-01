import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useCurrentMembership } from "@/lib/hooks";

/** Shown where an AI part of a review did not run because no provider is set up: one next step, fitted to the person's role. */
export function AiNudge({ reason }: { reason?: string | null }) {
  const { membership } = useCurrentMembership();
  // The AI provider page is limited to these two roles by the API.
  const canManage = !!membership && ["org_owner", "org_admin"].includes(membership.role_key);
  const missing = !reason || /not set up|no (model|ai) provider/i.test(reason);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-brand-50 p-3 text-sm dark:bg-brand-700/20" role="note">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-600 text-white"><Sparkles size={18} aria-hidden /></span>
      <p className="min-w-0 flex-1">
        {missing
          ? "Add an AI provider to get a written summary, cloud options and a migration plan. The code checks above ran without one."
          : <>The AI part did not finish: {reason}</>}
        {!canManage && " Ask an owner or admin of your organization to set one up."}
      </p>
      {canManage && <Link href="/app/settings/ai-provider/" className="action press bg-brand-600 text-white hover:bg-brand-700">{missing ? "Add an AI provider" : "Check AI provider"}</Link>}
    </div>
  );
}
