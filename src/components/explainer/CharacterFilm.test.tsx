import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CharacterFilm from "./CharacterFilm";

const upload = vi.hoisted(() => vi.fn());
const invoke = vi.hoisted(() => vi.fn());
const convert = vi.hoisted(() => vi.fn());
vi.mock("./referencePng", () => ({ referencePng: convert }));
vi.mock("./CharacterVideoHistory", () => ({ default: () => null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke },
    storage: { from: () => ({ upload, createSignedUrl: async () => ({ data: { signedUrl: "https://illustration.test/reference.png" } }) }) },
  },
}));

const shot = (index: number, over = {}) => ({
  id: "shot-" + index, index, chapter: 0, duration: 10, line: `Line ${index + 1}`, purpose: `Purpose ${index + 1}`,
  visual: `Visual ${index + 1}`, action: `Action ${index + 1}`, transition: "cut", state: "pending", error: null, video_path: null, ...over,
});
const view = {
  film: {
    id: "film-1", state: "draft", seconds: 30, script: "A small habit can change your whole day.", audio_mode: "native",
    image_path: "owner/reference.png", estimated_usd: 0.24, final_video_url: null, error: null, mismatch: false,
    spoken_seconds: 9, narration: [], chapters: [{ key: "chapter-0", indices: [0, 1, 2], state: "pending" }],
  },
  shots: [shot(0), shot(1), shot(2)],
  progress: { saved: 0, total: 3, chapter: 1, chapters: 1, phase: "Generating clips" },
};

beforeEach(() => { localStorage.clear(); window.history.replaceState(null,"","/"); upload.mockReset(); convert.mockReset(); convert.mockResolvedValue(new Blob(["png"], { type: "image/png" })); invoke.mockReset(); invoke.mockResolvedValue({ data: view, error: null }); });
afterEach(cleanup);

it.each([true, false])("shows saved clip progress in the Character Animation view (simple=%s)", async simple => {
  window.history.replaceState(null, "", "/?film=film-1");
  invoke.mockResolvedValue({ data: { ...view, progress: { ...view.progress, saved: 1, total: 2 } }, error: null });
  render(<CharacterFilm simple={simple} />);
  const meter = await screen.findByRole("progressbar", { name: "Video production progress" });
  expect(meter).toHaveAttribute("aria-valuenow", "47");
  expect(screen.getByText("1 of 2 clips saved · Chapter 1 of 1")).toBeInTheDocument();
});

it("opens a planned 30-second, three-shot film costing US$0.24", async () => {
  render(<CharacterFilm />);
  expect(await screen.findByRole("heading", { name: "Create a film" })).toBeInTheDocument();
  expect(await screen.findByText("Estimated US$0.24")).toBeInTheDocument();
  expect(screen.getByText("30s runtime · 3 clips · 1 chapter")).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Shot" })).toHaveValue("0");
  expect(invoke).toHaveBeenCalledWith("character-film", { body: { action: "prepare" } });
});

it("keeps Generate disabled until preparation succeeds", async () => {
  render(<CharacterFilm simple />);
  const generate = await screen.findByRole("button", { name: /Generate video/ });
  expect(generate).toBeDisabled();
  fireEvent.change(screen.getByPlaceholderText("What should the video explain?"), { target: { value: "How interest grows" } });
  expect(generate).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Prepare storyboard" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "create", prepare_only: true }) }));
});

it("resumes the same reconciled prepare-only draft rather than recreating its saved work", async () => {
  window.history.replaceState(null, "", "/?film=film-1");
  invoke.mockResolvedValue({ data: { ...view, film: { ...view.film, state: "stopped", preparation: { phase: "direction", chapter: 0, authorized: false, task: null } } }, error: null });
  render(<CharacterFilm simple />);
  const prepare = await screen.findByRole("button", { name: "Prepare storyboard" });
  await waitFor(() => expect(prepare).toBeEnabled());
  fireEvent.click(prepare);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: { action: "resume", id: "film-1" } }));
  expect(invoke.mock.calls.some(([, args]) => ["create", "generate"].includes(args.body.action))).toBe(false);
});

it("keeps deliberate manual planning and paying available in director details", async () => {
  render(<CharacterFilm />);
  const plan = await screen.findByRole("button", { name: /Plan film/ });
  const generate = screen.getByRole("button", { name: /Generate film · US\$0\.24/ });
  expect(plan).toBeEnabled();
  expect(generate).toBeEnabled();
  fireEvent.click(generate);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: { action: "generate", id: "film-1" } }));
  expect(invoke.mock.calls.filter(([, args]) => args.body.action === "plan").length).toBe(0);
});

