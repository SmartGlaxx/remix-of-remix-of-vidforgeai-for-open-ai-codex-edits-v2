import { mockHookReply } from "../../test/hookFixtures";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
  upload:vi.fn(), invoke:vi.fn(), fetchProject: vi.fn(), insert: vi.fn(), range: vi.fn(), eq: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "00000000-0000-4000-8000-000000000001" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => db, functions: { invoke: db.invoke },
  storage: { from: () => ({ upload:db.upload, createSignedUrl: async () => ({ data: { signedUrl: "https://example.test/film.mp4" } }) }) },
} }));
vi.mock("@/components/projects/storyProjects", async original => ({
  ...await original<typeof import("@/components/projects/storyProjects")>(),
  fetchProject: db.fetchProject,
  updateProject: vi.fn().mockResolvedValue(undefined),
}));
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
  const transitions=screen.getByLabelText("Scene transitions");
  for(const direction of ["left","right","up","down"]) expect(within(transitions).getByRole("option",{name:`Slide ${direction}`})).toBeInTheDocument();
  fireEvent.change(transitions, { target: { value: "slide_up" } });
  fireEvent.change(screen.getByLabelText("Board camera"),{target:{value:"zoom_out"}});
  expect(screen.getByLabelText("Board lettering")).toHaveValue("none");
  expect(screen.queryByLabelText("Font family")).toBeNull();
  fireEvent.change(screen.getByLabelText("Board lettering"),{target:{value:"underline"}});
  fireEvent.change(screen.getByLabelText("Font family"),{target:{value:"mono"}});
  fireEvent.change(screen.getByLabelText("Lettering frequency"),{target:{value:"0.25"}});
  fireEvent.click(screen.getByLabelText("Show drawing hand"));
  fireEvent.click(screen.getByLabelText("Draw a border on every board"));
  fireEvent.click(screen.getByLabelText(/Float and bounce/));
  visit("generate");
  expect(screen.getByRole("region", { name: "Draft summary" })).toHaveTextContent("Hyper-realistic studio photo");
  fireEvent.click(screen.getByRole("button", { name: "Generate video" }));
  await waitFor(() => expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
    whiteboard_style: "hyper-realistic", whiteboard_transition: "slide_up",
    whiteboard_options: {camera:"zoom_out",lettering:"underline",showHand:false,border:true,floatObjects:true,fontFamily:"mono",textDensity:.25},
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
  await waitFor(() => expect(db.insert).toHaveBeenCalledWith({ ...(format==="whiteboard"?{drawing_hand:"white",whiteboard_style:"classic-clipart",whiteboard_transition:"auto",whiteboard_options:{camera:"static",floatObjects:false,lettering:"none",showHand:true,border:false,fontFamily:"auto",textDensity:.3}}:{}), ...(format==="data"?{data_look:"mixed"}:{}), id: expect.any(String), prompt:"Explain with concrete examples", music_config:{enabled:true}, topic, format, host, voice:"eleven_default", presenter_mode:format==="whiteboard"?"voice_only":"illustrated_host", seconds: 60 }));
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
  expect(db.eq).toHaveBeenCalledWith("owner_id", "00000000-0000-4000-8000-000000000001");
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
  fireEvent.click(screen.getByLabelText("Narrator voice"));
  fireEvent.click(await screen.findByRole("button",{name:"Alternate"}));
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
  fireEvent.click(screen.getByLabelText("Narrator voice"));
  fireEvent.click(await screen.findByRole("button",{name:"Test"}));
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

it("gates actions and stage links from the brief through narration and scene planning", async () => {
  db.range.mockResolvedValue({ data: [], count: 0 });
  let finishNarration!: (result: { data: { narration: string } }) => void;
  db.invoke.mockImplementation(async (name, { body }) => {
    if (name === "generate-script") {
      const hook=mockHookReply(body);
      if(hook) return {data:hook};
      if (body.action === "story_narration") return new Promise(resolve => { finishNarration = resolve; });
      return { data: { scenes: body.visualLines.map((line: string) => ({ line, prompt: "A telephone", label: "Telephone" })) } };
    }
    return { data: { voices: [] } };
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated&stage=script"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  const action = (name: string) => screen.getByRole("button", { name });
  const go = (name: string) => fireEvent.click(screen.getByRole("link", { name }));
  const expectBlocked = (name: string, hint: string) => {
    const button = action(name);
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(hint);
    expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    fireEvent.click(button);
  };

  expectBlocked("Continue to Visuals", "Enter a title or prompt first.");
  expect(screen.getByRole("heading", { level: 2, name: "Script" })).toBeVisible();
  expect(action("Suggest ideas")).toBeDisabled();
  expect(action("Draft Manuscript")).toBeDisabled();
  expect(action("Draft an alternative")).toBeDisabled();

  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain the history of the telephone" } });
  expect(action("Suggest ideas")).toBeEnabled();
  expect(action("Draft Manuscript")).toBeEnabled();
  expect(action("Draft an alternative")).toBeDisabled();
  fireEvent.click(action("Draft Manuscript"));
  expect(await screen.findByRole("button", { name: "Stop drafting" })).toBeEnabled();
  expect(screen.getByRole("button",{name:/Draft Manuscript|Resume drafting/i})).toBeDisabled();
  expect(action("Draft an alternative")).toBeDisabled();
  expect(action("Suggest ideas")).toBeDisabled();
  expect(screen.getByLabelText("Prompt")).toBeDisabled();
  expectBlocked("Continue to Visuals", "Wait for drafting to finish or stop it.");
  visit("generate");
  expect(screen.getByRole("button",{name:/Generate video(?: with Manuscript)?/i})).toBeDisabled();
  visit("script");

  const narration = "The first telephone connected two rooms. Calls soon travelled across cities. Long-distance lines linked whole countries.";
  await waitFor(()=>expect(finishNarration).toBeTypeOf("function"));
  await act(async () => finishNarration({ data: { narration } }));
  expect(screen.getByLabelText("Full narration")).toHaveValue(narration);
  expect(action("Draft an alternative")).toBeEnabled();
  expect(action("Redraft manuscript")).toBeEnabled();
  expectBlocked("Continue to Visuals", "Approve the narration and finish scene planning in Script.");
  visit("visuals");
  expectBlocked("Continue to Generate", "Approve the narration and finish scene planning in Script.");
  visit("generate");
  expect(action("Generate Video with Manuscript")).toBeDisabled();
  visit("script");
  fireEvent.change(screen.getByLabelText("Full narration"), { target: { value: "   " } });
  expect(action("Approve narration and plan scenes")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Full narration"), { target: { value: narration } });
  fireEvent.click(action("Approve narration and plan scenes"));
  await screen.findByRole("link", { name: "Continue to Visuals" });
  fireEvent.change(screen.getByLabelText("Target platform"), { target: { value: "youtube_shorts" } });
  expect(screen.getByRole("link", { name: "Review active monetization guidance" })).toHaveAttribute("href", "/dashboard/social-readiness?tab=monetization&platform=youtube_shorts");
  go("Continue to Visuals");
  go("Continue to Generate");
  expect(action("Generate Video with Manuscript")).toBeEnabled();
  expect(db.insert).not.toHaveBeenCalled();
},12000);

it("waits for the project video, prevents duplicate renders and unlocks delivery when the output is saved", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.fetchProject.mockResolvedValue({ id: "project", title: "Telecom", category: "explainer", project_type: "illustrated",
    state: { form: { topic: "Telecom", prompt: "Explain its growth." }, video: { ids: ["project-video"], signature: "" } },
    caption_config: null, progress: "Video in production" });
  let loadVideo!: (result: { data: unknown[] }) => void;
  const queued = { id: "project-video", topic: "Telecom", seconds: 60, state: "running", output_path: null,
    created_at: new Date().toISOString(), caption_config: { enabled: true }, scenes: [] };
  db.range.mockImplementation(() => new Promise(resolve => { loadVideo = resolve; }));
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/?project=project&stage=generate"]}>
    <TestWorkflow/><FormatStudio/>
  </MemoryRouter></QueryClientProvider>);

  const generate = await screen.findByRole("button", { name: "Generate video" });
  expect(generate).toBeDisabled();
  expect(generate).toHaveAccessibleDescription("Wait for the project’s video to load.");
  await act(async () => loadVideo({ data: [queued] }));
  expect(generate).toBeDisabled();
  const card = screen.getByRole("article", { name: "Video: Telecom" });
  expect(within(card).queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  expect(within(card).queryByRole("button", { name: "Download MP4" })).not.toBeInTheDocument();
  const edit = screen.getByRole("button", { name: "Continue to Edit" });
  expect(edit).toBeDisabled();
  fireEvent.click(edit);
  expect(screen.getByRole("heading", { name: "Generate", level: 2 })).toBeVisible();
  visit("edit");
  expect(screen.getByRole("button", { name: "Continue to Export" })).toBeDisabled();

  db.range.mockResolvedValue({ data: [{ ...queued, state: "done", output_path: "owner/project-video/final.mp4" }], count: 1 });
  await screen.findByRole("link", { name: "Continue to Export" }, { timeout: 6500 });
  visit("generate");
  expect(screen.getByRole("link", { name: "Edit scenes & music" })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "Continue to Edit" }));
  fireEvent.click(screen.getByRole("link", { name: "Continue to Export" }));
  expect(screen.getByRole("button", { name: "Download MP4" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Download SRT" })).toBeEnabled();
  expect(db.insert).not.toHaveBeenCalled();
}, 10000);


it("submits a custom Explainer runtime and blocks invalid entries", async () => {
  db.range.mockResolvedValue({ data: [], count: 0 });
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.insert.mockResolvedValue({ error: null });
  render(<MemoryRouter initialEntries={["/?format=whiteboard&stage=script"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Rail travel" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain how railway schedules work." } });
  const length = screen.getByRole("combobox", { name: "Length" });
  fireEvent.change(length, { target: { value: "custom" } });
  const input = screen.getByRole("textbox", { name: "Custom length" });
  fireEvent.change(input, { target: { value: "2:70" } });
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByRole("button", { name: /Draft Manuscript/i })).toBeDisabled();
  visit("generate");
  expect(screen.getByRole("button", { name: "Generate video" })).toBeDisabled();
  expect(db.insert).not.toHaveBeenCalled();
  visit("script");
  fireEvent.change(input, { target: { value: "29" } });
  expect(input).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(input, { target: { value: "1801" } });
  expect(input).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(input, { target: { value: "125" } });
  expect(input).toHaveAttribute("aria-invalid", "false");
  fireEvent.change(length, { target: { value: "180" } });
  expect(screen.queryByRole("textbox", { name: "Custom length" })).not.toBeInTheDocument();
  fireEvent.change(length, { target: { value: "custom" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Custom length" }), { target: { value: "2:45" } });
  visit("generate");
  expect(screen.getByText("2 min 45 sec")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Generate video" }));
  await waitFor(() => expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ seconds: 165 })));
});

it("uploads, assigns, and removes a silent motion insert", async () => {
  db.range.mockResolvedValue({data:[],count:0});
  db.invoke.mockResolvedValue({data:{voices:[]}});
  db.upload.mockResolvedValue({error:null});
  render(<MemoryRouter initialEntries={["/?format=whiteboard&stage=visuals"]}><TestWorkflow/><FormatStudio/></MemoryRouter>);
  const input=screen.getByLabelText("Motion clip (optional)");
  fireEvent.change(input,{target:{files:[new File(["bad"],"sample.txt",{type:"text/plain"})]}});
  expect(db.upload).not.toHaveBeenCalled();
  const video=new File(["sample"],"ltx.mp4",{type:"video/mp4"});
  fireEvent.change(input,{target:{files:[video]}});
  expect(await screen.findByLabelText("Play motion clip in scene")).toHaveValue("1");
  expect(db.upload).toHaveBeenCalledWith(expect.stringMatching(/^00000000-0000-4000-8000-000000000001\/whiteboard-motion\/[0-9a-f-]+\.mp4$/),video,{contentType:"video/mp4"});
  fireEvent.change(screen.getByLabelText("Play motion clip in scene"),{target:{value:"2"}});
  expect(screen.getByLabelText("Play motion clip in scene")).toHaveValue("2");
  fireEvent.click(screen.getByRole("button",{name:"Remove motion clip"}));
  expect(screen.queryByLabelText("Play motion clip in scene")).not.toBeInTheDocument();
});
