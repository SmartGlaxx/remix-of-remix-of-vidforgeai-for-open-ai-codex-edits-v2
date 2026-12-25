import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { retakeNarrationScene, speechRequest } from "../../explainer-worker/sceneAssets.mjs";
import { narrationEmotions, normalizeNarrationEmotion } from "../../supabase/functions/_shared/narrationEmotion";
import { isPictureUpload, pictureMaxBytes, pictureNumbers, pictureProblem, pictureReferenceLimit, scenePicture, supportsPictureReferences } from "../../supabase/functions/_shared/explainerPictures.mjs";
import { pictureDownloadUrl } from "../../supabase/functions/_shared/explainerPictureStorage";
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
  const storage = {
    info: vi.fn(async (_path: string) => ({ data: { size: 123 }, error: null })),
    createSignedUrl: vi.fn(async () => ({ data: { signedUrl: "https://test.invalid/signed" } })),
    download: vi.fn(async () => ({ data: new Blob(["art"], { type:"image/png" }) })),
    upload: vi.fn(async () => ({ error: null })),
    exists: vi.fn(async () => ({ data: false })),
  };
  const dependencies = { z, narrationEmotions, normalizeNarrationEmotion, countSpokenWords, isPictureUpload,
    pictureMaxBytes, pictureNumbers, pictureProblem, pictureReferenceLimit, scenePicture, supportsPictureReferences, pictureDownloadUrl,
    createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: owner } } }) }, from: () => query, storage: { from: () => storage } }),
    Deno: { env: { get: () => "https://test.invalid" }, serve: (fn: typeof handler) => { handler = fn; } },
  };
  new Function(...Object.keys(dependencies), code)(...Object.values(dependencies));
  return { job, update, storage, query, call: (action: string, values: object) => handler(new Request("https://test.invalid", {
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


const savedPicture = "https://test.invalid/storage/v1/object/public/visuals/generated/123-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png";
const uploadedPicture = `${owner}/${id}/ref-${nextId}.png`;

it("stores canonical scene references and a same-owner upload on the authorized retake", async () => {
  const { job, call, storage, query } = setup();
  job.scenes.push({ line: "A portrait.", clip_path: originalPath, audio:"voice.mp3" });
  Object.assign(job.scenes[1], { image: savedPicture });
  const response = await call("retake", { index: 0, prompt: "Use @PICTURE02 and the hat from @picture2", reference_path: uploadedPicture });
  expect(response.status).toBe(200);
  expect(query.eq).toHaveBeenCalledWith("owner_id", owner);
  expect(storage.info).toHaveBeenCalledWith(uploadedPicture);
  expect(job.edit_request).toMatchObject({ picture_indices: [2], reference_path: uploadedPicture });
});

it.each([
  [`${nextId}/${id}/ref-${nextId}.png`], [`${owner}/${nextId}/ref-${nextId}.png`],
  [`${owner}/${id}/ref-${nextId}.svg`], [`${owner}/${id}/../ref-${nextId}.jpg`],
  [`${owner}/${id}/ref-not-a-uuid.jpg`], ["https://test.invalid/image.webp"],
])("rejects reference paths outside the allowed owner folder and filename pattern (%s)", async reference_path => {
  const { call, storage, update } = setup();
  expect((await call("retake", { index: 0, prompt: "Use a new person", reference_path })).status).toBe(400);
  expect(storage.info).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it.each([
  ["Edit @picture0", "out of range"],
  ["Edit @picture2", "out of range"],
  ["Edit @picture1", "no saved image"],
  ["Edit @picture1 @picture2 @picture3 @picture4", "up to 3"],
])("rejects unusable picture mentions (%s)", async (prompt, message) => {
  const { call, update } = setup();
  const result = await call("retake", { index:0, prompt });
  expect(result.status).toBe(400);
  expect((await result.json()).error).toContain(message);
  expect(update).not.toHaveBeenCalled();
});

it("rejects a missing or oversized uploaded reference before queuing paid work", async () => {
  const { call, storage, update } = setup();
  storage.info.mockResolvedValueOnce({ data: { size: 10_000_001 }, error: null });
  expect((await call("retake", { index: 0, prompt:"Try a new person", reference_path: uploadedPicture })).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});

it("signs current and candidate pictures from film-media and keeps accepted and restored artwork aligned with its clip", async () => {
  const { call, job, storage } = setup();
  Object.assign(job.scenes[0], { image: savedPicture });
  const replacement = savedPicture.replace("123-", "124-");
  expect((await call("download_picture", { index: 0 })).status).toBe(200);
  expect(storage.createSignedUrl).toHaveBeenCalledWith(expect.stringContaining(`${owner}/${id}/picture-`), 900, { download: "scene-1.png" });
  expect((await call("download_picture", { index: 0, candidate: true })).status).toBe(404);
  expect((await call("retake", { index: 0, prompt:"Edit this picture" })).status).toBe(200);
  job.state = "done";
  Object.assign(job.edit_request, { stage: "ready", candidate_path: candidatePath, image: replacement });
  expect((await call("download_picture", { index: 0, candidate: true })).status).toBe(200);
  expect(storage.createSignedUrl).toHaveBeenLastCalledWith(expect.stringContaining("/picture-124-"), 900, { download: "scene-1-replacement.png" });
  expect((await call("accept", { request_id: nextId })).ok).toBe(true);
  expect(job.scenes[0]).toMatchObject({ image: replacement, clip_path: candidatePath });
  job.state = "done";
  job.edit_request = null;
  expect((await call("restore_previous", { request_id: nextId, index: 0, path: originalPath })).ok).toBe(true);
  expect(job.scenes[0]).toMatchObject({ image: savedPicture, clip_path: originalPath });
});
