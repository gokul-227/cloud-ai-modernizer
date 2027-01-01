import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../providers";
import StaffPage from "./page";
import { session } from "@/lib/api";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  location.hash = "";
});

function open(section: string, data: unknown, role = "support") {
  location.hash = section;
  session.setOrg("tenant");
  const fetcher = vi.spyOn(globalThis,"fetch").mockImplementation(async path =>
    String(path).endsWith("/me") ? Response.json({ role, id: "actor" }) :
      String(path).endsWith("/users/search") && section.startsWith("users/")
        ? Response.json({ items: [], more: false }) : Response.json(data));
  render(<Providers><StaffPage /></Providers>);
  return fetcher;
}

it("does not render a directory after denial", async () => {
  vi.spyOn(globalThis,"fetch").mockResolvedValue(Response.json({title:"Not found"},{status:404}));
  render(<Providers><StaffPage /></Providers>);
  await screen.findByText("Page not found.");
  expect(screen.queryByText("Users")).toBeNull();
});

it("distinguishes missing usage from zero", async () => {
  const fetcher = open("usage",{ items:[{name:"Organization",reviews:0,model_tokens:null,model_calls:null,platform_calls:null}] });
  await screen.findByText("0");
  expect(screen.getAllByText("Not recorded")).toHaveLength(3);
  for (const [,init] of fetcher.mock.calls) expect(init?.headers).not.toHaveProperty("X-Organization-Id");
});

it("shows this month's AI calls and tokens per organization", async () => {
  open("usage",{ items:[{name:"Organization",reviews:2,model_tokens:4321,model_calls:7,platform_calls:5}] });
  await screen.findByText("4,321");
  expect(screen.getAllByText("AI calls this month").length).toBeGreaterThan(0);
  for (const value of ["7", "5"]) expect(screen.getByText(value)).toBeTruthy();
  expect(screen.queryAllByText("Not recorded")).toHaveLength(0);
});

it("shows only the masked address until a reason is submitted", async () => {
  const id = crypto.randomUUID();
  const fetcher = open("users/"+id,{id,email:"a***@***",suspended:false});
  await screen.findByText("a***@***");
  expect(screen.queryByText("Suspend")).toBeNull();
  const modal = document.querySelector('input[name="reason"]')!.closest("dialog")!;
  modal.showModal = () => { modal.open = true; };
  fireEvent.click(screen.getByRole("button",{name:"Reveal email"}));
  fetcher.mockResolvedValueOnce(Response.json({email:"a@example.invalid"}));
  fireEvent.change(modal.querySelector("input")!,{target:{value:"Investigate access"}});
  fireEvent.submit(modal.querySelector("form")!);
  await screen.findByText("a@example.invalid");
  expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body))).toEqual({reason:"Investigate access"});
});

it("only owners see staff controls and cannot edit themselves", async () => {
  open("operators",{items:[{id:"actor",role:"owner"},{id:"other",role:"support"}]},"owner");
  await waitFor(() => expect(screen.getAllByRole("button",{name:"Manage staff access"})).toHaveLength(1));
});

it.each(["organizations","audit","jobs","users","flags","operators"])("handles empty %s lists", async view => {
  open(view,{items:[],more:false});
  await screen.findByText("No results found.");
});

it("finds the newest organization even on later alphabetical pages", async () => {
  const fetcher = vi.spyOn(globalThis,"fetch").mockImplementation(async path => {
    const url = String(path);
    if (url.endsWith("/me")) return Response.json({role:"support",id:"actor"});
    if (url.endsWith("/overview")) return Response.json({reviews:34});
    if (url.includes("organizations?")) {
      const first = url.includes("page=1");
      return Response.json({items:[{id:String(first),name:first?"Earlier":"Newest",created_at:first?"2025-01-01":"2026-01-01"}],more:first});
    }
    return Response.json({items:[],more:false});
  });
  render(<Providers><StaffPage /></Providers>);
  await screen.findByText("Newest");
  expect(screen.getByText("Newest").closest("ul")!.firstElementChild!.textContent).toContain("Newest");
  expect(screen.getByText("34")).toBeTruthy();
  expect(fetcher.mock.calls.some(([path]) => String(path).includes("q=failed"))).toBe(true);
});

it("keeps paging available when a page filter has no matches", async () => {
  const fetcher = open("organizations",{items:[{name:"First",suspended:false}],more:true});
  await screen.findByText("First");
  fireEvent.click(screen.getByRole("button",{name:"Suspended"}));
  await screen.findByText("No results found.");
  fetcher.mockResolvedValueOnce(Response.json({items:[{name:"Second",suspended:true}],more:false}));
  fireEvent.click(screen.getByRole("button",{name:"Next"}));
  await screen.findByText("Second");
});

