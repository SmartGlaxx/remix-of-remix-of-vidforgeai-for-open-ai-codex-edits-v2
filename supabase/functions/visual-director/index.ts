import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { VISUAL_DIRECTOR_SYSTEM, audioDirection, endKeyframesWire, insertEndKeyframes, loneSceneShots, visualDirectorWire, validateVisualPlan, executionSteps, narrationLines, trackObjects, type StoryAudioMode, type VisualDirectorPlan } from "../_shared/visualDirector.ts";
import { generateAndStore } from "../_shared/openai-image.ts";
import { ownsImage } from "../_shared/prunaContract.ts";
import { imageRevisionPrompt } from "./imageRevision.ts";
import { countSpokenWords } from "../_shared/narrationPerformance.ts";
import { estimatedNarrationSeconds, MAX_NARRATION_SECONDS, MAX_NARRATION_WORDS, MIN_NARRATION_SECONDS, MIN_NARRATION_WORDS, narrationWordBounds, targetWordCount, withinNarrationTolerance, type NarrationTarget } from "../_shared/narrationDraft.ts";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const NarrationTargetWire = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("words"), value: z.number().int().min(MIN_NARRATION_WORDS).max(MAX_NARRATION_WORDS) }),
  z.object({ mode: z.literal("seconds"), value: z.number().int().min(MIN_NARRATION_SECONDS).max(MAX_NARRATION_SECONDS) }),
]);
const unit = z.number().min(0).max(1);
const Region = z.object({ x: unit, y: unit, w: unit, h: unit }).refine((r) => r.w >= 0.01 && r.h >= 0.01 && r.x + r.w <= 1.001 && r.y + r.h <= 1.001, "The highlighted area must lie inside the picture.");
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("plan"), narration: z.string().trim().min(1).max(12000), style: z.string().max(400).optional(), audio_mode: z.enum(["narration", "in_video", "mixed"]).default("narration") }),
  z.object({ action: z.literal("write_narration"), prompt: z.string().trim().min(1).max(4000), target: NarrationTargetWire }),
  z.object({ action: z.literal("render_step"), plan: z.any(), shot: z.number().int().min(1).max(96), source_path: z.string().max(250).optional(), aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9") }),
  z.object({ action: z.literal("revise_image"), plan: z.any(), shot: z.number().int().min(1).max(96), source_path: z.string().min(1).max(250), changes: z.string().trim().min(1).max(2000), region: Region.optional(), aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9") }),
]);

/** Small follow-up request: writes only the missing end keyframes, so a long plan is not rewritten (and re-broken) in full. */
async function addEndKeyframes(key: string, p: VisualDirectorPlan, audioMode: StoryAudioMode) {
  const lone = loneSceneShots(p);
  if (!lone.length) return p;
  const openers = p.shots.filter((s) => lone.includes(s.shot_index));
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: "gpt-4.1", messages: [
      { role: "system", content: VISUAL_DIRECTOR_SYSTEM },
      { role: "user", content: `Visual style: ${p.visual_style}\n${audioDirection(audioMode)}\nEach picture guide below opens a scene but has no end keyframe, so its clip has nowhere to move to. For each one, write exactly one END keyframe guide: an edit_previous of that exact image a few seconds later in the same location and camera, showing where the action on its narration line naturally ends (a step taken, a hand reaching, a head turning, an object moved). Set after_shot_index to the opener's shot_index. Follow the DELTA-FIRST rule, give a physical motion_direction and fill object_ledger against the ledger of the opener.\n${JSON.stringify(openers)}` },
    ], response_format: { type: "json_schema", json_schema: { name: "end_keyframes", strict: true, schema: endKeyframesWire } } }),
  });
  if (!r.ok) return p;
  try { return insertEndKeyframes(p, JSON.parse((await r.json())?.choices?.[0]?.message?.content ?? "{}").keyframes ?? []); } catch { return p; }
}

