import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { TabBar } from "./Tabs";
import { projectTabs } from "./ProjectLinks";

afterEach(cleanup);

it("offers report sections only when a completed report is available", () => {
  const view = render(<TabBar label="Project sections" active="repository" items={projectTabs("project")} />);
  expect(screen.queryByText("Share")).toBeNull();
  expect(screen.getByText("Ask the code").getAttribute("href")).toContain("tab=3#repository");
  view.rerender(<TabBar label="Project sections" active="repository" items={projectTabs("project", "report")} />);
  for (const [label, hash] of [["Findings", "findings"], ["Architecture and cost", "architecture"], ["Share", "export"]]) {
    expect(screen.getByText(label).getAttribute("href")).toContain(`?id=report#${hash}`);
  }
});

it("keeps every project section in one row in the planned order", () => {
  render(<TabBar label="Project sections" active="migration" items={projectTabs("project", "report")} />);
  expect(screen.getAllByRole("link").map(link => link.textContent)).toEqual(["Findings", "Architecture and cost", "Migration plan", "Ask the code", "Share", "Repository", "Review", "Connections", "Environments"]);
  expect(screen.getByText("Migration plan").getAttribute("aria-current")).toBe("page");
  expect(screen.getByText("Repository").getAttribute("href")).toBe("#repository");
});
