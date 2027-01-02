import { mockHookReply } from "./hookFixtures";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import FormatStudio from "@/components/explainer/FormatStudio";

const db = vi.hoisted(() => ({
  fetchProject: vi.fn(),
  updateProject: vi.fn().mockResolvedValue(undefined),
  invoke: vi.fn(),
  insert: vi.fn().mockResolvedValue({ error: null }),
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  range: vi.fn().mockResolvedValue({ data: [], count: 0 }),
  in: vi.fn().mockReturnThis(),
  createVersion: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => db, functions: { invoke: db.invoke }, storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "https://example.test/film.mp4" } }) }) } } }));
vi.mock("@/components/dashboard/StoryFramesPage", () => ({ default: () => null }));
vi.mock("@/components/explainer/CharacterFilm", () => ({ default: () => null }));
vi.mock("@/components/explainer/DataLookPicker", () => ({ DataLookPicker: () => null }));
vi.mock("@/components/projects/storyProjects", async (original) => ({
  ...await original<typeof import("@/components/projects/storyProjects")>(),
  fetchProject: db.fetchProject,
  updateProject: db.updateProject,
  createVersion: db.createVersion,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const storyReply = (body: any, line: (index: number) => string) => {
  const hook = mockHookReply(body);
  if (hook) return hook;
  if (body.action === "story_narration") {
    return { narration: Array.from({length: Math.ceil(body.seconds/10)}, (_,i) => line(i)).join(" ") };
  }
  return { production: { world: "Telephone network" }, music_brief: "Instrumental",
    scenes: body.visualLines.map((line:string) => ({ line, prompt: "Draw a telephone", label: "Telephone" })) };
};

it("writes one complete response, reviews it before mapping visuals, and exports the edited words", async () => {
  db.invoke.mockImplementation(async (name, { body }) => {
    if (name !== "generate-script") return { data: { voices: [] } };
    return { data: storyReply(body, i => i ? `Event ${i+1} is still here.` : "Start here and end there.") };
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Telecom" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain its growth." } });
  fireEvent.change(screen.getByLabelText("Length"), { target: { value: "180" } });
  fireEvent.click(screen.getByRole("button", { name: "Draft Manuscript" }));
  const full = await screen.findByLabelText("Full narration") as HTMLTextAreaElement;
  expect(full.value).toContain("Event 18 is still here.");
  expect(screen.getByText("90 words",{exact:true})).toBeVisible();
  const initial = full.value;
  fireEvent.change(full, { target:{value:initial.replace("Start here","Start very slowly here")} });
  expect(screen.getByText("92 words",{exact:true})).toBeVisible();
  fireEvent.change(full, {target:{value:initial}});
  expect(db.insert).not.toHaveBeenCalled();
  expect(db.invoke.mock.calls.filter(([name]) => name === "generate-script").map(([, { body }]) => body.action)).toEqual(["story_hooks","story_hook_review","story_narration"]);
  fireEvent.change(full, { target: { value: full.value.replace("Event 18 is still here.", "The ending is edited now.") } });
  fireEvent.click(screen.getByRole("button", { name: "Approve narration and plan scenes" }));
  await screen.findByLabelText("Scene 18 narration");
  const narration = screen.getByLabelText("Scene 1 narration");
  const calls = db.invoke.mock.calls.filter(([name]) => name === "generate-script");
  expect(calls.map(([, { body }]) => body.action)).toEqual(["story_hooks","story_hook_review","story_narration", undefined, undefined, undefined]);
  const plans = calls.filter(([, { body }]) => body.visualLines);
  expect(plans.map(([, { body }]) => body.productionContext.start)).toEqual([0, 6, 12]);
  expect(plans[1][1].body.productionContext.production).toEqual({ world: "Telephone network" });
  const card = within(narration.closest(".explainer-manuscript-scene") as HTMLElement);
  const textarea = card.getByLabelText("Scene 1 narration") as HTMLTextAreaElement;
  textarea.focus();
  textarea.setSelectionRange(6, 10);
  fireEvent.click(card.getByRole("button", { name: "[sigh]" }));
  expect(textarea).toHaveValue("Start [sigh] and end there.");
  await waitFor(() => expect(textarea.selectionStart).toBe(12));
  expect(within(screen.getByRole("region", { name: "Manuscript review" })).getByText(/89 spoken words/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Continue to Visuals" }));
  fireEvent.click(screen.getByRole("link", { name: "Continue to Generate" }));
  fireEvent.click(screen.getByRole("button", { name: "Generate Video with Manuscript" }));
  await waitFor(() => expect(db.insert).toHaveBeenCalledOnce());
  const payload = db.insert.mock.calls[0][0];
  expect(payload.music_brief).toBe("Instrumental");
  expect(payload.scenes).toHaveLength(18);
  expect(payload.scenes.at(-1).line).toBe("The ending is edited now.");
  expect(payload.story_draft.narration).toContain("Start [sigh] and end there.");
  expect(payload.scenes[0]).toMatchObject({
    line: "Start [sigh] and end there.",
    prompt: "Draw a telephone",
    production: { world: "Telephone network" },
  });
}, 20_000);

it("reviews live full and chapter word counts before planning any long-draft scenes", async () => {
  const outline = {
    hook:"Start with a local telephone.", takeaway:"The network serves more people.",
    voice:{persona:"Reporter",tone:"Curious",rhythm:"Varied",vocabulary:[],avoid:[]}, targetWords:4050,
    chapters:Array.from({length:5},(_,i)=>({title:`Network phase ${i+1}`,beats:["Expand service."],transition:"Continue the rollout.",scenes:36,targetWords:810})),
  };
  let releaseThird: () => void;
  const pauseAtThird = new Promise<void>(resolve=>{ releaseThird=resolve; });
  let firstThird = true;
  db.invoke.mockImplementation(async (name, { body }) => {
    if (name !== "generate-script") return {data:{voices:[]}};
    if (mockHookReply(body)) return {data:mockHookReply(body)};
    if (body.action === "story_outline") return {data:{outline}};
    if (body.action === "story_chapter") {
      if (body.chapterIndex === 2 && firstThird) {
        firstThird = false;
        await pauseAtThird;
        return {data:{error:"Chapter 3 timed out."}};
      }
      return {data:{chapter:{
        text:Array.from({length:36},(_,i)=>`[sigh] Phase ${body.chapterIndex+1} site ${i+1} joined the network.`).join(" "),
        summary:`Covered through phase ${body.chapterIndex+1}.`,openingStrategy:`Phase ${body.chapterIndex+1}`,
      }}};
    }
    throw new Error("Visual planning must wait for approval.");
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain how Nigeria's telecom network grew over time." } });
  fireEvent.change(screen.getByLabelText("Length"), { target: { value: "1800" } });
  fireEvent.click(screen.getByRole("button", { name: "Draft Manuscript" }));
  expect(await screen.findByText("Network phase 2 · 252 words")).toBeVisible();
  let review = within(screen.getByRole("region", {name:"Manuscript review"}));
  expect(review.getByText("504 words",{exact:true})).toBeVisible();
  expect(review.getByText(/504 spoken words/)).toBeVisible();
  expect(review.queryByRole("button",{name:"Approve narration and plan scenes"})).not.toBeInTheDocument();
  releaseThird!();
  expect(await screen.findByRole("alert")).toHaveTextContent("Chapter 3 timed out.");
  expect(review.getByText("504 words",{exact:true})).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Resume drafting"}));
  expect(await screen.findByText("Network phase 5 · 252 words")).toBeVisible();
  review = within(screen.getByRole("region", {name:"Manuscript review"}));
  expect(review.getByText("1,260 words",{exact:true})).toBeVisible();
  expect(review.getByText(/1,260 spoken words/)).toBeVisible();
  expect(review.getByRole("button",{name:"Approve narration and plan scenes"})).toBeEnabled();
  expect(review.queryByLabelText("Scene 1 narration")).not.toBeInTheDocument();
  const requests = db.invoke.mock.calls.filter(([name]) => name === "generate-script" || name === "explainer-ideas").map(([, {body}])=>body);
  expect(requests.slice(0,2).map(body=>body.action)).toEqual(["story_hooks","story_hook_review"]);
  requests.splice(0,2);
  expect(requests.map(body=>body.chapterIndex ?? body.action)).toEqual(["story_outline",0,1,2,2,3,4]);
  expect(requests[0]).toMatchObject({seconds:1800,totalScenes:180,explainerBrief:"Explain how Nigeria's telecom network grew over time."});
  expect(requests[3]).toMatchObject({chapterIndex:2,outline,continuity:{covered:"Covered through phase 2.", openings:[
    {strategy:"Phase 1",words:"phase 1 site 1 joined the"},{strategy:"Phase 2",words:"phase 2 site 1 joined the"},
  ]}});
});

it("stops manuscript drafting without replacing the existing manuscript", async () => {
  let hangNextDraft = false;
  db.invoke.mockImplementation(async (name, options) => {
    if (name !== "generate-script") return { data: { voices: [] } };
    if (hangNextDraft) return new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
    });
    return { data: storyReply(options.body, i => i ? `Original example ${i+1}.` : "Original scene.") };
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Telecom" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain its growth." } });
  fireEvent.click(screen.getByRole("button", { name: "Draft Manuscript" }));
  expect((await screen.findByLabelText("Full narration") as HTMLTextAreaElement).value).toContain("Original scene.");

  hangNextDraft = true;
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "I started this by mistake." } });
  fireEvent.click(screen.getByRole("button", { name: "Redraft manuscript" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stop drafting" }));

  const redraft = await screen.findByRole("button", { name: "Redraft manuscript" });
  await waitFor(() => expect(redraft).toBeEnabled());
  expect(screen.getByText("Drafting cancelled. Your existing manuscript is unchanged.")).toBeInTheDocument();
  expect((screen.getByLabelText("Full narration") as HTMLTextAreaElement).value).toContain("Original scene.");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(db.invoke.mock.calls.filter(([name]) => name === "generate-script")).toHaveLength(4);
});

it("saves and reopens the full narration, then resumes interrupted scene mapping without another prose call", async () => {
  const saved = { id: "project", title: "Telecom", category: "explainer", project_type: "illustrated", progress: "Draft in progress", caption_config: null,
    state: { form: { topic: "Telecom", prompt: "Explain its growth.", seconds: 180 } } };
  db.fetchProject.mockResolvedValue(saved);
  const sceneLine = (i:number) => i ? `The network gained ${i+1} subscribers.` : "Saved opening.";
  db.invoke.mockImplementation(async (name, options) => {
    if (name !== "generate-script") return { data: { voices: [] } };
    if (options.body.productionContext?.start === 6) {
      const manuscript = db.updateProject.mock.lastCall?.[1].state.form.manuscript;
      expect(manuscript.scenes).toHaveLength(6);
      expect(manuscript.story.narration).toContain("The network gained 18 subscribers.");
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
      });
    }
    return { data: storyReply(options.body, sceneLine) };
  });
  const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/?project=project"]}><FormatStudio /></MemoryRouter>
  </QueryClientProvider>);
  const first = open();
  fireEvent.click(await screen.findByRole("button", { name: "Draft Manuscript" }));
  await waitFor(() => expect(db.updateProject.mock.lastCall?.[1].state.form.manuscript.story.narration).toContain("Saved opening."));
  const original = (screen.getByLabelText("Full narration") as HTMLTextAreaElement).value;
  expect(db.updateProject.mock.lastCall?.[1].state.form.manuscript.scenes).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Approve narration and plan scenes" }));
  await screen.findByText("Planning scenes 7–12 of 18…");
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33");
  const patch = db.updateProject.mock.lastCall![1];
  fireEvent.click(screen.getByRole("button", { name: "Stop scene planning" }));
  await screen.findByText("Scene planning stopped. Your narration and completed scene guides are saved.");
  first.unmount();

  db.fetchProject.mockResolvedValue({ ...saved, ...patch });
  db.invoke.mockImplementation(async (name, options) => name === "generate-script"
    ? { data: storyReply(options.body, sceneLine) } : { data: { voices: [] } });
  open();
  const callsBefore = db.invoke.mock.calls.length;
  expect(await screen.findByLabelText("Full narration")).toHaveValue(original);
  fireEvent.click(await screen.findByRole("button", { name: "Resume scene planning" }));
  expect(await screen.findByLabelText("Scene 18 narration")).toHaveValue("The network gained 18 subscribers.");
  const calls = db.invoke.mock.calls.slice(callsBefore).filter(([name]) => name === "generate-script");
  expect(calls.map(([, { body }]) => body.productionContext.start)).toEqual([6, 12]);
  expect(calls.every(([, { body }]) => !body.action)).toBe(true);
  expect(screen.getByLabelText("Scene 1 narration")).toHaveValue("Saved opening.");
},10000);

