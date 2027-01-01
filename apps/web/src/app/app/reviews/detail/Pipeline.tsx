import { Boxes, Cloud, FolderOpen, ScanLine, Sparkles } from "lucide-react";
import "./pipeline.css";

const phases = [
  ["loading sources", "Sources", FolderOpen],
  ["static analysis", "Analysis", ScanLine],
  ["dependency vulnerabilities", "Dependencies", Boxes],
  ["cloud inventory (read-only)", "Cloud", Cloud],
  ["AI architecture, product and cost review", "AI review", Sparkles],
] as const;

export function Pipeline({ stage }: { stage: string | null }) {
  // Optional checks may never run. Only highlight the phase reported by the API.
  return (
    <ol aria-label="Review stages" className="review-stages">
      {phases.map(([key, title, Icon]) => (
        <li key={key} aria-current={stage === key ? "step" : undefined}>
          <Icon aria-hidden size={30} />
          {title}
        </li>
      ))}
    </ol>
  );
}
