import { it, expect, vi, beforeEach } from "vitest";
import { webcrypto } from "node:crypto";
import { generateNarration } from "../lib/generateNarration";
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
beforeEach(() => { invoke.mockReset(); vi.stubGlobal("crypto", webcrypto); });
it("keeps short trials as a single unchanged request", async () => {
  invoke.mockResolvedValue({ data: { audio_url: "https://audio.test/sample" } });
  const body = { text: "Hello.", voice: "eleven_Voice", response_format: "mp3" };
  await generateNarration(body);
  expect(invoke).toHaveBeenCalledExactlyOnceWith("generate-speech", { body });
});
it("submits bounded parts separately then returns one saved assembled recording", async () => {
  invoke.mockImplementation(async (_name, { body }) => ({ data: body.action === "assemble" ? { audio_url: "https://audio.test/full.wav", format: "wav" } : { part_key: `${body.batch_index}-` + "b".repeat(64) } }));
  const text = "Hello world. ".repeat(1700), progress = vi.fn();
  const result = await generateNarration({ text, voice: "eleven_Voice", emotion: "happy" }, progress);
  const calls = invoke.mock.calls.map(call => call[1].body);
  const parts = calls.filter(body => body.action === "batch_part");
  expect(parts.map(body => body.text).join("")).toBe(text);
  expect(parts.every(body => body.text.length <= 10000)).toBe(true);
  expect(parts.every(body => body.voice === "eleven_Voice" && body.emotion === "happy")).toBe(true);
  expect(progress).toHaveBeenLastCalledWith(parts.length, parts.length);
  expect(calls.at(-1).action).toBe("assemble");
  expect(result.audio_url).toContain("full.wav");
});
it("stops on a failed part without retrying or assembling incomplete audio", async () => {
  invoke.mockResolvedValueOnce({ data: { part_key: "0-" + "b".repeat(64) } }).mockResolvedValueOnce({ data: { error: "Unconfirmed request" } });
  await expect(generateNarration({ text: "Hello. ".repeat(3000), voice: "eleven_Voice" })).rejects.toThrow("Unconfirmed request");
  expect(invoke).toHaveBeenCalledTimes(2);
});
