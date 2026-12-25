import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Link, useSearchParams } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import FormatStudio from "./FormatStudio";
vi.mock("@/components/dashboard/StoryFramesPage", () => ({ default: () => null }));

function TestWorkflow() {
  const [params] = useSearchParams();
  return <nav aria-label="Test workflow">{["script","visuals","generate","edit","export"].map(stage=>{const next=new URLSearchParams(params);next.set("stage",stage);return <Link key={stage} to={`?${next}`}>{stage}</Link>;})}</nav>;
}
const visit = (stage:string) => fireEvent.click(screen.getByRole("navigation",{name:"Test workflow"}).querySelector(`a[href*="stage=${stage}"]`)!);

function chooseVideoType(name: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Video type" }), { key: "ArrowDown" });
  fireEvent.click(screen.getByRole("option", { name: new RegExp(name) }));
}

// Radix scrolls the selected option into view when the dropdown opens.
HTMLElement.prototype.scrollIntoView ??= () => {};


const db = vi.hoisted(() => ({
  invoke:vi.fn(), insert: vi.fn(), range: vi.fn(), eq: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => db, functions:{invoke:db.invoke} } }));
vi.mock("./CharacterFilm", () => ({ default: () => null }));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });
// jsdom has no canvas; the look previews are not under test here.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