const openProject = (state: Record<string, unknown>, entry = "/?project=project", format: string | null = "illustrated") => {
  db.fetchProject.mockResolvedValue({ id: "project", title: "Telecom", category: "explainer", project_type: format, progress: "Draft in progress", caption_config: null, state });
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[entry]}><FormatStudio /></MemoryRouter>
  </QueryClientProvider>);
};
const savedScenes = Array.from({ length: 6 }, (_, i) => ({ line: `Line ${i + 1}.`, prompt: `Picture ${i + 1}`, label: `Scene ${i + 1}` }));
const madeVideo = (extra: Record<string, unknown> = {}) => ({ id: "video-1", format: "illustrated", topic: "Telecom", prompt: "Explain its growth.", seconds: 60, state: "attention", progress: "Paused", error: "The picture service stopped.",
  created_at: new Date().toISOString(), output_path: null, voice: "saved-voice", presenter_mode: "voice_only", host: "none", music_config: { enabled: true },
  scenes: savedScenes.map((scene, i) => i < 2 ? { ...scene, saved: true, image: "a.png", audio: "a.mp3", clip_path: "a.mp4" } : scene), ...extra });

it("still offers the format picker for a legacy project with no saved type", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  openProject({}, "/?project=project", null);
  expect(await screen.findByRole("heading", { name: "Choose the explainer type" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { level: 2, name: "Script" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /^Whiteboard/ }));
  expect(await screen.findByRole("heading", { level: 2, name: "Script" })).toBeInTheDocument();
  expect(db.updateProject).toHaveBeenCalledWith("project", { project_type: "whiteboard" });
});

