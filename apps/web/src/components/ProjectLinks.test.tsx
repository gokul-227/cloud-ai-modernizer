import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ProjectLinks } from "./ProjectLinks";

it("offers report sections only when a completed report is available", () => {
  const view = render(<ProjectLinks project="project" />);
  expect(screen.queryByText("Share")).toBeNull();
  expect(screen.getByText("Ask the code").getAttribute("href")).toContain("tab=3#repository");
  view.rerender(<ProjectLinks project="project" review="report" />);
  for (const [label, hash] of [["Findings", "findings"], ["Architecture", "architecture"], ["Cost", "cost"], ["Share", "export"]]) {
    expect(screen.getByText(label).getAttribute("href")).toContain(`?id=report#${hash}`);
  }
});
