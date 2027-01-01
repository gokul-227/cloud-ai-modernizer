import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FindingPicker } from "./FindingPicker";

it("keeps a dozen findings selectable with full titles", () => {
  const select = vi.fn();
  const items = Array.from({ length: 12 }, (_, i) => ({ id: String(i), title: "Risk " + i, severity: "high" as const }));
  render(<FindingPicker items={items} selected="0" select={select} />);
  expect(screen.getAllByRole("button")).toHaveLength(12);
  expect(screen.getByRole("button", { name: /Risk 11/ }).id).toBe("finding-row-11");
  fireEvent.click(screen.getByRole("button", { name: /Risk 11/ }));
  expect(select).toHaveBeenCalledWith("11");
});
