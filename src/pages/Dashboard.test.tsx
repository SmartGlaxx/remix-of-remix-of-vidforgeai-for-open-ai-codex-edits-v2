import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Link, MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Dashboard from "./Dashboard";
import { supabase } from "@/integrations/supabase/client";

const authUser = vi.hoisted(() => ({ email: "director@example.com", app_metadata: { provider: "email", providers: ["email"] } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: authUser, signOut: vi.fn() }) }));
vi.mock("./Explainer", () => ({ default: () => <div>Explainer test workspace</div> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  functions: { invoke: vi.fn() },
  auth: {
    getUser: vi.fn().mockResolvedValue({ data: { user: authUser }, error: null }),
    updateUser: vi.fn(),
  },
} }));
// Saved projects live in the backend; these tests cover the workspace around them.
vi.mock("@/components/projects/storyProjects", async (original) => ({
  ...await original<typeof import("@/components/projects/storyProjects")>(),
  listProjects: vi.fn().mockResolvedValue({ projects: [], total: 0 }),
  createProject: vi.fn(async (input: { title: string; state?: object }) => ({ id: "saved-project", title: input.title, category: "director", project_type: null, progress: "", updated_at: new Date().toISOString(), state: input.state ?? {}, caption_config: null })),
  updateProject: vi.fn().mockResolvedValue(undefined),
}));
beforeEach(() => {
  localStorage.clear();
  // Film pages only open inside a named, saved film.
  localStorage.setItem("vidforge_active_director_project", "saved-project");
  vi.mocked(supabase.functions.invoke).mockReset();
  Element.prototype.scrollTo = vi.fn();
});
afterEach(cleanup);

it.each([
  ["assets", ["q=book", "type=image", "asset=frame"]],
  ["story-canvas", ["beat=1", "zoom=1.2"]],
  ["projects", ["q=book", "kind=explainer", "view=list"]],
  ["explainer", ["stage=script&q=book", "stage=script&format=data"]],
])("preserves scroll for filters and selections on %s", async (path, queries) => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[`/dashboard/${path}`]}>
    {queries.map((query, index) => <Link key={query} to={`/dashboard/${path}?${query}`}>Change query {index}</Link>)}
    <Dashboard />
  </MemoryRouter></QueryClientProvider>);
  await waitFor(() => expect(Element.prototype.scrollTo).toHaveBeenCalled());
  vi.mocked(Element.prototype.scrollTo).mockClear();
  for (let index = 0; index < queries.length; index++) {
    fireEvent.click(screen.getByRole("link", { name: `Change query ${index}` }));
    expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
  }
});

it("resets scroll when navigating to another page or Explainer step", async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/assets"]}>
    <Link to="/dashboard/explainer?stage=script">Open Explainer script</Link>
    <Link to="/dashboard/explainer?stage=visuals">Open Explainer visuals</Link>
    <Dashboard />
  </MemoryRouter></QueryClientProvider>);
  await waitFor(() => expect(Element.prototype.scrollTo).toHaveBeenCalled());
  vi.mocked(Element.prototype.scrollTo).mockClear();
  fireEvent.click(screen.getByRole("link", { name: "Open Explainer script" }));
  expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
  vi.mocked(Element.prototype.scrollTo).mockClear();
  fireEvent.click(screen.getByRole("link", { name: "Open Explainer visuals" }));
  expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
  expect(Element.prototype.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
});

