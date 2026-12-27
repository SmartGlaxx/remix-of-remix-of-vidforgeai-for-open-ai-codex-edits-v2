import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { auditionParts, VoiceAudition } from "@/components/explainer/VoiceAudition";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });
const props = { voice: "eleven_test_voice", voiceName: "Sarah", emotion: "happy" as const };
function openMenu() { fireEvent.keyDown(screen.getByRole("button", { name: "Try & generate" }), { key: "ArrowDown" }); }

it("loads a free recorded sample without a speech request", () => {
  render(<VoiceAudition {...props} previewUrl="https://example.test/sample.mp3" />);
  fireEvent.click(screen.getByRole("button", { name: /^Try voice$/ }));
  expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/sample.mp3");
  expect(invoke).not.toHaveBeenCalled();
});

it("sends the editable sentence, selected voice and emotion and reuses the completed trial", async () => {
  invoke.mockResolvedValue({ data: { audio_url: "https://example.test/trial.mp3" } });
  render(<VoiceAudition {...props} />);
  fireEvent.change(screen.getByLabelText("Trial sentence"), { target: { value: "This is my sentence." } });
  openMenu();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Try my sentence" }));
  await waitFor(() => expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/trial.mp3"));
  expect(invoke).toHaveBeenCalledWith("generate-speech", { body: { text: "This is my sentence.", voice: props.voice, emotion: "happy", response_format: "mp3" } });
  openMenu(); fireEvent.click(await screen.findByRole("menuitem", { name: "Try my sentence" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Audio ready"));
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("requires confirmation, retains completed script parts and reuses them after a failed part", async () => {
  const narration = "Hello world. ".repeat(1000);
  invoke.mockResolvedValueOnce({ data: { audio_url: "https://example.test/part1.mp3" } })
    .mockResolvedValueOnce({ data: { error: "Queue unavailable" } })
    .mockResolvedValueOnce({ data: { audio_url: "https://example.test/part2.mp3" } });
  render(<VoiceAudition {...props} narration={narration} />);
  openMenu(); fireEvent.click(await screen.findByRole("menuitem", { name: "Generate whole script audio" }));
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm audio generation" }));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/part1.mp3");
  openMenu(); fireEvent.click(await screen.findByRole("menuitem", { name: "Generate whole script audio" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm audio generation" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Audio ready"));
  expect(invoke).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole("button", { name: "Play part 2" }));
  expect(screen.getByLabelText("Voice audio preview")).toHaveAttribute("src", "https://example.test/part2.mp3");
});

it("disables whole script generation without narration", async () => {
  render(<VoiceAudition {...props} />);
  openMenu();
  expect(await screen.findByRole("menuitem", { name: "Generate whole script audio" })).toHaveAttribute("data-disabled");
  expect(invoke).not.toHaveBeenCalled();
});

it("chunks long narration below the service cap without dropping words or breaking cues", () => {
  const text = (`[whispers] ${"word ".repeat(1600)}<break time="0.8s" /> `).repeat(4);
  const parts = auditionParts(text);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every(part => part.length <= 9000)).toBe(true);
  expect(parts.join(" ")).toBe(text.trim());
  expect(() => auditionParts("x".repeat(9001))).toThrow("too long");
});