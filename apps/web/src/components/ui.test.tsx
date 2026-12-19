import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { ErrorNotice, SuccessNotice } from "./ui";

afterEach(cleanup);

describe("ErrorNotice", () => {
  it("extracts a plain-language message and retries when requested", () => {
    const retry = vi.fn();
    render(<ErrorNotice error={new Error('{"detail":"private response"}')} onRetry={retry} />);
    expect(screen.getByRole("alert").textContent).toContain("private response");
    expect(screen.getByRole("alert").textContent).not.toContain('{"detail"');
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("extracts a readable problem detail without displaying serialized JSON", () => {
    render(<ErrorNotice error={new ApiError(400, "invalid", "Bad request", '{"detail":"The project name is required"}')} />);
    expect(screen.getByRole("alert").textContent).toContain("The project name is required");
    expect(screen.getByRole("alert").textContent).not.toContain("{\"detail\"");
  });
});

it("announces successful form completion to assistive technology", () => {
  render(<SuccessNotice>Workspace created.</SuccessNotice>);
  expect(screen.getByRole("status").textContent).toBe("Workspace created.");
});
