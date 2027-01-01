import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import ApiKeys from "./page";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows a key only after creation and keeps it hidden when the list is searched", async () => {
  const marker = crypto.randomUUID();
  const entry = { id: crypto.randomUUID(), name: "Pipeline", prefix: marker.slice(0,4), role_key: "read_only" };
  let created = false;
  const fetcher = vi.spyOn(globalThis,"fetch").mockImplementation(async (path,init) => {
    if (String(path).includes("/analytics/")) return new Response(null,{status:204});
    if (String(path).endsWith("/roles")) return Response.json([{key:"read_only",name:"Read only"}]);
    if (init?.method === "POST") {
      created = true;
      return Response.json({...entry,key:marker});
    }
    if (init?.method === "DELETE") {
      created = false;
      return new Response(null,{status:204});
    }
    return Response.json(created ? [entry] : []);
  });
  render(<Providers><ApiKeys/></Providers>);
  await screen.findByText("No API keys yet");
  await screen.findAllByText("Read only");
  expect(screen.queryByText(marker)).toBeNull();
  fireEvent.change(screen.getByLabelText("Name"),{target:{value:entry.name}});
  fireEvent.click(screen.getByRole("button",{name:"Create key"}));
  await screen.findByText(marker);
  fireEvent.click(screen.getByRole("button",{name:"Hide key"}));
  await screen.findByText(entry.name);
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"Other"}});
  fireEvent.click(screen.getByText("Clear search"));
  expect(screen.queryByText(marker)).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Revoke"}));
  fireEvent.click(await screen.findByRole("button",{name:"Revoke key"}));
  await screen.findByText("No API keys yet");
  expect(fetcher.mock.calls.some(([path,init]) => String(path).endsWith(entry.id) && init?.method === "DELETE")).toBe(true);
});
