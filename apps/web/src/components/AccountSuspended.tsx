import { LogOut, PauseCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { ApiError } from "@/lib/api";

export const SUPPORT_EMAIL = "contact@ai-software-modernizer.com";

/** The API refuses every request from a person whose own account staff have suspended (not just one organization). */
export function isUserSuspended(error: unknown) {
  return error instanceof ApiError && error.code === "suspended" && /^user/i.test(`${error.title} ${error.detail ?? ""}`.trim());
}

/** Shown instead of the app, and instead of the account page, while the person's own account is suspended. */
export function AccountSuspended({ onSignOut }: { onSignOut?: () => void }) {
  return (
    <section role="alert" aria-labelledby="account-suspended" className="panel flex max-w-2xl gap-4 p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fef4d6] text-[#7a5300] dark:bg-[#3d3216] dark:text-[#f5cf6b]"><PauseCircle size={20} aria-hidden /></span>
      <div className="space-y-2">
        <h1 id="account-suspended" className="text-xl font-bold">Your account is suspended</h1>
        <p>While it is suspended you cannot open projects or reviews, and you cannot download your data or delete your account yourself.</p>
        <p>To get a copy of your data, ask for your account to be deleted, or ask why it was suspended, email <a className="inline font-semibold text-link underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Your rights over your data still apply.</p>
        {onSignOut && <div className="pt-1"><Button variant="secondary" onClick={onSignOut}><LogOut size={16} aria-hidden />Sign out</Button></div>}
      </div>
    </section>
  );
}
