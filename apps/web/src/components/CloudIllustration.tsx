import { Art } from "@/components/Art";
import type { ReactNode } from "react";

// Empty states show the subject's illustration, plain words and the next useful action.
export type IllustrationScene = "overview" | "projects" | "workspaces" | "reviews" | "audit" | "members" | "integrations" | "keys" | "settings" | "guide" | "ai" | "tickets" | "usage" | "cloud" | "data" | "plan" | "security" | "code";
type Tone = "blue" | "purple" | "green" | "orange";

/** Empty state: illustration for the subject, a title and the next useful action. `tone` is accepted for older callers and ignored. */
export function IllustratedEmpty({ title, children, scene = "overview" }: { title: string; children: ReactNode; tone?: Tone; scene?: IllustrationScene }) {
  return <div className="flex flex-col items-center rounded-lg px-4 py-3 text-center">
    <Art scene={scene} size={176} />
    <h3 className="mt-1 text-[17px] font-semibold">{title}</h3><div className="mx-auto mt-1 max-w-md text-sm text-fg-muted">{children}</div>
  </div>;
}
