const phases = [
  ["loading sources", "Sources"],
  ["static analysis", "Analysis"],
  ["dependency vulnerabilities", "Dependencies"],
  ["cloud inventory (read-only)", "Cloud"],
  ["AI architecture, product and cost review", "AI review"],
];

export function Pipeline({ stage }: { stage: string | null }) {
  // Highlight only the reported phase. Optional checks may never run.
  return (
    <ol aria-label="Review stages" className="mb-4 flex flex-wrap gap-2">
      {phases.map(([key, title]) => (
        <li key={key} aria-current={stage === key ? "step" : undefined}
          className="flex items-center gap-2 rounded-xl bg-pressed px-3 py-2 text-sm aria-current:!bg-[#0c4a40] aria-current:!text-white">
          {stage === key && <span className="size-3 rounded-full bg-[#ffc46b] motion-safe:animate-pulse" />}
          {title}
        </li>
      ))}
    </ol>
  );
}
