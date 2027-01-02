import { groundedResearch } from "../_shared/briefResearch.ts";
import { monetizationPrompt, platformIds, type MonetizationPlatform } from "../_shared/monetizationPlatforms.ts";
import { candidateSchema } from "../_shared/hookWriter.ts";
import { type HookCandidate } from "../_shared/hookIntelligence.ts";
import { spokenBeats } from "../_shared/narratedCuts.ts";
import { CHARACTER_CLIP_SECONDS } from "../_shared/characterVideo.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { VISUAL_DIRECTOR_SYSTEM, audioDirection, endKeyframesSchema, loneSceneShots, terminalSceneShots, keyframeClips, visualDirectorSchema, validateVisualPlan, visualDirectorSystem, executionSteps, pictureStyle, narrationLines, trackObjects, type PlanBatchContext, type StoryAudioMode, type VisualDirectorPlan } from "../_shared/visualDirector.ts";
import { stickAges, stickCastIds, stickPictureDirection, stickPresetIds, stickPresets, stickWorlds, type StickFigures, type StickPresetId } from "../_shared/stickFigures.ts";
import { storyStyleReference, videoStyleReference } from "../_shared/videoStyleReference.ts";
import { generateAndStore } from "../_shared/openai-image.ts";
import { ownsImage } from "../_shared/prunaContract.ts";
import { imageRevisionPrompt } from "./imageRevision.ts";
import { completeEndKeyframes } from "./endKeyframes.ts";
import { countSpokenWords } from "../_shared/narrationPerformance.ts";
import { estimatedNarrationSeconds, MAX_NARRATION_SECONDS, MAX_NARRATION_WORDS, MIN_NARRATION_SECONDS, MIN_NARRATION_WORDS, narrationWordBounds, targetWordCount, withinNarrationTolerance, type NarrationTarget } from "../_shared/narrationDraft.ts";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const PLANNER_TIMEOUT_MS = 120_000;
const END_KEYFRAME_TIMEOUT_MS = 60_000;
function formatZodError(error: z.ZodError) {
  const flat = error.flatten();
  const parts = [
    ...flat.formErrors,
    ...Object.entries(flat.fieldErrors).flatMap(([field, msgs]) => (msgs ?? []).map((m) => `${field}: ${m}`)),
  ];
  return parts.length ? parts.join("; ") : "Invalid request parameters.";
}
async function fetchOpenAI(key: string, payload: unknown, timeoutMs = PLANNER_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
const NarrationTargetWire = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("words"), value: z.number().int().min(MIN_NARRATION_WORDS).max(MAX_NARRATION_WORDS) }),
  z.object({ mode: z.literal("seconds"), value: z.number().int().min(MIN_NARRATION_SECONDS).max(MAX_NARRATION_SECONDS) }),
]);
const PlanBatchContextInput = z.object({
  title: z.string().max(300),
  batch_index: z.number().int().min(0).max(500),
  batch_count: z.number().int().min(1).max(500),
  last_location_id: z.string().max(120),
  last_narration_line: z.string().max(2000),
  last_image_prompt: z.string().max(1000),
  last_object_ledger: z.object({
    stationary: z.array(z.object({ object: z.string().max(120), position: z.string().max(300) })).max(60),
    moving: z.array(z.object({ object: z.string().max(120), from: z.string().max(300), to: z.string().max(300), path: z.string().max(300) })).max(60),
  }).optional(),
});
const unit = z.number().min(0).max(1);
const Region = z.object({ x: unit, y: unit, w: unit, h: unit }).refine((r) => r.w >= 0.01 && r.h >= 0.01 && r.x + r.w <= 1.001 && r.y + r.h <= 1.001, "The highlighted area must lie inside the picture.");
const StickFiguresInput = z.object({
  preset: z.custom<StickPresetId>(id => typeof id === "string" && stickPresetIds.includes(id as StickPresetId)),
  world: z.enum(["preset", "line_art", "abstract"] as const satisfies (keyof typeof stickWorlds)[]),
  cast: z.array(z.object({
    id: z.enum(stickCastIds),
    name: z.string().max(48),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    garment: z.string().min(1).max(30),
    age: z.enum(["child", "teen", "adult", "middle_aged", "older"] as const satisfies (keyof typeof stickAges)[]),
    role: z.string().max(64),
    nationality: z.string().max(64),
    marker: z.string().max(64),
  })).max(stickCastIds.length).refine(cast => new Set(cast.map(person => person.id)).size === cast.length, "Character IDs must be distinct."),
});
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("plan"), monetizationPlatform: z.enum(platformIds).optional(), hook:candidateSchema.optional(), narration: z.string().trim().min(1).max(250_000), opening_only: z.literal(true).optional(), paired_10s: z.literal(true).optional(), style: z.string().max(400).optional(), stick_figures: StickFiguresInput.optional(), audio_mode: z.enum(["narration", "in_video", "mixed"]).default("narration") }),
  z.object({ action: z.literal("plan_batch"), monetizationPlatform: z.enum(platformIds).optional(), hook:candidateSchema.optional(), beats: z.array(z.string().trim().min(1).max(2000)).min(1).max(24), batch_index: z.number().int().min(0).max(500), batch_count: z.number().int().min(1).max(500), previous_context: PlanBatchContextInput.optional(), opening_only: z.literal(true).optional(), paired_10s: z.literal(true).optional(), style: z.string().max(400).optional(), stick_figures: StickFiguresInput.optional(), audio_mode: z.enum(["narration", "in_video", "mixed"]).default("narration") }),
  z.object({ action: z.literal("write_narration"), researchNotes: z.array(z.unknown()).max(10).optional(), monetizationPlatform: z.enum(platformIds).optional(), prompt: z.string().trim().min(1).max(4000), target: NarrationTargetWire, hook:candidateSchema.optional() }),
  z.object({ action: z.literal("render_step"), plan: z.any(), shot: z.number().int().min(1).max(5000), source_path: z.string().max(250).optional(), aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9") }),
  z.object({ action: z.literal("revise_image"), plan: z.any(), shot: z.number().int().min(1).max(5000), source_path: z.string().min(1).max(250), changes: z.string().trim().min(1).max(2000), region: Region.optional(), aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9") }),
]);

/** Small follow-up request: writes only the missing end keyframes, so a long plan is not rewritten (and re-broken) in full. */
async function addEndKeyframes(key: string, p: VisualDirectorPlan, audioMode: StoryAudioMode, targets = loneSceneShots(p)) {
  const castIds = p.stick_figures?.cast.map(person => person.id) ?? [];
  return completeEndKeyframes(p, targets, async (openers, remaining, attempt) => {
    let r: Response;
    try {
      r = await fetchOpenAI(key, { model: "gpt-6.3-astra", reasoning_effort: "low", messages: [
        { role: "system", content: VISUAL_DIRECTOR_SYSTEM },
        { role: "user", content: `Visual style: ${pictureStyle(p)}\n${castDirection(p.stick_figures)}\n${audioDirection(audioMode)}\nEach picture guide below starts a clip that needs a dedicated end keyframe before the next cut. Return EXACTLY ${remaining.length} item${remaining.length === 1 ? "" : "s"} in "keyframes", one for each of these exact after_shot_index values: ${remaining.join(", ")}. For each one, write one END keyframe guide: an edit_previous of that exact image a few seconds later in the same location and camera, showing where the action on its narration line naturally ends (a step taken, a hand reaching, a head turning, an object moved). Set after_shot_index to the opener's shot_index. Follow the DELTA-FIRST rule, give a physical motion_direction and fill object_ledger against the ledger of the opener.\n${JSON.stringify(openers)}` },
      ], response_format: { type: "json_schema", json_schema: { name: "end_keyframes", strict: true, schema: endKeyframesSchema(castIds) } } }, END_KEYFRAME_TIMEOUT_MS);
    } catch (e) {
      const isTimeout = e instanceof DOMException && e.name === "AbortError";
      console.error("visual-director addEndKeyframes network error", { attempt, remaining, isTimeout, message: e instanceof Error ? e.message : String(e) });
      if (isTimeout) {
        return { ok: false, error: "The closing-picture step timed out on this batch. Completed batches are kept — click Continue planning to resume.", status: 504, retryable: false };
      }
      return { ok: false, error: "Could not reach the picture planner for closing pictures.", status: 502, retryable: true };
    }
    if (!r.ok) {
      const detail = (await r.text().catch(() => "")).slice(0, 300);
      console.error("visual-director addEndKeyframes HTTP error", { attempt, remaining, status: r.status, detail });
      if (r.status === 429) {
        return { ok: false, error: "The closing-picture step hit a rate limit (429). Completed batches are kept — try again shortly.", status: 429, retryable: false };
      }
      return { ok: false, error: `Closing-picture request failed (${r.status})`, status: 502, retryable: r.status >= 500 };
    }
    try {
      const body = await r.json();
      const raw = body?.choices?.[0]?.message?.content ?? "{}";
      const parsed = JSON.parse(raw);
      const keyframes = Array.isArray(parsed?.keyframes) ? parsed.keyframes : [];
      if (keyframes.length < remaining.length) {
        console.warn("visual-director addEndKeyframes partial response", { attempt, remaining, returned: keyframes.map((k: { after_shot_index?: number }) => k?.after_shot_index) });
      }
      return { ok: true, keyframes };
    } catch (e) {
      console.error("visual-director addEndKeyframes parse error", { attempt, remaining, message: e instanceof Error ? e.message : String(e) });
      return { ok: false, error: "Closing-picture response could not be parsed.", status: 502, retryable: true };
    }
  });
}

function castDirection(settings?: StickFigures) {
  if (!settings) return "";
  const presence = settings.cast.length
    ? "For each shot and end keyframe, set cast_ids to the IDs of saved characters visible in that frame. Leave the array empty when none are visible."
    : "Assign durable and distinct markers to recurring characters according to the chosen identity rule.";
  return `Treat the Stick Figures style and saved identities as locked invariants. ${presence} Name characters and describe their permanent identity markers and beat-specific expression explicitly in each new and edited keyframe. Put fixed identities in locked_invariants and changing expressions in the image prompt and delta action.`;
}

function batchContinuityPrompt(batch?: { index: number; count: number; previous?: PlanBatchContext }, hook?: HookCandidate) {
  if (!batch) return "";
  const head = `This is batch ${batch.index + 1} of ${batch.count} of one continuous film.`;
  if (!batch.previous) return `${head} Establish the visual look, characters, and locations cleanly so later batches can match them.`;
  const prev = batch.previous;
  const ledger = prev.last_object_ledger?.stationary?.length
    ? `\nObjects at the end of the previous batch: ${prev.last_object_ledger.stationary.map((o) => `${o.object} (${o.position})`).join("; ")}`
    : "";
  return `${head} Film title: "${prev.title}".
Previous batch ended in location "${prev.last_location_id}" on narration line: "${prev.last_narration_line}".
Closing visual state: ${prev.last_image_prompt}${ledger}
Start shot 1 of this batch with generation_mode "new_canvas" as a deliberate cut (new location, reverse angle, or time cut). Keep the same character appearances, clothing, and visual style as the previous batch.`;
}

async function planLines(key: string, lines: string[], audioMode: StoryAudioMode, style?: string, stickFigures?: StickFigures, openingOnly = false, paired = false, batch?: { index: number; count: number; previous?: PlanBatchContext }, hook?: HookCandidate, platform?: MonetizationPlatform) {
  const timed = openingOnly || paired;
  if (timed) audioMode = "narration";
  const castIds = stickFigures?.cast.map(person => person.id) ?? [];
  const continuity = batchContinuityPrompt(batch);
  const messages: { role: string; content: string }[] = [
    { role: "system", content: [visualDirectorSystem(timed, hook, stickFigures ? "stick-figure" : "character"), paired && "For an uninterrupted take, the next opening is also the current clip's ending: show the exact pose and state reached after the current beat's action. Use new_canvas for a deliberate cut. Each guide's motion_direction describes what will happen after that guide.", castDirection(stickFigures), platform ? monetizationPrompt(platform) : ""].filter(Boolean).join("\n") },
    { role: "user", content: [`Visual style: ${stickFigures ? stickPictureDirection(stickFigures) : style ?? "Flat 2D cartoon illustration, clean line art, warm light"}`, audioDirection(audioMode), continuity, `Narration lines:\n${lines.map((l, i) => `${i + 1}. ${l}`).join("\n")}`].filter(Boolean).join("\n") },
  ];
  let last: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    let r: Response;
    try {
      r = await fetchOpenAI(key, { model: "gpt-6.3-astra", reasoning_effort: "low", messages, response_format: { type: "json_schema", json_schema: { name: "visual_director_plan", strict: true, schema: visualDirectorSchema(castIds, timed) } } });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        return { error: "The picture planner timed out on this batch. Completed batches are kept — click Continue planning to resume.", status: 504 };
      }
      return { error: "Could not reach the picture planner. Completed batches are kept — try again.", status: 502 };
    }
    if (!r.ok) return { error: `Planner request failed (${r.status})`, status: r.status === 429 ? 429 : 502 };
    const content = (await r.json())?.choices?.[0]?.message?.content ?? "{}";
    let p = JSON.parse(content) as VisualDirectorPlan;
    // The editorial warning is advisory. Keep the selected framing in the
    // visual plan even if the model paraphrases it.
    if (hook && p.shots?.[0]?.image_prompt) {
      const first = p.shots[0];
      if (!first.image_prompt.startsWith(hook.firstFrame)) first.image_prompt = hook.firstFrame + "\n" + first.image_prompt;
      if (!first.needs_motion || !first.motion_direction?.trim() || /^(static|no motion|holds? still)[.!]?$/i.test(first.motion_direction.trim())) {
        first.motion_direction = hook.timedVisualBeats.map(beat=>beat.visual).join("; ");
      }
      first.needs_motion = true;
    }
    // Settings come from the validated request, never from planner output.
    if (stickFigures) {
      p.stick_figures = stickFigures;
      p.visual_style = stickPresets[stickFigures.preset].name;
    } else if (style) p.visual_style = style;
    if (paired) {
      last = validateVisualPlan(p, lines, audioMode, true, hook);
      if (!last.length) {
        const ends = await addEndKeyframes(key, p, audioMode, terminalSceneShots(p));
        if (!ends.ok) return { error: ends.error, status: ends.status };
        p = { ...ends.plan, paired_10s: true };
      }
    } else if (openingOnly) {
      p = { ...p, opening_only: true };
    } else {
      const ends = await addEndKeyframes(key, p, audioMode);
      if (!ends.ok) return { error: ends.error, status: ends.status };
      p = ends.plan;
    }
    p = trackObjects(p);
    // The selected audio method decides whether clips carry sound, so it is recorded by the server, not the planner.
    p.audio_mode = audioMode;
    if (audioMode === "narration") p.shots?.forEach((s) => { s.sound_cue = ""; });
    if (!paired || p.paired_10s) last = validateVisualPlan(p, lines, audioMode, openingOnly && !paired, hook);
    if (paired && p.paired_10s && keyframeClips(p).length !== lines.length) {
      last.push("Supply exactly one playable start/end keyframe pair per 10-second beat.");
    }
    if (!last.length) return { plan: p, steps: executionSteps(p) };
    messages.push({ role: "assistant", content }, { role: "user", content: `Fix these continuity problems and return the full plan:\n- ${last.join("\n- ")}` });
  }
  return { error: "The director plan failed continuity checks.", issues: last, status: 422 };
}

