import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { MigrationPlan } from "./MigrationPlan";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function openProject() {
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><MigrationPlan projectId="p" /></QueryClientProvider>);
}

const plan = {version:1, revision:1, cloud:"aws", status:"draft", cost:"similar", edges:[], components:[
  {id:"db",name:"Inventory",kind:"database",target:"RDS",strategy:"replatform",wave:1,cycle:[],
    notes:"",risk:"Data loss",effort:"M",check:"Restore a backup",evidence:"compose.yaml:3"},
]};
const noReviews = { items: [], next_cursor: null, total: 0 };
const result = {versions:[1],plan,can_edit:false,can_approve:false};

it("shows waves, a component table and starter files to viewers",async()=>{
  vi.mocked(api).mockImplementation(async path=>path.includes("/reviews")?noReviews:path.endsWith("terraform")?
    {"README.md":"Read me","network.tf":"Network example"}:result);
  openProject();
  expect(await screen.findByText("Wave 1")).toBeTruthy();
  expect(screen.queryByText("Edit component")).toBeNull();
  expect(screen.queryByText("Approve and lock")).toBeNull();
  fireEvent.click(screen.getByText("Components"));
  expect(screen.getByRole("table").textContent).toContain("Data loss");
  fireEvent.click(screen.getByText("Terraform"));
  expect(screen.getByText("Starter code – review before use")).toBeTruthy();
  fireEvent.click(await screen.findByText("network.tf"));
  expect(screen.getByText("Network example")).toBeTruthy();
  expect(screen.getByText("Download ZIP")).toBeTruthy();
});

it("sends the revision with changes",async()=>{
  vi.mocked(api).mockImplementation(async (path,opts)=>path.includes("/reviews")?noReviews:opts?.method==="PATCH"?plan:{...result,can_edit:true});
  openProject();
  fireEvent.click(await screen.findByText("Edit component"));
  fireEvent.change(screen.getByLabelText("Wave"),{target:{value:"2"}});
  fireEvent.click(screen.getByText("Save changes"));
  await waitFor(()=>expect(api).toHaveBeenCalledWith("/api/v1/projects/p/plans/1",{
    method:"PATCH",body:{revision:1,component:"db",wave:2,strategy:"replatform",notes:""},
  }));
});

it("requires a target before generating a first draft",async()=>{
  vi.mocked(api).mockImplementation(async path=>path.includes("/reviews")?noReviews:{...result,plan:null,versions:[],can_edit:true});
  openProject();
  expect(await screen.findByText("Run a review first")).toBeTruthy();
  const button=screen.getByText("Create plan") as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Target cloud"),{target:{value:"azure"}});
  expect(button.disabled).toBe(false);
});

it("shows a failed request",async()=>{
  vi.mocked(api).mockRejectedValue(new Error("Plan unavailable"));
  openProject();
  expect(await screen.findByText(/Plan unavailable/)).toBeTruthy();
});

it("shows migration risk with its reasons per component and per wave",async()=>{
  const scored = {...plan, wave_risk:[{wave:1,risk_score:40,risk_level:"medium",high_components:0,components:1}],
    components:[{...plan.components[0], risk_score:40, risk_level:"medium",
      risk_reasons:["Holds persistent data, so a move needs a data migration and a rollback copy (+30)","Connected to other components: 2 depend on it (+10)"]}]};
  vi.mocked(api).mockImplementation(async path=>path.includes("/reviews")?noReviews:{...result,plan:scored});
  openProject();
  expect(await screen.findByText("Medium migration risk · 40/100")).toBeTruthy();
  expect(screen.getByText("Medium risk")).toBeTruthy();
  expect(screen.getByText(/2 depend on it \(\+10\)/)).toBeTruthy();
});

