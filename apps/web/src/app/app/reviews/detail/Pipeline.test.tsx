import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { Pipeline } from "./Pipeline";

it("marks only the phase reported by the review worker", () => {
  const { container, rerender, unmount } = render(<Pipeline stage={null} />);
  const current = () => container.querySelectorAll('[aria-current="step"]');
  expect(current()).toHaveLength(0);
  rerender(<Pipeline stage="static analysis" />);
  expect(current()).toHaveLength(1);
  expect(current()[0].textContent).toBe("Analysis");
  rerender(<Pipeline stage="cloud inventory (read-only)" />);
  expect(current()).toHaveLength(1);
  expect(current()[0].textContent).toBe("Cloud");
  rerender(<Pipeline stage="pull request review" />);
  expect(current()).toHaveLength(0);
  unmount();
});
