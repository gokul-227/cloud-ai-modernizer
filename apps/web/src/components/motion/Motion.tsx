"use client";

import { Pause, Play } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useCountUp, useMotionGate, useParallax } from "@/lib/motion";

/**
 * A moving area (hero, demo). Motion runs only on screen, in a visible tab, without reduced motion and until paused.
 * Children receive `running` to drive their own stage changes. The pause button shows whenever motion is possible.
 */
export function MotionArea({ children, className, label = "animation", as: Tag = "div", ...rest }: {
  children: (running: boolean) => ReactNode; className?: string; label?: string; as?: "div" | "section"; "aria-labelledby"?: string; "aria-label"?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { running, paused, setPaused, reduced } = useMotionGate(ref);
  return (
    <Tag ref={ref} data-motion={running ? "on" : "paused"} className={className} {...rest}>
      {children(running)}
      {!reduced && <MotionToggle paused={paused} onChange={setPaused} label={label} />}
    </Tag>
  );
}

export function MotionToggle({ paused, onChange, label }: { paused: boolean; onChange: (paused: boolean) => void; label: string }) {
  const Icon = paused ? Play : Pause;
  return (
    <button type="button" onClick={() => onChange(!paused)} aria-pressed={paused}
      className="press absolute right-2 bottom-2 z-10 inline-flex size-11 items-center justify-center rounded-full bg-surface/85 text-fg shadow-card backdrop-blur hover:bg-surface sm:size-9"
      aria-label={paused ? `Play ${label}` : `Pause ${label}`} title={paused ? `Play ${label}` : `Pause ${label}`}>
      <Icon size={16} aria-hidden />
    </button>
  );
}

/** Pointer parallax wrapper; children with class "parallax" and a --depth move with the pointer. */
export function Parallax({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useParallax<HTMLDivElement>();
  return <div ref={ref} className={className}>{children}</div>;
}

/** A true number that counts up once when it scrolls into view. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const [ref, shown] = useCountUp(value);
  return <span ref={ref} className={className}>{shown}</span>;
}

/** A check that draws itself (success moments). Decorative. */
export function DrawnCheck({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path className="check-draw" d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/** Severity ring: true counts only. `parts` are [count, colour] and the ring is split by share. */
export function Ring({ parts, size = 96, stroke = 12, children, label }: { parts: [number, string][]; size?: number; stroke?: number; children?: ReactNode; label: string }) {
  const total = parts.reduce((sum, [n]) => sum + n, 0) || 1;
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, [n]) => sum + (n / total) * c, 0));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90 rise" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--art-line)" strokeWidth={stroke} />
        {parts.map(([n, colour], i) => {
          const len = (n / total) * c; const dash = `${Math.max(len - 3, 0)} ${c}`;
          return <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colour} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={dash} strokeDashoffset={-starts[i]} />;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
