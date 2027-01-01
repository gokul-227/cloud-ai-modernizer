import { describe, expect, it } from "vitest";
import { NAV, searchPages, SECTIONS, TABS, sectionFor } from "./nav";

describe("navigation model", () => {
  const items = NAV.flatMap((g) => g.items);
  it("covers the 30 in-app pages of the spec (35 minus landing, login, registration, onboarding, workspace selection) plus personal account settings", () => {
    expect(items.length).toBe(31);
    expect(items.some(item => item.href === "/app/settings/account/")).toBe(true);
  });
  it("every item is either a working link or labelled with its delivery phase", () => {
    for (const it of items) expect(Boolean(it.href) !== Boolean(it.phase)).toBe(true);
  });
});

it("finds working pages on mobile and excludes unavailable tools", () => {
  expect(searchPages("  AUDIT ")).toEqual([{ label: "Audit log", href: "/app/audit/" }]);
  expect(searchPages("billing")).toEqual([]);
  expect(searchPages("")).toHaveLength(NAV.flatMap(group => group.items).filter(item => item.href).length);
});

it("gives every page one section: five tabs, and settings behind the gear", () => {
  expect(TABS.map(s => s.label)).toEqual(["Home", "Projects", "Reviews", "Connections", "Team"]);
  expect(SECTIONS.filter(s => !TABS.includes(s)).map(s => s.label)).toEqual(["Settings"]);
  for (const section of SECTIONS) {
    for (const item of section.items) expect(sectionFor(item.href)).toBe(section);
  }
  expect(sectionFor("/app/integrations/")?.label).toBe("Connections");
  expect(sectionFor("/app/settings/ai-provider/")?.label).toBe("Connections");
  expect(sectionFor("/app/settings/usage/")?.label).toBe("Settings");
});
