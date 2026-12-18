import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    String(path).endsWith("/me") ? Response.json({ role, id: "actor" }) : Response.json(data));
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
  const fetcher = open("usage",{ items:[{reviews:0,model_tokens:null,model_calls:null}] });
  await screen.findByText("0");
  expect(screen.getAllByText("Not recorded")).toHaveLength(2);
  for (const [,init] of fetcher.mock.calls) expect(init?.headers).not.toHaveProperty("X-Organization-Id");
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