it("always opens a project on Script, without a list of other video types, and keeps its saved choices", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  const view = openProject({ stage: "visuals", form: { topic: "Telecom", prompt: "", seconds: 60, voice: "saved-voice", mode: "illustrated_host", host: "finance", music: false } });
  // The project was left on Visuals; it still opens on Script.
  expect(await screen.findByRole("heading", { level: 2, name: "Script" })).toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Video type" })).toBeNull();
  expect(screen.getByLabelText("Host")).toHaveValue("finance");
  expect(screen.getByLabelText("Generate background music")).not.toBeChecked();

  fireEvent.change(screen.getByLabelText("Host"), { target: { value: "studio" } });
  fireEvent.click(screen.getByLabelText("Generate background music"));
  // Leaving the page writes what is still waiting.
  view.unmount();
  await waitFor(() => expect(db.updateProject).toHaveBeenLastCalledWith("project", expect.objectContaining({
    state: expect.objectContaining({ form: expect.objectContaining({ voice: "saved-voice", mode: "illustrated_host", host: "studio", music: true }) }),
  })));
});

it("shows only the project's own video, with its saved details and what Retry reuses, and opens it in the editor on Script", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.range.mockResolvedValue({ data: [madeVideo()], count: 1 });
  openProject({ form: { topic: "Telecom", prompt: "Explain its growth.", seconds: 60 }, video: { ids: ["video-1"], signature: "" } }, "/?project=project&stage=generate");
  const card = await screen.findByRole("article", { name: "Video: Telecom" });
  expect(db.in).toHaveBeenCalledWith("id", ["video-1"]);
  expect(db.eq).not.toHaveBeenCalledWith("format", "illustrated");
  expect(within(card).getByText("Retry reuses 2 finished scenes and finishes the other 4.")).toBeInTheDocument();

  fireEvent.click(within(card).getByRole("button", { name: "View details" }));
  const details = await screen.findByRole("dialog", { name: "Video details" });
  expect(within(details).getByRole("img", { name: "Video placeholder" })).toBeInTheDocument();
  expect(within(details).getByText("The picture service stopped.")).toBeInTheDocument();
  expect(within(within(details).getByRole("region", { name: "Saved manuscript" })).getByText("Line 6.")).toBeInTheDocument();
  expect(within(within(details).getByRole("region", { name: "Saved scene visual guides" })).getByText("Picture 6")).toBeInTheDocument();

  fireEvent.click(within(details).getByRole("button", { name: "Open in editor" }));
  expect(await screen.findByRole("heading", { level: 2, name: "Script" })).toBeInTheDocument();
  expect(screen.getByLabelText("Scene 6 narration")).toHaveValue("Line 6.");
});

