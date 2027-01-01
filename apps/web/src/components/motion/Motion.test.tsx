import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CountUp, MotionArea, Ring } from "./Motion";

const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");

function setReduced(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") ? reduce : false, addEventListener() {}, removeEventListener() {} }));
}

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("MotionArea", () => {
  it("runs motion and offers a pause control that is remembered", async () => {
    setReduced(false);
    const seen: boolean[] = [];
    render(<MotionArea label="product tour">{(running) => { seen.push(running); return <p>tour</p>; }}</MotionArea>);
    await act(async () => { await Promise.resolve(); });
    const area = screen.getByText("tour").parentElement!;
    expect(area.dataset.motion).toBe("on");
    fireEvent.click(screen.getByRole("button", { name: "Pause product tour" }));
    expect(area.dataset.motion).toBe("paused");
    expect(localStorage.getItem("acf.motion")).toBe("paused");
    expect(screen.getByRole("button", { name: "Play product tour" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("stays still and shows no control with reduced motion", async () => {
    setReduced(true);
    render(<MotionArea>{() => <p>still</p>}</MotionArea>);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText("still").parentElement!.dataset.motion).toBe("paused");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

it("renders the true number at once and labels rings", () => {
  setReduced(true);
  render(<><CountUp value={15} /><Ring label="3 findings: 1 high, 2 low" parts={[[1, "red"], [2, "grey"]]} /></>);
  expect(screen.getByText("15")).toBeTruthy();
  expect(screen.getByRole("img", { name: "3 findings: 1 high, 2 low" })).toBeTruthy();
});

describe("motion tokens", () => {
  it("defines four durations and two easings", () => {
    for (const token of ["--dur-1: 120ms", "--dur-2: 200ms", "--dur-3: 400ms", "--dur-4: 700ms", "--ease-calm", "--ease-pop"]) expect(css).toContain(token);
  });
  it("keeps every looping or revealing animation behind no-preference and reveals only where scroll timelines exist", () => {
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    for (const name of ["animation: aurora", "animation: float", "animation: beam", "animation: reveal"]) {
      expect(css.indexOf(name)).toBeGreaterThan(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
      expect(block).toContain(name);
    }
    expect(block.indexOf("animation: reveal")).toBeGreaterThan(block.indexOf("@supports (animation-timeline: view())"));
    expect(css).toMatch(/\[data-motion="paused"\] \*, \[data-motion="paused"\] \{ animation-play-state: paused !important; \}/);
  });
});
