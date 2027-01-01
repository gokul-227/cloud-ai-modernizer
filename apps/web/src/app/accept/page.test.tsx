import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { takeInvitation } from "@/lib/invitations";
import { session } from "@/lib/api";
import { Providers } from "../providers";
import AcceptPage from "./page";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(location.search),
  useRouter: () => ({ replace }),
  usePathname: () => "/accept/",
}));

/** Answers /me with a signed-in address and everything else with `reply`; returns only the accept calls. */
function mockApi(reply: () => Response) {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async input =>
    String(input).includes("/api/v1/me") ? Response.json({ id: "u1", email: "ada@example.com" }) : reply());
  return { calls: () => spy.mock.calls.filter(([url]) => String(url).includes("/invitations/accept")) };
}

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  replace.mockReset();
});

it.each(["#", "?"])("requires confirmation and accepts %s links in the invited organization", async prefix => {
  const token = crypto.randomUUID();
  session.setToken(crypto.randomUUID());
  session.setOrg("personal");
  history.replaceState(null, "", "/accept/" + prefix + "token=" + token);
  const request = mockApi(() => Response.json({ organization_id: "invited" }));
  render(<Providers><AcceptPage /></Providers>);
  expect(request.calls()).toHaveLength(0);
  fireEvent.click(screen.getByText("Accept invitation"));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/dashboard/"));
  expect(session.org()).toBe("invited");
  expect(request.calls()[0][1]?.body).toBe(JSON.stringify({ token }));
  expect(request.calls()[0][1]?.headers).not.toHaveProperty("X-Organization-Id");
  // The dashboard reads this once to say the person joined.
  expect(sessionStorage.getItem("acf.joined")).toBe("invited");
});

it("allows wrong-account recovery without accepting or losing the pending invitation", async () => {
  const token = crypto.randomUUID();
  session.setToken(crypto.randomUUID());
  session.setOrg("personal");
  history.replaceState(null, "", "/accept/#token=" + token);
  const request = mockApi(() => Response.json({ title: "Wrong account" }, { status: 403 }));
  render(<Providers><AcceptPage /></Providers>);
  fireEvent.click(screen.getByText("Accept invitation"));
  await screen.findByText(/make sure you signed in/);
  fireEvent.click(screen.getByText("Sign out and use the invited email"));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/login/"));
  expect(session.org()).toBeNull();
  expect(session.token()).toBeNull();
  expect(takeInvitation()).toBe("/accept/#token=" + token);
  expect(request.calls()).toHaveLength(1);
});

it("uses the current fragment after opening a different link in the same tab", async () => {
  session.setToken(crypto.randomUUID());
  history.replaceState(null, "", "/accept/#token=" + crypto.randomUUID());
  const request = mockApi(() => Response.json({ organization_id: "new" }));
  render(<Providers><AcceptPage /></Providers>);
  const token = crypto.randomUUID();
  act(() => {
    history.replaceState(null, "", "/accept/#token=" + token);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  fireEvent.click(screen.getByText("Accept invitation"));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/dashboard/"));
  expect(request.calls()[0][1]?.body).toBe(JSON.stringify({ token }));
});

it("shows which address is signed in, so a wrong account is noticed before accepting", async () => {
  session.setToken(crypto.randomUUID());
  history.replaceState(null, "", "/accept/#token=" + crypto.randomUUID());
  mockApi(() => Response.json({}));
  render(<Providers><AcceptPage /></Providers>);
  expect((await screen.findByText("ada@example.com")).closest("p")?.textContent).toMatch(/only works for the address it was sent to/);
});

it("renders the same markup on the server whether or not the browser is signed in", () => {
  const signedOut = renderToString(<Providers><AcceptPage /></Providers>);
  session.setToken(crypto.randomUUID());
  expect(renderToString(<Providers><AcceptPage /></Providers>)).toBe(signedOut);
});

it("returns to the invitation after using the header sign-in link", async () => {
  const token = crypto.randomUUID();
  history.replaceState(null, "", "/accept/#token=" + token);
  render(<Providers><AcceptPage /></Providers>);
  const link = document.querySelector("header a[href^='/login']")!;
  expect(link.textContent).toBe("Sign in");
  link.addEventListener("click", event => event.preventDefault());
  fireEvent.click(link);
  expect(takeInvitation()).toBe("/accept/#token=" + token);
});
