import { Activity, Building2, FileSearch, Folder, KeyRound, LayoutDashboard, ListChecks, Plug, Settings, Sparkles, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// v4 removed decorative artwork. Empty states show one quiet icon for the subject and plain words.
export type IllustrationScene = "overview" | "projects" | "workspaces" | "reviews" | "audit" | "members" | "integrations" | "keys" | "settings" | "guide" | "ai";
type Tone = "blue" | "purple" | "green" | "orange";

const ICONS: Record<IllustrationScene, LucideIcon> = {
  overview: LayoutDashboard, projects: Folder, workspaces: Building2, reviews: FileSearch, audit: Activity, members: Users,
  integrations: Plug, keys: KeyRound, settings: Settings, guide: ListChecks, ai: Sparkles,
};

/** Empty state: icon for the subject, a title and the next useful action. `tone` is accepted for older callers and ignored. */
export function IllustratedEmpty({ title, children, scene = "overview" }: { title: string; children: ReactNode; tone?: Tone; scene?: IllustrationScene }) {
  const Icon = ICONS[scene];
  return <div className="flex flex-col items-center rounded-lg px-4 py-5 text-center">
    <span className="grid size-12 place-items-center rounded-full bg-pressed text-fg-muted"><Icon size={22} aria-hidden /></span>
    <h3 className="mt-2 text-[17px] font-semibold">{title}</h3><div className="mx-auto mt-1 max-w-md text-sm text-fg-muted">{children}</div>
  </div>;
}