it("retains the Director draft through navigation and a fresh page load", async () => {
  const first = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/director"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText("Shot description"), { target: { value: "Astronaut crossing Mars" } });
  fireEvent.change(screen.getByLabelText("Start frame (required)"), { target: { value: "https://example.com/start.png" } });
  fireEvent.change(screen.getByLabelText("End frame (required)"), { target: { value: "https://example.com/end.png" } });
  fireEvent.change(screen.getByLabelText("Dialogue"), { target: { value: "We made it." } });
  fireEvent.change(screen.getByText("Duration").closest("label")?.querySelector("select") as HTMLSelectElement, { target: { value: "15" } });
  fireEvent.click(screen.getAllByRole("link", { name: "Edit" })[0]);
  fireEvent.change(await screen.findByLabelText("GPU pool rate"), { target: { value: "3.75" } });
  fireEvent.click(screen.getAllByRole("link", { name: "Generate" })[0]);
  expect(screen.getByLabelText("Shot description")).toHaveValue("Astronaut crossing Mars");
  await waitFor(() => expect(JSON.parse(localStorage.getItem("vidforge_project_state_v1") || "{}").poolRate).toBe(3.75));
  first.unmount();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/director"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByLabelText("Shot description")).toHaveValue("Astronaut crossing Mars");
  expect(screen.getByLabelText("Start frame (required)")).toHaveValue("https://example.com/start.png");
  expect(screen.getByLabelText("End frame (required)")).toHaveValue("https://example.com/end.png");
  expect(screen.getByLabelText("Dialogue")).toHaveValue("We made it.");
});

it("opens Script without the retired Title step and persists script edits", async () => {
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({ scriptSections: [{ section: "Opening", text: "Old scene" }] }));
  const first = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/script"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText("Title / topic"), { target: { value: "A journey home" } });
  fireEvent.change(screen.getByLabelText("Script section 1"), { target: { value: "The traveler arrives at dawn." } });
  first.unmount();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/script"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByLabelText("Title / topic")).toHaveValue("A journey home");
  expect(screen.getByLabelText("Script section 1")).toHaveValue("The traveler arrives at dawn.");
});

it.each([
  ["projects", "Projects"], ["script", "Script"], ["story-canvas", "Story Canvas"],
  ["storyboard", "Storyboard"], ["shot-lab", "Shot Lab"], ["final-cut", "Final cut"],
  ["music", "Music"], ["export", "Export"], ["assets", "Assets"], ["production", "Production"], ["settings", "Settings"],
])("renders the %s page without duplicate top navigation", async (path, title) => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[`/dashboard/${path}`]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByRole("heading", { name: title, level: 2 })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Production steps" })).not.toBeInTheDocument();
  expect(screen.getByRole("navigation", { name: "Director sidebar" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Sequence" })).not.toBeInTheDocument();
});

it("applies the selected accent across pages and retains it on reload", async () => {
  const first = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/settings"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Cyan Ocean blue" }));
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-accent", "cyan");
  fireEvent.click(screen.getAllByRole("link", { name: "Projects" })[0]);
  expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-accent", "cyan");
  first.unmount();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/director"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-accent", "cyan");
});

it("previews each font and applies the selection immediately, across pages and after reload", async () => {
  const first = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/settings"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  const fonts = within(screen.getByRole("group", { name: "Font family" }));
  expect(fonts.getAllByRole("button")).toHaveLength(6);
  expect(fonts.getByRole("button", { name: "Instrument Sans + Inter" })).toHaveAttribute("aria-pressed", "true");
  const sora = fonts.getByRole("button", { name: "Sora" });
  expect(sora).toHaveAttribute("data-font-family", "sora");
  fireEvent.click(sora);
  expect(sora).toHaveAttribute("aria-pressed", "true");
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-font-family", "sora");
  expect(document.documentElement).toHaveAttribute("data-font-family", "sora");
  expect(localStorage.getItem("genvast-director-font-family")).toBe("sora");
  fireEvent.click(screen.getAllByRole("link", { name: "Projects" })[0]);
  expect(await screen.findByRole("heading", { name: "Projects" })).toBeVisible();
  first.unmount();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/settings"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(screen.getByRole("button", { name: "Sora" })).toHaveAttribute("aria-pressed", "true");
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-font-family", "sora");
});

