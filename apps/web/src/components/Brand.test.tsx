import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { Mark } from "./Brand";

it("ships both theme variants at standard and high density", () => {
  const { container } = render(<Mark />);
  for (const theme of ["light", "dark"]) {
    const logo = container.querySelector(`img[src="/${theme}-40.png"]`);
    expect(logo?.getAttribute("srcset")).toContain(`/${theme}-80.png 2x`);
  }
});