it("shows narration duration as an advisory planning estimate", async () => {
  invoke.mockResolvedValue({ data: { ...view, film: { ...view.film, mismatch: true, spoken_seconds: 220 } }, error: null });
  render(<CharacterFilm />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Narration is estimated at 220s.");
});

it("offers stop while the worker runs the film", async () => {
  invoke.mockResolvedValue({ data: { ...view, film: { ...view.film, state: "running" } }, error: null });
  render(<CharacterFilm />);
  const stop = await screen.findByRole("button", { name: "Stop" });
  fireEvent.click(stop);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: { action: "stop", id: "film-1" } }));
});

it("navigates a 180-shot film without rendering 180 shot buttons", async () => {
  const shots=Array.from({length:180},(_,i)=>shot(i,{chapter:Math.floor(i/12)}));
  invoke.mockResolvedValue({data:{...view, shots},error:null});
  render(<CharacterFilm/>);
  const chapters=await screen.findByLabelText("Chapter");
  fireEvent.change(chapters,{target:{value:"14"}});
  expect(screen.getByLabelText("Shot")).toHaveValue("168");
  fireEvent.click(screen.getByRole("button",{name:"Next shot"}));
  expect(screen.getByRole("heading",{name:"Shot 170"})).toBeInTheDocument();
  expect(screen.queryAllByRole("button",{name:/^Shot \d/})).toHaveLength(0);
});

it("creates from a topic with the default host and no user upload", async () => {
  invoke.mockResolvedValue({ data: { ...view, film: { ...view.film, image_path: "owner/awaiting-illustration.png" } } });
  upload.mockResolvedValue({ error: null });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new Blob(["template"]))));
  try {
    render(<CharacterFilm />);
    const create = await screen.findByRole("button", { name: /Create video/ });
    await waitFor(() => expect(screen.getByLabelText("Topic")).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "How interest grows" } });
    fireEvent.click(screen.getByRole("button", { name: "Prepare draft only" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({
      action: "create", topic: "How interest grows", image_path: "owner/template-studio-v2.png"
    }) }));
    expect(convert).toHaveBeenCalledOnce();
    expect(upload).toHaveBeenCalledWith("owner/template-studio-v2.png", expect.objectContaining({ type: "image/png" }), { contentType: "image/png", upsert: false });
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each(["image/jpeg", "image/png", "image/webp"])("stores a %s film upload as PNG", async type => {
  upload.mockResolvedValue({ error: null });
  render(<CharacterFilm />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare draft only" })).toBeEnabled());
  const file = new File(["input"], "input", { type });
  const input = document.getElementById("film-image");
  if (!input) throw new Error("Missing film image input");
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^owner\/.+\.png$/), expect.objectContaining({ type: "image/png" }), { contentType: "image/png" }));
  expect(convert).toHaveBeenCalledWith(file);
});

it("lets a blocked simple-screen draft prepare a new scene-cut draft without authorizing video", async () => {
  window.history.replaceState(null, "", "/?film=film-1");
  invoke.mockResolvedValue({ data: { ...view, film: { ...view.film, state: "attention", error: "Continuity needs attention", preparation: { phase: "review" } } }, error: null });
  render(<CharacterFilm simple />);
  const prepare = await screen.findByRole("button", { name: "Prepare storyboard" });
  await waitFor(() => expect(prepare).toBeEnabled());
  fireEvent.click(prepare);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "create", script: view.film.script, seconds: 30, prepare_only: true }) }));
  expect(invoke.mock.calls.filter(([, args]) => args.body.action === "generate")).toHaveLength(0);
});

it.each(["script", "topic"])("reuses a ready %s draft when preparation is clicked again instead of buying a new image batch", async source => {
  window.history.replaceState(null, "", "/?film=film-1");
  invoke.mockResolvedValue({ data: { ...view, film: { ...view.film, preparation: { phase: "ready", authorized: false, topic: "How interest grows" } } }, error: null });
  render(<CharacterFilm simple />);
  const prepare = await screen.findByRole("button", { name: "Prepare storyboard" });
  await waitFor(() => expect(prepare).toBeEnabled());
  if (source === "topic") fireEvent.change(screen.getByPlaceholderText("What should the video explain?"), { target: { value: "How interest grows" } });
  const callsBefore = invoke.mock.calls.length;
  fireEvent.click(prepare);
  expect(invoke.mock.calls.length).toBe(callsBefore);
  expect(invoke.mock.calls.some(([, args]) => ["create", "generate"].includes(args.body.action))).toBe(false);
});