async function plan(key: string, narration: string, audioMode: StoryAudioMode, style?: string) {
  const lines = narrationLines(narration);
  const messages: { role: string; content: string }[] = [
    { role: "system", content: VISUAL_DIRECTOR_SYSTEM },
    { role: "user", content: `Visual style: ${style ?? "Flat 2D cartoon illustration, clean line art, warm light"}\n${audioDirection(audioMode)}\nNarration lines:\n${lines.map((l, i) => `${i + 1}. ${l}`).join("\n")}` },
  ];
  let last: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: "gpt-4.1", messages, response_format: { type: "json_schema", json_schema: { name: "visual_director_plan", strict: true, schema: visualDirectorWire } } }),
    });
    if (!r.ok) return { error: `Planner request failed (${r.status})`, status: r.status === 429 ? 429 : 502 };
    const content = (await r.json())?.choices?.[0]?.message?.content ?? "{}";
    let p = JSON.parse(content) as VisualDirectorPlan;
    p = trackObjects(await addEndKeyframes(key, p, audioMode));
    // The selected gallery style is authoritative throughout the image-to-image chain.
    if (style) p.visual_style = style;
    // The selected audio method decides whether clips carry sound, so it is recorded by the server, not the planner.
    p.audio_mode = audioMode;
    if (audioMode === "narration") p.shots?.forEach((s) => { s.sound_cue = ""; });
    last = validateVisualPlan(p, lines, audioMode);
    if (!last.length) return { plan: p, steps: executionSteps(p) };
    messages.push({ role: "assistant", content }, { role: "user", content: `Fix these continuity problems and return the full plan:\n- ${last.join("\n- ")}` });
  }
  return { error: "The director plan failed continuity checks.", issues: last, status: 422 };
}

async function writeNarration(key: string, prompt: string, target: NarrationTarget) {
  const words = targetWordCount(target);
  const { min, max } = narrationWordBounds(words);
  const lengthRequest = target.mode === "words"
    ? `Write about ${words} spoken words; anywhere from ${min} to ${max} is acceptable.`
    : `Write about ${words} spoken words, which is approximately ${target.value} seconds at 140 words per minute; anywhere from ${min} to ${max} is acceptable.`;
  const messages: { role: string; content: string }[] = [
    { role: "system", content: `You write engaging, natural narration for an animated explainer. Turn the user's idea into a complete spoken script with a clear beginning, development and ending. Use concrete visual events and plain spoken sentences. Return only JSON with one narration string. Do not include a title, headings, speaker labels, production notes, performance tags or image directions. ${lengthRequest} Count every word carefully.` },
    { role: "user", content: prompt },
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: "gpt-4.1", messages, response_format: { type: "json_schema", json_schema: { name: "narration_draft", strict: true, schema: { type: "object", additionalProperties: false, required: ["narration"], properties: { narration: { type: "string" } } } } } }),
    });
    if (!r.ok) return { error: `Narration request failed (${r.status})`, status: r.status === 429 ? 429 : 502 };
    const content = (await r.json())?.choices?.[0]?.message?.content ?? "{}";
    let draft: { narration?: string };
    try { draft = JSON.parse(content); } catch { draft = {}; }
    const narration = draft.narration?.trim() ?? "";
    const actualWords = countSpokenWords(narration);
    if (narration && withinNarrationTolerance(actualWords, words)) return { narration, word_count: actualWords, estimated_seconds: estimatedNarrationSeconds(actualWords) };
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
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    if (body.action === "plan") {
      const { status, ...result } = await plan(key, body.narration, body.audio_mode, body.style) as any;
      return json(result, status ?? 200);
    }
    if (body.action === "write_narration") {
      const { status, ...result } = await writeNarration(key, body.prompt, body.target) as any;
      return json(result, status ?? 200);
    }

    const p = body.plan as VisualDirectorPlan;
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
    const prompt = body.action === "revise_image" ? imageRevisionPrompt(p.visual_style, body.changes, body.region) : step.prompt;
    const res = await generateAndStore(prompt, body.aspectRatio, "character-inputs", "", "medium", reference, path);
    if (!res.ok) return json({ error: `Shot ${step.shot}: ${res.error}` }, res.status);
    return json({ shot: step.shot, kind: step.kind, path, url: res.url });
  } catch (e) {
    console.error("visual-director failed:", e);
    return json({ error: "Visual director failed" }, 500);
  }
});
