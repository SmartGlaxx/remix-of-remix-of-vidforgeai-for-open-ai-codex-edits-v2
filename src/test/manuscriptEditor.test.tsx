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
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => db, functions: { invoke: db.invoke } } }));
vi.mock("@/components/dashboard/StoryFramesPage", () => ({ default: () => null }));
vi.mock("@/components/explainer/CharacterFilm", () => ({ default: () => null }));
vi.mock("@/components/explainer/DataLookPicker", () => ({ DataLookPicker: () => null }));
vi.mock("@/components/projects/storyProjects", async (original) => ({
  ...await original<typeof import("@/components/projects/storyProjects")>(),
  fetchProject: db.fetchProject,
  updateProject: db.updateProject,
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
  expect(screen.getByText(/89 spoken words/)).toBeInTheDocument();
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

it("reopens a project on the step it was left on with its saved voice, host and music choices, and saves changes to them", async () => {
  db.invoke.mockResolvedValue({ data: { voices: [] } });
  db.fetchProject.mockResolvedValue({ id: "project", title: "Telecom", category: "explainer", project_type: "illustrated", progress: "Draft in progress", caption_config: null,
    state: { stage: "visuals", form: { topic: "Telecom", prompt: "", seconds: 60, voice: "saved-voice", mode: "illustrated_host", host: "finance", music: false } } });
  const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/?project=project"]}><FormatStudio /></MemoryRouter>
  </QueryClientProvider>);
  // No step in the link: the project opens on Visuals, where it was left.
  expect(await screen.findByRole("heading", { level: 2, name: "Visuals" })).toBeInTheDocument();
  expect(screen.getByLabelText("Host")).toHaveValue("finance");
  expect(screen.getByLabelText("Generate background music")).not.toBeChecked();

  fireEvent.change(screen.getByLabelText("Host"), { target: { value: "studio" } });
  fireEvent.click(screen.getByLabelText("Generate background music"));
  fireEvent.click(screen.getByRole("link", { name: "Continue to Generate" }));
  // Leaving the page writes what is still waiting.
  view.unmount();
  await waitFor(() => expect(db.updateProject).toHaveBeenLastCalledWith("project", expect.objectContaining({
    state: expect.objectContaining({ stage: "generate", form: expect.objectContaining({ voice: "saved-voice", mode: "illustrated_host", host: "studio", music: true }) }),
  })));
});
