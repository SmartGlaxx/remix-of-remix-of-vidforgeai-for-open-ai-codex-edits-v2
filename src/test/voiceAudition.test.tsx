import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VoiceAudition } from "@/components/explainer/VoiceAudition";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });
const props = { voice: "eleven_test_voice", voiceName: "Sarah", emotion: "happy" as const };

it("loads a free recorded sample without a speech request", () => {
  render(<VoiceAudition {...props} previewUrl="https://example.test/sample.mp3" />);
  fireEvent.click(screen.getByRole("button", { name: /^Voice$/ }));
  expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/sample.mp3");
  expect(invoke).not.toHaveBeenCalled();
});

it("sends the editable sentence, selected voice and emotion and reuses the completed trial", async () => {
  invoke.mockResolvedValue({ data: { audio_url: "https://example.test/trial.mp3" } });
  render(<VoiceAudition {...props} />);
  fireEvent.change(screen.getByLabelText("Trial sentence"), { target: { value: "This is my sentence." } });
  fireEvent.click(screen.getByRole("button", { name: "Preview with mood" }));
  await waitFor(() => expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/trial.mp3"));
  expect(invoke).toHaveBeenCalledWith("generate-speech", { body: { text: "This is my sentence.", voice: props.voice, emotion: "happy", response_format: "mp3" } });
  fireEvent.canPlay(screen.getByLabelText("Voice audio preview"));
  fireEvent.click(screen.getByRole("button", { name: "Try another preview" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Trial ready"));
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("keeps the trial box strictly for short sentences with no whole-script generation option", () => {
  render(<VoiceAudition {...props} />);
  expect(screen.queryByRole("button", { name: /Try & generate/i })).not.toBeInTheDocument();
  expect(screen.queryByText(/Generate whole script audio/i)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Trial sentence"), { target: { value: "   " } });
  expect(screen.getByRole("button", { name: "Preview with mood" })).toBeDisabled();
  expect(invoke).not.toHaveBeenCalled();
});
it("enables the speaker only once the mood preview can play and replays it without generating audio", async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  let finish!: (value: unknown) => void;
  invoke.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  render(<VoiceAudition {...props} previewUrl="https://example.test/sample.mp3" />);

  const speaker = screen.getByRole("button", { name: "Play mood preview" });
  const generate = screen.getByRole("button", { name: "Preview with mood" });
  expect(speaker).toBeDisabled();
  expect(speaker.compareDocumentPosition(generate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(generate);
  expect(screen.getByRole("button", { name: "Try another preview" })).toBeDisabled();
  expect(speaker).toBeDisabled();
  finish({ data: { audio_url: "https://example.test/trial.mp3" } });
  const trial = await screen.findByLabelText<HTMLAudioElement>("Voice audio preview");
  expect(speaker).toBeDisabled();

  fireEvent.canPlay(trial);
  expect(speaker).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: /^Voice$/ }));
  trial.currentTime = 2;
  fireEvent.click(speaker);
  expect(play.mock.instances.at(-1)).toBe(trial);
  expect(trial.currentTime).toBe(0);
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("keeps the mood speaker inactive when generation fails and allows another try", async () => {
  invoke.mockResolvedValueOnce({ error: { message: "Speech unavailable." } });
  render(<VoiceAudition {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Preview with mood" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Speech unavailable.");
  expect(screen.getByRole("button", { name: "Play mood preview" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Try another preview" })).toBeEnabled();
});
