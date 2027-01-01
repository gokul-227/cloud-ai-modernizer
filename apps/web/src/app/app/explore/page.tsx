"use client";

import Link from "next/link";
import { useState } from "react";
import { SECTIONS } from "@/components/nav";
import { useAccess } from "@/lib/access";

export default function Explore() {
  const { can } = useAccess();
  const [showSteps, setShowSteps] = useState(true);
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Explore everything</h1>
    <section className="panel p-4 space-y-2">
      <button type="button" className="action soft" aria-expanded={showSteps}
        onClick={() => setShowSteps(!showSteps)}>{showSteps ? "Hide first steps" : "Show first steps"}</button>
      {showSteps && <ol className="list-decimal space-y-2 pl-6">
        <li><Link className="text-link underline" href="/app/get-started/">Start a project</Link> and upload an archive or connect a repository.</li>
        <li>Run a review, then open <Link className="text-link underline" href="/app/reviews/">your reviews</Link> to inspect findings and plan changes.</li>
        <li>Use the <Link className="text-link underline" href="/app/integrations/">integrations hub</Link> to connect your team’s tools.</li>
      </ol>}
    </section>
    <div className="grid gap-3 md:grid-cols-2">
      {SECTIONS.map(group => <section key={group.key} className="panel p-4">
        <h2 className="font-semibold">{group.label}</h2>
        {group.items.filter(item => item.href !== "/app/explore/" && (!item.permission || can(item.permission))).map(item =>
          <Link className="flex min-h-11 items-center rounded-md px-2 text-link hover:bg-hover hover:underline"
            key={item.href} href={item.href}>{item.label}</Link>)}
      </section>)}
    </div>
  </div>;
}
