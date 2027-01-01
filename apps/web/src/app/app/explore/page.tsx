"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity, BarChart3, Building2, ChevronRight, CreditCard, FileSearch, Folder, Home, KeyRound, LayoutDashboard, MessageSquare,
  Plug, Rocket, Settings, Sparkles, User, Users, type LucideIcon,
} from "lucide-react";
import { SECTIONS } from "@/components/nav";
import { PageHeader } from "@/components/ui";
import { useAccess } from "@/lib/access";
import { TONE_CHIP, TONE_SOLID, type Tone } from "@/lib/palette";

const SECTION_LOOK: Record<string, [LucideIcon, Tone]> = {
  home: [Home, "orange"], projects: [Folder, "teal"], reviews: [FileSearch, "coral"], people: [Users, "plum"], connections: [Plug, "gold"], settings: [Settings, "ink"],
};

const ITEM_LOOK: Record<string, [LucideIcon, string]> = {
  "/app/dashboard/": [LayoutDashboard, "Scores, risks and recent changes at a glance"],
  "/app/get-started/": [Rocket, "Add code or requirements and run a review"],
  "/app/projects/": [Folder, "Each application or system you review"],
  "/app/workspaces/": [Building2, "Group projects by team, product or client"],
  "/app/reviews/": [FileSearch, "Reports with findings, cloud options and a plan"],
  "/app/members/": [Users, "Invite people and choose what they can do"],
  "/app/integrations/": [Plug, "Connect repositories, tickets and chat"],
  "/app/link-slack/": [MessageSquare, "Ask about projects from Slack"],
  "/app/api-keys/": [KeyRound, "Automate reviews and use MCP clients"],
  "/app/audit/": [Activity, "See who did what and when"],
  "/app/settings/": [Settings, "Name, ownership and security"],
  "/app/settings/ai-provider/": [Sparkles, "The AI service that reads your code"],
  "/app/settings/usage/": [BarChart3, "Reviews and AI use over time"],
  "/app/settings/plan/": [CreditCard, "What your plan includes"],
  "/app/settings/account/": [User, "Your sign-in details and data"],
};

export default function Explore() {
  const { can } = useAccess();
  const [showSteps, setShowSteps] = useState(true);
  return <div className="space-y-4">
    <PageHeader scene="explore" title="Explore everything" description="Every part of AI Software Modernizer in one place. Pick a task to open it." />
    <section className="panel space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">First steps</h2>
        <button type="button" className="action soft" aria-expanded={showSteps}
          onClick={() => setShowSteps(!showSteps)}>{showSteps ? "Hide first steps" : "Show first steps"}</button>
      </div>
      {showSteps && <ol className="grid gap-3 md:grid-cols-3">
        {[
          <><Link className="text-link underline" href="/app/get-started/">Start a project</Link> and upload an archive or connect a repository.</>,
          <>Run a review, then open <Link className="text-link underline" href="/app/reviews/">your reviews</Link> to inspect findings and plan changes.</>,
          <>Use the <Link className="text-link underline" href="/app/integrations/">Connections</Link> page to connect your team’s tools.</>,
        ].map((step, index) => <li key={index} className="flex gap-3 rounded-lg bg-app p-3">
          <span className="brand-gradient grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold">{index + 1}</span>
          <p className="text-sm">{step}</p>
        </li>)}
      </ol>}
    </section>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {SECTIONS.map(group => {
        const [Icon, tone] = SECTION_LOOK[group.key] ?? [Folder, "ink"];
        return <section key={group.key} data-tone={tone} className="panel overflow-hidden">
          <h2 className="area-head flex items-center gap-3 p-4 font-semibold">
            <span className={`grid size-10 place-items-center rounded-lg text-white ${TONE_SOLID[tone]}`}><Icon size={20} aria-hidden /></span>{group.label}
          </h2>
          <div className="p-2">
          {group.items.filter(item => item.href !== "/app/explore/" && (!item.permission || can(item.permission))).map(item => {
            const [ItemIcon, text] = ITEM_LOOK[item.href] ?? [ChevronRight, ""];
            return <Link className="group flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover"
              key={item.href} href={item.href}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-md ${TONE_CHIP[tone]}`}><ItemIcon size={16} aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-link group-hover:underline">{item.label}</span>
                {text && <span className="block text-xs text-fg-muted">{text}</span>}</span>
            </Link>;
          })}
          </div>
        </section>;
      })}
    </div>
  </div>;
}
