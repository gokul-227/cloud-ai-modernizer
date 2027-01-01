import { expect, it } from "vitest";
import { brandColors } from "./brandColors";
import manifest from "@/app/manifest";

it("keeps white text readable on the installed theme and share cards", () => {
  expect(manifest().theme_color).toBe(brandColors.primary);
  for (const hex of [brandColors.primary, brandColors.deep, brandColors.gold]) {
    const [r, g, b] = hex.slice(1).match(/../g)!.map(pair => {
      const c = parseInt(pair, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    expect(1.05 / (0.05 + 0.2126 * r + 0.7152 * g + 0.0722 * b)).toBeGreaterThanOrEqual(4.5);
  }
});
