import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { Repository } from "./Repository";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function openProject(query = "") {
  history.replaceState(null, "", "?id=p"+query);
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><Repository projectId="p" /></QueryClientProvider>);
}

const path = "src/orders.py";
const row = {path, kind:"function", line:2, name:"orders"};
function fixture() {
  vi.mocked(api).mockImplementation(async (route) => {
    if (route.endsWith("/sources")) return [{kind:"archive",id:"s",name:"Upload"}];
    if (route.includes("/files?")) return {modules:["src"],files:[{path,size:30,language:"Python"}],can_rebuild:false};
    if (route.includes("/file?")) return {text:"import os\ndef orders():\n    pass"};
    if (route.includes("/symbols?")) return {items:[row],total:1};
    return {answers:[],items:[row],status:"No model configured."};
  });
}

it("browses folders, highlights line ranges and follows code map evidence",async()=>{
  fixture();
  openProject();
  fireEvent.click(await screen.findByText("src"));
  fireEvent.click(screen.getByText("orders.py"));
  expect(await screen.findByText("def orders():")).toBeTruthy();
  fireEvent.click(screen.getByText("Code map"));
  fireEvent.change(screen.getByLabelText("Search code map"),{target:{value:"orders"}});
  fireEvent.click(await screen.findByText("orders"));
  expect(location.hash).toBe("#L2");
  expect((await screen.findByText("def orders():")).parentElement?.className).toBe("soft");
  fireEvent.click(screen.getByText("Code map"));
  await screen.findByText("orders");
  expect(screen.queryByText("Rebuild index")).toBeNull();
});

it("opens a range from a shared project link",async()=>{
  fixture();
  openProject("&source=s&file=src%2Forders.py#L2-L3");
  await screen.findByText("def orders():");
  expect(document.querySelectorAll(".soft[id]")).toHaveLength(2);
});

it("labels deterministic wiki pages and returns matches for Ask",async()=>{
  fixture();
  openProject();
  fireEvent.click(await screen.findByText("Wiki"));
  await screen.findByText(/Generated without AI/);
  fireEvent.change(screen.getByLabelText("Wiki page"),{target:{value:"src"}});
  await screen.findByText("orders");
  expect(api).toHaveBeenCalledWith(expect.stringContaining("module=src"),{method:"POST"});
  fireEvent.click(screen.getByText("Ask"));
  fireEvent.change(screen.getByLabelText("Question"),{target:{value:"Where are orders?"}});
  fireEvent.click(screen.getByText("Ask about the code"));
  await screen.findByText("No model configured.");
  expect(screen.getByText("Best matches")).toBeTruthy();
  expect(screen.getByText("orders").closest("a")?.hash).toBe("#L2");
});

it("explains how to start when no archive exists",async()=>{
  vi.mocked(api).mockResolvedValue([]);
  openProject();
  await screen.findByText(/Add a code archive/);
});

it("keeps stale citations separate from the latest upload", async () => {
  fixture();
  openProject("&source=old&file=main.py#L1");
  await screen.findByText(/older source/);
  expect(api).not.toHaveBeenCalledWith(expect.stringContaining("/file?"));
});

it("shows source failures", async () => {
  vi.mocked(api).mockRejectedValue(new Error("Cannot load sources"));
  openProject();
  await screen.findByText("Cannot load sources");
});