it("asks before a changed draft replaces the project's video and keeps the previous version as a separate project", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.range.mockResolvedValue({ data: [madeVideo({ state: "done", output_path: "owner/video-1/final.mp4", error: null })], count: 1 });
  db.createVersion.mockResolvedValue({ id: "copy", title: "Telecom-2" });
  const view = openProject({ form: { topic: "Telecom", prompt: "Explain its growth.", seconds: 60 }, video: { ids: ["video-1"], signature: "" } }, "/?project=project&stage=visuals");
  await waitFor(() => expect(db.in).toHaveBeenCalled());
  // Nothing changed yet: moving on does not ask.
  await screen.findByRole("link", { name: "Continue to Generate" });
  fireEvent.change(screen.getByLabelText("Visual pacing"), { target: { value: "fast" } });
  fireEvent.click(screen.getByRole("link", { name: "Continue to Generate" }));
  const dialog = await screen.findByRole("alertdialog", { name: "Keep the previous version?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Keep previous version separate" }));
  await waitFor(() => expect(db.createVersion).toHaveBeenCalledWith(expect.objectContaining({
    title: "Telecom", project_type: "illustrated",
    state: expect.objectContaining({ video: { ids: ["video-1"], signature: "" }, form: expect.objectContaining({ pacing: "adaptive", topic: "Telecom" }) }),
  })));
  expect(await screen.findByText(/kept as “Telecom-2” in Projects/)).toBeInTheDocument();
  expect(await screen.findByRole("heading", { level: 2, name: "Generate" })).toBeInTheDocument();
  expect(db.invoke).not.toHaveBeenCalledWith("explainer-manage", expect.anything());
  view.unmount();
  // This project continues with the change and no longer holds the earlier video.
  await waitFor(() => expect(db.updateProject).toHaveBeenLastCalledWith("project", expect.objectContaining({
    state: expect.objectContaining({ video: { ids: [], signature: "" }, form: expect.objectContaining({ pacing: "fast" }) }),
  })));
});

