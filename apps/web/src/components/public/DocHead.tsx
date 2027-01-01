import type { ReactNode } from "react";
import { HeadScene, type ArtScene } from "@/components/Art";

/** Tinted head for text pages (legal, contact). Sits flush with the top of its article card. */
export function DocHead({ scene, title, children, tight = false }: { scene: ArtScene; title: string; children?: ReactNode; tight?: boolean }) {
  return (
    <header className={`head-surface relative overflow-hidden rounded-t-lg md:pr-80 ${tight ? "-mx-5 -mt-5 mb-2 px-5 py-6 sm:-mx-8 sm:-mt-8 sm:px-8" : "-mx-6 -mt-6 mb-2 px-6 py-6 sm:-mx-10 sm:-mt-10 sm:px-10 sm:py-8"}`}>
      <h1 className="text-3xl font-bold">{title}</h1>
      {children && <div className="mt-2 text-fg-muted">{children}</div>}
      <HeadScene scene={scene} size={260} className="pointer-events-none absolute top-1/2 right-6 hidden -translate-y-1/2 md:block" />
    </header>
  );
}
