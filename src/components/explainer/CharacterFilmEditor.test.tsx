import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CharacterFilmEditor, { type EditableFilmShot, type EditableTake } from "./CharacterFilmEditor";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), upload: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  functions: { invoke: mocks.invoke },
  storage: { from: () => ({ upload: mocks.upload }) },
} }));

const owner = "64d11fba-17f2-44ea-b78d-98d3fa0c3f07";
const filmId = "88d1a1d7-ccf8-42fc-9a95-e024084ceec4";
const shot: EditableFilmShot = { id: "shot-1", index: 0, chapter: 0, duration: 5, line: "Narration stays", purpose: "Opening", state: "ready", video_path: "owner/original.mp4", video_url: "https://media.test/original.mp4" };
const film = { id: filmId, state: "ready", music_path: null, preparation: { style: "animated", camera_mode: null } };
const take = (over: Partial<EditableTake>): EditableTake => ({ id: "take-1", film_id: filmId, shot_id: shot.id, owner_id: owner, request_id: "request-1", state: "candidate", video_path: "owner/candidate.mp4", video_url: "https://media.test/candidate.mp4", action: "New action", created_at: "2026-12-10T00:00:00Z", ...over });

beforeEach(() => { vi.clearAllMocks(); mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null }); mocks.upload.mockResolvedValue({ error: null }); });
afterEach(cleanup);

it("requires explicit paid confirmation before submitting the selected scene retake", async () => {
  render(<CharacterFilmEditor owner={owner} film={film} shots={[shot]} takes={[]} onChanged={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Direction for the replacement"), { target: { value: "Show a reverse close-up" } });
  fireEvent.click(screen.getByRole("button", { name: /Regenerate this scene/ }));
  expect(mocks.invoke).not.toHaveBeenCalled();
  expect(screen.getByText("In the film")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Confirm paid retake/ }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "start_retake", shot_id: "shot-1", direction: "Show a reverse close-up", confirm_paid: true }) }));
});

it("reviews a candidate before accepting it without replacing the original in the browser", async () => {
  render(<CharacterFilmEditor owner={owner} film={film} shots={[shot]} takes={[take({})]} onChanged={vi.fn()} />);
  expect(screen.getByLabelText("Current scene 1")).toHaveAttribute("src", "https://media.test/original.mp4");
  expect(screen.getByLabelText("Replacement scene 1")).toHaveAttribute("src", "https://media.test/candidate.mp4");
  fireEvent.click(screen.getByRole("button", { name: "Use replacement in film" }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("character-film", { body: { action: "accept_take", take_id: "take-1" } }));
  expect(mocks.invoke).not.toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "start_retake" }) });
});

it("restores an earlier accepted take without a new render", async () => {
  const takes = [take({ id: "current", state: "current" }), take({ id: "earlier", state: "archived", video_url: "https://media.test/earlier.mp4" })];
  render(<CharacterFilmEditor owner={owner} film={film} shots={[shot]} takes={takes} onChanged={vi.fn()} />);
  fireEvent.click(screen.getByText("Saved takes (2)"));
  fireEvent.click(screen.getByRole("button", { name: "Restore without rendering" }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("character-film", { body: { action: "restore_take", take_id: "earlier" } }));
});

it("uploads owner-scoped music even before the film has any retakes", async () => {
  render(<CharacterFilmEditor owner={owner} film={film} shots={[shot]} takes={[]} onChanged={vi.fn()} />);
  const input = screen.getByLabelText("Character film music file") as HTMLInputElement;
  const file = new File(["music"], "theme.mp3", { type: "audio/mpeg" });
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  fireEvent.change(input);
  fireEvent.click(screen.getByRole("button", { name: "Add music to film" }));
  await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${owner}/${filmId}/music-[0-9a-f-]+\\.mp3$`)), file, { contentType: "audio/mpeg" }));
  expect(mocks.invoke).toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "music", id: filmId, path: expect.stringContaining(`${owner}/${filmId}/music-`) }) });
});

it("retries saving a completed replacement without submitting another render", async () => {
  render(<CharacterFilmEditor owner={owner} film={film} shots={[shot]} takes={[take({ state: "save_failed", animation_id: "job-1", video_url: null })]} onChanged={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Retry saving replacement · no new render" }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("character-film", { body: { action: "retry_take", take_id: "take-1" } }));
  expect(mocks.invoke).not.toHaveBeenCalledWith("character-film", { body: expect.objectContaining({ action: "start_retake" }) });
});

it("keeps the current clip visible and blocks duplicate submissions while a candidate renders", () => {
  render(<CharacterFilmEditor owner={owner} film={film} shots={[shot]} takes={[take({ state: "generating", video_url: null })]} onChanged={vi.fn()} />);
  expect(screen.getByLabelText("Current scene 1")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Creating the replacement (generating). The original remains in the film.");
  expect(screen.queryByRole("button", { name: /Regenerate this scene/ })).not.toBeInTheDocument();
});

it("submits a narration-only retake in the chosen emotion after confirmation", async () => {
  render(<CharacterFilmEditor owner={owner} film={{...film,preparation:{...film.preparation,scene_narration:true}}}
    shots={[{...shot,direction:{emotion:"happy",scene_audio:{path:"owner/saved.wav",seconds:5}}}]} takes={[]} onChanged={vi.fn()}/>);
  const delivery = screen.getByLabelText("Emotion");
  expect(delivery).toHaveValue("happy");
  fireEvent.change(delivery, {target:{value:"surprised"}});
  fireEvent.click(screen.getByRole("button", {name:"Regenerate narration"}));
  expect(mocks.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", {name:"Confirm narration retake"}));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("character-film", {body:expect.objectContaining({
    action:"start_retake", shot_id:"shot-1", direction:"", emotion:"surprised", confirm_paid:true,
  })}));
});