it("keeps the current script as an alternative while drafting another", async () => {
  db.invoke.mockImplementation(async (name, options) => name !== "generate-script" ? { data: { voices: [] } }
    : { data: storyReply(options.body, i => i ? `Take ${i+1} on the topic.` : "A new take.") });
  const signature = JSON.stringify(["Telecom", "Explain its growth.", "illustrated", 60, "adaptive", "neutral", null]);
  openProject({ form: { topic: "Telecom", prompt: "Explain its growth.", seconds: 60, manuscript: { signature, scenes: savedScenes } } });
  fireEvent.click(await screen.findByRole("button", { name: "Draft an alternative" }));
  await waitFor(() => expect((screen.getByLabelText("Full narration") as HTMLTextAreaElement).value).toContain("A new take."));
  const kept = within(screen.getByRole("region", { name: "Alternative scripts" }));
  expect(kept.getByText(/Alternative 1 · 6 scenes/)).toBeInTheDocument();
  fireEvent.click(kept.getByRole("button", { name: "Use this script" }));
  expect(screen.getByLabelText("Scene 1 narration")).toHaveValue("Line 1.");
});

it("reverts a changed video draft, preserves progress and stops asking on Continue and Generate", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.range.mockResolvedValue({ data: [madeVideo()], count: 1 });
  const signature=JSON.stringify(["Telecom","Explain its growth.","illustrated",60,"adaptive","neutral",null]);
  const view=openProject({form:{topic:"Telecom",prompt:"Explain its growth.",seconds:60,manuscript:{signature,scenes:savedScenes}},video:{ids:["video-1"],signature:""}});
  const narration=await screen.findByLabelText("Scene 1 narration");
  fireEvent.change(narration,{target:{value:"Changed narration."}});
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Changed brief."}});
  expect(screen.getByRole("button",{name:"Continue to Visuals"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Review changes"}));
  const dialog=await screen.findByRole("alertdialog",{name:"Keep the previous version?"});
  fireEvent.click(within(dialog).getByRole("button",{name:"Revert last change"}));
  expect(narration).toHaveValue("Line 1.");
  expect(screen.getByLabelText("Prompt")).toHaveValue("Explain its growth.");
  fireEvent.click(screen.getByRole("link",{name:"Continue to Visuals"}));
  expect(await screen.findByRole("heading",{level:2,name:"Visuals"})).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link",{name:"Continue to Generate"}));
  expect(await screen.findByRole("heading",{level:2,name:"Generate"})).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Generate Video with Manuscript"}));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(db.insert).not.toHaveBeenCalled();
  expect(db.createVersion).not.toHaveBeenCalled();
  expect(db.invoke.mock.calls.filter(([name])=>name==="generate-script"||name==="explainer-manage")).toHaveLength(0);
  view.unmount();
  await waitFor(()=>expect(db.updateProject).toHaveBeenLastCalledWith("project",expect.objectContaining({state:expect.objectContaining({video:expect.objectContaining({ids:["video-1"]}),form:expect.objectContaining({prompt:"Explain its growth."})})})));
});

it("restores a manuscript's earlier brief without redrafting and recognizes manual undo", async () => {
  db.invoke.mockResolvedValue({data:{voices:[]}});
  db.range.mockResolvedValue({data:[],count:0});
  const signature=JSON.stringify(["Telecom","Explain its growth.","illustrated",60,"adaptive","neutral",null]);
  openProject({form:{topic:"Telecom",prompt:"Explain its growth.",seconds:60,manuscript:{signature,scenes:savedScenes}}});
  const prompt=await screen.findByLabelText("Prompt");
  fireEvent.change(prompt,{target:{value:"Different brief"}});
  expect(screen.getByRole("button",{name:"Continue to Visuals"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Review changes"}));
  fireEvent.click(within(await screen.findByRole("alertdialog",{name:"Your brief changed"})).getByRole("button",{name:"Revert last change"}));
  expect(prompt).toHaveValue("Explain its growth.");
  fireEvent.change(prompt,{target:{value:"Different brief"}});
  fireEvent.change(prompt,{target:{value:" Explain its growth. "}});
  fireEvent.click(screen.getByRole("link",{name:"Continue to Visuals"}));
  expect(await screen.findByRole("heading",{level:2,name:"Visuals"})).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(db.invoke.mock.calls.filter(([name])=>name==="generate-script")).toHaveLength(0);
});

it("recovers a previously changed legacy draft from its saved video when no clean snapshot exists", async () => {
  db.invoke.mockResolvedValue({data:{voices:[]}});
  db.range.mockResolvedValue({data:[madeVideo()],count:1});
  openProject({form:{topic:"Changed title",prompt:"Changed brief",seconds:180,pacing:"fast"},video:{ids:["video-1"],signature:"legacy-video-signature"}});
  fireEvent.click(await screen.findByRole("link",{name:"Continue to Visuals"}));
  fireEvent.click(within(await screen.findByRole("alertdialog",{name:"Keep the previous version?"})).getByRole("button",{name:"Revert last change"}));
  expect(screen.getByLabelText("Title")).toHaveValue("Telecom");
  expect(screen.getByLabelText("Prompt")).toHaveValue("Explain its growth.");
  expect(screen.getByLabelText("Scene 6 narration")).toHaveValue("Line 6.");
  fireEvent.click(screen.getByRole("link",{name:"Continue to Visuals"}));
  expect(await screen.findByRole("heading",{name:"Visuals",level:2})).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

it("keeps the clean video snapshot across reopening and detects visual directions, but not manual undo", async () => {
  db.invoke.mockResolvedValue({data:{voices:[]}});
  db.range.mockResolvedValue({data:[madeVideo()],count:1});
  const signature=JSON.stringify(["Telecom","Explain its growth.","illustrated",60,"adaptive","neutral",null]);
  const view=openProject({form:{topic:"Telecom",prompt:"Explain its growth.",seconds:60,manuscript:{signature,scenes:savedScenes}},video:{ids:["video-1"],signature:""}});
  const narration=await screen.findByLabelText("Scene 1 narration");
  fireEvent.change(narration,{target:{value:"Changed."}});
  fireEvent.change(narration,{target:{value:" Line 1. "}});
  fireEvent.click(screen.getByRole("link",{name:"Continue to Visuals"}));
  expect(await screen.findByRole("heading",{level:2,name:"Visuals"})).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Visual pacing"),{target:{value:"fast"}});
  view.unmount();
  const saved=db.updateProject.mock.calls.at(-1)![1].state;
  expect(saved.video.baseline.form.pacing).toBe("adaptive");
  openProject(saved,"/?project=project&stage=visuals");
  expect(await screen.findByRole("button",{name:"Continue to Generate"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Review changes"}));
  fireEvent.click(within(await screen.findByRole("alertdialog",{name:"Keep the previous version?"})).getByRole("button",{name:"Revert last change"}));
  expect(screen.getByLabelText("Visual pacing")).toHaveValue("adaptive");
  fireEvent.click(screen.getByRole("link",{name:"Continue to Generate"}));
  expect(await screen.findByRole("heading",{level:2,name:"Generate"})).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});


it("shows saved whiteboard choices in Video details and reverts changes to both settings", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.range.mockResolvedValue({ data: [madeVideo({ format: "whiteboard", whiteboard_style: "bw-photo", whiteboard_transition: "soft_dissolve" })], count: 1 });
  const state = { form: { topic: "Telecom", prompt: "Explain its growth.", seconds: 60,
    whiteboardStyle: "bw-photo", whiteboardTransition: "soft_dissolve" }, video: { ids: ["video-1"], signature: "" } };
  const view = openProject(state, "/?project=project", "whiteboard");
  await screen.findByRole("link", { name: "Continue to Visuals" });
  fireEvent.click(screen.getByRole("link", { name: "Continue to Visuals" }));
  expect(screen.getByRole("button", { name: "Black & white studio photo" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Scene transitions")).toHaveValue("soft_dissolve");
  fireEvent.click(screen.getByRole("link", { name: "Continue to Generate" }));
  const card = await screen.findByRole("article", { name: "Video: Telecom" });
  fireEvent.click(within(card).getByRole("button", { name: "View details" }));
  const details = await screen.findByRole("dialog", { name: "Video details" });
  expect(details).toHaveTextContent("Black & white studio photo");
  expect(details).toHaveTextContent("Soft dissolve");
  fireEvent.click(within(details).getByRole("button", { name: "Close" }));
  fireEvent.click(within(screen.getByRole("region", { name: "Draft summary" })).getAllByRole("link", { name: "Edit in Visuals" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Charcoal drawing" }));
  fireEvent.change(screen.getByLabelText("Scene transitions"), { target: { value: "cut" } });
  fireEvent.click(screen.getByRole("link", { name: "Continue to Generate" }));
  const dialog = await screen.findByRole("alertdialog", { name: "Keep the previous version?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Revert last change" }));
  expect(screen.getByRole("button", { name: "Black & white studio photo" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Scene transitions")).toHaveValue("soft_dissolve");
  view.unmount();
  await waitFor(() => expect(db.updateProject).toHaveBeenLastCalledWith("project", expect.objectContaining({
    state: expect.objectContaining({ form: expect.objectContaining({ whiteboardStyle: "bw-photo", whiteboardTransition: "soft_dissolve" }) }),
  })));
}, 10_000);

it("shows the saved hook, switches a runner-up without requests, and uses two requests for a new weak style", async()=>{
  const {hookCandidates,hookRatings} = await import("./hookFixtures");
  const {gateHook} = await import("../../supabase/functions/_shared/hookIntelligence");
  const candidates = hookCandidates.map((candidate,i)=>gateHook({...candidate,openingNarration:`A train stops at station ${i+1}.`},hookRatings(),1));
  const signature = JSON.stringify(["Telecom","Explain its growth.","illustrated",60,"adaptive","neutral",null]);
  db.invoke.mockImplementation(async (name,{body})=>name==="generate-script"
    ? {data:body.action==="story_hook_review"?{reviews:[hookRatings(72)]}:mockHookReply(body)}
    : {data:{voices:[]}});
  const view=openProject({form:{topic:"Telecom",prompt:"Explain its growth.",seconds:60,manuscript:{
    signature,scenes:[{...savedScenes[0],line:candidates[0].openingNarration},...savedScenes.slice(1)],
    story:{narration:[candidates[0].openingNarration,...savedScenes.slice(1).map(scene=>scene.line)].join(" "),
      hookPlan:{selected:candidates[0],candidates}},
  }}});
  const report=await screen.findByRole("region",{name:"Hook Quality Report"});
  expect(within(report).getByText("92/100 · Excellent")).toBeVisible();
  expect(within(report).queryByText("This opening is likely weak.")).not.toBeInTheDocument();
  fireEvent.change(within(report).getByLabelText("Change hook style"),{target:{value:candidates[1].strategy}});
  expect(within(report).getByText(candidates[1].openingNarration)).toBeVisible();
  expect(screen.getByLabelText("Scene 2 narration")).toHaveValue(savedScenes[1].line);
  expect(db.invoke.mock.calls.filter(([name])=>name==="generate-script")).toHaveLength(0);
  fireEvent.change(within(report).getByLabelText("Change hook style"),{target:{value:"Prediction"}});
  expect(await within(report).findByText("This opening is likely weak.")).toBeVisible();
  expect(db.invoke.mock.calls.filter(([name])=>name==="generate-script").map(([,request])=>request.body.action))
    .toEqual(["story_hooks","story_hook_review"]);
  expect(db.insert).not.toHaveBeenCalled();
  view.unmount();
});

it("grounds manuscript drafting only after the user adds dated research to the brief", async () => {
  const result = {title:"Water supply report",summary:"The report gives a measured change.",url:"https://reports.example/water",
    source_domain:"reports.example",published_date:"2026-12-20",evidence_type:"report"};
  const fetched_at = "2026-12-29T18:00:00.000Z";
  db.invoke.mockImplementation(async (name,{body}) => {
    if (name==="social-intelligence") return {data:{results:[result],cached:false,fetched_at}};
    if (name==="generate-script") return {data:storyReply(body, i=>`This is section ${i+1}.`)};
    return {data:{voices:[]}};
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Water supply"}});
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Explain the water supply."}});
  fireEvent.click(screen.getByRole("button",{name:"Research"}));
  const modal=within(screen.getByRole("dialog"));
  expect(modal.getByLabelText("Topic to search")).toHaveValue("Water supply");
  expect(db.invoke.mock.calls.filter(([name])=>name==="social-intelligence")).toHaveLength(0);
  fireEvent.click(modal.getByRole("button",{name:"Search"}));
  fireEvent.click(await modal.findByRole("checkbox",{name:"Select Water supply report"}));
  fireEvent.click(modal.getByRole("button",{name:"Add selected to brief"}));
  expect(screen.getByLabelText("Prompt")).toHaveValue("Explain the water supply.");
  fireEvent.click(screen.getByRole("button",{name:"Draft Manuscript"}));
  await screen.findByLabelText("Full narration");
  const request=db.invoke.mock.calls.find(([name,{body}])=>name==="generate-script" && body.action==="story_narration");
  expect(request?.[1].body.researchNotes).toEqual([{...result,fetched_at}]);
});

it("keeps full-depth text and the remainder separately from the editable video cut", async () => {
  const remainder = "The second concept has its own extended explanation.";
  const source = "Here is the first concept. " + remainder;
  const narration = "Here is the first concept. Next, we will unpack the second.";
  db.invoke.mockImplementation(async (name,{body})=>{
    if (name!=="generate-script") return {data:{voices:[]}};
    if (body.action==="story_full_scope") return {data:{narration:source}};
    if (body.action==="story_excerpt") return {data:{narration,remainder}};
    return {data:{scenes:body.visualLines.map((line:string)=>({line,label:"Concept",prompt:"Illustrate a concept"}))}};
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  expect(screen.getByLabelText("Narration mode")).toHaveValue("time_bound");
  fireEvent.change(screen.getByLabelText("Narration mode"),{target:{value:"full_scope"}});
  fireEvent.change(screen.getByLabelText("Length"),{target:{value:"30"}});
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Explain a concept"}});
  fireEvent.click(screen.getByRole("button",{name:"Draft Manuscript"}));
  const spoken = await screen.findByLabelText("Video narration");
  expect(spoken).toHaveValue(narration);
  expect(screen.getByLabelText("Full-scope manuscript")).toHaveValue(source);
  expect(screen.getByLabelText("Saved remainder")).toHaveValue(remainder);
  fireEvent.change(spoken,{target:{value:"Here is the first concept."}});
  fireEvent.click(screen.getByRole("button",{name:"Approve narration and plan scenes"}));
  await screen.findByLabelText("Scene 1 narration");
  const calls = db.invoke.mock.calls.filter(([name])=>name==="generate-script").map(([,request])=>request.body);
  expect(calls[0]).toMatchObject({action:"story_full_scope"});
  expect(calls[0]).not.toHaveProperty("seconds");
  expect(calls[1]).toMatchObject({action:"story_excerpt",seconds:30,fullScopeNarration:source});
  expect(calls[2].visualLines).toEqual(["Here is the first concept."]);
  expect(screen.getByLabelText("Saved remainder")).toHaveValue(remainder);
});

it("regenerates completed guides without rewriting edited speech or losing a plan on failure",async()=>{
  let fail=true;
  db.invoke.mockImplementation(async(name,{body})=>{
    if(name!=="generate-script")return {data:{voices:[]}};
    if(body.previousVisuals){
      if(fail && body.productionContext.start>0)return {data:{error:"Planning interrupted"}};
      return {data:{scenes:body.visualLines.map((line:string)=>({line,label:"New shot",prompt:"New composition"}))}};
    }
    return {data:storyReply(body,i=>"A complete explanation of step "+(i+1)+".")};
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio/></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"A process"}});
  fireEvent.change(screen.getByLabelText("Length"),{target:{value:"180"}});
  fireEvent.click(screen.getByRole("button",{name:"Draft Manuscript"}));
  fireEvent.click(await screen.findByRole("button",{name:"Approve narration and plan scenes"}));
  fireEvent.change(await screen.findByLabelText("Scene 2 narration"),{target:{value:"変更した説明です。"}});
  const regenerate=()=>screen.getByRole("button",{name:"Regenerate visuals"});
  expect(regenerate()).toBeEnabled();
  fireEvent.click(screen.getByRole("link",{name:"Continue to Visuals"}));
  fireEvent.click(regenerate());
  await screen.findByText("Planning interrupted");
  expect(screen.queryAllByText("New composition")).toHaveLength(0);
  fail=false;
  fireEvent.click(regenerate());
  await waitFor(()=>expect(screen.getAllByText("New composition").length).toBeGreaterThanOrEqual(18));
  expect(regenerate()).toBeEnabled();
  const requests=db.invoke.mock.calls.map(([,args])=>args.body).filter(body=>body?.previousVisuals);
  expect(requests.map(b=>b.productionContext.start)).toEqual([0,6,0,6,12]);
  expect(requests[2].visualLines[1]).toBe("変更した説明です。");
  expect(screen.getByLabelText("Scene 2 narration")).toHaveValue("変更した説明です。");
  expect(screen.getByText("Alternative scripts you kept")).toBeInTheDocument();
  expect(db.insert).not.toHaveBeenCalled();
},20000);
