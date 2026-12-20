import { Building2, CircleUserRound, LayoutDashboard, MailOpen, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CloudIllustration } from "@/components/CloudIllustration";
import { PublicShell } from "@/components/public/PublicShell";

export type Step = [LucideIcon, string, string];
const TILES = ["from-blue-500 to-cyan-500", "from-violet-500 to-indigo-500", "from-emerald-500 to-teal-500"];

export function Setup({ title, children, signedOut = false, invite = false, create = false, steps: given, active: current }: {
  title: string;
  children: ReactNode;
  signedOut?: boolean;
  invite?: boolean;
  create?: boolean;
  /** Replaces the sign-in steps, for flows that start after them. */
  steps?: Step[];
  active?: number;
}) {
  const active = current ?? (signedOut ? 0 : 1);
  const steps: Step[] = given ?? [
    [CircleUserRound, "Sign in", invite ? "Use the email address that received the invitation." : "Use your team account."],
    invite ? [MailOpen, "Join the team", "Check the invitation before you accept."]
      : create ? [Building2, "Create an organization", "Name your team and its first workspace."]
        : [Building2, "Choose an organization", "Your role can differ from team to team."],
    create ? [LayoutDashboard, "Get started", "Add your first project for review."]
      : [LayoutDashboard, "Open the dashboard", "See the projects you can access."],
  ];

  return (
    <PublicShell account={!signedOut}>
      <div className="mx-auto grid max-w-5xl items-start gap-5 px-3 py-6 sm:px-6 md:grid-cols-[320px_1fr] md:gap-6 md:py-10">
        <aside aria-label="Account setup" className="panel overflow-hidden">
          <div className="hidden bg-gradient-to-br from-blue-700 via-indigo-700 to-violet-700 p-4 text-white md:block">
            <CloudIllustration tone="purple" scene={invite ? "members" : "guide"} />
            <p className="mt-2 font-semibold">{invite ? "Work on reviews together" : "From legacy code to a clear plan"}</p>
            <p className="mt-1 text-xs text-blue-50">Reviews, findings, architecture and cloud options in one place.</p>
          </div>
          <div className="p-3 md:p-4">
          <p className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
            Step {active + 1} of {steps.length}
          </p>
          <ol className="grid grid-cols-3 gap-1 md:grid-cols-1 md:gap-2">
            {steps.map(([Icon, label, detail], index) => (
              <li key={label} aria-current={index === active ? "step" : undefined}
                className="flex flex-col items-center gap-2 rounded-lg p-2 text-center aria-[current=step]:soft md:flex-row md:gap-3 md:p-3 md:text-left">
                <span className={`grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white ${TILES[index % 3]}`}>
                  <Icon size={20} aria-hidden />
                </span>
                <div>
                  <p className="text-xs font-semibold md:text-sm">{label}</p>
                  <p className="hidden text-xs text-slate-600 md:block dark:text-slate-400">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
          </div>
        </aside>
        <section className="panel space-y-4 border-t-4 border-brand-600 p-4 sm:p-6">
          <h1 className="text-2xl font-bold">{title}</h1>
          {children}
        </section>
      </div>
    </PublicShell>
  );
}
