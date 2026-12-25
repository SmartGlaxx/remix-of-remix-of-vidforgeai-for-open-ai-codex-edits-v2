import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FilmBuilder from "./FilmBuilder";
import { getWhiteboardStyle } from "./whiteboardStyles.mjs";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "explainer-test" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));

beforeEach(() => {
  localStorage.clear();
  invoke.mockReset();
  invoke.mockResolvedValue({data:{voices:[]},error:null});
  Object.defineProperty(URL, "createObjectURL", { configurable:true, value:()=>"blob:film" });
  Object.defineProperty(URL, "revokeObjectURL", { configurable:true, value:()=>{} });
  // jsdom's older AbortSignal lacks the browser API used by FilmBuilder.
  Object.defineProperty(AbortSignal.prototype, "throwIfAborted", {
    configurable: true,
    value: function (this: AbortSignal) { if (this.aborted) throw this.reason; },
  });
});
afterEach(cleanup);

it("plans the Explainer from its brief without requiring a separate title", async () => {
  const scenes = Array.from({ length: 6 }, (_, i) => ({
    line: `Rain explanation ${i + 1}`, prompt: `Rain illustration ${i + 1}`, label: `Scene ${i + 1}`,
  }));
  invoke.mockImplementation(async (name:string)=>name==="generate-speech"?{data:{voices:[]},error:null}:name==="generate-script"?{data:{scenes},error:null}:{data:{error:"Illustration unavailable"},error:null});
  render(<FilmBuilder />);
  fireEvent.change(screen.getByLabelText("Video brief"), { target: { value: "  Explain how rain forms.  " } });
  fireEvent.click(screen.getByRole("button", { name: "Generate film" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("generate-script", {
    body: { explainerBrief: "Explain how rain forms." }, signal: expect.any(AbortSignal),
  }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Illustration unavailable"));
  expect(JSON.parse(localStorage.getItem("genvast.film.explainer-test") || "{}").scenes).toHaveLength(6);
  expect(screen.getByRole("button", { name: "Resume generation" })).toBeEnabled();
});

it("keeps the form visible and retryable when an outdated service rejects the brief", async () => {
  invoke.mockResolvedValue({ data: null, error: {
    context: { json: async () => ({ error: "Missing title" }) }, message: "Edge function returned 400",
  } });
  render(<FilmBuilder />);
  fireEvent.change(screen.getByLabelText("Video brief"), { target: { value: "Explain rain." } });
  fireEvent.click(screen.getByRole("button", { name: "Generate film" }));
  await waitFor(() => expect(screen.getByText(/needs the Explainer update/)).toBeInTheDocument());
  expect(screen.getByLabelText("Video brief")).toHaveValue("Explain rain.");
  expect(screen.getByRole("button", { name: "Generate film" })).toBeEnabled();
});

it("blocks planning when the brief is empty", () => {
  render(<FilmBuilder />);
  expect(screen.getByRole("button", { name: "Generate film" })).toBeDisabled();
  expect(invoke).not.toHaveBeenCalledWith("generate-script",expect.anything());
});
it("uses one click to plan a whiteboard and export the six narrated scenes", async () => {
  const { renderFilm } = await import("./renderFilm");
  const scenes = Array.from({length:6}, (_, i) => ({line:"Line "+i, prompt:"Diagram "+i, label:"Step "+i}));
  invoke.mockImplementation(async name => ({data:name === "generate-script" ? {scenes}
    : name === "generate-visual" ? {image_url:"https://example.com/chart.png"}
    : {audio_url:"https://example.com/audio.mp3"}}));
  render(<FilmBuilder format="auto"/>);
  fireEvent.change(screen.getByLabelText("What should your video explain?"), {target:{value:"Compound interest"}});
  fireEvent.click(screen.getByRole("button",{name:"Create explainer"}));
  await waitFor(() => expect(renderFilm).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({audio:"https://example.com/audio.mp3"})]),expect.any(Function),expect.any(AbortSignal),"whiteboard",60,expect.objectContaining({enabled:false}),expect.any(Function)));
  expect(await screen.findByText("Download video")).toBeVisible();
});
vi.mock("./renderFilm", () => ({renderFilm:vi.fn(async () => new Blob(["video"],{type:"video/mp4"}))}));

it("forwards the selected preset to image generation, draft storage and export", async () => {
  const { renderFilm } = await import("./renderFilm");
  const scenes = Array.from({length:6}, (_, i) => ({line:"Line "+i, prompt:"Visual "+i, label:"Step "+i}));
  invoke.mockImplementation(async name => ({data:name === "generate-script" ? {scenes}
    : name === "generate-visual" ? {image_url:"https://example.com/art.png"}
    : {audio_url:"https://example.com/audio.mp3"}}));
  render(<FilmBuilder format="whiteboard"/>);
  fireEvent.change(screen.getByLabelText("Video brief"), {target:{value:"Explain camera lenses"}});
  fireEvent.click(screen.getByRole("button", {name:"Black & white studio photo"}));
  fireEvent.click(screen.getByRole("button", {name:"Generate film"}));

  const renderButton = await screen.findByRole("button", {name:"Render video"});
  const prompts = invoke.mock.calls.filter(([name]) => name === "generate-visual").map(([, request]) => request.body.prompt);
  expect(prompts.length).toBeGreaterThan(0);
  for (const [, request] of invoke.mock.calls.filter(([name]) => name === "generate-visual"))
    expect(request.body).toMatchObject({format:"whiteboard", whiteboard_style:"bw-photo"});
  for (const prompt of prompts) expect(prompt).toContain(getWhiteboardStyle("bw-photo").direction);
  expect(JSON.parse(localStorage.getItem("genvast.film.explainer-test.whiteboard")!).whiteboardStyle).toBe("bw-photo");
  fireEvent.click(renderButton);
  await waitFor(() => {
    const [rendered] = vi.mocked(renderFilm).mock.lastCall!;
    expect(rendered).toHaveLength(6);
    expect(rendered.every(scene => scene.whiteboardStyle === "bw-photo")).toBe(true);
  });
});