it("sends the character prompt into film preparation alongside the topic", async () => {
  render(<CharacterFilm simple />);
  const create = await screen.findByRole("button", { name: "Prepare storyboard" });
  fireEvent.change(screen.getByPlaceholderText("What should the video explain?"), { target: { value: "How compound interest works" } });
  fireEvent.change(screen.getByPlaceholderText(/Describe the story, visual style/), { target: { value: "A host points to each year's growing balance." } });
  fireEvent.click(create);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "create", topic: "How compound interest works", prompt: "A host points to each year's growing balance.", script: "" }) }));
});

it("replaces a reference from the simple screen and requires new preparation", async () => {
  window.history.replaceState(null, "", "/?film=film-1");
  invoke.mockResolvedValue({ data: { ...view, film: { ...view.film, preparation: { phase: "ready", authorized: false } } }, error: null });
  upload.mockResolvedValue({ error: null });
  render(<CharacterFilm simple />);
  const generate = await screen.findByRole("button", { name: /Generate video/ });
  await waitFor(() => expect(generate).toBeEnabled());
  expect(screen.getByRole("button", { name: "Import image" })).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Import an image"), { target: { files: [new File(["cast"], "cast.png", { type: "image/png" })] } });
  await waitFor(() => expect(upload).toHaveBeenCalledOnce());
  await waitFor(() => expect(generate).toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Prepare storyboard" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "create", image_path: expect.stringMatching(/^owner\/.+\.png$/), prepare_only: true }) }));
  expect(invoke.mock.calls.some(([, args]) => args.body.action === "generate")).toBe(false);
});

it("prepares Fully animated films as independent scene cuts without frame chaining", async () => {
  render(<CharacterFilm simple />);
  expect(screen.queryByLabelText("Scene movement")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Script"),{target:{value:"A baker explains why bread rises."}});
  fireEvent.click(screen.getByRole("button",{name:"Prepare storyboard"}));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film",{ body:expect.objectContaining({action:"create",prepare_only:true}) }));
  const body = invoke.mock.calls.find(([, args]) => args.body.action === "create")![1].body;
  expect(body.camera_mode).toBeUndefined();
});

it("submits a script as Mixed without a host or uploaded image", async () => {
  render(<CharacterFilm simple />);
  fireEvent.change(screen.getByLabelText("Video style"),{target:{value:"mixed"}});
  expect(screen.getByLabelText("Animation per minute")).toHaveValue("20");
  expect(screen.queryByLabelText("Scene movement")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Animation per minute"),{target:{value:"25"}});
  fireEvent.change(screen.getByLabelText("Script"),{target:{value:"Two roommates negotiate with their very lazy cat."}});
  fireEvent.click(screen.getByRole("button",{name:"Prepare storyboard"}));
  await waitFor(()=>expect(invoke).toHaveBeenCalledWith("character-film",{body:expect.objectContaining({
    action:"create",image_path:"",style:"mixed",animation_density:25,
    script:"Two roommates negotiate with their very lazy cat.",
  })}));
  expect(upload).not.toHaveBeenCalled();
});

it("shows the same narration-timed animation and still totals used by Mixed export", async () => {
  window.history.replaceState(null, "", "/?film=film-1");
  const timeline = [216, 216, 72, 72, 72, 72];
  const shots = timeline.map((frames, index) => shot(index, {
    duration: 5,
    direction: { narration_frames: frames, ...(index ? { still_motion: "push" } : {}) },
  }));
  invoke.mockResolvedValue({ data: { ...view, shots, film: { ...view.film,
    preparation: { phase: "ready", style: "mixed", animation_density: 20, authorized: false },
  } }, error: null });
  render(<CharacterFilm simple />);
  expect(await screen.findByText("Planned mix · 9s animated · 21s illustrated")).toBeInTheDocument();
});

it("uses a generated presenter asset in a Talking Person draft", async () => {
  const asset={path:"owner/presenter.png",url:"https://private.test/presenter.png"};
  invoke.mockImplementation(async (_name,{body})=>({
    data:body.action==="generate_image" ? {asset} : view,error:null,
  }));
  render(<CharacterFilm simple />);
  fireEvent.change(screen.getByLabelText("Video style"),{target:{value:"talking"}});
  expect(screen.queryByLabelText("Image style")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Image prompt"),{target:{value:"A presenter at a microphone"}});
  fireEvent.click(screen.getByRole("button",{name:"Generate image with OpenAI"}));
  await screen.findByRole("heading",{name:"Film image assets"});
  expect(screen.getByAltText("Selected film image")).toHaveAttribute("src",asset.url);
  expect(invoke).toHaveBeenCalledWith("character-film",{body:expect.objectContaining({action:"generate_image",talking:true})});
  fireEvent.change(screen.getByLabelText("Script"),{target:{value:"Here is today's report."}});
  fireEvent.click(screen.getByRole("button",{name:"Prepare storyboard"}));
  await waitFor(()=>expect(invoke).toHaveBeenCalledWith("character-film",{body:expect.objectContaining({
    action:"create",style:"talking",image_path:asset.path,asset_paths:[asset.path],
  })}));
});

it("sends a selected Character Animation style with image generation and storyboard creation", async () => {
  const asset = { path: "owner/styled-art.png", url: "https://private.test/styled-art.png" };
  invoke.mockImplementation(async (_name, { body }) => ({ data: body.action === "generate_image" ? { asset } : view, error: null }));
  render(<CharacterFilm simple />);
  fireEvent.click(screen.getByLabelText("Image style"));
  const watercolor = await screen.findByRole("button", { name: "Watercolor storybook" }, { timeout: 4000 });
  expect(screen.getAllByRole("button", { pressed: false })).toHaveLength(24);
  fireEvent.click(watercolor);
  fireEvent.change(screen.getByLabelText("Image prompt"), { target: { value: "A dancing fox" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate image with OpenAI" }));
  await screen.findByRole("heading", { name: "Film image assets" });
  expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({
    action: "generate_image", prompt: "A dancing fox", image_style: "watercolor",
  }) });
  fireEvent.change(screen.getByLabelText("Script"), { target: { value: "A fox dances through the forest." } });
  fireEvent.click(screen.getByRole("button", { name: "Prepare storyboard" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({
    action: "create", image_path: asset.path, image_style: "watercolor",
  }) }));
});

it("shows an adjusted non-preset runtime and enables rendering after polling completes",async()=>{
 window.history.replaceState(null,"","/?film=film-1");
 const preparing={...view,film:{...view.film,state:"preparing",preparation:{phase:"script",chapter:0,authorized:false}}};
 const ready={...view,film:{...view.film,seconds:70,preparation:{phase:"ready",chapter:1,authorized:false,
   requested_seconds:30,auto_adjusted_seconds:70}}};
 invoke.mockImplementation(async (_name,{body})=>({data:body.action==="status" ? ready : preparing,error:null}));
 render(<CharacterFilm simple />);
 await waitFor(()=>expect(screen.getByRole("textbox",{name:"Custom length"})).toHaveValue("1:10"),{timeout:7000});
 expect(screen.getByText(/extended from 30s to 70s/)).toBeInTheDocument();
 expect(screen.getByRole("button",{name:/Generate video/})).toBeEnabled();
});

it("stops script writing and returns the form to an editable state", async () => {
  invoke.mockImplementation((name, options) => {
    if (name === "generate-script") return new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
    });
    return Promise.resolve({ data: view, error: null });
  });
  render(<CharacterFilm />);
  const topic = await screen.findByLabelText("Topic");
  await waitFor(() => expect(topic).toBeEnabled());
  fireEvent.change(topic, { target: { value: "A story I started by mistake" } });
  fireEvent.click(screen.getByRole("button", { name: "Write" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stop writing" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Write" })).toBeEnabled());
  expect(screen.getByLabelText("Topic")).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(invoke.mock.calls.filter(([name]) => name === "generate-script")).toHaveLength(1);
});


it("passes a custom 2:45 Character Animation target to storyboard preparation", async () => {
  render(<CharacterFilm simple />);
  fireEvent.change(screen.getByPlaceholderText("What should the video explain?"), { target: { value: "How interest grows" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Target length" }), { target: { value: "custom" } });
  const input = screen.getByRole("textbox", { name: "Custom length" });
  const prepare = screen.getByRole("button", { name: "Prepare storyboard" });
  fireEvent.change(input, { target: { value: "0:19" } });
  expect(prepare).toBeDisabled();
  fireEvent.change(input, { target: { value: "2:45" } });
  expect(prepare).toBeEnabled();
  fireEvent.click(prepare);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({
    action: "create", prepare_only: true, seconds: 165,
  }) }));
});
