"use client";

import { Card } from "@/components/ui";
import { MermaidDiagram } from "./MermaidDiagram";

type Hop = { from: string; to: string; path: string; line: number };
export type ModuleGraphData = { modules: number; edges: number; cycles: { modules: string[]; loops: Hop[][] }[]; mermaid: string | null; truncated: boolean };

/** Imports between the repository's own modules, with circular dependencies and the lines that close them (ASM-F-062). */
export function ModuleGraph({ data }: { data?: ModuleGraphData }) {
  if (!data || !data.modules) return null;
  const n = data.cycles.length;
  return (
    <Card title="Module dependencies">
      <p className="text-sm text-fg-muted">
        {data.modules} modules, {data.edges} import links between them, {n ? `${n} circular dependency group${n === 1 ? "" : "s"}` : "no circular dependencies"}.
        {data.truncated && " The diagram shows the first links only."}
      </p>
      {n > 0 && (
        <ul className="mt-2 space-y-2 text-sm">
          {data.cycles.slice(0, 10).map((g, i) => g.loops.slice(0, 1).map((loop, j) => (
            <li key={`${i}-${j}`}>
              <span className="font-semibold">Cycle: </span>
              <span className="font-mono text-xs">{[...loop.map((h) => h.from), loop[0]?.from].join(" → ")}</span>
              <ul className="mt-0.5 pl-4 font-mono text-xs text-fg-muted">
                {loop.map((h) => <li key={`${h.path}:${h.line}`}>{h.path}:{h.line} imports {h.to}</li>)}
              </ul>
            </li>
          )))}
        </ul>
      )}
      {data.mermaid && <div className="mt-3"><MermaidDiagram chart={data.mermaid} label="Module dependency diagram" /></div>}
    </Card>
  );
}