it("leaves plans made before risk scoring unscored",async()=>{
  vi.mocked(api).mockImplementation(async path=>path.includes("/reviews")?noReviews:result);
  openProject();
  expect(await screen.findByText("Wave 1")).toBeTruthy();
  expect(screen.queryByText(/migration risk ·/)).toBeNull();
  expect(api).not.toHaveBeenCalledWith("/api/v1/projects/p/plans/1/progress"); // drafts are not tracked
});

it("shows labelled effort ranges for the plan, each wave and each component",async()=>{
  const sized = {...plan, effort_ranges:{unit:"person-days", label:"Estimate from configurable coefficients; not a quote",
    components:{db:{low:3,high:10}}, waves:[{wave:1,low:3,high:10}], total:{low:3,high:10}, unsized:0}};
  vi.mocked(api).mockImplementation(async path=>path.includes("/reviews")?noReviews:{...result,plan:sized});
  openProject();
  expect(await screen.findByText("Estimate 3–10 person-days")).toBeTruthy();
  expect(screen.getByText(/Effort M \(estimate 3–10 person-days\)/)).toBeTruthy();
  expect(screen.getByText(/not a quote/)).toBeTruthy();
});

it("tracks progress per component on an approved plan",async()=>{
  const approved = {...plan, status:"approved"};
  const progress = (status:string)=>({version:1, tracking:true, percent:status==="done"?100:0,
    items:status==="not_started"?{}:{db:{component:"db",status,note:null,actor:"Ana",at:"2026-12-25T10:00:00Z"}},
    waves:[{wave:1,total:1,done:status==="done"?1:0,in_progress:0,blocked:0,percent:status==="done"?100:0}],
    history:status==="not_started"?[]:[{component:"db",status,note:null,actor:"Ana",at:"2026-12-25T10:00:00Z"}]});
  vi.mocked(api).mockImplementation(async (path,opts)=>path.includes("/reviews")?noReviews
    :opts?.method==="PATCH"?progress("done"):path.endsWith("/progress")?progress("not_started")
    :{...result,plan:approved,can_track:true});
  openProject();
  const select = await screen.findByLabelText("Progress of Inventory");
  expect(await screen.findByText("0% done")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Note for Inventory"),{target:{value:" Cut over "}});
  fireEvent.change(select,{target:{value:"done"}});
  await waitFor(()=>expect(api).toHaveBeenCalledWith("/api/v1/projects/p/plans/1/items/db",{method:"PATCH",body:{status:"done",note:"Cut over"}}));
  expect(await screen.findByText("100% done")).toBeTruthy();
  expect(screen.getByText(/Progress: 100% of components done/)).toBeTruthy();
});

it("shows progress read-only without migration rights",async()=>{
  vi.mocked(api).mockImplementation(async path=>path.includes("/reviews")?noReviews:path.endsWith("/progress")?
    {version:1,tracking:true,percent:0,items:{db:{component:"db",status:"blocked",note:"Waiting for DBA",actor:null,at:"2026-12-25T10:00:00Z"}},
      waves:[{wave:1,total:1,done:0,in_progress:0,blocked:1,percent:0}],history:[]}
    :{...result,plan:{...plan,status:"approved"}});
  openProject();
  expect(await screen.findByText("Blocked")).toBeTruthy();
  expect(screen.getByText("Waiting for DBA")).toBeTruthy();
  expect(screen.queryByLabelText("Progress of Inventory")).toBeNull();
  expect(api).toHaveBeenCalledWith("/api/v1/projects/p/plans/1/progress");
});

it("puts migration steps in wave order even when the response is unsorted", async () => {
  const later = { ...plan.components[0], id: "api", name: "Orders", wave: 2 };
  const draft = { ...plan, components: [later, ...plan.components] };
  vi.mocked(api).mockImplementation(async path => path.includes("/reviews") ? noReviews : { ...result, plan: draft });
  openProject();
  const order = await screen.findByRole("list", { name: "Migration order" });
  expect(order.firstElementChild?.textContent).toContain("Inventory");
  expect(order.lastElementChild?.textContent).toContain("Orders");
});
