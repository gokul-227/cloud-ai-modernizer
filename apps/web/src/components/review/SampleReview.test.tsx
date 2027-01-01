import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { session } from "@/lib/api";
import { SampleNotice, SampleReviewButton, isSample } from "./SampleReview";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push }), usePathname: () => "/app/dashboard/" }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); push.mockReset(); localStorage.clear(); });

const access = (organization: string[]) => ({ organization, scopes: {} });

it("opens the organization's sample review without an upload", async () => {
  session.setOrg("org-1");
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/access/effective")) return Response.json(access(["workspace:create", "repository:analyze"]));
    if (url.endsWith("/sample-review") && init?.method === "POST") return Response.json({ id: "rev-1", status: "queued" });
    return Response.json({});
  });
  render(<Providers><SampleReviewButton /></Providers>);
  fireEvent.click(await screen.findByRole("button", { name: "Open a sample review" }));
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/app/reviews/detail/?id=rev-1"));
  expect(screen.getByText(/Nothing is uploaded/)).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) => String(url).includes("/sources/archive"))).toBe(false);
});

it("shows the reason and a retry when the sample cannot be opened", async () => {
  session.setOrg("org-1");
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => String(input).endsWith("/access/effective")
    ? Response.json(access(["workspace:create", "repository:analyze"]))
    : Response.json({ title: "Unavailable", detail: "The service is busy. Try again in a minute." }, { status: 503 }));
  render(<Providers><SampleReviewButton /></Providers>);
  fireEvent.click(await screen.findByRole("button", { name: "Open a sample review" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Try again in a minute");
  expect(push).not.toHaveBeenCalled();
});

it("is hidden from members who cannot create reviews", async () => {
  session.setOrg("org-1");
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(access(["repository:read"])));
  render(<Providers><SampleReviewButton /></Providers>);
  await new Promise((r) => setTimeout(r, 30));
  expect(screen.queryByRole("button", { name: "Open a sample review" })).toBeNull();
});

it("labels a sample review clearly", () => {
  expect(isSample({ settings: { sample: true } })).toBe(true);
  expect(isSample({ settings: {} })).toBe(false);
  expect(renderToStaticMarkup(<SampleNotice />)).toContain("not your code");
});
