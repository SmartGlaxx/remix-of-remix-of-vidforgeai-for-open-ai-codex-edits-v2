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
  fireEvent.click(screen.getByRole("button", { name: /^Try voice$/ }));
  expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/sample.mp3");
  expect(invoke).not.toHaveBeenCalled();
});

it("sends the editable sentence, selected voice and emotion and reuses the completed trial", async () => {
  invoke.mockResolvedValue({ data: { audio_url: "https://example.test/trial.mp3" } });
  render(<VoiceAudition {...props} />);
  fireEvent.change(screen.getByLabelText("Short trial sentence"), { target: { value: "This is my sentence." } });
  fireEvent.click(screen.getByRole("button", { name: "Try my sentence" }));
  await waitFor(() => expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/trial.mp3"));
  expect(invoke).toHaveBeenCalledWith("generate-speech", { body: { text: "This is my sentence.", voice: props.voice, emotion: "happy", response_format: "mp3" } });
  fireEvent.click(screen.getByRole("button", { name: "Try my sentence" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Trial ready"));
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("keeps the trial box strictly for short sentences with no whole-script generation option", () => {
  render(<VoiceAudition {...props} />);
  expect(screen.queryByRole("button", { name: /Try & generate/i })).not.toBeInTheDocument();
  expect(screen.queryByText(/Generate whole script audio/i)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Short trial sentence"), { target: { value: "   " } });
  expect(screen.getByRole("button", { name: "Try my sentence" })).toBeDisabled();
  expect(invoke).not.toHaveBeenCalled();
});