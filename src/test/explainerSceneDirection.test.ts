import { EXPLAINER_WRITING_STYLE_V1_PROVISIONAL, isConceptExplainer } from "../../supabase/functions/_shared/explainerWritingStyle";
import { explainerWritingChecks, reviseExplainerWriting } from "../../supabase/functions/_shared/explainerWritingChecks";
import { whiteboardPeopleSlots } from "../../supabase/functions/_shared/whiteboardEditorial";
import { maxChapterCharacters } from "../../supabase/functions/_shared/explainerPlan";
import { whiteboardTransitionModes } from "../../supabase/functions/_shared/whiteboardTransitions.mjs";
import { defaultVoice, elevenVoicePattern } from "../../supabase/functions/_shared/narrationVoice";
import { countSpokenWords, narrationTokens, performanceTagBrief } from "../../supabase/functions/_shared/narrationPerformance";
import { narrationEmotions, normalizeNarrationEmotion, emotionDirection, defaultDeliveryBrief } from "../../supabase/functions/_shared/narrationEmotion";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { directingBrief, performanceBrief, paceBeats, treatments, resolveTreatment, reconcileSceneDirection } from "../../supabase/functions/_shared/explainerDirection";
import { pacingBrief } from "../../supabase/functions/_shared/explainerPacing";
import { stripPerformanceTags } from "../../supabase/functions/_shared/narrationPerformance";
import { elevenLabsError, requestElevenLabsSpeech, wavFromPcm } from "../../supabase/functions/generate-speech/elevenlabs";
import { ElevenLabsConcurrencyError, guardedElevenLabsSpeech } from "../../supabase/functions/generate-speech/elevenlabsConcurrency";

const plannerSource = readFileSync("supabase/functions/generate-script/index.ts", "utf8").replace(/^import .*;\n/gm, "");
const plannerCode = ts.transpile(plannerSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
function fixture() {
  return {
    production: { genre: "Tutorial", audience: "Adults", language: "English", style: "Colored ink", arc: "Explain a lever", world: "One lever on a desk" },
    scenes: [{ line: "A lever lifts the load.", prompt: "Lever rests beside a block on a desk", endPrompt: "Lever raised with the block lifted", label: "Lever", transitionText: "Lever lifts the block",
      direction: { purpose: "Explain leverage", subject: "lever", location: "desk", before: "Lever resting", after: "Block lifted", treatment: "trace_across", focus: [0.2, 0.5], destination: [0.8, 0.5], seconds: 10, sound: "speech", emotion:"neutral" } }],
  };
}
async function runPlanner(plans: unknown[], sceneCount = 1, format = "illustrated", provider?: string, visualLines?: string[], chapterContext?: unknown, productionContext?: unknown) {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  const fetchMock = vi.fn();
  for (const plan of plans) fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(plan) } }] })));
  new Function("countSpokenWords", "narrationTokens", "performanceTagBrief", "narrationEmotions", "normalizeNarrationEmotion", "emotionDirection", "defaultDeliveryBrief", "Deno", "z", "corsHeaders", "directingBrief", "performanceBrief", "paceBeats", "treatments", "resolveTreatment", "reconcileSceneDirection", "pacingBrief", "whiteboardTransitionModes", "maxChapterCharacters", "EXPLAINER_WRITING_STYLE_V1_PROVISIONAL", "isConceptExplainer", "explainerWritingChecks", "reviseExplainerWriting", "whiteboardPeopleSlots", "fetch", plannerCode)(
    countSpokenWords, narrationTokens, performanceTagBrief, narrationEmotions, normalizeNarrationEmotion, emotionDirection, defaultDeliveryBrief, { env: { get: (name: string) => name === "OPENAI_API_KEY" ? "test-only-not-a-key" : undefined }, serve: (fn: typeof handler) => { handler = fn; } },
    z, {}, directingBrief, performanceBrief, paceBeats, treatments, resolveTreatment, reconcileSceneDirection, pacingBrief, whiteboardTransitionModes, maxChapterCharacters, EXPLAINER_WRITING_STYLE_V1_PROVISIONAL, isConceptExplainer, explainerWritingChecks, reviseExplainerWriting, whiteboardPeopleSlots, fetchMock,
  );
  if (!handler) throw new Error("Planner handler not installed");
  const response = await handler(new Request("https://test.invalid", { method: "POST", body: JSON.stringify({ explainerBrief: "Explain a lever", sceneCount, format, provider, visualLines, chapterContext, productionContext }) }));
  return { response, body: await response.json(), fetchMock };
}

