import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ModuleGraph } from "./ModuleGraph";

vi.mock("./MermaidDiagram", () => ({ MermaidDiagram: ({ label }: { label: string }) => <div>{label}</div> }));
afterEach(cleanup);

it("lists cycles with the import lines that close them and the diagram", () => {
  render(<ModuleGraph data={{
    modules: 3, edges: 3, truncated: false, mermaid: "flowchart LR",
    cycles: [{ modules: ["a", "b"], loops: [[{ from: "a", to: "b", path: "a/x.py", line: 1 }, { from: "b", to: "a", path: "b/y.py", line: 4 }]] }],
  }} />);
  expect(screen.getByText(/1 circular dependency group\./)).toBeTruthy();
  expect(screen.getByText("a → b → a")).toBeTruthy();
  expect(screen.getByText("b/y.py:4 imports a")).toBeTruthy();
  expect(screen.getByText("Module dependency diagram")).toBeTruthy();
});

it("says when there are no cycles and renders nothing without modules", () => {
  render(<ModuleGraph data={{ modules: 2, edges: 1, truncated: true, mermaid: null, cycles: [] }} />);
  expect(screen.getByText(/no circular dependencies\. The diagram shows the first links only\./)).toBeTruthy();
  cleanup();
  const { container } = render(<ModuleGraph data={{ modules: 0, edges: 0, truncated: false, mermaid: null, cycles: [] }} />);
  expect(container.innerHTML).toBe("");
});
