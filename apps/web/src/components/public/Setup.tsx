import { Building2, CircleUserRound, LayoutDashboard, MailOpen, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { PublicShell } from "@/components/public/PublicShell";

type Step = [LucideIcon, string, string];

export function Setup({ title, children, signedOut = false, invite = false, create = false }: {
  title: string;
  children: ReactNode;
  signedOut?: boolean;
  invite?: boolean;
  create?: boolean;
}) {
  const active = signedOut ? 0 : 1;
  const steps: Step[] = [
    [CircleUserRound, "Sign in", invite ? "Use the email address that received the invitation." : "Use your team account."],
    invite ? [MailOpen, "Join the team", "Check the invitation before you accept."]
      : create ? [Building2, "Create an organization", "Name your team and its first workspace."]
        : [Building2, "Choose an organization", "Your role can differ from team to team."],
    create ? [LayoutDashboard, "Get started", "Add your first project for review."]
      : [LayoutDashboard, "Open the dashboard", "See the projects you can access."],
  ];

  return (
    <PublicShell>
      <div className="mx-auto grid max-w-5xl items-center gap-5 px-3 py-6 sm:px-6 md:min-h-[calc(100svh-8rem)] md:grid-cols-[300px_1fr] md:gap-8 lg:gap-16">
        <aside aria-label="Account setup">
          <p className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
            Step {active + 1} of {steps.length}
          </p>
          <ol className="grid grid-cols-3 gap-1 md:grid-cols-1 md:gap-2">
            {steps.map(([Icon, label, detail], index) => (
              <li key={label} aria-current={index === active ? "step" : undefined}
                className="flex flex-col items-center gap-2 rounded-lg p-2 text-center aria-[current=step]:soft md:flex-row md:gap-3 md:p-3 md:text-left">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                  <Icon size={20} aria-hidden />
                </span>
                <div>
                  <p className="text-xs font-semibold md:text-sm">{label}</p>
                  <p className="hidden text-xs text-slate-600 md:block dark:text-slate-400">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </aside>
        <section className="panel space-y-4 p-4 sm:p-6">
          <h1 className="text-2xl font-bold">{title}</h1>
          {children}
        </section>
      </div>
    </PublicShell>
  );
}