const lead = { name: "Ada", appearance: "a middle-aged woman with short curls and an amber cardigan" };

it("schedules 70–90% human scenes across batches, with the lead in both the opening and ending", () => {
  for (let total = 1; total <= 180; total++) {
    const exact = whiteboardPeopleSlots(0, total, total);
    const batches = Array.from({ length: Math.ceil(total / 6) }, (_, i) =>
      whiteboardPeopleSlots(i * 6, Math.min(6, total - i * 6), total)).flat();
    expect(batches).toEqual(exact);
    expect(exact[0] && exact.at(-1)).toBe(true);
    const humans = exact.filter(Boolean).length;
    if (total < 4) expect(humans).toBe(total);
    else {
      expect(humans).toBeGreaterThanOrEqual(Math.ceil(total * .7));
      expect(humans).toBeLessThanOrEqual(Math.floor(total * .9));
    }
  }
});

describe("Explainer direction reconciliation through the actual planner", () => {
  beforeEach(() => vi.stubGlobal("AbortSignal", { timeout: () => new AbortController().signal }));
  afterEach(() => vi.unstubAllGlobals());
  it("asks the whiteboard writer for artwork alone, never the production drawing hand", async () => {
    const plan = fixture();
    Object.assign(plan.production, { whiteboardLead: lead });
    Object.assign(plan.scenes[0], { whiteboardAction: "Leans her weight against the beam to lift the load" });
    plan.scenes[0].line = "A lever lifts the load with less effort when the pivot sits closer to the heavy block being lifted today.";
    const { response, fetchMock } = await runPlanner([plan], 1, "whiteboard");
    expect(response.status).toBe(200);
    const messages = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).messages;
    const instructions = messages.map((message: { content: string }) => message.content).join("\n");
    expect(instructions).toContain("The video engine adds the animated drawing hand separately");
    expect(instructions).toContain("NEVER include an artist or drawing hand, drawing arm, pen or marker in prompt, endPrompt, visual, or boardCues.subject");
    expect(instructions).not.toContain("let the hand rest between phrases");
  });
  it("passes ElevenLabs planner narration through the speech handler with mocked providers and storage", async () => {
    const plan = fixture();
    plan.scenes[0].line = '[sighs] A lever lifts the load. <break time="0.8s" />';
    const { response, body, fetchMock } = await runPlanner([plan], 1, "illustrated");
    expect(response.status).toBe(200);
    const messages = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).messages;
    expect(messages.map((message: { content: string }) => message.content).join(" ")).toContain(performanceTagBrief);
    expect(body.scenes[0].line).toBe(plan.scenes[0].line);

    let handler: ((request: Request) => Promise<Response>) | undefined;
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(new Uint8Array([1, 2, 3, 4])));
    const upload = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn().mockReturnValue({ upload, getPublicUrl: () => ({ data: { publicUrl: "https://test.invalid/speech/mock.mp3" } }) });
    const source = readFileSync("supabase/functions/generate-speech/index.ts", "utf8").replace(/^import .*;\n/gm, "");
    const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
    new Function("elevenLabsError", "requestElevenLabsSpeech", "wavFromPcm", "stripPerformanceTags", "defaultSpeechModel", "speechBatchAction", "guardedElevenLabsSpeech", "ElevenLabsConcurrencyError", "corsHeaders", "createClient", "defaultVoice", "elevenVoicePattern", "Deno", code)(
      elevenLabsError, (...args: Parameters<typeof requestElevenLabsSpeech>) => requestElevenLabsSpeech(args[0], args[1], args[2], args[3], args[4], send),
      wavFromPcm, stripPerformanceTags, "eleven_v4", () => { throw new Error("unexpected batch"); }, guardedElevenLabsSpeech, ElevenLabsConcurrencyError, {}, () => ({
        auth: { getUser: async () => ({ data: { user: { id: "user-test" } }, error: null }) },
        storage: { from, getBucket: async () => ({ data: { public: true } }) },
        rpc: async (name: string) => ({ data: name === "claim_elevenlabs_speech_slot" ? 0 : true, error: null }),
      }), defaultVoice, elevenVoicePattern,
      { env: { get: (name: string) => ["ELEVENLABS_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_URL"].includes(name) ? "mock-only" : undefined }, serve: (fn: typeof handler) => { handler = fn; } },
    );
    if (!handler) throw new Error("Speech handler not installed");
    const speech = await handler(new Request("https://test.invalid", { method: "POST", body: JSON.stringify({
      text: body.scenes[0].line, voice: "eleven_Voice123",
    }) }));
    expect(await speech.json()).toMatchObject({ status: "completed", provider: "elevenlabs", voice: "eleven_Voice123" });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toContain("/Voice123?output_format=mp3_44100_128");
    expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({ model_id: "eleven_v4", text: expect.stringContaining("[sighs]") });
    expect(from).toHaveBeenCalledWith("speech");
    expect(upload).toHaveBeenCalledOnce();
  });
  const batch = (count: number) => ({ ...fixture(), scenes: Array.from({ length: count }, (_, i) => ({
    ...fixture().scenes[0], line: `Narration for beat ${i + 1}.`, prompt: `Distinct lever composition ${i + 1}`,
  })) });
  it("repairs an object-only batch and keeps the same lead even if the model proposes a new identity", async () => {
    const count = 6, total = 10, start = 4;
    const used = whiteboardPeopleSlots(start, count, total);
    const withoutPeople = batch(count);
    Object.assign(withoutPeople.production, { whiteboardLead: lead });
    withoutPeople.scenes.forEach(scene => Object.assign(scene, { whiteboardAction: null }));
    withoutPeople.scenes[1].prompt = withoutPeople.scenes[0].prompt;
    const repaired = batch(count);
    Object.assign(repaired.production, { whiteboardLead: { name: "Sam", appearance: "a bald man in a black jacket" } });
    repaired.scenes.forEach((scene, i) => Object.assign(scene, {
      whiteboardAction: used[i] ? null : "The lead checks the lever",
    }));
    const context = { recent: [], states: {}, start, total, seconds: 100, production: { ...fixture().production, whiteboardLead: lead } };
    const lines = repaired.scenes.map(scene => scene.line);
    const { response, body, fetchMock } = await runPlanner([withoutPeople, repaired], count, "whiteboard", undefined, lines, undefined, context);
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const repairPrompt = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).messages.at(-1).content;
    expect(repairPrompt).toContain("Duplicated composition");
    expect(repairPrompt).toContain(`scenes ${used.flatMap((person, i) => person ? [i + 1] : []).join(", ")} require a distinct human action`);
    expect(repairPrompt).toContain(`Object-only scenes ${used.flatMap((person, i) => person ? [] : [i + 1]).join(", ")} must have whiteboardAction: null`);
    expect(body.production.whiteboardLead).toEqual(lead);
    body.scenes.forEach((scene: { prompt: string; line: string; whiteboardAction: string | null }, i: number) => {
      expect(scene.line).toBe(lines[i]);
      if (used[i]) {
        expect(scene.prompt).toContain(lead.appearance);
        expect(scene.prompt).toContain(scene.whiteboardAction);
        expect(scene.prompt).not.toContain("black jacket");
      } else expect(scene.prompt).toMatch(/^An object-only cutaway/);
    });
  });

  it("accepts all 39 scenes across stateless Whiteboard batches with missing, duplicate and cutaway actions", async () => {
    const total = 39;
    const all = [];
    for (let start = 0; start < total; start += 6) {
      const count = Math.min(6, total - start);
      const used = whiteboardPeopleSlots(start, count, total);
      const plan = batch(count);
      Object.assign(plan.production, { whiteboardLead: lead });
      const acceptedAction = "梁を押して荷物を持ち上げる";
      let human = 0;
      plan.scenes.forEach((scene, i) => {
        scene.transitionText = ("てこの力で箱を引き上げる").repeat(23);
        scene.direction.after = `箱を支点の反対側に置く場面 ${start + i + 1}`;
        scene.line = `てこの仕組みを使う場面 ${start + i + 1} です。`;
        Object.assign(scene, {
          whiteboardAction: used[i] ? [acceptedAction, `  ${acceptedAction}  `, " ", null][human++ % 4] : acceptedAction,
        });
      });
      const lines = plan.scenes.map(scene => scene.line);
      const context = { recent: [], states: {}, start, total, seconds: 900, production: plan.production };
      const { response, body, fetchMock } = await runPlanner([plan], count, "whiteboard", undefined, lines, undefined, context);
      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(body.scenes.map((scene: { line: string }) => scene.line)).toEqual(lines);
      const actions = body.scenes.map((scene: { whiteboardAction: string | null }) => scene.whiteboardAction);
      const humanActions = actions.filter(Boolean);
      expect(new Set(humanActions).size).toBe(humanActions.length);
      expect(humanActions[0]).toBe(acceptedAction);
      actions.forEach((action: string | null, i: number) => {
        if (!used[i]) expect(action).toBeNull();
        else {
          expect(action?.length).toBeGreaterThanOrEqual(8);
          expect(action?.length).toBeLessThanOrEqual(240);
          expect(action).toMatch(/梁を押す|梁を押して|てこの力|箱を支点/);
        }
      });
      all.push(...actions);
    }
    expect(all).toHaveLength(total);
  });

  it("still rejects missing production data after reconciling an invalid Whiteboard action", async () => {
    const plan = { scenes: fixture().scenes.map(scene => ({ ...scene, whiteboardAction: null })) };
    const { response, body, fetchMock } = await runPlanner([plan, plan], 1, "whiteboard", undefined, ["One fixed line."]);
    expect(response.status).toBe(502);
    expect(body.error).toContain("production bible required");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([1, 4, 6])("enforces exactly %i scenes in the provider schema", async count => {
    const { response, fetchMock } = await runPlanner([batch(count)], count, "silhouette");
    expect(response.status).toBe(200);
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(request).toMatchObject({ model: "gpt-6.3-astra", reasoning_effort: "low", max_completion_tokens: 24_000 });
    expect(request.response_format.type).toBe("json_schema");
    expect(request.response_format.json_schema.strict).toBe(true);
    expect(request.response_format.json_schema.schema.properties.scenes).toMatchObject({ minItems: count, maxItems: count });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("locks prose by index during visual mapping and prevents visual direction from choosing another narrator", async () => {
    const plan = batch(2);
    Object.assign(plan.scenes[0].direction, { voice: "eleven_other", emotion: "happy" });
    const locked = ["[sigh] Exactly three people arrived.", "The rest of the story follows."];
    const context = {title:"The chapter",beats:["Describe the first action."],transition:"Continue.",text:"a".repeat(15_000)};
    const { response, body, fetchMock } = await runPlanner([plan], 2, "illustrated", undefined, locked, context);
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(request.messages.at(-1).content).toContain(JSON.stringify(context));
    expect(response.status).toBe(200);
    expect(body.scenes.map((scene: { line: string }) => scene.line)).toEqual(locked);
    expect(body.scenes[0].direction.voice).toBeUndefined();
    expect(body.scenes[0].direction.emotion).toBeUndefined();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).messages.at(-1).content).toContain(locked[0]);
  });
  it("uses the six delivery values in the schema and normalizes invalid and silent directions", async () => {
    const plan = batch(4);
    plan.scenes[0].direction = { ...plan.scenes[0].direction, emotion:"happy" };
    plan.scenes[1].direction = { ...plan.scenes[1].direction, emotion:"ecstatic" };
    plan.scenes[2].direction = { ...plan.scenes[2].direction, emotion:"surprised" };
    plan.scenes[2].line = "";
    plan.scenes[3].direction = { ...plan.scenes[3].direction, emotion:"fearful" };
    const { response, body, fetchMock } = await runPlanner([plan], 4);
    const wire = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).response_format.json_schema.schema;
    expect(wire.properties.scenes.items.properties.direction.properties.emotion.enum).toEqual(narrationEmotions);
    expect(response.status).toBe(200);
    expect(body.scenes.map((scene: {direction:{emotion:string}}) => scene.direction.emotion)).toEqual(["happy","neutral","neutral","fearful"]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it.each([5, 7])("repairs a %i-scene response to six complete scenes without local padding or trimming", async count => {
    const repaired = batch(6);
    const { response, body, fetchMock } = await runPlanner([batch(count), repaired], 6, "silhouette");
    expect(response.status).toBe(200);
    expect(body.scenes.map((scene: { line: string }) => scene.line)).toEqual(repaired.scenes.map(scene => scene.line));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const request = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(request.response_format.json_schema.schema.properties.scenes).toMatchObject({ minItems: 6, maxItems: 6 });
  });
  it("still refuses incomplete batches after the single bounded repair", async () => {
    const { response, fetchMock } = await runPlanner([batch(5), batch(5)], 6, "silhouette");
    expect(response.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("accepts provider nulls for optional fields without inventing speakers", async () => {
    const plan = fixture();
    Object.assign(plan, { music_brief: null });
    Object.assign(plan.scenes[0], { diagram: null });
    Object.assign(plan.scenes[0].direction, { speaker: null, voice: null, reprise: null, boundary: null });
    const { response, body, fetchMock } = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.speaker).toBeUndefined();
    expect(body.scenes[0].line).toBe(plan.scenes[0].line);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it.each([undefined, null, "", "   "])("recovers scene zero opening from its existing prompt for %j", async before => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, { before });
    const { response, body, fetchMock } = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.before).toBe(plan.scenes[0].prompt);
    expect(body.scenes[0].line).toBe("A lever lifts the load.");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("bounds oversized opening and ending descriptions without a second model call", async () => {
    const plan = fixture();
    plan.scenes[0].direction.before = "Lever rests on the desk. ".repeat(30);
    plan.scenes[0].direction.after = "Block is lifted above the desk. ".repeat(30);
    const { response, body, fetchMock } = await runPlanner([plan]);
    expect(response.status).toBe(200);
    for (const field of ["before", "after"]) {
      expect(body.scenes[0].direction[field].length).toBeGreaterThan(0);
      expect(body.scenes[0].direction[field].length).toBeLessThanOrEqual(350);
      expect(plan.scenes[0].direction[field as "before" | "after"].startsWith(body.scenes[0].direction[field])).toBe(true);
    }
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("recovers a blank ending from the saved ending composition", async () => {
    const plan = fixture();
    plan.scenes[0].direction.after = "";
    const { response, body } = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.after).toBe(plan.scenes[0].endPrompt);
  });
  it.each(["silence", undefined])("uses spoken narration to recover a scene mislabeled %j", async sound => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, {sound});
    const {response,body,fetchMock} = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].line).toBe("A lever lifts the load.");
    expect(body.scenes[0].direction.sound).toBe("speech");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("marks an intentionally silent scene as silent while leaving its line empty", async () => {
    const plan = fixture();
    plan.scenes[0].line = "";
    plan.scenes[0].direction.sound = "speech";
    const {response,body} = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.sound).toBe("silence");
  });
  it("reports a missing direction with the field and reason after repair", async () => {
    const plan = fixture();
    delete (plan.scenes[0] as Partial<typeof plan.scenes[0]>).direction;
    const {response,body,fetchMock} = await runPlanner([plan,plan]);
    expect(response.status).toBe(502);
    expect(body.error).toContain("scenes.0.direction");
    expect(body.error).toContain("complete direction");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("runs the same reconciliation on the single repair response", async () => {
    const first = fixture(), repair = fixture();
    first.scenes[0].direction.purpose = "";
    repair.scenes[0].direction.before = "";
    const { response, body, fetchMock } = await runPlanner([first, repair]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.before).toBe(repair.scenes[0].prompt);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("keeps valid directions unchanged", () => {
    const plan = fixture(), original = structuredClone(plan);
    reconcileSceneDirection(plan);
    expect(plan).toEqual(original);
  });
  it("clamps only finite numbers to schema coordinate and seconds bounds", () => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, { focus: [-0.2, 1.2], destination: [2, -1], seconds: 90 });
    reconcileSceneDirection(plan);
    expect(plan.scenes[0].direction).toMatchObject({ focus: [0, 1], destination: [1, 0], seconds: 60 });
    plan.scenes[0].direction.seconds = 0;
    reconcileSceneDirection(plan);
    expect(plan.scenes[0].direction.seconds).toBe(1);
  });
  it.each([{ before: { body: "Lever" } }, { focus: ["0.5", 1] }, { seconds: "10" }, { purpose: "" }])("still rejects malformed direction %j after one repair", async invalid => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, invalid);
    const { response, fetchMock } = await runPlanner([plan, plan]);
    expect(response.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("does not invent missing direction records or change narration", () => {
    const plan = { scenes: [{ prompt: "Lever", line: "Spoken words" }] };
    reconcileSceneDirection(plan);
    expect(plan.scenes[0]).toEqual({ prompt: "Lever", line: "Spoken words" });
  });
});

it("uses concept guidance when writing and never rewrites a locked scene line", async () => {
  const plan = fixture();
  Object.assign(plan.production, { whiteboardLead: { name: "the clerk", appearance: lead.appearance } });
  Object.assign(plan.scenes[0], { whiteboardAction: "Moves a request from the first counter to the second." });
  plan.scenes[0].line = "The line is longer, yet the office opened a second counter. When requests arrive faster than staff can serve them, the waiting line grows.";
  const prompt = async (fixedLines?: string[]) => {
    const result = await runPlanner([plan], 1, "whiteboard", undefined, fixedLines);
    expect(result.response.status).toBe(200);
    expect(result.fetchMock).toHaveBeenCalledOnce();
    return { ...result, prompt: JSON.parse(String(result.fetchMock.mock.calls[0][1]?.body)).messages.map(({ content }: { content: string }) => content).join("\n") };
  };
  const unlocked = await prompt();
  expect(unlocked.prompt).toContain(EXPLAINER_WRITING_STYLE_V1_PROVISIONAL.narration);
  expect(unlocked.prompt).toContain("anonymous everyday actor");
  expect(unlocked.prompt).not.toMatch(/Carry one recurring human perspective|unresolved threads|eventual payoff|choice or discovery/);
  const locked = await prompt(["Keep this narration exactly as written."]);
  expect(locked.prompt).not.toContain(EXPLAINER_WRITING_STYLE_V1_PROVISIONAL.narration);
  expect(locked.body.scenes[0].line).toBe("Keep this narration exactly as written.");

  const story = await runPlanner([fixture()]);
  expect(story.response.status).toBe(200);
  expect(JSON.stringify(story.fetchMock.mock.calls)).toContain("unresolved threads and eventual payoff");
});

it("returns the best unlocked plan with advisory warnings after one style revision", async () => {
  const plan = fixture();
  Object.assign(plan.production, { whiteboardLead: lead });
  Object.assign(plan.scenes[0], { whiteboardAction: "Shifts the lever toward the load to show what changes." });
  plan.scenes[0].line = "The subject of the video is the lever. The pivot sits close to the block so the worker can lift the heavy side of it.";
  const revised = structuredClone(plan);
  revised.scenes[0].line = "Welcome back. I worked with my clients before I bought this equipment. You should buy a lever and sign the agreement with the supplier now.";
  const result = await runPlanner([plan, revised], 1, "whiteboard");
  expect(result.response.status).toBe(200);
  expect(result.fetchMock).toHaveBeenCalledTimes(2);
  expect(result.body.scenes[0].line).toBe(plan.scenes[0].line);
  expect(result.body.warnings).toEqual([expect.stringContaining("[opening_pattern]")]);
  expect(JSON.parse(String(result.fetchMock.mock.calls[1][1]?.body)).messages.at(-1).content).toContain('"check":"opening_pattern"');
});
