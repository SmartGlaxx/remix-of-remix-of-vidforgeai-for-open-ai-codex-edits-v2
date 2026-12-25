import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { retakeNarrationScene, speechRequest } from "../../explainer-worker/sceneAssets.mjs";
import { narrationEmotions, normalizeNarrationEmotion } from "../../supabase/functions/_shared/narrationEmotion";
import { countSpokenWords } from "../../supabase/functions/_shared/narrationPerformance";

const code = ts.transpile(readFileSync("supabase/functions/explainer-edit/index.ts", "utf8").replace(/^import .*;\n/gm, ""),
  { target: ts.ScriptTarget.ES2022 });
const owner = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const requestId = "33333333-3333-4333-8333-333333333333";
const nextId = "44444444-4444-4444-8444-444444444444";
const originalPath = `${owner}/${id}/scene-0.mp4`;
const candidatePath = `${owner}/${id}/scene-0-take-${requestId}.mp4`;

function setup() {
  const job = {
    id, owner_id: owner, state: "done", voice: "eleven_voice", format: "whiteboard",
    output_path: `${owner}/${id}/final.mp4`,
    edit_request: null as Record<string, unknown> | null,
    scenes: [{ line: "Original copy.", audio: "original.mp3", clip_path: originalPath }],
  };
  let handler: (request: Request) => Promise<Response>;
  const update = vi.fn((patch: object) => {
    Object.assign(job, JSON.parse(JSON.stringify(patch)));
    return query;
  });
  const query = {
    update, select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    maybeSingle: async () => ({ data: job }),
  };
  new Function("createClient", "z", "narrationEmotions", "normalizeNarrationEmotion", "countSpokenWords", "Deno", code)(
    () => ({ auth: { getUser: async () => ({ data: { user: { id: owner } } }) }, from: () => query }),
    z, narrationEmotions, normalizeNarrationEmotion, countSpokenWords, { env: { get: () => "test" }, serve: (fn: typeof handler) => { handler = fn; } },
  );
  return { job, update, call: (action: string, values: object) => handler(new Request("https://test.invalid", {
    method: "POST",
    headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
    body: JSON.stringify({ action, export_id: id, request_id: requestId, ...values }),
  })) };
}

it("persists edited text for speech, switches the active line on acceptance, and restores the earlier line with its clip", async () => {
  const { job, call } = setup();
  const line = "[sigh] Revised copy.";
  expect((await call("retake", { index: 0, prompt: "Keep the drawing", line })).ok).toBe(true);
  expect(job.edit_request).toMatchObject({ kind: "retake", stage: "queued", line, emotion: "neutral" });
  expect(job.scenes[0].line).toBe("Original copy.");

  const speech = vi.fn();
  await speech(speechRequest(job, retakeNarrationScene(job.scenes[0], job.edit_request)));
  expect(speech).toHaveBeenCalledWith({ text: line, voice: "eleven_voice", emotion: "neutral", word_timing: true });

  job.state = "done";
  Object.assign(job.edit_request, { stage: "ready", candidate_path: candidatePath, audio: "new.mp3" });
  expect((await call("accept", { request_id: nextId })).ok).toBe(true);
  expect(job.scenes[0]).toMatchObject({ line, audio: "new.mp3", clip_path: candidatePath });

  job.state = "done";
  job.edit_request = null;
  expect((await call("restore_previous", { request_id: nextId, index: 0, path: originalPath })).ok).toBe(true);
  expect(job.scenes[0]).toMatchObject({ line: "Original copy.", audio: "original.mp3", clip_path: originalPath });
});

it("rejects an audio-tag-only replacement", async () => {
  const { call, update } = setup();
  expect((await call("retake", { index: 0, prompt: "Keep the drawing", line: "[sigh] [pause]" })).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});

it("uses the replacement voice independently and restores the original passage slice with its take", async () => {
  const { job, call } = setup();
  const timing = { passage_audio:"original.mp3", audio_start:3.4, audio_end:6.8 };
  Object.assign(job.scenes[0], timing);
  expect((await call("retake", { index: 0, prompt: "Same illustration", line:"Different line." })).ok).toBe(true);
  expect(retakeNarrationScene(job.scenes[0], job.edit_request)).not.toHaveProperty("passage_audio");

  job.state = "done";
  Object.assign(job.edit_request, { stage:"ready", candidate_path:candidatePath, audio:"retake.mp3" });
  expect((await call("accept", { request_id:nextId })).ok).toBe(true);
  expect(job.scenes[0]).not.toHaveProperty("audio_start");
  expect(job.scenes[0].audio).toBe("retake.mp3");

  job.state = "done";
  job.edit_request = null;
  expect((await call("restore_previous", { request_id:nextId, index:0, path:originalPath })).ok).toBe(true);
  expect(job.scenes[0]).toMatchObject(timing);
});