it("generates one custom soundtrack and shares the selection with Final cut", async () => {
  const previous = { id: "prior", segment: "Quiet piano", status: "done", url: "https://example.com/prior.wav" };
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({ soundtrackTracks: [previous] }));
  const invoke = vi.mocked(supabase.functions.invoke);
  invoke.mockResolvedValueOnce({ data: { job_id: "music-job", endpoint_id: "music-endpoint" }, error: null })
    .mockResolvedValueOnce({ data: { status: "COMPLETED", output: { output: {
      url: "https://example.com/score.wav", format: "wav", duration: 17.8,
    } } }, error: null })
    .mockResolvedValueOnce({ data: { url: "https://example.com/saved.wav", rehosted: true, storage_path: "saved.wav" }, error: null });

  const page = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/projects"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(within(screen.getByRole("navigation", { name: "Director sidebar" })).getByRole("link", { name: "Music" }));
  fireEvent.change(await screen.findByLabelText("Music prompt"), { target: { value: "Soft strings and brushed cymbals" } });
  fireEvent.change(screen.getByLabelText("Duration (seconds)"), { target: { value: "18" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate track" }));
  expect(await screen.findByLabelText("Play Custom soundtrack")).toHaveAttribute("src", "https://example.com/saved.wav");
  expect(screen.getByText("17.8s · WAV")).toBeInTheDocument();
  expect(screen.getByLabelText("Play Quiet piano")).toBeInTheDocument();
  expect(invoke).toHaveBeenCalledTimes(3);
  expect(invoke).toHaveBeenNthCalledWith(1, "generate-soundtrack", {
    body: { prompt: "Soft strings and brushed cymbals", duration: 18 },
  });
  expect(invoke).toHaveBeenNthCalledWith(2, "runpod-gateway", {
    body: { action: "status", job_id: "music-job", endpoint_id: "music-endpoint" },
  });
  expect(screen.getByRole("button", { name: "Download Custom soundtrack" })).toBeEnabled();
  const customCard = screen.getByRole("heading", { name: "Custom soundtrack" }).closest("article")!;
  fireEvent.click(within(customCard).getByRole("button", { name: "Add to Final cut" }));
  fireEvent.click(within(screen.getByRole("navigation", { name: "Director sidebar" })).getByRole("link", { name: "Edit" }));
  const selected = await screen.findByLabelText("Sequence soundtrack");
  const project = JSON.parse(localStorage.getItem("vidforge_project_state_v1")!);
  expect(selected).toHaveValue(project.soundtrackTracks[0].id);
  expect(project.soundtrackTracks[0]).toMatchObject({ segment: "Custom soundtrack", format: "wav", duration: 17.8 });
  expect(project.soundtrackTracks[1]).toEqual(previous);
  page.unmount();

  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/music"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Remove from Final cut" }));
  expect(JSON.parse(localStorage.getItem("vidforge_project_state_v1")!).sequenceSoundtrack).toBe("");
});

it("filters saved project components, previews frames, and opens the shot in Shot Lab", async () => {
  const frame = "https://example.com/initial.png";
  const soundtrack = { id: "score", segment: "Gentle score", status: "done", url: "https://example.com/score.wav" };
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({
    topic: "Crossing Mars",
    poolRate: 3.6,
    visualScenes: [{ id: "board", section: "First storyboard", imageUrl: frame, imagePrompt: "Rust-colored dunes at sunrise" }],
    studioClips: [{
      id: "arrival", prompt: "Astronaut steps down", dialogue: "We made it.", firstFrame: frame, lastFrame: "https://example.com/end.png",
      durationSeconds: 8, resolution: "720p", aspectRatio: "16:9", activeTakeIndex: 1,
      takes: [
        { status: "failed", generationSeconds: 5 },
        { tier: "primary", status: "passed", videoUrl: "https://example.com/arrival.mp4", saved: true, generationSeconds: 10 },
      ],
    }],
    studioSequence: { videoUrl: "https://example.com/final.mp4", saved: true, soundtrack, durationSeconds: 8 },
    voiceoverTracks: [{ id: "voice", segment: "Narration", status: "done", url: "https://example.com/voice.mp3" }],
  }));
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/projects"]}><Dashboard /></MemoryRouter></QueryClientProvider>);

  const inspector = within(screen.getByRole("region", { name: "Project Components Breakdown" }));
  expect(inspector.getByText("Export ready")).toBeInTheDocument();
  expect(inspector.getByText("$0.0150")).toBeInTheDocument();
  expect(inspector.getByText("Take 2/2 · LTX-2.5")).toBeInTheDocument();
  expect(inspector.getByText("We made it.")).toBeInTheDocument();
  expect(inspector.getByLabelText("Shot 1 take 2")).toHaveAttribute("controls");
  expect(inspector.getByLabelText("Shot 1 take 2")).toHaveAttribute("src", "https://example.com/arrival.mp4");
  expect(inspector.getByLabelText("Play Gentle score")).toHaveAttribute("controls");
  expect(inspector.getByText("In last export")).toBeInTheDocument();

  const selectTab = (name: string) => fireEvent.mouseDown(inspector.getByRole("tab", { name }), { button: 0, ctrlKey: false });
  selectTab("Images & Storyboard");
  expect(inspector.queryByLabelText("Shot 1 take 2")).not.toBeInTheDocument();
  expect(inspector.queryByLabelText("Play Narration")).not.toBeInTheDocument();
  fireEvent.click(inspector.getByRole("button", { name: /First storyboard/ }));
  const preview = screen.getByRole("dialog", { name: "First storyboard" });
  expect(within(preview).getByRole("img")).toHaveAttribute("src", frame);
  expect(within(preview).getByText("Rust-colored dunes at sunrise")).toBeInTheDocument();
  fireEvent.click(within(preview).getByRole("button", { name: "Close" }));

  selectTab("Soundtracks");
  expect(inspector.getByLabelText("Play Narration")).toHaveAttribute("src", "https://example.com/voice.mp3");
  expect(inspector.queryByRole("button", { name: /First storyboard/ })).not.toBeInTheDocument();
  selectTab("Video Clips");
  expect(inspector.queryByLabelText("Play Narration")).not.toBeInTheDocument();
  fireEvent.click(inspector.getByRole("link", { name: "Open in Shot Lab" }));
  expect(await screen.findByRole("heading", { name: "Shot Lab" })).toBeInTheDocument();
  expect(screen.getByLabelText("Approved take")).toHaveAttribute("src", "https://example.com/arrival.mp4");
});

