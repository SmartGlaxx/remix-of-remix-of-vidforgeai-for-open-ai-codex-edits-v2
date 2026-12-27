import { z } from "npm:zod@3";
import { chapterBudget, lockedVoicePrefix, maxChapterCharacters, narrationMaxCharacters, sceneSlices, targetNarrationWords } from "../_shared/explainerPlan.ts";

const text = (max: number) => z.string().trim().min(1).max(max);
const voice = z.object({
  persona: text(240), tone: text(240), rhythm: text(240),
  vocabulary: z.array(text(100)).max(14), avoid: z.array(text(100)).max(14),
}).strict();
const outlineChapter = z.object({
  title: text(100), beats: z.array(text(320)).min(1).max(9), transition: text(320),
}).strict();
const maxChapters = 16;
const budget = { scenes: z.number().int().min(1).max(60), targetWords: z.number().int().positive() };
const outlineSchema = z.object({
  hook: text(600), takeaway: text(600), voice,
  chapters: z.array(outlineChapter.extend(budget)).min(1).max(maxChapters),
  targetWords: z.number().int().min(1).max(6000),
}).strict();
const chapterSchema = z.object({
  text: text(maxChapterCharacters), summary: text(1700), openingStrategy: text(180),
}).strict();
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("story_narration"), explainerBrief: text(5000), format: text(32),
    seconds: z.number().int().min(1).max(1800), defaultEmotion: z.string().max(60).optional() }),
  z.object({ action: z.literal("story_outline"), explainerBrief: text(5000), format: text(32),
    seconds: z.number().int().min(1).max(1800), totalScenes: z.number().int().min(1).max(180),
    defaultEmotion: z.string().max(60).optional(), pacing: z.string().max(60).optional() }),
  z.object({ action: z.literal("story_chapter"), explainerBrief: text(5000), format: text(32),
    outline: outlineSchema, chapterIndex: z.number().int().min(0).max(maxChapters - 1),
    continuity: z.object({ previousEnding: z.string().max(1200), covered: z.string().max(1700),
      openings: z.array(z.object({ strategy: text(180), words: z.string().max(800) })).max(maxChapters - 1) }) }),
]);

class ManuscriptTimeout extends Error {}

