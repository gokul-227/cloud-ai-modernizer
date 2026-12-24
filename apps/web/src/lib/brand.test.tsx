import { cleanup, render } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { BRAND } from "@/components/Brand";
import { BRAND_NAME } from "@/lib/publicPages";
import Landing from "@/app/page";

afterEach(cleanup);

// The product was renamed on 2026-12-24. The old name must not reach anything a visitor can read.
const OLD = /Cloud AI Modernizer|Agentic Cloud Factory/i;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(tsx?|css|json)$/.test(name) && !name.endsWith(".test.tsx") && !name.endsWith(".test.ts") ? [path] : [];
  });
}

it("uses the new product name for the brand constants", () => {
  expect(BRAND).toBe("AI Software Modernizer");
  expect(BRAND_NAME).toBe("AI Software Modernizer");
});

it("renders the home page without the old product name", () => {
  render(<Landing />);
  expect(document.body.textContent).toContain("AI Software Modernizer");
  expect(document.body.textContent).not.toMatch(OLD);
});

it("keeps the old product name out of every web source file", () => {
  const offenders = sources(join(__dirname, "..")).filter(path => OLD.test(readFileSync(path, "utf8")));
  expect(offenders).toEqual([]);
});