it("offers next steps when the project has no media", () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/projects"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(screen.getByRole("link", { name: "Generate music for this project" })).toHaveAttribute("href", "/dashboard/music");
  expect(screen.getByRole("link", { name: "Generate shots in Director" })).toHaveAttribute("href", "/dashboard/director");
});

it("opens the missing Create page from dashboard home and keeps project creation explicit", async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByRole("heading", { name: "Create a video" })).toBeInTheDocument();
  const sidebar = within(screen.getByRole("navigation", { name: "Director sidebar" }));
  expect(sidebar.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(screen.getByRole("button", { name: "Story" }));
  expect(screen.queryByRole("button", { name: "Create Data Animation" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Create Character Animation" }));
  expect(screen.getByRole("dialog", { name: "New project" })).toBeInTheDocument();
  expect(screen.getByLabelText("Project name")).toBeInTheDocument();
});

it("opens the director tools from inside their workflow step", async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/storyboard"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: {}, error: null });
  const flow = within(screen.getByRole("navigation", { name: "Video workflow" }));
  expect(flow.getAllByRole("link").map((link) => link.textContent)).toEqual(["01Script", "02Visuals", "03Generate", "04Edit", "05Export"]);
  expect(flow.getByRole("link", { name: "Visuals" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(within(screen.getByRole("navigation", { name: "Visuals tools" })).getByRole("link", { name: /Story Frames/ }));
  expect(flow.getByRole("link", { name: "Visuals" })).toHaveAttribute("aria-current", "step");
  fireEvent.click(screen.getByRole("link", { name: "Next: Generate" }));
  expect(await screen.findByLabelText("Shot description")).toBeInTheDocument();
  expect(within(screen.getByRole("navigation", { name: "Generate tools" })).getByRole("link", { name: /Shot Lab/ })).toHaveAttribute("href", "/dashboard/shot-lab");
});

it("asks for a video name before any film page can be used, then saves the film under it", async () => {
  localStorage.removeItem("vidforge_active_director_project");
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/script"]}><Dashboard /></MemoryRouter></QueryClientProvider>);
  expect(screen.getByRole("heading", { name: "Name your video first" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Script" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Video name"), { target: { value: "The Cedar Crossing" } });
  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  expect(await screen.findByRole("heading", { name: "Script" })).toBeInTheDocument();
  expect(localStorage.getItem("vidforge_active_director_project")).toBe("saved-project");
});