async function plan(key: string, narration: string, audioMode: StoryAudioMode, style?: string, stickFigures?: StickFigures, openingOnly = false, paired = false, hook?: HookCandidate, platform?: MonetizationPlatform) {
  const timed = openingOnly || paired;
  const lines = timed
    ? spokenBeats(narration, Math.max(1, Math.ceil(countSpokenWords(narration) / (CHARACTER_CLIP_SECONDS * 2.5))))
    : narrationLines(narration);
  if (timed && lines.length > 96) return { error: "This script is too long for a single-request plan. Refresh the page to use batched picture planning.", status: 400 };
  return planLines(key, lines, audioMode, style, stickFigures, openingOnly, paired, undefined, hook, platform);
}

async function writeNarration(key: string, prompt: string, target: NarrationTarget, hook?: HookCandidate, platform?: MonetizationPlatform, notes?: unknown) {
  const words = targetWordCount(target);
  const { min, max } = narrationWordBounds(words);
  const lengthRequest = target.mode === "words"
    ? `Write about ${words} spoken words; anywhere from ${min} to ${max} is acceptable.`
    : `Write about ${words} spoken words, which is approximately ${target.value} seconds at 140 words per minute; anywhere from ${min} to ${max} is acceptable.`;
  const messages: { role: string; content: string }[] = [
    { role: "system", content: `You write engaging, natural narration for an animated explainer. Turn the user's idea into a complete spoken script with a clear beginning, development and ending. Use concrete visual events and plain spoken sentences. Return only JSON with one narration string. Do not include a title, headings, speaker labels, production notes, performance tags or image directions. ${lengthRequest} Count every word carefully.` + (platform ? monetizationPrompt(platform) : "") + (notes ? groundedResearch(notes) : "") },
    { role:"user", content:prompt + (hook ? `\nStart with exactly ${JSON.stringify(hook.openingNarration)} if nonempty. Bridge into the explanation: ${hook.transition}. Deliver ${hook.promisedPayoff} and say ${JSON.stringify(hook.payoffAnchor)} near the ending.` : "") },
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: "gpt-6.3-astra", reasoning_effort: "low", max_completion_tokens: 24_000, messages, response_format: { type: "json_schema", json_schema: { name: "narration_draft", strict: true, schema: { type: "object", additionalProperties: false, required: ["narration"], properties: { narration: { type: "string" } } } } } }),
    });
    if (!r.ok) return { error: `Narration request failed (${r.status})`, status: r.status === 429 ? 429 : 502 };
    const content = (await r.json())?.choices?.[0]?.message?.content ?? "{}";
    let draft: { narration?: string };
    try { draft = JSON.parse(content); } catch { draft = {}; }
    const narration = draft.narration?.trim() ?? "";
    const actualWords = countSpokenWords(narration);
    if (narration && (!hook?.openingNarration || narration.startsWith(hook.openingNarration)) && withinNarrationTolerance(actualWords, words)) return { narration, word_count: actualWords, estimated_seconds: estimatedNarrationSeconds(actualWords) };
    messages.push({ role: "assistant", content }, { role: "user", content: `The draft has ${actualWords} spoken words, but the target is ${words} — anywhere from ${min} to ${max} is acceptable. Rewrite the complete narration to land inside that range without adding labels or notes.` });
  }
  return { error: `The narration did not land in the ${min}-${max} word range for the requested ${words}. Please try again.`, status: 422 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) return json({ error: "AI not configured" }, 500);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const bearer = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const { data: { user } } = await admin.auth.getUser(bearer);
    if (!user) return json({ error: "Sign in to plan a film." }, 401);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: formatZodError(parsed.error) }, 400);
    const body = parsed.data;

    if (body.action === "plan") {
      const { status, ...result } = await plan(key, body.narration, body.audio_mode, body.style, body.stick_figures, body.opening_only, body.paired_10s, body.hook, body.monetizationPlatform) as any;
      return json(result, status ?? 200);
    }
    if (body.action === "plan_batch") {
      const { status, ...result } = await planLines(
        key,
        body.beats,
        body.audio_mode,
        body.style,
        body.stick_figures,
        body.opening_only,
        body.paired_10s,
        { index: body.batch_index, count: body.batch_count, previous: body.previous_context },
        body.batch_index === 0 ? body.hook : undefined, body.monetizationPlatform,
      ) as any;
      return json(result, status ?? 200);
    }
    if (body.action === "write_narration") {
      const { status, ...result } = await writeNarration(key, body.prompt, body.target, body.hook, body.monetizationPlatform, body.researchNotes) as any;
      return json(result, status ?? 200);
    }

    const p = body.plan as VisualDirectorPlan;
    if (p?.stick_figures !== undefined) {
      const stick = StickFiguresInput.safeParse(p.stick_figures);
      if (!stick.success) return json({ error: "Invalid Stick Figures settings." }, 400);
      p.stick_figures = stick.data;
    }
    const issues = validateVisualPlan(p, p?.shots?.map((s) => s.narration_line) ?? []);
    if (issues.length) return json({ error: "Plan is not executable", issues }, 400);
    // One keyframe per request so long stories never hit the function time limit; edits load the previous saved keyframe.
    const step = executionSteps(p).find((s) => s.shot === body.shot);
    if (!step) return json({ error: "Unknown shot" }, 400);
    let reference: Blob | undefined;
    if (body.action === "revise_image" || step.kind === "edit") {
      if (!body.source_path || !ownsImage(user.id, body.source_path)) return json({ error: "Edits need your previous keyframe" }, 400);
      const { data, error } = await admin.storage.from("character-inputs").download(body.source_path);
      if (error || !data) return json({ error: "Previous keyframe is missing" }, 400);
      reference = data;
    }
    const path = `${user.id}/director/${crypto.randomUUID()}.png`;
    const prompt = body.action === "revise_image" ? imageRevisionPrompt(pictureStyle(p, p.shots.find(shot => shot.shot_index === body.shot)), body.changes, body.region) : step.prompt;
    const imageStyle = p.stick_figures
      ? videoStyleReference("stick-figure")
      : storyStyleReference(p.visual_style);
    if (imageStyle && p.stick_figures) imageStyle.direction = pictureStyle(p);
    const res = await generateAndStore(prompt, body.aspectRatio, "character-inputs", "", "medium", reference, path, imageStyle);
    if (!res.ok) return json({ error: `Shot ${step.shot}: ${res.error}` }, res.status);
    return json({ shot: step.shot, kind: step.kind, path, url: res.url });
  } catch (e) {
    console.error("visual-director failed:", e);
    return json({ error: "Visual director failed" }, 500);
  }
});
