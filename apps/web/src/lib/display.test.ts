import { expect, it, vi } from "vitest";
import { setDisplay } from "./display";

it("returns to system colours after a manual selection", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  try {
    setDisplay("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    setDisplay("auto");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("acf.theme")).toBe("auto");
  } finally {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    vi.unstubAllGlobals();
  }
});
