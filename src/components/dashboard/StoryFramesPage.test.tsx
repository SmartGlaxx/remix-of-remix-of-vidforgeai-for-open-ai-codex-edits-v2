import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import StoryFramesPage from "./StoryFramesPage";

const db = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: db.invoke } } }));
vi.mock("@/contexts/ProjectContext", () => ({ useProject: () => ({ scriptSections: [{ text: "My exact finished narration." }], voice: "eleven_test_voice", setVoice: vi.fn(), voiceEmotion: "neutral", setVoiceEmotion: vi.fn() }) }));
vi.mock("@/components/explainer/VoiceSettings", () => ({ VoiceSettings: () => <div>Voice settings</div> }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("accepts plain narration and sends it unchanged to the picture planner", async () => {
  db.invoke.mockResolvedValue({ data: { plan: null } });
  render(<StoryFramesPage />);
  fireEvent.change(screen.getByLabelText("Narration"), { target: { value: "He walks in. He opens the book." } });
  fireEvent.click(screen.getByRole("button", { name: "Plan the pictures" }));
  await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("visual-director", { body: { action: "plan", narration: "He walks in. He opens the book.", style: "Cinematic photorealism. Live-action feature-film lighting, natural anatomy, lens depth and rich tonal contrast.", audio_mode: "narration" } }));
  expect(db.invoke).toHaveBeenCalledTimes(1);
});

it("expands a prompt to the exact requested word count and leaves the result editable", async () => {
  db.invoke.mockResolvedValue({ data: { narration: "A finished story with exactly ninety words.", word_count: 90 } });
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Write from a prompt" }));
  fireEvent.change(screen.getByLabelText("Story prompt"), { target: { value: "A story about learning to save money" } });
  fireEvent.change(screen.getByLabelText("Word count"), { target: { value: "90" } });
  fireEvent.click(screen.getByRole("button", { name: "Write narration" }));
  await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("visual-director", { body: { action: "write_narration", prompt: "A story about learning to save money", target: { mode: "words", value: 90 } } }));
  expect(screen.getByLabelText("Narration")).toHaveValue("A finished story with exactly ninety words.");
  expect(db.invoke).toHaveBeenCalledTimes(1);
});

it("generates editable narration audio for narration and mixed audio modes", async () => {
  db.invoke.mockResolvedValue({ data: { audio_url: "https://audio.test/narration.mp3" } });
  render(<StoryFramesPage />);
  fireEvent.click(screen.getByRole("radio", { name: /Narration \+ in-video sound/ }));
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
  await waitFor(() => expect(db.invoke).toHaveBeenCalledWith("visual-director", { body: { action: "write_narration", prompt: "A morning routine", target: { mode: "seconds", value: 60 } } }));
  expect(screen.getByLabelText("Narration")).toHaveValue("A one minute story.");
});
