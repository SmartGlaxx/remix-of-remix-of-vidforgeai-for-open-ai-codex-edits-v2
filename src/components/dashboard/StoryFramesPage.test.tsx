import { cleanup, fireEvent, render as renderUI, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import StoryFramesPage from "./StoryFramesPage";
import { hookCriteria } from "../../../supabase/functions/_shared/hookIntelligence";

const render = (ui: ReactElement) => renderUI(<MemoryRouter>{ui}</MemoryRouter>);

const db = vi.hoisted(() => ({ invoke: vi.fn(), setVoice: vi.fn(), setVoiceEmotion: vi.fn(), signPictures: vi.fn(async () => ({ data: [] as { path: string; signedUrl: string }[] })) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: db.invoke }, storage:{from:()=>({createSignedUrls:db.signPictures,createSignedUrl:async(path:string)=>({data:{signedUrl:`https://storage.test/${path}`}})})} } }));
vi.mock("@/contexts/ProjectContext", () => ({ useProject: () => ({ scriptSections: [{ text: "My exact finished narration." }], voice: "eleven_test_voice", setVoice: db.setVoice, voiceEmotion: "neutral", setVoiceEmotion: db.setVoiceEmotion }) }));
vi.mock("@/components/explainer/VoiceSettings", () => ({ VoiceSettings: () => <div>Voice settings</div> }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const picturePlan = { title: "Study", visual_style: "Watercolor storybook", shots: [1, 2, 3].map((n) => ({
  shot_index: n, generation_mode: n === 1 ? "new_canvas" : "edit_previous", source_shot_index: n === 1 ? null : n - 1,
  location_id: "study", narration_line: "He writes.", motion_direction: "He reaches for the book.",
  camera: { framing: "medium", angle: "eye_level", camera_motion: "static" }, locked_invariants: ["room"], needs_motion: true,
  delta_action: { relative_distance: "At the table" }, image_prompt: "A study.",
})) };

it("refreshes saved picture links once across project saves and stage navigation", async () => {
  db.signPictures.mockResolvedValueOnce({ data: [{ path: "picture-1.png", signedUrl: "https://image.test/fresh.png" }] });
  const project = { id: "saved-project", state: { story: { plan: picturePlan, frames: { 1: { path: "picture-1.png", url: "https://image.test/expired.png" } } } }, caption_config: null, save: vi.fn() };
  const view = renderUI(<MemoryRouter><StoryFramesPage project={project} workspaceStage="generate" /></MemoryRouter>);
  await waitFor(() => expect(screen.getByAltText("Opening picture 1")).toHaveAttribute("src", "https://image.test/fresh.png"));
  view.rerender(<MemoryRouter><StoryFramesPage project={{ ...project, save: vi.fn() }} workspaceStage="edit" /></MemoryRouter>);
  await waitFor(() => expect(screen.getByAltText("Opening picture 1")).toHaveAttribute("src", "https://image.test/fresh.png"));
  expect(db.signPictures).toHaveBeenCalledTimes(1);
});

it.each([false, true])("shows real picture-production progress (stick figures=%s)", async stickMode => {
  db.invoke.mockImplementation(async (_name, { body }) => ({ data: body.action === "plan" ? { plan: { ...picturePlan, ...(body.stick_figures ? { stick_figures: body.stick_figures } : {}) } }
    : { path: `picture-${body.shot}.png`, url: `https://image.test/${body.shot}.png` } }));
  render(<StoryFramesPage stickMode={stickMode} />);
  fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
  const meter = await screen.findByRole("progressbar", { name: "Video production progress" });
  expect(meter).toHaveAttribute("aria-valuenow", "0");
  fireEvent.click(screen.getByRole("button", { name: "Draw the pictures" }));
  await waitFor(() => expect(meter).toHaveAttribute("aria-valuenow", "47"));
  expect(screen.getByText("3 of 3 pictures · 0 of 2 clips saved")).toBeInTheDocument();
});

async function openPictureEditor() {
  db.invoke.mockImplementation(async (_name, { body }) => ({ data: body.action === "plan" ? { plan: picturePlan }
    : body.action === "revise_image" ? { path: "revised.png", url: "https://image.test/revised.png" }
    : { path: `picture-${body.shot}.png`, url: `https://image.test/${body.shot}.png` } }));
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
  fireEvent.click(await screen.findByRole("button", { name: "Draw the pictures" }));
  fireEvent.click(await screen.findByRole("button", { name: "Change picture 2" }));
}

it("edits the displayed image and keeps the original until the candidate is accepted", async () => {
  await openPictureEditor();
  expect(screen.getByRole("button", { name: "Generate revision" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Picture changes"), { target: { value: "Put the pen in his right hand." } });
  fireEvent.click(screen.getByRole("button", { name: "Generate revision" }));
  await screen.findByRole("button", { name: "Use revised picture" });
  expect(db.invoke).toHaveBeenLastCalledWith("visual-director", { body: { action: "revise_image", plan: picturePlan, shot: 2, source_path: "picture-2.png", changes: "Put the pen in his right hand." } });
  expect(screen.getByAltText("Picture 2")).toHaveAttribute("src", "https://image.test/2.png");
  fireEvent.click(screen.getByRole("button", { name: "Use revised picture" }));
  expect(screen.getByAltText("Picture 2")).toHaveAttribute("src", "https://image.test/revised.png");
  expect(screen.getByAltText("Picture 1")).toBeInTheDocument();
  expect(screen.queryByAltText("Picture 3")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Continue drawing" })).toBeEnabled();
});

it("discards a candidate without altering the current chain", async () => {
  await openPictureEditor();
  fireEvent.change(screen.getByLabelText("Picture changes"), { target: { value: "Change the pen." } });
  fireEvent.click(screen.getByRole("button", { name: "Generate revision" }));
  await screen.findByRole("button", { name: "Use revised picture" });
  fireEvent.click(screen.getByRole("button", { name: "Keep current picture" }));
  expect(screen.getByAltText("Picture 2")).toHaveAttribute("src", "https://image.test/2.png");
  expect(screen.getByAltText("Picture 3")).toBeInTheDocument();
});

it("rebuilds only clips affected by a picture revision and keeps the other scene's video", async () => {
  const plan = { ...picturePlan, shots: [...picturePlan.shots, ...picturePlan.shots.slice(0, 2).map((shot, i) => ({
    ...shot, shot_index: i + 4, source_shot_index: i === 0 ? null : 4, location_id: "garden",
  }))] };
  const nativeTimeout = globalThis.setTimeout;
  const timer = vi.spyOn(globalThis, "setTimeout").mockImplementation(((callback, delay, ...args) =>
    nativeTimeout(callback, delay === 10000 ? 0 : delay, ...args)) as typeof setTimeout);
  try {
    db.invoke.mockImplementation(async (name, { body }) => {
      if (body.action === "plan") return { data: { plan } };
      if (body.action === "revise_image") return { data: { path: "revised.png", url: "https://image.test/revised.png" } };
      if (name === "character-animation") return { data: { job: body.action === "submit"
        ? { id: body.image_path } : { state: "ready", video_url: `https://video.test/${body.id}.mp4` } } };
      return { data: { path: `picture-${body.shot}.png`, url: `https://image.test/${body.shot}.png` } };
    });
    const { container } = render(<StoryFramesPage />);
    fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
    fireEvent.click(await screen.findByRole("button", { name: "Draw the pictures" }));
    const animate = await screen.findByRole("button", { name: "Animate clips" });
    await waitFor(() => expect(animate).toBeEnabled());
    const first = within(screen.getByRole("article", { name: "Clip 1" }));
    const continued = within(screen.getByRole("article", { name: "Clip 2" }));
    const cut = within(screen.getByRole("article", { name: "Clip 3" }));
    expect(first.getByAltText("Opening picture 1")).toHaveAttribute("src", "https://image.test/1.png");
    expect(first.getByAltText("Ending picture 2")).toHaveAttribute("src", "https://image.test/2.png");
    expect(continued.getByAltText("Opening picture 2")).toHaveAttribute("src", "https://image.test/2.png");
    expect(continued.getByText("Shares picture 2 with clip 1")).toBeInTheDocument();
    expect(cut.getByText("Scene change")).toBeInTheDocument();
    expect(cut.getByAltText("Opening picture 4")).toHaveAttribute("src", "https://image.test/4.png");
    expect(cut.getByAltText("Ending picture 5")).toHaveAttribute("src", "https://image.test/5.png");
    fireEvent.click(first.getByRole("button", { name: "View ending picture 2 for clip 1" }));
    expect(screen.getByRole("dialog", { name: "Clip 1 · Ending picture 2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(animate);
    await waitFor(() => expect(screen.getByRole("button", { name: "Join 3 clips into a film" })).toBeInTheDocument());
    expect(animate).toBeDisabled();
    expect(first.getByAltText("Ending picture 2")).toBeInTheDocument();
    const submissions = () => db.invoke.mock.calls.filter(([name, { body }]) => name === "character-animation" && body.action === "submit");
    expect(submissions()).toHaveLength(3);
    fireEvent.click(first.getByRole("button", { name: "Change ending picture 2 for clip 1" }));
    fireEvent.change(screen.getByLabelText("Picture changes"), { target: { value: "Move the pen." } });
    fireEvent.click(screen.getByRole("button", { name: "Generate revision" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use revised picture" }));
    expect(first.getByAltText("Ending picture 2")).toHaveAttribute("src", "https://image.test/revised.png");
    expect(continued.getByAltText("Opening picture 2")).toHaveAttribute("src", "https://image.test/revised.png");
    expect(continued.getByText("Picture pending")).toBeInTheDocument();
    expect(cut.getByAltText("Opening picture 4")).toHaveAttribute("src", "https://image.test/4.png");
    fireEvent.click(screen.getByRole("button", { name: "Continue drawing" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Animate clips" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Animate clips" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Join 3 clips into a film" })).toBeInTheDocument());
    expect(submissions()).toHaveLength(5);
    expect(submissions().slice(3).map(([, { body }]) => body.image_path)).toEqual(["picture-1.png", "revised.png"]);
    expect(submissions().every(([, {body}]) => body.end_image_path && body.duration===10)).toBe(true);
    expect(container.querySelector('video[src="https://video.test/picture-4.png.mp4"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Animate clips" })).toBeDisabled();
  } finally { timer.mockRestore(); }
});

it("keeps existing pictures and makes no automatic paid retry after a revision fails", async () => {
  await openPictureEditor();
  db.invoke.mockResolvedValue({ data: { error: "Revision failed" } });
  const before = db.invoke.mock.calls.length;
  fireEvent.change(screen.getByLabelText("Picture changes"), { target: { value: "Change the pen." } });
  fireEvent.click(screen.getByRole("button", { name: "Generate revision" }));
  await waitFor(() => expect(screen.getByRole("dialog")).toHaveTextContent("Revision failed"));
  expect(db.invoke).toHaveBeenCalledTimes(before + 1);
  expect(screen.getByAltText("Picture 2")).toHaveAttribute("src", "https://image.test/2.png");
  expect(screen.getByAltText("Picture 3")).toBeInTheDocument();
});

it("accepts plain narration and sends it unchanged to the picture planner", async () => {
  db.invoke.mockResolvedValue({ data: { plan: null } });
  render(<StoryFramesPage />);
  fireEvent.change(screen.getByLabelText("Narration"), { target: { value: "He walks in. He opens the book." } });
  fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
  await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("visual-director", { body: { action: "plan", narration: "He walks in. He opens the book.", style: "Cinematic photorealism. Live-action feature-film lighting, natural anatomy, lens depth and rich tonal contrast.", paired_10s:true, audio_mode: "narration" } }));
  expect(db.invoke).toHaveBeenCalledTimes(1);
});

it("fills the prompt from a suggestion and surprises the user with a different editable idea", () => {
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Write from a prompt" }));
  fireEvent.click(screen.getByRole("button", { name: "The savings habit" }));
  const suggested = (screen.getByLabelText("Story prompt") as HTMLTextAreaElement).value;
  expect(suggested).not.toBe("");
  expect(db.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));
  const surprise = (screen.getByLabelText("Story prompt") as HTMLTextAreaElement).value;
  expect(surprise).not.toBe("");
  expect(surprise).not.toBe(suggested);
  fireEvent.change(screen.getByLabelText("Story prompt"), { target: { value: "My own version of the idea" } });
  expect(screen.getByLabelText("Story prompt")).toHaveValue("My own version of the idea");
  expect(db.invoke).not.toHaveBeenCalled();
});

it("expands a prompt to the exact requested word count and leaves the result editable", async () => {
  db.invoke.mockResolvedValue({ data: { narration: "A finished story with exactly ninety words.", word_count: 90 } });
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Write from a prompt" }));
  fireEvent.change(screen.getByLabelText("Story prompt"), { target: { value: "A story about learning to save money" } });
  fireEvent.change(screen.getByLabelText("Word count"), { target: { value: "90" } });
  fireEvent.click(screen.getByRole("button", { name: "Write narration" }));
  await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("visual-director", { body: { action: "write_narration", prompt: "A story about learning to save money", target: { mode: "words", value: 90 } }, signal: expect.any(AbortSignal) }));
  expect(screen.getByLabelText("Narration")).toHaveValue("A finished story with exactly ninety words.");
  expect(db.invoke).toHaveBeenCalledTimes(1);
});

it("generates a separate editable narration track", async () => {
  db.invoke.mockResolvedValue({ data: { audio_url: "https://audio.test/narration.mp3" } });
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Generate narration" }));
  await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("generate-speech", { body: { text: "My exact finished narration.", voice: "eleven_test_voice", emotion: "neutral", response_format: "mp3" } }));
  expect(screen.getByLabelText("Generated narration")).toHaveAttribute("src", "https://audio.test/narration.mp3");
});

it("expands a prompt using the requested video length", async () => {
  db.invoke.mockResolvedValue({ data: { narration: "A one minute story.", word_count: 140 } });
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Write from a prompt" }));
  fireEvent.change(screen.getByLabelText("Story prompt"), { target: { value: "A morning routine" } });
  fireEvent.change(screen.getByLabelText("Narration length type"), { target: { value: "seconds" } });
  fireEvent.change(screen.getByLabelText("Video length in seconds"), { target: { value: "60" } });
  fireEvent.click(screen.getByRole("button", { name: "Write narration" }));
  await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("visual-director", { body: { action: "write_narration", prompt: "A morning routine", target: { mode: "seconds", value: 60 } }, signal: expect.any(AbortSignal) }));
  expect(screen.getByLabelText("Narration")).toHaveValue("A one minute story.");
});

it("submits the selected Stick Figures style and recurring cast and keeps the old plan visible while editing", async () => {
  db.invoke.mockImplementation(async (_name, { body }) => ({ data: { plan: {
    ...picturePlan, visual_style: "Sculpted 3D", stick_figures: body.stick_figures,
  } } }));
  render(<StoryFramesPage stickMode />);
  const styles = screen.getByRole("group", { name: "Stick figure styles" });
  expect(styles.querySelectorAll("button")).toHaveLength(10);
  fireEvent.click(screen.getByRole("button", { name: "Sculpted 3D" }));
  fireEvent.click(screen.getByRole("button", { name: "Add character" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
  fireEvent.change(screen.getByLabelText("Nationality or background"), { target: { value: "Nigerian" } });
  fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
  const draw = await screen.findByRole("button", { name: "Draw the pictures" });
  expect(draw).toBeEnabled();
  expect(db.invoke).toHaveBeenCalledWith("visual-director", { body: {
    action: "plan", narration: "My exact finished narration.", paired_10s:true, audio_mode: "narration",
    stick_figures: {
      preset: "sculpted-3d", world: "preset", cast: [expect.objectContaining({ id: "A", name: "Ada", nationality: "Nigerian" })],
    },
  } });
  fireEvent.click(screen.getByRole("button", { name: "Chalk Glyphs" }));
  expect(draw).toBeDisabled();
  expect(screen.getByText(/updated stick figure settings/)).toBeInTheDocument();
});

it("stops writing narration and preserves the existing narration", async () => {
  db.invoke.mockImplementation((_name, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
  }));
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Write from a prompt" }));
  fireEvent.change(screen.getByLabelText("Story prompt"), { target: { value: "I started this by mistake" } });
  fireEvent.click(screen.getByRole("button", { name: "Write narration" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stop writing" }));
  const write = await screen.findByRole("button", { name: "Write narration" });
  await waitFor(() => expect(write).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Use my narration" }));
  expect(screen.getByLabelText("Narration")).toHaveValue("My exact finished narration.");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("restores an explainer project's saved narrator and saves the narrator with later changes", async () => {
  const save = vi.fn();
  render(<StoryFramesPage project={{ id: "p", caption_config: null, save, state: { story: { narration: "Saved words.", voice: "saved_voice", voiceEmotion: "excited" } } }} />);
  expect(db.setVoice).toHaveBeenCalledWith("saved_voice");
  expect(db.setVoiceEmotion).toHaveBeenCalledWith("excited");
  fireEvent.change(screen.getByDisplayValue("Saved words."), { target: { value: "New words." } });
  await waitFor(() => expect(save).toHaveBeenLastCalledWith("story", expect.objectContaining({ narration: "New words.", voice: "eleven_test_voice", voiceEmotion: "neutral" }), expect.anything()));
});

it("records exactly six LTX jobs for a six-clip storyboard film", async () => {
  const [{ readFileSync }, { default: ts }, { z }, contract, video, limits] = await Promise.all([
    import("node:fs"), import("typescript"), import("zod"),
    import("../../../supabase/functions/character-animation/contract"),
    import("../../../supabase/functions/_shared/characterVideo"),
    import("../../../supabase/functions/_shared/filmLimits"),
  ]);
  const filmId = "7d02d706-0000-4000-8000-000000000006";
  const owner = "11111111-1111-4111-8111-111111111111";
  const rows: Record<string, unknown>[] = [];
  const createClient = () => ({
    auth: { getUser: async () => ({ data: { user: { id: owner } } }) },
    from: () => {
      const filters: Record<string, unknown> = {};
      let patch: Record<string, unknown> | undefined;
      const read = async () => {
        const data = rows.find(row => Object.entries(filters).every(([key, value]) => row[key] === value));
        if (data && patch) Object.assign(data, patch);
        return { data: data && { ...data } };
      };
      const query = {
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        neq: () => query,
        select: () => query,
        insert: (input: Record<string, unknown>) => {
          const id = crypto.randomUUID();
          rows.push({ ...input, id, state: "submitting" });
          return query.eq("id", id);
        },
        update: (input: Record<string, unknown>) => { patch = input; return query; },
        maybeSingle: read,
        single: read,
      };
      return query;
    },
    storage: { from: () => ({
      info: async () => ({ data: { contentType: "image/png", size: 128 } }),
      createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://images.test/${path}` } }),
      list: async (_owner: string, { search }: { search: string }) => ({ data: [{ name: search }] }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://videos.test/${path}` } }),
    }) },
  });
  const providerIds: string[] = [];
  const runpod = vi.fn(async (_endpoint: string, path: string, _options?: RequestInit) => {
    if (path === "/run") {
      const id = `ltx-${providerIds.length + 1}`;
      providerIds.push(id);
      return Response.json({ id, status: "IN_QUEUE" });
    }
    return Response.json({ status: "COMPLETED", output: { status:"success",output:{url: `https://videos.test${path}.mp4` } } });
  });
  let handler!: (request: Request) => Promise<Response>;
  const dependencies = {
    ...contract, ...video, ...limits, createClient, z, runpod, corsHeaders: {},
    Deno: { env: { get: (name:string) => name === video.CHARACTER_VIDEO_ENDPOINT_ENV ? "13b-tested" : name === "FILM_LTX_WORKERS" ? "2" : "local-test" }, serve: (fn: typeof handler) => { handler = fn; } },
  };
  const code = ts.transpile(readFileSync("supabase/functions/character-animation/index.ts", "utf8")
    .replace(/^import .*;\n/gm, ""), { target: ts.ScriptTarget.ES2022 });
  new Function(...Object.keys(dependencies), code)(...Object.values(dependencies));
  const plan = {
    ...picturePlan, paired_10s:true,
    shots: Array.from({ length: 7 }, (_, index) => ({
      ...picturePlan.shots[index === 0 ? 0 : 1],
      shot_index: index + 1,
      source_shot_index: index || null,
    })),
  };
  const nativeTimeout = globalThis.setTimeout;
  const timer = vi.spyOn(globalThis, "setTimeout").mockImplementation(((callback, delay, ...args) =>
    nativeTimeout(callback, delay === 10000 ? 0 : delay, ...args)) as typeof setTimeout);
  try {
    const animation = async (body: unknown) => {
      const response = await handler(new Request("https://local.test/character-animation", {
        method: "POST", headers: { Authorization: "Bearer browser-session" }, body: JSON.stringify(body),
      }));
      return { data: await response.json() };
    };
    db.invoke.mockImplementation(async (name, { body }) => {
      if (name === "character-animation") return animation(body);
      if (body.action === "plan") return { data: { plan } };
      return { data: { path: `${owner}/picture-${body.shot}.png`, url: `https://images.test/${body.shot}.png` } };
    });
    const save = vi.fn();
    render(<StoryFramesPage project={{ id: filmId, caption_config: null, save, state: { story: { narration: "He writes." } } }} />);
    fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
    fireEvent.click(await screen.findByRole("button", { name: "Draw the pictures" }));
    const animate = await screen.findByRole("button", { name: "Animate clips" });
    await waitFor(() => expect(animate).toBeEnabled());
    fireEvent.click(animate);
    await screen.findByRole("button", { name: "Join 6 clips into a film" });
    const submits = db.invoke.mock.calls.filter(([name, { body }]) => name === "character-animation" && body.action === "submit");
    expect(submits).toHaveLength(6);
    const unauthorized = await animation({ ...submits[0][1].body, request_id:crypto.randomUUID(), end_image_path:"another-owner/end.png" });
    expect(unauthorized.data.error).toBe("Choose your own uploaded illustrations.");
    await animation(submits[0][1].body); // Replaying a browser request must reuse its saved row.
    const providerSubmissions = runpod.mock.calls.filter(([, path]) => path === "/run");
    expect(providerSubmissions).toHaveLength(6);
    for (const [index,[endpoint, , options]] of providerSubmissions.entries()) {
      expect(endpoint).toBe("13b-tested");
      expect(JSON.parse(String(options?.body))).toEqual({input:{
        prompt:expect.any(String), image_url:`https://images.test/${owner}/picture-${index+1}.png`,
        end_image_url:`https://images.test/${owner}/picture-${index+2}.png`,
        duration_seconds:10, seed:expect.any(Number), fps:24, image_strength:1, cpu_offload:true,
      }});
    }
    expect(rows.map(row => row.prediction_id).sort()).toEqual(providerIds.map(id => `runpod:${id}`).sort());
    expect(save).toHaveBeenLastCalledWith("story", expect.objectContaining({
      clips: expect.arrayContaining(rows.map(row => expect.objectContaining({ jobId: row.id, state: "ready" }))),
    }), expect.any(Object));
    const oom = "CUDA out of memory. Tried to allocate 224.00 MiB.";
    runpod.mockResolvedValueOnce(Response.json({id:"oom-job",status:"IN_QUEUE"}));
    const rejected = await animation({ ...submits[0][1].body, request_id:crypto.randomUUID() });
    runpod.mockResolvedValueOnce(Response.json({status:"COMPLETED",output:{status:"error",error:oom}}));
    const failed = await animation({action:"status",id:rejected.data.job.id});
    expect(failed.data.job).toMatchObject({state:"failed",error:oom,image_path:`${owner}/picture-1.png`});
    expect(runpod.mock.calls.filter(([, path])=>path==="/run")).toHaveLength(7);
    console.info(`Mocked LTX trace for film ${filmId}: ${providerSubmissions.length} real jobs, zero warm-ups.`);
  } finally { timer.mockRestore(); }
});

it("joins one opening-only clip with narration and music while suppressing clip audio", async () => {
  const nativeTimeout = globalThis.setTimeout;
  const timer = vi.spyOn(globalThis, "setTimeout").mockImplementation(((callback, delay, ...args) =>
    nativeTimeout(callback, delay === 8000 ? 0 : delay, ...args)) as typeof setTimeout);
  try {
    db.invoke.mockResolvedValue({data:{job_id:"stitch",status:"COMPLETED",output:{final_video_url:"https://video.test/final.mp4"}}});
    const saved = {
      narration:"He writes.", voiceoverUrl:"https://audio.test/narration.mp3", soundtrackUrl:"https://storage.test/owner/story-music.mp3",
      plan:{...picturePlan, opening_only:true, shots:picturePlan.shots.slice(0,1)},
      frames:{1:{path:"owner/one.png",url:"https://images.test/one.png"}},
      clips:[{start:1,end:1,state:"ready",video:"https://video.test/silent.mp4"}],
    };
    render(<StoryFramesPage project={{id:"story",save:vi.fn(),caption_config:null,state:{story:saved}}} />);
    const clip = within(screen.getByRole("article", { name: "Clip 1" }));
    expect(clip.getByAltText("Opening picture 1")).toBeInTheDocument();
    expect(clip.getByText("No separate ending picture")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Join 1 clip into a film"}));
    await waitFor(()=>expect(db.invoke).toHaveBeenCalledWith("studio-stitch",{body:{
      action:"submit",video_clips:[{url:"https://video.test/silent.mp4",shot_index:0,words:2}],
      voiceover_url:saved.voiceoverUrl, preserve_clip_audio:false, narrated_cuts:true,
      soundtrack_url:"https://storage.test/owner/story-music.mp3",
    }}));
  } finally { timer.mockRestore(); }
});

it("plans long scripts in sequential 12-beat batches, surfaces real errors, and resumes without re-running completed batches", async () => {
  const longNarration = Array.from({ length: 16 }, (_, i) => `Sentence ${i + 1} has enough spoken words to fill a ten second clip cleanly and naturally with concrete visual action today.`).join(" ");
  const makeBatchPlan = (beats: string[]) => ({
    title: "Long Film",
    visual_style: "Cinematic photorealism",
    paired_10s: true,
    shots: [
      ...beats.map((line, i) => ({
        ...picturePlan.shots[i === 0 ? 0 : 1],
        shot_index: i + 1,
        generation_mode: i === 0 ? "new_canvas" : "edit_previous",
        source_shot_index: i === 0 ? null : i,
        narration_line: line,
      })),
      { ...picturePlan.shots[1], shot_index: beats.length + 1, source_shot_index: beats.length, narration_line: beats[beats.length - 1] },
    ],
  });
  let calls = 0;
  db.invoke.mockImplementation(async (_name, { body }) => {
    calls += 1;
    if (calls === 1) return { data: { plan: makeBatchPlan(body.beats) } };
    if (calls === 2) return { data: { error: { beats: ["Planner rate limit reached"] } } };
    return { data: { plan: makeBatchPlan(body.beats) } };
  });
  const save = vi.fn();
  render(<StoryFramesPage project={{ id: "long-story", save, caption_config: null, state: { story: { narration: longNarration } } }} />);
  fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("beats: Planner rate limit reached");
  const resume = screen.getByRole("button", { name: "Continue planning (1 of 2 batches)" });
  fireEvent.click(resume);
  await screen.findByRole("button", { name: "Draw the pictures" });
  const batchCalls = db.invoke.mock.calls.filter(([, { body }]) => body.action === "plan_batch");
  expect(batchCalls).toHaveLength(3);
  expect(batchCalls[0][1].body.batch_index).toBe(0);
  expect(batchCalls[0][1].body.beats).toHaveLength(12);
  expect(batchCalls[0][1].body.previous_context).toBeUndefined();
  expect(batchCalls[2][1].body.batch_index).toBe(1);
  expect(batchCalls[2][1].body.previous_context).toMatchObject({ title: "Long Film", batch_index: 0, batch_count: 2 });
});

it.each([false, true])("resumes the worker's joined hook check after leaving the project (stick figures=%s)", async stickMode => {
  const selected = {score: 92, openingNarration: "He writes.", strategy: "Demonstration", failedChecks: [],
    ratings: Object.fromEntries(hookCriteria.map(key=>[key,{score:92,reason:"Mock assessment."}]))};
  const hookPlan = {selected, candidates: [selected]};
  const saved = {
    hookPlan, narration:"He writes.", voiceoverUrl:"https://audio.test/narration.mp3",
    narrationWords:[{word:"He",start:0,end:0.2},{word:"writes.",start:0.2,end:0.7}],
    plan:{...picturePlan, opening_only:true, shots:picturePlan.shots.slice(0,1)},
    frames:{1:{path:"owner/one.png",url:"https://images.test/one.png"}},
    clips:[{start:1,end:1,state:"ready",video:"https://video.test/silent.mp4"}],
  };
  const filmUrl = "https://video.test/final.mp4";
  let finished = false;
  db.invoke.mockImplementation(async (_name, {body}) => {
    if (body.action === "submit") return {data:{job_id:"stitch", hook_check_id:"hook-check"}};
    if (body.action === "status") return {data:{status:"COMPLETED",output:{final_video_url:filmUrl}}};
    if (body.action === "hook_status") return {data:finished ? {
      state:"done", film_url:filmUrl, report:{status:"passed",openingScore:92,points:[],summary:"All three hook points passed."},
    } : {state:"pending"}};
    throw new Error("Unexpected request");
  });
  const checkpoint = vi.fn(async (_slice: string, _value: unknown) => {});
  const slot = stickMode ? "stickStory" : "story";
  const props = { id:"story", caption_config:null, save:vi.fn(), checkpoint, state:{[slot]:saved} };
  const first = render(<StoryFramesPage stickMode={stickMode} project={props} workspaceStage="edit" />);
  fireEvent.click(screen.getByRole("button",{name:"Join 1 clip into a film"}));
  await waitFor(() => expect(checkpoint).toHaveBeenCalledWith(slot,expect.objectContaining({
    joinedHookJob:{id:"hook-check",stitchId:"stitch",phase:"stitching"},
  }),expect.any(Object)));
  await screen.findByText("Checking the finished video…");
  expect(first.container.querySelector(`video[src="${filmUrl}"]`)).toBeInTheDocument();
  first.unmount();
  finished = true;
  render(<StoryFramesPage stickMode={stickMode} project={{...props,state:{[slot]:checkpoint.mock.calls[0][1]}}} workspaceStage="edit" />);
  await screen.findByText("All three hook points passed.");
  expect(db.invoke.mock.calls.filter(([, {body}])=>body.action === "submit")).toHaveLength(1);
  expect(db.invoke.mock.calls.every(([name])=>name === "studio-stitch")).toBe(true);
});

it("grades standalone Story Frames narration and keeps authored opening words during picture planning", async () => {
  const {hookRatings} = await import("../../test/hookFixtures");
  const text = "Watch the red signal. The train slows.";
  db.invoke.mockImplementation(async (_name,{body})=>({data:body.action === "story_hook_review" ? {reviews:[hookRatings()]} : {plan:picturePlan}}));
  render(<StoryFramesPage standaloneHooks project={{id:"standalone",state:{story:{narration:text}},caption_config:null,save:vi.fn()}} />);
  fireEvent.click(screen.getByRole("button",{name:"Plan the pictures"}));
  await screen.findByRole("button",{name:"Draw the pictures"});
  expect(db.invoke.mock.calls[0]).toMatchObject(["generate-script",{body:{action:"story_hook_review",
    candidates:[{openingNarration:"Watch the red signal."}]}}]);
  expect(db.invoke.mock.calls[1]).toMatchObject(["visual-director",{body:{action:"plan",narration:text}}]);
  expect(screen.getByRole("region",{name:"Hook Quality Report"})).toBeInTheDocument();
});

it.each([false,true])("uses the editable full-depth video cut in the animation brief (stick figures=%s)",async stickMode=>{
  const source="The first concept starts here. The manuscript covers a second concept in depth.";
  const remainder="The manuscript covers a second concept in depth.";
  const narration="The first concept starts here. Next, see why the second idea matters.";
  db.invoke.mockImplementation(async (name,{body})=>{
    expect(name).toBe("generate-script");
    if (body.action==="story_full_scope") return {data:{narration:source}};
    if (body.action==="story_excerpt") return {data:{narration,remainder}};
    throw new Error("Unexpected narration request");
  });
  const project={id:"full-depth-project",state:{},caption_config:null,save:vi.fn()};
  render(<StoryFramesPage project={project} stickMode={stickMode} workspaceStage="script" />);
  fireEvent.click(screen.getByRole("button",{name:"Write from a prompt"}));
  fireEvent.change(screen.getByLabelText("Story prompt"),{target:{value:"Cover both concepts."}});
  fireEvent.change(screen.getByLabelText("Narration mode"),{target:{value:"full_scope"}});
  fireEvent.change(screen.getByLabelText("Video length in seconds"),{target:{value:30}});
  fireEvent.click(screen.getByRole("button",{name:"Write narration"}));
  expect(await screen.findByLabelText("Narration")).toHaveValue(narration);
  expect(screen.getByLabelText("Full-depth manuscript")).toHaveValue(source);
  expect(screen.getByLabelText("Saved remainder")).toHaveValue(remainder);
  expect(db.invoke.mock.calls[0][1].body).not.toHaveProperty("seconds");
  expect(db.invoke.mock.calls[1][1].body).toMatchObject({seconds:30,fullScopeNarration:source});
  expect(project.save).toHaveBeenLastCalledWith(stickMode?"stickStory":"story",
    expect.objectContaining({narration,fullScopeNarration:source,fullScopeRemainder:remainder}),expect.anything());
});