it("offers animation looks only for Data Animation and saves the picked one on the video", async () => {
  db.range.mockResolvedValue({ data: [], count: 0 });
  db.invoke.mockResolvedValue({data:{voices:[]}});
  db.insert.mockResolvedValue({ error: null });
  render(<MemoryRouter initialEntries={["/?format=data&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  visit("visuals");
  expect(screen.getByRole("radio", { name: /Automatic mix/ })).toHaveAttribute("aria-checked", "true");
  fireEvent.click(screen.getByRole("radio", { name: /Network/ }));
  visit("generate");
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Telecom" } });
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Growth of telecom"}});
  fireEvent.click(screen.getByRole("button", { name: "Generate video" }));
  await waitFor(() => expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ format: "data", data_look: "network" })));
  cleanup();
  render(<MemoryRouter initialEntries={["/?format=maps&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  expect(screen.queryByRole("radiogroup", { name: "Animation look" })).toBeNull();
});

it("filters whiteboard image types and submits the selected style and transition", async () => {
  db.range.mockResolvedValue({ data: [], count: 0 });
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.insert.mockResolvedValue({ error: null });
  render(<MemoryRouter initialEntries={["/?format=whiteboard&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Whiteboard test" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain the setup" } });
  visit("visuals");
  expect(screen.getByRole("button", { name: "Classic whiteboard clipart" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Scene transitions")).toHaveValue("auto");
  fireEvent.click(screen.getByRole("button", { name: "Realistic & 3D" }));
  expect(screen.queryByRole("button", { name: "Charcoal drawing" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Search image types"), { target: { value: "hyper" } });
  const preset = screen.getByRole("button", { name: "Hyper-realistic studio photo" });
  fireEvent.click(preset);
  expect(preset).toHaveAttribute("aria-pressed", "true");
  fireEvent.change(screen.getByLabelText("Scene transitions"), { target: { value: "iris_reveal" } });
  visit("generate");
  expect(screen.getByRole("region", { name: "Draft summary" })).toHaveTextContent("Hyper-realistic studio photo");
  fireEvent.click(screen.getByRole("button", { name: "Generate video" }));
  await waitFor(() => expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
    whiteboard_style: "hyper-realistic", whiteboard_transition: "iris_reveal",
  })));
});

it.each([
  ["Silhouette Animation", "silhouette", "Sunlight", "studio"],
  ["Paper Cutout", "papercut", "Saving money", "finance"],
  ["Motion Graphics", "motiongraphics", "Seasons", "studio"],
  ["Data Animation", "data", "Population", "studio"],
  ["Whiteboard / Hand Reveal", "whiteboard", "Seasons", "none"],
])("submits the selected %s format and its recommended host", async (label, format, topic, host) => {
  db.range.mockResolvedValue({ data: [], count: 0 });
  db.invoke.mockResolvedValue({data:{voices:[]}});
  db.insert.mockResolvedValue({ error: null });
  render(<MemoryRouter initialEntries={["/?format=illustrated&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  chooseVideoType(label);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  " + topic + "  " } });
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Explain with concrete examples"}});
  fireEvent.click(screen.getByRole("button", { name: "Generate video" }));
  await waitFor(() => expect(db.insert).toHaveBeenCalledWith({ ...(format==="whiteboard"?{drawing_hand:"white",whiteboard_style:"classic-clipart",whiteboard_transition:"auto"}:{}), ...(format==="data"?{data_look:"mixed"}:{}), id: expect.any(String), prompt:"Explain with concrete examples", music_config:{enabled:true}, topic, format, host, voice:"eleven_default", presenter_mode:format==="whiteboard"?"voice_only":"illustrated_host", seconds: 60 }));
});

it("refreshes the selected format every five seconds and displays each job state", async () => {
  vi.useFakeTimers();
  let state = "queued";
  db.range.mockImplementation(async () => ({ data: [{ id: "film", topic: "Test film", state, created_at: new Date().toISOString() }], count: 1 }));
  db.invoke.mockResolvedValue({data:{voices:[]}});
  render(<MemoryRouter initialEntries={["/?format=data&stage=generate"]}><TestWorkflow/><FormatStudio /></MemoryRouter>);
  await act(async () => {});
  expect(screen.getByText(state)).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(4999));
  expect(db.range).toHaveBeenCalledTimes(1);
  for (state of ["running", "attention", "ready"]) {
    await act(() => vi.advanceTimersByTimeAsync(state === "running" ? 1 : 5000));
    expect(screen.getByText(state)).toBeInTheDocument();
  }
  expect(db.eq).toHaveBeenCalledWith("owner_id", "owner");
  expect(db.eq).toHaveBeenCalledWith("format", "data");
});

it("offers only voice only and illustrated host as presenter modes", async () => {
  db.range.mockResolvedValue({data:[],count:0});db.insert.mockResolvedValue({error:null});db.invoke.mockResolvedValue({data:{voices:[]}});
  render(<MemoryRouter initialEntries={["/?format=data&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  const select = screen.getByLabelText("Presenter mode") as HTMLSelectElement;
  expect(Array.from(select.options).map(option=>option.value)).toEqual(["voice_only","illustrated_host"]);
});

it("persists narrator and highlighted caption settings on the export", async () => {
  db.range.mockResolvedValue({data:[],count:0});db.insert.mockResolvedValue({error:null});db.invoke.mockResolvedValue({data:{voices:[{id:"eleven_Alternate123",name:"Alternate",gender:"female",accent:"US"}]}});
  render(<MemoryRouter initialEntries={["/?format=data&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  expect(screen.queryByText("Kokoro")).toBeNull();
  await screen.findByRole("option",{name:"Alternate · US female",hidden:true});
  fireEvent.change(screen.getByLabelText("Narrator voice"),{target:{value:"eleven_Alternate123"}});
  fireEvent.click(screen.getByLabelText("Enable captions"));
  fireEvent.click(screen.getByLabelText("Burn captions into video"));
  fireEvent.click(screen.getByLabelText("Highlight spoken word"));
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Savings"}});
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Explain with concrete examples"}});
  fireEvent.click(screen.getByRole("button",{name:"Generate video"}));
  await waitFor(()=>expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
    voice:"eleven_Alternate123",caption_config:expect.objectContaining({enabled:true,burnIn:true,highlight:true})
  })));
});
it("switches the whiteboard hand artwork when a male narrator is selected", async () => {
  db.range.mockResolvedValue({data:[],count:0});db.invoke.mockResolvedValue({data:{voices:[{id:"eleven_Test123",name:"Test",gender:"male",accent:"US"}]}});
  render(<MemoryRouter initialEntries={["/?format=whiteboard&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  expect(screen.getByText("Female hand follows the selected narrator voice.")).toBeInTheDocument();
  expect(screen.queryByText("Kokoro")).toBeNull();
  await screen.findByText("Test · US male");
  fireEvent.change(screen.getByLabelText("Narrator voice"),{target:{value:"eleven_Test123"}});
  expect(screen.getByText("Male hand follows the selected narrator voice.")).toBeInTheDocument();
});
it("offers three ideas for a title before submitting",async()=>{
 db.range.mockResolvedValue({data:[],count:0});
 db.invoke.mockImplementation(async (name:string)=>name==="generate-speech"?{data:{voices:[]}}:{data:{title:"Oceans",ideas:["Explore tides","Follow a reef","Meet the deep ocean"]}});
 render(<MemoryRouter initialEntries={["/?format=illustrated&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
 fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Oceans"}});
 fireEvent.click(screen.getByRole("button",{name:"Generate video"}));
 fireEvent.click(await screen.findByRole("button",{name:"Explore tides"}));
 expect(screen.getByLabelText("Prompt")).toHaveValue("Explore tides");
 expect(db.insert).not.toHaveBeenCalled();
});
it("chooses a title from the prompt and persists the music-off choice",async()=>{
 db.range.mockResolvedValue({data:[],count:0});db.insert.mockResolvedValue({error:null});
 db.invoke.mockImplementation(async (name:string)=>name==="generate-speech"?{data:{voices:[]}}:{data:{title:"Life beneath the waves",ideas:[]}});
 render(<MemoryRouter initialEntries={["/?format=illustrated&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
 fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Explain coral reefs to children"}});
 fireEvent.click(screen.getByLabelText("Generate background music"));
 fireEvent.click(screen.getByRole("button",{name:"Generate video"}));
 await waitFor(()=>expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({topic:"Life beneath the waves",prompt:"Explain coral reefs to children",music_config:{enabled:false}})));
});

it("pages through saved videos and retries a failed job without inserting a new one",async()=>{
  db.range.mockImplementation(async (from:number)=>({data:[{id:from?"other":"failed",topic:"Test film",state:"attention",progress:"Stopped",created_at:new Date().toISOString()}],count:11}));
  db.invoke.mockImplementation(async (name:string)=>name==="generate-speech"?{data:{voices:[]}}:{data:{ok:true}});
  render(<MemoryRouter initialEntries={["/?format=data&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  await screen.findByText("11 videos · Page 1 of 2");
  fireEvent.click(screen.getByRole("button",{name:"Retry"}));
  await waitFor(()=>expect(db.invoke).toHaveBeenCalledWith("explainer-manage",{body:{action:"retry",export_id:"failed"}}));
  expect(db.insert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Next"}));
  await waitFor(()=>expect(db.range).toHaveBeenCalledWith(10,19));
  fireEvent.change(screen.getByLabelText("Videos per page"),{target:{value:"20"}});
  await waitFor(()=>expect(db.range).toHaveBeenCalledWith(0,19));
});

it("asks for themed confirmation before deleting a saved video",async()=>{
  db.range.mockResolvedValue({data:[{id:"saved",topic:"Test film",state:"done",progress:"Ready",created_at:new Date().toISOString()}],count:1});
  db.invoke.mockImplementation(async (name:string)=>name==="generate-speech"?{data:{voices:[]}}:{data:{ok:true}});
  render(<MemoryRouter initialEntries={["/?format=data&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Delete"}));
  expect(screen.getByText("Delete this video?")).toBeInTheDocument();
  expect(db.invoke).not.toHaveBeenCalledWith("explainer-manage",expect.anything());
  fireEvent.click(screen.getByRole("button",{name:"Delete video"}));
  await waitFor(()=>expect(db.invoke).toHaveBeenCalledWith("explainer-manage",{body:{action:"delete",export_id:"saved"}}));
});

it("does not retry an uncertain paid operation without explicit confirmation",async()=>{
  db.range.mockResolvedValue({data:[{id:"uncertain",topic:"Test film",state:"attention",operation:"Generating artwork",created_at:new Date().toISOString()}],count:1});
  db.invoke.mockImplementation(async (name:string)=>name==="generate-speech"?{data:{voices:[]}}:{data:{ok:true}});
  render(<MemoryRouter initialEntries={["/?format=whiteboard&stage=generate"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Retry"}));
  expect(screen.getByText(/previous provider call may already have been charged/i)).toBeInTheDocument();
  expect(db.invoke).not.toHaveBeenCalledWith("explainer-manage",expect.anything());
  fireEvent.click(screen.getByRole("button",{name:"Retry anyway"}));
  await waitFor(()=>expect(db.invoke).toHaveBeenCalledWith("explainer-manage",{body:{action:"retry",export_id:"uncertain",ack_uncertain:true}}));
});


it("shows distinct steps and keeps edited fields while moving through the workflow",async()=>{
  db.range.mockResolvedValue({data:[],count:0});db.invoke.mockResolvedValue({data:{voices:[]}});
  render(<MemoryRouter initialEntries={["/?format=data&stage=script"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  expect(screen.getByRole("heading",{name:"Video brief"})).toBeVisible();
  expect(screen.queryByRole("button",{name:"Generate video"})).toBeNull();
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Saved telecom story"}});
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Explain mobile networks"}});
  visit("visuals");
  expect(screen.getByRole("heading",{name:"Visual direction"})).toBeVisible();
  expect(screen.queryByRole("heading",{name:"Video brief"})).toBeNull();
  fireEvent.click(screen.getByRole("radio",{name:/Network/}));
  visit("generate");
  expect(screen.getByRole("button",{name:"Generate video"})).toBeEnabled();
  expect(screen.queryByRole("combobox",{name:"Visual pacing"})).toBeNull();
  visit("edit");expect(screen.getByRole("heading",{name:"Review & edit"})).toBeVisible();
  visit("export");expect(screen.getByRole("heading",{name:"Delivery settings"})).toBeVisible();
  visit("script");expect(screen.getByLabelText("Title")).toHaveValue("Saved telecom story");
  visit("visuals");expect(screen.getByRole("radio",{name:/Network/})).toHaveAttribute("aria-checked","true");
  expect(db.insert).not.toHaveBeenCalled();
});