export async function writeExplainer(body: unknown, env: (name: string) => string | undefined) {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, data: { error: "The whole-story writing request is incomplete." } };
  const input = parsed.data;
  const openai = env("OPENAI_API_KEY");
  if (!openai) return { status: 500, data: { error: "No prose model is configured." } };
  const jsonInstruction = "Return one valid JSON object, with no Markdown or other text.";
  const plain = input.action === "story_narration";
  const openaiModel = "gpt-6.3-astra";
  const deadline = Date.now() + 140_000;
  const modelRequest = async (system: string, request: string) => {
    const remaining = deadline - Date.now();
    if (remaining < 10_000) throw new ManuscriptTimeout();
    const signal = AbortSignal.timeout(Math.min(remaining, 135_000));
    let result;
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST", signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openai}` },
        body: JSON.stringify({
          model: openaiModel,
          max_completion_tokens: plain ? 24_000 : 12_000,
          reasoning_effort: "low",
          ...(!plain ? { response_format: { type: "json_object" } } : {}),
          messages: [{ role: "system", content: system }, { role: "user", content: request }],
        }),
      });
      if (response.status === 408 || response.status === 504) throw new ManuscriptTimeout();
      if (!response.ok) throw new Error(`The prose model returned HTTP ${response.status}.`);
      result = await response.json();
    } catch (error) {
      if (signal.aborted || (error as { name?: string } | null)?.name === "TimeoutError") throw new ManuscriptTimeout();
      throw error;
    }

    const content = result.choices?.[0]?.message?.content;
    if (plain) {
      const completed = result.choices?.[0]?.finish_reason === "stop";
      if (!completed) throw new Error("The model did not finish the narration. Try drafting again.");
      return content;
    }
    try { return JSON.parse(content); } catch { return null; }
  };

  try {
    if (input.action === "story_narration") {
      const target = targetNarrationWords(input.seconds);
      const narration = await modelRequest(
        "Write one complete, natural spoken explanation in the language requested or used in the brief. Write the narration directly, in plain paragraphs. Start with a clear opening, develop the ideas with useful examples, and finish the thought. Use one consistent speaking voice. Omit headings, production notes, and scene directions.",
        `Brief: ${input.explainerBrief}
Aim for about ${target} words for a ${input.seconds / 60}-minute video. Treat the runtime as a guide and finish the explanation naturally. Delivery: ${input.defaultEmotion ?? "conversational"}.`
        + (input.format === "data" ? " Speak the relevant values in context, and distinguish examples from documented data." : ""),
      );
      const valid = text(narrationMaxCharacters).safeParse(narration);
      if (!valid.success) return { status: 502, data: { error: "The model did not return a usable narration." } };
      return { status: 200, data: { narration: valid.data } };
    }

    if (input.action === "story_outline") {
      const budgets = chapterBudget(input.totalScenes, input.seconds);
      const schema = outlineSchema.omit({ targetWords: true }).extend({ chapters: z.array(outlineChapter).length(budgets.length) });
      const result = schema.safeParse(await modelRequest(
        "Plan a complete explainer as an author would plan a book. Plan only. Lock one narrator voice and its vocabulary, rhythm and limits. " + jsonInstruction,
        `Brief: ${input.explainerBrief}\nFormat: ${input.format}. Delivery: ${input.defaultEmotion ?? "natural"}; pacing: ${input.pacing ?? "adaptive"}.
The length is a guide. Cover the entire arc and use exactly ${budgets.length} chapters. Chapter scene and word budgets: ${JSON.stringify(budgets)}.
Define a specific hook, ordered chapters with grounded beats and meaningful handoffs, and a final takeaway. For Data Animation explain concrete numerical facts aloud and distinguish examples from documented data.
JSON: {hook,takeaway,voice:{persona,tone,rhythm,vocabulary:[string],avoid:[string]},chapters:[{title,beats:[string],transition}]}.`,
      ));
      if (!result.success) return { status: 502, data: { error: "The writer returned an incomplete master outline." } };
      return { status: 200, data: { outline: {
        ...result.data, targetWords: budgets.reduce((n, item) => n + item.targetWords, 0),
        chapters: result.data.chapters.map((chapter, i) => ({ ...chapter, ...budgets[i] })),
      } } };
    }

    const { outline, chapterIndex, continuity } = input;
    const chapter = outline.chapters[chapterIndex];
    if (!chapter || continuity.openings.length !== chapterIndex) {
      return { status: 400, data: { error: "The chapter is outside the saved outline or is missing its handoff." } };
    }
    const prefix = lockedVoicePrefix(outline.voice) + "\n" + jsonInstruction;
    const instructions = `Write only chapter ${chapterIndex + 1} of ${outline.chapters.length}, in the brief's language. Continue directly from the previous ending where one exists.
Use connected, conversational paragraphs and at least ${chapter.scenes} complete sentences for later scene cuts. Keep each sentence under 600 characters. Aim for about ${chapter.targetWords} spoken words, without padding or changing your tone.
Let the outline control the arc. Carry forward only what serves the next point. Avoid repeating earlier explanations or openings, avoid announcing a new chapter, and don't reveal later chapters' takeaways early. Optional expressive tags belong inline. For charts include the relevant values in the narration itself.
Return {text,summary,openingStrategy}. text is the verbatim performable chapter with no headings. summary is a concise cumulative memory of what has already been established, including this chapter. openingStrategy names how this chapter opens.
Brief: ${input.explainerBrief}\nFormat: ${input.format}
Full locked outline: ${JSON.stringify(outline)}
Handoff: ${JSON.stringify(continuity)}`;
    let correction = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = chapterSchema.safeParse(await modelRequest(prefix, instructions + correction));
      if (result.success) {
        try {
          sceneSlices(result.data.text, chapter.scenes);
          return { status: 200, data: { chapter: result.data } };
        } catch (error) { correction = "\nRevise the chapter. " + (error as Error).message; }
      } else correction = "\nFollow the specified fields and return a complete chapter as valid JSON.";
    }
    return { status: 502, data: { error: "This chapter could not be written with complete sentence breaks. Earlier chapters are kept." } };
  } catch (error) {
    if (error instanceof ManuscriptTimeout) {
      const message = input.action === "story_chapter"
        ? `Chapter ${input.chapterIndex + 1} timed out. Resume drafting to continue from this chapter.`
        : "The manuscript request timed out. Try drafting again.";
      return { status: 504, data: { error: message } };
    }
    return { status: 502, data: { error: error instanceof Error ? error.message : "The prose model is unavailable." } };
  }
}
