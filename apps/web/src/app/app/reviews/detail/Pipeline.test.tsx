import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Pipeline } from "./Pipeline";

it("highlights only the current server stage, including when optional checks are skipped", () => {
  const { rerender } = render(<Pipeline stage={null} />);
  expect(screen.queryByRole("listitem", { current: "step" })).toBeNull();
  rerender(<Pipeline stage="static analysis" />);
  expect(screen.getByRole("listitem", { current: "step" }).textContent).toBe("Analysis");
  rerender(<Pipeline stage="cloud inventory (read-only)" />);
  expect(screen.getByRole("listitem", { current: "step" }).textContent).toBe("Cloud");
  rerender(<Pipeline stage="AI architecture, product and cost review" />);
  expect(screen.getByRole("listitem", { current: "step" }).textContent).toBe("AI review");
  rerender(<Pipeline stage="pull request review" />);
  expect(screen.queryByRole("listitem", { current: "step" })).toBeNull();
});
