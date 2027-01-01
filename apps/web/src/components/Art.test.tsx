import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Art } from "./Art";
import { IllustratedEmpty } from "./CloudIllustration";
import { PageHeader } from "./ui";

it("draws decorative artwork hidden from assistive technology", () => {
  const { container } = render(<Art scene="reviews" size={200} />);
  const svg = container.querySelector("svg")!;
  expect(svg.getAttribute("aria-hidden")).toBe("true");
  expect(svg.getAttribute("width")).toBe("200");
  expect(svg.getAttribute("height")).toBe("125");
});

it("gives page heads a tinted surface and the page picture", () => {
  const { container } = render(<PageHeader title="Projects" scene="projects" />);
  const head = container.querySelector("[data-page-head]")!;
  expect(head.className).toContain("head-surface");
  expect(head.querySelector("[data-art=projects]")).toBeTruthy();
});

it("illustrates empty states", () => {
  const { container } = render(<IllustratedEmpty title="No projects" scene="projects">Add one</IllustratedEmpty>);
  expect(container.querySelector("[data-art=projects]")).toBeTruthy();
});

it("draws the file chooser as a drop zone and names the chosen file", async () => {
  const { fireEvent, screen } = await import("@testing-library/react");
  const { FilePicker } = await import("./ui");
  const onChange = vi.fn();
  render(<label>Archive<FilePicker accept=".zip" onChange={onChange} prompt="Choose a .zip file" /></label>);
  const input = screen.getByLabelText(/Archive/) as HTMLInputElement;
  expect(input.type).toBe("file");
  expect(screen.getByText("Choose a .zip file")).toBeTruthy();
  fireEvent.change(input, { target: { files: [new File(["x"], "orders.zip")] } });
  expect(screen.getByText("orders.zip")).toBeTruthy();
  expect(onChange).toHaveBeenCalled();
});

it("celebrates a finished job once per browser", async () => {
  const { Celebrate } = await import("./Celebrate");
  localStorage.clear();
  const first = render(<Celebrate id="r1" />);
  await vi.waitFor(() => expect(first.container.querySelector("[data-celebrate]")).toBeTruthy());
  first.unmount();
  const again = render(<Celebrate id="r1" />);
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(again.container.querySelector("[data-celebrate]")).toBeNull();
  localStorage.clear();
});
