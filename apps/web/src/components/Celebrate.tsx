"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { TONE_STOPS, TONES } from "@/lib/palette";

const PIECES = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const reach = 44 + (i % 3) * 14;
  return { dx: Math.round(Math.cos(angle) * reach), dy: Math.round(Math.sin(angle) * reach), color: TONE_STOPS[TONES[i % TONES.length]][i % 2] };
});

/**
 * A short check-and-confetti moment the first time someone sees a finished job in this browser.
 * With reduced motion only the check shows. Decorative: the status text beside it carries the meaning.
 */
export function Celebrate({ id }: { id: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const key = "acf.celebrated." + id;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch { return; }
    queueMicrotask(() => setShow(true));
    const timer = setTimeout(() => setShow(false), 2200);
    return () => clearTimeout(timer);
  }, [id]);
  if (!show) return null;
  return (
    <span aria-hidden data-celebrate className="pointer-events-none relative inline-grid size-9 shrink-0 place-items-center">
      {PIECES.map((piece, i) => <span key={i} className="absolute size-2 rounded-sm"
        style={{ background: piece.color, "--dx": `${piece.dx}px`, "--dy": `${piece.dy}px`, animation: `confetti 1.1s ${i * 15}ms ease-out forwards` } as React.CSSProperties} />)}
      <span className="brand-gradient grid size-9 place-items-center rounded-full shadow-raise" style={{ animation: "pop-in .45s ease-out" }}><Check size={20} strokeWidth={3} /></span>
    </span>
  );
}
