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

it("drafts in worker-sized batches, inserts at the cursor, and saves the edited scene plan only after approval", async () => {
  db.invoke.mockImplementation(async (name, { body }) => {
    if (name !== "generate-script") return { data: { voices: [] } };
    return { data: {
      production: { world: "Telephone network" },
      music_brief: "Instrumental",
      scenes: Array.from({ length: body.sceneCount }, () => ({ line: "Start here and end there.", prompt: "Draw a telephone", label: "Telephone" })),
    } };
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Telecom" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain its growth." } });
  fireEvent.change(screen.getByLabelText("Length"), { target: { value: "180" } });
  fireEvent.click(screen.getByRole("button", { name: "Draft Manuscript" }));
  const narration = await screen.findByLabelText("Scene 1 narration");
  expect(db.insert).not.toHaveBeenCalled();
  const plans = db.invoke.mock.calls.filter(([name]) => name === "generate-script");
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
  expect(payload.scenes[0]).toMatchObject({
    line: "Start [sigh] and end there.",
    prompt: "Draw a telephone",
    production: { world: "Telephone network" },
  });
});

it("stops manuscript drafting without replacing the existing manuscript", async () => {
  let hangNextDraft = false;
  db.invoke.mockImplementation(async (name, options) => {
    if (name !== "generate-script") return { data: { voices: [] } };
    if (hangNextDraft) return new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
    });
    return { data: {
      scenes: Array.from({ length: options.body.sceneCount }, () => ({ line: "Original scene.", prompt: "Draw a telephone", label: "Telephone" })),
    } };
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Telecom" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain its growth." } });
  fireEvent.click(screen.getByRole("button", { name: "Draft Manuscript" }));
  expect(await screen.findByLabelText("Scene 1 narration")).toHaveValue("Original scene.");

  hangNextDraft = true;
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "I started this by mistake." } });
  fireEvent.click(screen.getByRole("button", { name: "Redraft manuscript" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stop drafting" }));

  const redraft = await screen.findByRole("button", { name: "Redraft manuscript" });
  await waitFor(() => expect(redraft).toBeEnabled());
  expect(screen.getByText("Drafting cancelled. Your existing manuscript is unchanged.")).toBeInTheDocument();
  expect(screen.getByLabelText("Scene 1 narration")).toHaveValue("Original scene.");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(db.invoke.mock.calls.filter(([name]) => name === "generate-script")).toHaveLength(2);
});

it("shows real scene progress and word count while later batches are still drafting", async () => {
  let batch = 0;
  db.invoke.mockImplementation(async (name, options) => {
    if (name !== "generate-script") return { data: { voices: [] } };
    batch += 1;
    if (batch > 1) return new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
    });
    return { data: {
      scenes: Array.from({ length: 6 }, () => ({ line: "One two three.", prompt: "Draw a telephone", label: "Telephone" })),
    } };
  });
  render(<MemoryRouter initialEntries={["/?format=illustrated"]}><FormatStudio /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Telecom" } });
  fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Explain its growth." } });
  fireEvent.change(screen.getByLabelText("Length"), { target: { value: "180" } });
  fireEvent.click(screen.getByRole("button", { name: "Draft Manuscript" }));

  const meter = await screen.findByRole("progressbar", { name: "Manuscript drafting progress" });
  await waitFor(() => expect(meter).toHaveAttribute("aria-valuenow", "33"));
  expect(screen.getByText("6 of 18 scenes · 18 words written")).toBeInTheDocument();
  expect(screen.getByText("Writing scenes 7–12 of 18…")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Stop drafting" }));
  expect(await screen.findByText("Drafting stopped. Your completed scenes are kept. Resume drafting to finish the manuscript.")).toBeInTheDocument();
  expect(screen.getByLabelText("Scene 1 narration")).toHaveValue("One two three.");
});

it("auto-saves a completed batch before the next finishes, reopens it, and resumes without rewriting saved scenes", async () => {
  const saved = { id: "project", title: "Telecom", category: "explainer", project_type: "illustrated", progress: "Draft in progress", caption_config: null,
    state: { form: { topic: "Telecom", prompt: "Explain its growth.", seconds: 180 } } };
  db.fetchProject.mockResolvedValue(saved);
  let batch = 0;
  db.invoke.mockImplementation(async (name, options) => {
    if (name !== "generate-script") return { data: { voices: [] } };
    if (++batch > 1) return new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
    });
    return { data: { music_brief: "Instrumental", production: { world: "Telephone network" },
      scenes: Array.from({ length: 6 }, () => ({ line: "Saved opening.", prompt: "Draw a telephone", label: "Telephone" })) } };
  });
  const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/?project=project"]}><FormatStudio /></MemoryRouter>
  </QueryClientProvider>);
  const first = open();
  fireEvent.click(await screen.findByRole("button", { name: "Draft Manuscript" }));
  await waitFor(() => expect(screen.getByText("Writing scenes 7–12 of 18…")).toBeInTheDocument());
  await waitFor(() => expect(db.updateProject).toHaveBeenCalledWith("project", expect.objectContaining({
    state: expect.objectContaining({ form: expect.objectContaining({ manuscript: expect.objectContaining({ scenes: expect.any(Array) }) }) }),
  })));
  const patch = db.updateProject.mock.calls.at(-1)![1];
  expect(patch.state.form.manuscript.scenes).toHaveLength(6);
  expect(patch.state.form.manuscript.musicBrief).toBe("Instrumental");
  expect(screen.getByRole("button", { name: "Stop drafting" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Stop drafting" }));
  await screen.findByRole("button", { name: "Resume drafting" });
  first.unmount();
  db.fetchProject.mockResolvedValue({ ...saved, ...patch });
  db.invoke.mockImplementation(async (name, options) => name === "generate-script" ? { data: {
    scenes: Array.from({ length: options.body.sceneCount }, () => ({ line: "Continued scene.", prompt: "Draw a telephone", label: "Telephone" })),
  } } : { data: { voices: [] } });
  const reopened = open();
  const resume = await screen.findByRole("button", { name: "Resume drafting" });
  expect(screen.getByLabelText("Scene 1 narration")).toHaveValue("Saved opening.");
  fireEvent.click(screen.getByRole("link", { name: "Continue to Visuals" }));
  fireEvent.click(screen.getByRole("link", { name: "Continue to Generate" }));
  expect(screen.getByRole("button", { name: "Generate Video with Manuscript" })).toBeDisabled();
  reopened.unmount();
  open();
  const callsBefore = db.invoke.mock.calls.length;
  fireEvent.click(await screen.findByRole("button", { name: "Resume drafting" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Redraft manuscript" })).toBeEnabled());
  const plans = db.invoke.mock.calls.slice(callsBefore).filter(([name]) => name === "generate-script");
  expect(plans.map(([, options]) => options.body.productionContext.start)).toEqual([6, 12]);
  expect(plans[0][1].body.productionContext.production).toEqual({ world: "Telephone network" });
  expect(screen.getByLabelText("Scene 1 narration")).toHaveValue("Saved opening.");
  expect(screen.getByLabelText("Scene 18 narration")).toHaveValue("Continued scene.");
});

const openProject = (state: Record<string, unknown>, entry = "/?project=project") => {
  db.fetchProject.mockResolvedValue({ id: "project", title: "Telecom", category: "explainer", project_type: "illustrated", progress: "Draft in progress", caption_config: null, state });
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[entry]}><FormatStudio /></MemoryRouter>
  </QueryClientProvider>);
};
const savedScenes = Array.from({ length: 6 }, (_, i) => ({ line: `Line ${i + 1}.`, prompt: `Picture ${i + 1}`, label: `Scene ${i + 1}` }));
const madeVideo = (extra: Record<string, unknown> = {}) => ({ id: "video-1", format: "illustrated", topic: "Telecom", prompt: "Explain its growth.", seconds: 60, state: "attention", progress: "Paused", error: "The picture service stopped.",
  created_at: new Date().toISOString(), output_path: null, voice: "saved-voice", presenter_mode: "voice_only", host: "none", music_config: { enabled: true },
  scenes: savedScenes.map((scene, i) => i < 2 ? { ...scene, saved: true, image: "a.png", audio: "a.mp3", clip_path: "a.mp4" } : scene), ...extra });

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
    : { data: { scenes: Array.from({ length: options.body.sceneCount }, () => ({ line: "A new take.", prompt: "New picture", label: "New" })) } });
  const signature = JSON.stringify(["Telecom", "Explain its growth.", "illustrated", 60, "adaptive", "neutral", null]);
  openProject({ form: { topic: "Telecom", prompt: "Explain its growth.", seconds: 60, manuscript: { signature, scenes: savedScenes } } });
  fireEvent.click(await screen.findByRole("button", { name: "Draft an alternative" }));
  await waitFor(() => expect(screen.getByLabelText("Scene 1 narration")).toHaveValue("A new take."));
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
  fireEvent.click(screen.getByRole("link",{name:"Continue to Visuals"}));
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
  fireEvent.click(screen.getByRole("link",{name:"Continue to Visuals"}));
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
  fireEvent.click(await screen.findByRole("link",{name:"Continue to Generate"}));
  fireEvent.click(within(await screen.findByRole("alertdialog",{name:"Keep the previous version?"})).getByRole("button",{name:"Revert last change"}));
  expect(screen.getByLabelText("Visual pacing")).toHaveValue("adaptive");
  fireEvent.click(screen.getByRole("link",{name:"Continue to Generate"}));
  expect(await screen.findByRole("heading",{level:2,name:"Generate"})).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});