it("shows audit events, roles and durations in plain words", async () => {
  open("audit",{items:[{id:"7",action:"organizations.suspend",occurred_at:"2026-01-01",actor:"a",target:"b",reason:"Asked to"}],more:false});
  expect((await screen.findAllByText("Organization suspended")).some((node) => node.title === "organizations.suspend")).toBe(true);
  expect(screen.getByText("Event #7")).toBeTruthy();
  cleanup();
  vi.restoreAllMocks();
  open("jobs",{items:[{id:"j",name:"Team",status:"failed",error_code:"REVIEW_FAILED",duration_seconds:125,created_at:"2026-01-01"}],more:false});
  expect(await screen.findByText("2 min 5 s")).toBeTruthy();
  expect(screen.getByText("Review failed")).toBeTruthy();
});

it("shows this week's funnel counts next to last week's", async () => {
  vi.spyOn(globalThis,"fetch").mockImplementation(async path => {
    const url = String(path);
    if (url.endsWith("/me")) return Response.json({role:"support",id:"actor"});
    if (url.endsWith("/overview")) return Response.json({reviews:1});
    if (url.endsWith("/funnel")) return Response.json({steps:["signup_completed","review_started"],weeks:[
      {week:"2026-12-21",counts:{signup_completed:7,review_started:4}},{week:"2026-12-14",counts:{signup_completed:2}}]});
    return Response.json({items:[],more:false});
  });
  render(<Providers><StaffPage /></Providers>);
  await screen.findByText("Weekly funnel");
  expect((await screen.findByText("Sign-ups")).parentElement!.textContent).toContain("7");
  expect(screen.getByText("Sign-ups").parentElement!.textContent).toContain("Last week: 2");
  expect(screen.getByText("Reviews started").parentElement!.textContent).toContain("Last week: 0");
  expect(screen.getByText(/Week starting 2026-12-21/)).toBeTruthy();
});

it("filters staff navigation without searching records", async () => {
  open("users", { items: [], more: false });
  const input = await screen.findByLabelText("Search staff sections");
  fireEvent.change(input, { target: { value: "platform" } });
  expect(screen.getByRole("link", { name: "Platform audit" })).toBeTruthy();
  fireEvent.change(input, { target: { value: "no section matches" } });
  expect(screen.getByText("No matching sections")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Platform audit" })).toBeNull();
});

it("gives phone tabs short visible names that fit, keeping full accessible names", async () => {
  open("usage",{ items:[] });
  const tabs = await screen.findByRole("navigation",{name:"Quick links"});
  const names = [...tabs.querySelectorAll("a")].map(a => [a.querySelector(".sr-only")?.textContent, a.querySelector("[aria-hidden]:not(svg)")?.textContent]);
  expect(names).toEqual([["Overview","Overview"],["Organizations","Orgs"],["Users","Users"],["Review jobs","Jobs"]]);
  for (const name of ["Overview","Organizations","Users","Review jobs"]) expect(within(tabs).getByRole("link",{name})).toBeTruthy();
  expect(tabs.querySelector("[class*='text-[11px]']")).toBeNull();
  expect(screen.getByRole("button",{name:"All sections"}).textContent).toBe("Menu");
});

it("ends a suspend decision with a sentence saying what was saved", async () => {
  const id = crypto.randomUUID();
  const org = {id,name:"Example org",suspended:false};
  const fetcher = open("organizations/"+id,org,"admin");
  fetcher.mockImplementation(async path => String(path).endsWith("/me") ? Response.json({role:"admin",id:"actor"}) :
    String(path).includes("/organizations/"+id) ? Response.json(org) : Response.json({items:[org],more:false}));
  await screen.findByRole("button",{name:"Suspend"});
  const modal = screen.getByRole("button",{name:"Suspend"}).parentElement!.querySelector("dialog")!;
  modal.showModal = () => { modal.open = true; };
  modal.close = () => { modal.open = false; };
  fireEvent.click(screen.getByRole("button",{name:"Suspend"}));
  fetcher.mockResolvedValueOnce(new Response(null,{status:204}));
  fireEvent.change(modal.querySelector('input[name="reason"]')!,{target:{value:"Abuse report"}});
  fireEvent.submit(modal.querySelector("form")!);
  await screen.findByText("Suspended. Saved in the platform audit with your reason.");
});

it("leads the overview with what needs staff now", async () => {
  open("overview",{organizations:3,users:4,projects:2,reviews:9,failures_24h:2,failures_30d:5,items:[],more:false});
  await screen.findByText("2 failed review jobs in the last 24 hours");
});
