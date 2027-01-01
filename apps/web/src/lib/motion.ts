"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

// Small in-house motion hooks. Every one respects prefers-reduced-motion and stops work that is off-screen or in a hidden tab.

const PAUSE_KEY = "acf.motion";

export function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Runs an element's motion only while it is on screen, the tab is visible, the person has not paused it and
 * reduced motion is off. Returns whether motion may run, plus the paused flag and its setter (remembered per browser).
 */
export function useMotionGate<T extends Element>(ref: RefObject<T | null>) {
  const [paused, setPausedState] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    const media = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    const sync = () => setReduced(!!media?.matches);
    queueMicrotask(() => {
      sync();
      try { setPausedState(localStorage.getItem(PAUSE_KEY) === "paused"); } catch { /* storage blocked */ }
    });
    media?.addEventListener?.("change", sync);
    const element = ref.current;
    let onScreen = true;
    const update = () => setVisible(onScreen && document.visibilityState !== "hidden");
    const observer = typeof IntersectionObserver === "function" && element
      ? new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; update(); })
      : null;
    if (observer && element) observer.observe(element); else queueMicrotask(update);
    document.addEventListener("visibilitychange", update);
    return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", update); media?.removeEventListener?.("change", sync); };
  }, [ref]);
  const setPaused = (value: boolean) => {
    setPausedState(value);
    try { localStorage.setItem(PAUSE_KEY, value ? "paused" : "on"); } catch { /* storage blocked */ }
  };
  return { running: visible && !paused && !reduced, paused, setPaused, reduced };
}

/** Steps through `count` stages every `ms` while `running`. */
export function useCycle(count: number, ms: number, running: boolean) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), ms);
    return () => clearInterval(timer);
  }, [count, ms, running]);
  return [index, setIndex] as const;
}

/** Light pointer parallax: writes --px/--py (-1..1) on the element for fine pointers only. */
export function useParallax<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof matchMedia !== "function" || !matchMedia("(pointer: fine)").matches || prefersReducedMotion()) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = element.getBoundingClientRect();
        element.style.setProperty("--px", (((event.clientX - box.left) / box.width) * 2 - 1).toFixed(3));
        element.style.setProperty("--py", (((event.clientY - box.top) / box.height) * 2 - 1).toFixed(3));
      });
    };
    const leave = () => { element.style.setProperty("--px", "0"); element.style.setProperty("--py", "0"); };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", leave);
    return () => { cancelAnimationFrame(frame); element.removeEventListener("pointermove", move); element.removeEventListener("pointerleave", leave); };
  }, []);
  return ref;
}

/**
 * Counts a true number up once when it scrolls into view. The final value is rendered first, so crawlers,
 * reduced motion and no-JavaScript readers always see the real figure.
 */
export function useCountUp(target: number, ms = 700) {
  const ref = useRef<HTMLElement>(null);
  const [value, setValue] = useState(target);
  useEffect(() => {
    const element = ref.current;
    if (!element || prefersReducedMotion() || typeof IntersectionObserver !== "function" || target <= 0) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      // Numbers already on the first screen stay still.
      if (entry.boundingClientRect.top < innerHeight && performance.now() < 1500) return;
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / ms);
        setValue(Math.round(target * (1 - (1 - t) ** 3)));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [target, ms]);
  return [ref, value] as const;
}
