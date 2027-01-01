import { whiteboardNarrationDirection } from "../../supabase/functions/_shared/whiteboardEditorial";
import { firstBeatRules, hookCriteria, hookLabels, hookStrategies } from "../../supabase/functions/_shared/hookIntelligence";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { chapterBudget, chapterFeedbackKinds, chapterIssues, chapterProblems, conceptLines, lockedVoicePrefix, maxChapterCharacters, maxChapterWords, narrationFromScenes, narrationMaxCharacters, targetNarrationWords, sceneSlices, storyWarnings, type StoryOutline } from "../../supabase/functions/_shared/explainerPlan";
import { draftExplainer, type ExplainerDraft } from "../../supabase/functions/_shared/explainerDraft";

const outline: StoryOutline = {
  hook: "The city used to go quiet at sunset.",
  takeaway: "Access changed how people worked.",
  targetWords: 40,
  voice: { persona: "Friendly reporter", tone: "Curious", rhythm: "Varied", vocabulary: ["network"], avoid: ["let's dive in"] },
  chapters: [
    { title: "Before the network", beats: ["Landlines were scarce."], transition: "Show why that changed.", scenes: 2, targetWords: 20 },
    { title: "The rollout", beats: ["The first prepaid plans changed access."], transition: "Explain the consequences.", scenes: 2, targetWords: 20 },
  ],
};
const chapters = [
  { text: "Only the post office had a telephone.\n\nPeople waited there to call home.", summary: "A single shared phone led to queues.", openingStrategy: "Concrete image" },
  { text: "In the early 2000s prepaid service arrived. For the first time, people could call from home.", summary: "Queues gave way to calls from home.", openingStrategy: "Specific turning point" },
];

const hookWriterSource = readFileSync("supabase/functions/_shared/hookWriter.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/^export (const|async function)/gm,"$1").replace(/export type /g,"type ");
const hookWriterCode = ts.transpile(hookWriterSource,{target:ts.ScriptTarget.ES2022});
const writerSource = readFileSync("supabase/functions/generate-script/explainerWriter.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace("export async function", "async function");
const writerCode = ts.transpile(writerSource, { target: ts.ScriptTarget.ES2022 });
const createWriter = (fetch: typeof globalThis.fetch, timeout = (_ms: number) => new AbortController().signal) =>
  new Function("z", "chapterBudget", "chapterFeedbackKinds", "conceptLines", "lockedVoicePrefix", "sceneSlices", "narrationMaxCharacters", "maxChapterCharacters",
    "targetNarrationWords", "fetch", "AbortSignal", "firstBeatRules", "hookCriteria", "hookLabels", "hookStrategies", "whiteboardNarrationDirection", "const {candidateSchema,hookGeneration,hookReview,retentionLimits,retentionSchema,retentionWire,writeHooks}=(()=>{"+hookWriterCode+";return {candidateSchema,hookGeneration,hookReview,retentionLimits,retentionSchema,retentionWire,writeHooks};})();\n"+writerCode+"\nreturn writeExplainer;")(
    z, chapterBudget, chapterFeedbackKinds, conceptLines, lockedVoicePrefix, sceneSlices, narrationMaxCharacters, maxChapterCharacters, targetNarrationWords, fetch, {timeout}, firstBeatRules, hookCriteria, hookLabels, hookStrategies, whiteboardNarrationDirection,
  );

it("balances chapter budgets around the tunable word limit", () => {
  expect(maxChapterWords).toBe(1000);
  expect(chapterBudget(45,444)).toEqual([{scenes:45,targetWords:999}]);
  expect(chapterBudget(90,900)).toEqual(Array(3).fill({scenes:30,targetWords:675}));
  expect(chapterBudget(180,1800)).toEqual(Array(5).fill({scenes:36,targetWords:810}));
  expect(chapterBudget(1,1800)).toEqual([{scenes:1,targetWords:4050}]);
});

it("maps exact text at complete sentences, including numbers and abbreviations", () => {
  const line = "Dr. Uzo measured 2.5 metres.\n\nNext, she measured the full length!";
  const cuts = sceneSlices(line, 2);
  expect(cuts).toEqual(["Dr. Uzo measured 2.5 metres.", "Next, she measured the full length!"]);
  expect(sceneSlices('[sigh] We reached the station. <break time="1s" /> [gasp] The train arrived.', 2))
    .toEqual(['[sigh] We reached the station. <break time="1s" />', '[gasp] The train arrived.']);
  expect(chapterBudget(60, 600).reduce((sum, chapter) => sum+chapter.scenes, 0)).toBe(60);
  expect(chapterProblems({...chapters[0],text:"This explanation includes more than nine words and repeats itself exactly. This explanation includes more than nine words and repeats itself exactly."},[],2)).toContain("The chapter repeats an explanation already present in the manuscript.");
  expect(storyWarnings({...outline,targetWords:300},chapters)[0]).toMatch(/words against an outline target/);
});

it("keeps a locked outline and chapter memory through a stopped and resumed draft", async () => {
  let saved: ExplainerDraft = { scenes: [], story: { outline, chapters: [] } };
  let interrupted = true;
  const request = vi.fn(async (body: Record<string, unknown>) => {
    if (body.action === "story_chapter") {
      if (body.chapterIndex === 1 && interrupted) throw new Error("Paused");
      return { chapter: chapters[body.chapterIndex as number] };
    }
    return { scenes: (body.visualLines as string[]).map((_, i) => ({ line: "Wrong text.", label: "Scene "+i, prompt: "Draw a phone" })) };
  });
  const run = () => draftExplainer({
    current: structuredClone(saved), count: 4, seconds: 40, brief: { format: "illustrated" },
    progress: vi.fn(), request, checkpoint: value => { saved = structuredClone(value); }, context: () => ({}),
    isScene: scene => typeof scene === "object" && scene !== null,
  });
  await expect(run()).rejects.toThrow("Paused");
  expect(saved.story?.chapters).toEqual([chapters[0]]);
  expect(saved.scenes).toEqual([]);
  interrupted = false;
  await run();
  expect(request.mock.calls.filter(([body])=>body.action==="story_narration" || body.action==="story_outline")).toHaveLength(0);
  expect(request.mock.calls.filter(([body])=>body.chapterIndex===0)).toHaveLength(1);
  const next = request.mock.calls.find(([body])=>body.chapterIndex===1)?.[0];
  expect(next).toMatchObject({outline,continuity:{
    previousEnding: chapters[0].text, covered: chapters[0].summary, openings: [{strategy:"Concrete image",words:"only the post office had a"}],
  }});
  expect(lockedVoicePrefix(saved.story!.outline.voice)).toBe(lockedVoicePrefix(outline.voice));
  expect(saved.scenes.map(scene => scene.line)).toEqual(chapters.flatMap(chapter=>sceneSlices(chapter.text,2)));
  expect(saved.scenes[1]).toMatchObject({ chapterIndex:0, passageIndex:0, narrationLead:"\n\n" });
  expect(saved.scenes[2]).toMatchObject({ chapterIndex:1, passageIndex:0 });
});

it.each([
  "Mañana, cada familia del barrio compara cuidadosamente los precios antes de comprar la fruta fresca.",
  "毎朝、家族は市場で野菜や果物を選び、予算を丁寧に記録します。",
  "في كل صباح تقارن العائلة أسعار الفواكه في السوق قبل شراء وجبة الإفطار.",
])("reports the exact repeated sentence and colliding opening in %s", sentence => {
  const chapter = { ...chapters[0], text: sentence };
  expect(chapterIssues(chapter, [chapter])).toMatchObject([
    { severity: "soft", kind: "repeated_opening", examples: [sentence] },
    { severity: "soft", kind: "repeated_sentence", examples: [sentence] },
  ]);
});

it("reports the original opening line when adjacent passages share their first words", () => {
  const repeatedOpening = "Across the valley there was a";
  const second = `${repeatedOpening} different route used for keeping supplies dry.`;
  const chapter = { ...chapters[0], text: `${repeatedOpening} bridge people used to reach their homes. ${second}` };
  expect(chapterIssues(chapter, [], 2)).toMatchObject([
    { severity: "soft", kind: "repeated_passage_opening", examples: [second] },
  ]);
});

it.each([["whiteboard", 900], ["illustrated", 1800]])(
  "resumes a %s draft, checkpoints the best of three soft failures, and can plan its scenes",
  async (format, seconds) => {
    const repeated = "Local families formerly walked across the entire village to reach the shared telephone.";
    const prior = [{ ...chapters[0], text: `${repeated} The journey took ten minutes.` }, chapters[1]];
    const candidates = [
      { ...chapters[1], text: `${repeated} ${repeated}` },
      { ...chapters[1], text: `Now consider how the new service changed work. ${repeated}` },
      { ...chapters[1], text: `${repeated} Even so, calls became easier to make.` },
    ];
    const savedOutline = { ...outline, chapters: [...outline.chapters, { ...outline.chapters[1], title: "The follow-up" }] };
    const warning = "Review the first chapter's factual timeline.";
    let saved: ExplainerDraft = { story: { outline: savedOutline, chapters: prior, warnings: [warning] }, scenes: [] };
    let attempts = 0;
    const request = vi.fn(async (body: Record<string, unknown>) => {
      if (body.action === "story_chapter") return { chapter: candidates[attempts++] };
      return { scenes: (body.visualLines as string[]).map((line, i) => ({ line, label: `Scene ${i + 1}`, prompt: "Draw the local phone" })) };
    });
    await draftExplainer({
      current: structuredClone(saved), count: 6, seconds, brief: { format },
      progress: vi.fn(), request, checkpoint: value => { saved = structuredClone(value); }, context: () => ({}),
      isScene: scene => typeof scene === "object" && scene !== null,
    });
    const writing = request.mock.calls.map(([body]) => body).filter(body => body.action === "story_chapter");
    expect(writing).toHaveLength(3);
    expect(writing.every(body => body.chapterIndex === 2)).toBe(true);
    expect(writing[0]).not.toHaveProperty("feedback");
    expect(writing[1].feedback).toEqual([
      { kind: "repeated_opening", examples: [repeated] },
      { kind: "repeated_sentence", examples: [repeated] },
      ...(format === "whiteboard" ? [] : [{ kind: "repeated_passage_opening", examples: [repeated] }]),
    ]);
    expect(writing[2].feedback).toEqual([{ kind: "repeated_sentence", examples: [repeated] }]);
    expect(saved.story?.chapters).toEqual([...prior, candidates[1]]);
    expect(saved.story?.warnings).toEqual(expect.arrayContaining([
      warning, expect.stringMatching(/Review chapter 3.*repeats an explanation/),
    ]));
    expect(saved.scenes).toHaveLength(format === "whiteboard" ? 3 : 6);
  },
);

it.each([
  ["", "The writer returned an incomplete chapter."],
  ["[sighs]", "The writer returned an incomplete chapter."],
  ["The service replaced older routes and changed how people reached the city.", "could not be divided at sentence breaks"],
])("throws a hard chapter error for %j and keeps earlier work", async (text, message) => {
  const current: ExplainerDraft = { story: { outline, chapters: [chapters[0]] }, scenes: [] };
  const request = vi.fn().mockResolvedValue({ chapter: { ...chapters[1], text } });
  const checkpoint = vi.fn();
  await expect(draftExplainer({
    current, count: 4, seconds: 900, brief: { format: "illustrated" }, narrationOnly: true,
    progress: vi.fn(), request, checkpoint, context: () => ({}), isScene: () => true,
  })).rejects.toThrow(message);
  expect(request).toHaveBeenCalledOnce();
  expect(checkpoint).not.toHaveBeenCalled();
  expect(current.story?.chapters).toEqual([chapters[0]]);
});

it("passes validated repetition feedback and the original language to the prose provider", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(outlineResponse(chapters[1]));
  const example = "En el barrio cada familia compara los precios antes de comprar fruta.";
  const feedback = [{ kind: "repeated_sentence", examples: [example] }];
  const response = await createWriter(fetch)({
    action: "story_chapter", format: "whiteboard", explainerBrief: "Escribe la narración en español.", outline, chapterIndex: 1,
    continuity: { previousEnding: example, covered: "El mercado del barrio.", openings: [{ strategy: "Example", words: "en el barrio cada familia compara" }] },
    feedback,
  }, outlineEnv);
  expect(response.status).toBe(200);
  const prompt = JSON.parse(String(fetch.mock.calls[0][1].body)).messages.at(-1).content;
  expect(prompt).toContain("Escribe la narración en español.");
  expect(prompt).toContain(`Feedback: ${JSON.stringify(feedback)}`);
  expect(prompt).toContain("Change the repeated sentence or its supporting example");
});

it.each([false, true])("uses the configured chapter prose provider, ignores Claude configuration: %s", async anthropic => {
  const content = JSON.stringify(chapters[0]);
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content}}]})));
  const writer = createWriter(fetch);
  const result = await writer({
    action:"story_chapter", format:"whiteboard", explainerBrief:"Explain the changes in telephone access.", outline,
    chapterIndex:0, continuity:{previousEnding:"",covered:"",openings:[]},
  }, (name: string) => name === "OPENAI_API_KEY" || (anthropic && name === "ANTHROPIC_API_KEY") ? "test-only" : undefined);
  expect(result).toMatchObject({status:200,data:{chapter:chapters[0]}});
  expect(fetch).toHaveBeenCalledOnce();
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe("https://api.openai.com/v1/chat/completions");
  const payload = JSON.parse(options.body);
  expect(payload.model).toBe("gpt-6.3-astra");
  expect(payload).toMatchObject({
    reasoning_effort: "low", max_completion_tokens: 12_000, response_format: { type: "json_object" },
  });
  expect(payload.messages[0].content).toContain(lockedVoicePrefix(outline.voice));
  const included = payload.messages.at(-1).content.split("Full locked outline: ")[1].split("\nHandoff:")[0];
  expect(JSON.parse(included)).toEqual(outline);
});

const outlineRequest = { action: "story_outline", explainerBrief: "Explain telecom.", format: "whiteboard", seconds: 60, totalScenes: 6 };
const modelOutline = {
  hook: outline.hook, takeaway: outline.takeaway, voice: outline.voice,
  chapters: outline.chapters.map(({title,beats,transition})=>({title,beats,transition})),
};
const outlineResponse = (value: unknown) => new Response(JSON.stringify({
  choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value) } }],
}));
const outlineEnv = (name: string) => name === "OPENAI_API_KEY" ? "test-only" : undefined;

it.each([undefined, "gpt-4.1"])("plans a strict JSON outline and ignores older model overrides %s", async override => {
  const fetch = vi.fn().mockResolvedValueOnce(outlineResponse(modelOutline));
  const timeout = vi.fn(() => new AbortController().signal);
  const writer = createWriter(fetch, timeout);
  const env = (name: string) => name === "EXPLAINER_PROSE_OPENAI_MODEL" ? override : outlineEnv(name);
  expect(await writer({...outlineRequest,seconds:445,totalScenes:45},env)).toMatchObject({
    status: 200, data: { outline: { hook: outline.hook, targetWords: 1001, chapters: [
      {title:modelOutline.chapters[0].title, scenes:22, targetWords:501},
      {title:modelOutline.chapters[1].title, scenes:23, targetWords:500},
    ] } },
  });
  const request = JSON.parse(fetch.mock.calls[0][1].body);
  expect(request).toMatchObject({ model: "gpt-6.3-astra", reasoning_effort: "low" });
  const format = request.response_format;
  expect(format).toMatchObject({type:"json_schema",json_schema:{strict:true}});
  const schema = format.json_schema.schema;
  expect(schema).toMatchObject({type:"object",additionalProperties:false,required:["hook","takeaway","voice","chapters"]});
  expect(schema.properties.voice).toMatchObject({
    type:"object",additionalProperties:false,required:["persona","tone","rhythm","vocabulary","avoid"],
    properties:{vocabulary:{type:"array",items:{type:"string"}},avoid:{type:"array",items:{type:"string"}}},
  });
  expect(schema.properties.chapters).toMatchObject({
    type:"array",minItems:2,maxItems:2,
    items:{type:"object",additionalProperties:false,required:["title","beats","transition"]},
  });
  expect(request.messages[1].content).toContain("exactly 2 chapters");
  for (const limit of ["600 characters","240 characters","14 entries","100 characters","1–9 beats","320 characters"]) {
    expect(request.messages[1].content).toContain(limit);
  }
  expect(timeout).toHaveBeenCalledExactlyOnceWith(135_000);
});

it("normalizes overlong text and extra list items without requesting another outline", async () => {
  const overlong = (word: string, limit: number) => `  ${(word + " ").repeat(Math.ceil(limit/(word.length + 1))+1)}  `;
  const raw = {
    hook: overlong("grounded",600), takeaway: overlong("detail",600),
    voice:{persona:overlong("reporter",240),tone:overlong("curious",240),rhythm:overlong("varied",240),
      vocabulary:Array(16).fill(overlong("network",100)),avoid:Array(15).fill(overlong("filler",100))},
    chapters:modelOutline.chapters.map(chapter=>({
      ...chapter,title:overlong("rollout",100),transition:overlong("connect",320),
      beats:Array(11).fill(overlong("telephone",320)),
    })),
  };
  const fetch = vi.fn().mockResolvedValueOnce(outlineResponse(raw));
  const {status,data} = await createWriter(fetch)({...outlineRequest,seconds:445,totalScenes:45},outlineEnv);
  expect(status).toBe(200);
  expect(fetch).toHaveBeenCalledOnce();
  const result = data.outline as StoryOutline;
  const capped = (word: string, limit: number) => Array(Math.floor((limit+1)/(word.length+1))).fill(word).join(" ");
  expect(result.hook).toBe(capped("grounded",600));
  expect(result.takeaway).toBe(capped("detail",600));
  expect(result.voice).toEqual({
    persona:capped("reporter",240),tone:capped("curious",240),rhythm:capped("varied",240),
    vocabulary:Array(14).fill(capped("network",100)),avoid:Array(14).fill(capped("filler",100)),
  });
  expect(result.chapters).toHaveLength(2);
  expect(result.chapters[0]).toEqual({
    title:capped("rollout",100),transition:capped("connect",320),beats:Array(9).fill(capped("telephone",320)),scenes:22,targetWords:501,
  });
});

it("logs issue paths and retries once with a targeted correction within the deadline", async () => {
  let now = 0;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  const warn = vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    const invalid = {...modelOutline,voice:{...modelOutline.voice,tone:undefined}};
    const valid = {...modelOutline,chapters:[modelOutline.chapters[0]]};
    const fetch = vi.fn()
      .mockImplementationOnce(async () => { now = 60_000; return outlineResponse(invalid); })
      .mockResolvedValueOnce(outlineResponse(valid));
    const timeout = vi.fn(() => new AbortController().signal);
    expect(await createWriter(fetch,timeout)(outlineRequest,outlineEnv)).toMatchObject({status:200,data:{outline:{targetWords:135}}});
    expect(warn).toHaveBeenCalledExactlyOnceWith("Invalid explainer master outline", {attempt:1,issues:[
      {path:["voice","tone"],code:"invalid_type"},{path:["chapters"],code:"too_big"},
    ]});
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(timeout.mock.calls).toEqual([[135_000],[80_000]]);
    const retry = JSON.parse(fetch.mock.calls[1][1].body);
    expect(retry.messages[1].content).toContain("Fix the invalid fields from the previous attempt: voice.tone, chapters.");
    expect(retry.messages[1].content).toContain("Return the full outline with exactly 1 chapters.");
  } finally {
    warn.mockRestore();
    clock.mockRestore();
  }
});

it("returns the existing 502 error after two structurally invalid outlines", async () => {
  const warn = vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    const fetch = vi.fn().mockResolvedValueOnce(outlineResponse({...modelOutline,chapters:[]}))
      .mockResolvedValueOnce(outlineResponse({...modelOutline,chapters:[{...modelOutline.chapters[0],title:"  ",unexpected:true}]}));
    expect(await createWriter(fetch)(outlineRequest,outlineEnv)).toEqual({
      status:502,data:{error:"The writer returned an incomplete master outline."},
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenNthCalledWith(1,"Invalid explainer master outline",{attempt:1,issues:[{path:["chapters"],code:"too_small"}]});
    expect(warn).toHaveBeenNthCalledWith(2,"Invalid explainer master outline",{attempt:2,issues:[
      {path:["chapters",0,"title"],code:"too_small"},{path:["chapters",0],code:"unrecognized_keys"},
    ]});
  } finally { warn.mockRestore(); }
});

const longNarration = Array.from({length:180}, (_,i) => `At point ${i+1}, the author gives listeners a specific example so they can connect each practical idea to an experience they remember.`).join(" ");

it.each([false, true])("gets short narration in one plain response, ignores Claude configuration: %s", async anthropic => {
  const shortNarration = "A single telephone once served the village. It became a lifeline for everyone.";
  const response = (complete: boolean) => new Response(JSON.stringify({choices:[{finish_reason:complete?"stop":"length",message:{content:shortNarration}}]}));
  const fetch = vi.fn().mockResolvedValueOnce(response(true)).mockResolvedValueOnce(response(false));
  const timeout = vi.fn(() => new AbortController().signal);
  const writer = createWriter(fetch, timeout);
  const body = { action:"story_narration", format:"whiteboard", explainerBrief:"Explain the history of telephone access.", seconds:444 };
  const env = (name:string) => name === "OPENAI_API_KEY" || (anthropic && name === "ANTHROPIC_API_KEY") ? "test-only" : undefined;
  expect(await writer(body,env)).toEqual({status:200,data:{narration:shortNarration}});
  expect(fetch).toHaveBeenCalledOnce();
  const [, options] = fetch.mock.calls[0];
  const payload = JSON.parse(options.body);
  expect(payload.model).toBe("gpt-6.3-astra");
  expect(payload.max_tokens ?? payload.max_completion_tokens).toBe(24_000);
  expect(payload.reasoning_effort).toBe("low");
  expect(timeout).toHaveBeenCalledWith(135_000);
  expect(payload.messages.at(-1).content).toContain("about 999 words");
  expect(payload.messages.at(-1).content).toContain(whiteboardNarrationDirection);
  expect(payload.response_format).toBeUndefined();
  expect(await writer(body,env)).toMatchObject({status:502,data:{error:expect.stringContaining("did not finish")}});
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("maps an existing saved 30-minute narration verbatim without asking for more prose", async () => {
  let saved: ExplainerDraft = { scenes: [], story:{narration:longNarration} };
  const request = vi.fn(async (body:Record<string,unknown>) => {
    expect(body.action).toBeUndefined();
    expect(saved.story?.narration).toBe(longNarration);
    return { scenes: (body.visualLines as string[]).map((_,i)=>({ line:"Attempted rewrite.", label:`Scene ${i+1}`, prompt:"Draw the point." })) };
  });
  const run = (narrationOnly:boolean) => draftExplainer({
    current:structuredClone(saved), count:180, seconds:1800, brief:{format:"illustrated"}, narrationOnly,
    request, checkpoint:value=>{saved=structuredClone(value);}, context:()=>({}), progress:vi.fn(), isScene:()=>true,
  });
  await run(true);
  expect(request).not.toHaveBeenCalled();
  expect(saved.scenes).toHaveLength(0);
  await run(false);
  expect(saved.scenes).toHaveLength(180);
  expect(narrationFromScenes(saved.scenes)).toBe(longNarration);
  expect(request.mock.calls.filter(([body])=>body.action)).toHaveLength(0);
});

it("groups a 423-word Whiteboard script into eight concepts and resumes the saved grouping", async () => {
  const spans = Array.from({length:24},(_,i)=>Array.from({length:i<15 ? 18 : 17},(_,j)=>`Word${i}x${j}`).join(" ")+".");
  const narration = spans.join(" ");
  const conceptEnds = Array.from({length:8},(_,i)=>(i+1)*3);
  let saved:ExplainerDraft = {scenes:[],story:{narration}};
  let interrupted = true;
  const request = vi.fn(async (body:Record<string,unknown>)=>{
    if (body.action === "story_concepts") {
      expect(body.conceptCount).toBe(8);
      expect((body.sentences as string[]).join("")).toBe(narration);
      return {conceptEnds};
    }
    if (interrupted && saved.scenes.length) throw new Error("Visual pass paused");
    return {scenes:(body.visualLines as string[]).map((_,i)=>({line:"Wrong",label:`Concept ${i+1}`,prompt:"Show the cause and result."}))};
  });
  const run = () => draftExplainer({current:structuredClone(saved),count:18,seconds:180,brief:{format:"whiteboard"},
    request,checkpoint:value=>{saved=structuredClone(value);},context:()=>({}),progress:vi.fn(),isScene:()=>true});
  await expect(run()).rejects.toThrow("Visual pass paused");
  expect(saved.scenes).toHaveLength(6);
  expect(saved.story?.conceptEnds).toEqual([conceptEnds]);
  expect(saved.story?.sceneCount).toBe(8);
  interrupted = false;
  await run();
  expect(saved.scenes).toHaveLength(8);
  expect(narrationFromScenes(saved.scenes)).toBe(narration);
  expect(request.mock.calls.filter(([body])=>body.action === "story_concepts")).toHaveLength(1);
});

it("asks the model for semantic boundaries and validates them before using them", async () => {
  const spans=["We save cash. ","The bank pays interest. ","Prices rise. ","The balance buys less."];
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
    choices:[{message:{content:JSON.stringify({conceptEnds:[1,4]})}}],
  }))).mockResolvedValueOnce(new Response(JSON.stringify({
    choices:[{message:{content:JSON.stringify({conceptEnds:[2,4]})}}],
  })));
  const result = await createWriter(fetch)({action:"story_concepts",format:"whiteboard",sentences:spans,conceptCount:2},()=>"test-key");
  expect(result).toEqual({status:200,data:{conceptEnds:[2,4]}});
  const request = JSON.parse(fetch.mock.calls[0][1].body);
  expect(request.response_format.json_schema.strict).toBe(true);
  expect(request.messages[0].content).toContain("complete mechanism, comparison or outcome");
  expect(JSON.parse(fetch.mock.calls[1][1].body).messages[1].content).toContain("Check the end numbers");
});

it("drafts short videos in one call at the word limit", async () => {
  const request = vi.fn().mockResolvedValue({narration:"The rail line reached the port."});
  const result = await draftExplainer({
    current:{scenes:[]}, seconds:444, count:45, brief:{}, narrationOnly:true, request,
    checkpoint:vi.fn(), context:()=>({}), progress:vi.fn(), isScene:()=>true,
  });
  expect(result.story).toEqual({narration:"The rail line reached the port.",sceneCount:1});
  expect(request).toHaveBeenCalledExactlyOnceWith({action:"story_narration",seconds:444},"Writing the full narration…");
});

it("checkpoints a new long outline and resumes the third chapter after a timeout", async () => {
  const budgets = chapterBudget(180,1800);
  const master = {...outline,targetWords:4050,chapters:budgets.map((budget,i)=>({...outline.chapters[0],title:`Chapter ${i+1}`,...budget}))};
  const written = master.chapters.map(({scenes},i) => ({
    text:Array.from({length:scenes},(_,j)=>`Section ${i+1} stop ${j+1} brought passengers to the city.`).join(" "),
    summary:`Cumulative coverage through chapter ${i+1}.`, openingStrategy:`Strategy ${i+1}`,
  }));
  let saved: ExplainerDraft = {scenes:[]};
  const checkpoints: number[] = [];
  let timedOut = true;
  const request = vi.fn(async (body: Record<string,unknown>) => {
    if (body.action === "story_outline") return {outline:master};
    expect(body.action).toBe("story_chapter");
    const index = body.chapterIndex as number;
    expect(saved.story?.chapters).toHaveLength(index);
    expect(body.outline).toEqual(master);
    if (index === 2 && timedOut) throw new Error("Chapter 3 timed out.");
    return {chapter:written[index]};
  });
  const run = () => draftExplainer({
    current:structuredClone(saved), seconds:1800, count:180, brief:{}, narrationOnly:true, request,
    checkpoint:value=>{saved=structuredClone(value);checkpoints.push(value.story!.chapters!.length);},
    context:()=>({}), progress:vi.fn(), isScene:()=>true,
  });
  await expect(run()).rejects.toThrow("Chapter 3 timed out.");
  expect(saved.story?.chapters).toEqual(written.slice(0,2));
  timedOut = false;
  await run();
  expect(checkpoints).toEqual([0,1,2,3,4,5]);
  expect(request.mock.calls.map(([body])=>body.chapterIndex ?? body.action)).toEqual(["story_outline",0,1,2,2,3,4]);
  const handoff = request.mock.calls[4][0].continuity;
  expect(handoff).toEqual({
    previousEnding:"Section 2 stop 35 brought passengers to the city. Section 2 stop 36 brought passengers to the city.",
    covered:written[1].summary,
    openings:[{strategy:"Strategy 1",words:"section 1 stop 1 brought passengers"},{strategy:"Strategy 2",words:"section 2 stop 1 brought passengers"}],
  });
  expect(saved.story?.chapters).toEqual(written);
  expect(saved.scenes).toHaveLength(0);
  const mapping = vi.fn(async (body:Record<string,unknown>)=>{
    expect(body.action).toBeUndefined();
    expect(body.visualLines).toHaveLength(6);
    const text = (body.chapterContext as {text:string}).text;
    expect(written.some(chapter=>chapter.text === text)).toBe(true);
    return {scenes:(body.visualLines as string[]).map(()=>({line:"Attempted rewrite.",prompt:"Draw a railway.",label:"Railway"}))};
  });
  const mapped = await draftExplainer({
    current:structuredClone(saved), seconds:1800, count:180, brief:{}, request:mapping,
    checkpoint:vi.fn(), context:()=>({}), progress:vi.fn(), isScene:()=>true,
  });
  expect(mapping).toHaveBeenCalledTimes(30);
  expect(mapped.scenes).toHaveLength(180);
  written.forEach((chapter,i)=>expect(narrationFromScenes(mapped.scenes.filter(scene=>scene.chapterIndex===i))).toBe(chapter.text));
});

const chapterRequest = { action:"story_chapter", format:"whiteboard", explainerBrief:"Explain telecom.", outline,
  chapterIndex:0, continuity:{previousEnding:"",covered:"",openings:[]} };
const mockEnv = (name:string) => name === "OPENAI_API_KEY" ? "test-only" : undefined;

it.each(["signal","http"])("returns 504 for a chapter timeout via %s after one request", async method => {
  const fetch = method === "signal"
    ? vi.fn().mockRejectedValue(new DOMException("aborted", "TimeoutError"))
    : vi.fn().mockResolvedValue(new Response("",{status:504}));
  const timeout = vi.fn(() => new AbortController().signal);
  expect(await createWriter(fetch,timeout)(chapterRequest,mockEnv)).toMatchObject({status:504,data:{error:expect.stringContaining("Resume drafting")}});
  expect(timeout).toHaveBeenCalledExactlyOnceWith(135_000);
  expect(fetch).toHaveBeenCalledOnce();
});

it("accepts sixteen chapters, sixty scenes, and more than 10,200 characters of tagged prose", async () => {
  const chapter = {...chapters[0],text:Array.from({length:60}, (_,i) =>
    `[sigh] Scene ${i+1} ${"adds another example ".repeat(8)}to the account.`).join(" ")};
  expect(chapter.text.length).toBeGreaterThan(10200);
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(chapter)}}]})));
  const result = await createWriter(fetch)({
    ...chapterRequest, outline:{...outline,chapters:Array(16).fill({...outline.chapters[0],scenes:60})},
    chapterIndex:15,continuity:{previousEnding:"The first network is in place.", covered:"The network grew.",
      openings:Array(15).fill({strategy:"Short example",words:"Earlier opening"})},
  },mockEnv);
  expect(result).toEqual({status:200,data:{chapter}});
});

it("keeps scene counts from saved narration within the format budget", async () => {
  const narration = "A first sentence. Here is the second sentence.";
  const result = await draftExplainer({
    current: { story: { narration, sceneCount: 100_000 }, scenes: [] },
    seconds: 30, count: 3, brief: {},
    request: async body => ({ scenes: (body.visualLines as string[]).map(line => ({ line, label: "Scene", prompt: "Draw the point." })) }),
    checkpoint: vi.fn(), context: () => ({}), progress: vi.fn(), isScene: () => true,
  });
  expect(result.story?.sceneCount).toBe(2);
  expect(narrationFromScenes(result.scenes)).toBe(narration);
});


it("drafts Director narration with GPT-6.3 Astra", async () => {
  const source = readFileSync("supabase/functions/visual-director/index.ts", "utf8");
  const start = source.indexOf("async function writeNarration(");
  const code = ts.transpile(source.slice(start, source.indexOf("Deno.serve(", start)), { target: ts.ScriptTarget.ES2022 });
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({narration:"A clear story begins here."})}}]})));
  const writer = new Function("fetch", "targetWordCount", "narrationWordBounds", "countSpokenWords", "withinNarrationTolerance", "estimatedNarrationSeconds", code+"\nreturn writeNarration;")(
    fetch, () => 5, () => ({min:4,max:6}), (text:string) => text.split(" ").length, (actual:number) => actual === 5, () => 2,
  );
  expect(await writer("test-only", "Explain a practical idea.", {mode:"words",value:5})).toMatchObject({narration:"A clear story begins here."});
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({model:"gpt-6.3-astra",reasoning_effort:"low",max_completion_tokens:24_000});
});

it("writes strict candidate JSON and uses a separate critique prompt", async()=>{
  const {hookCandidates,hookRatings} = await import("./hookFixtures");
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({candidates:hookCandidates})}}]})))
    .mockResolvedValueOnce(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({reviews:hookCandidates.map(()=>hookRatings())})}}]})));
  const writer = createWriter(fetch);
  const brief = {explainerBrief:"Explain how the train braking signal works.",format:"illustrated",seconds:60};
  const candidates=await writer({...brief,action:"story_hooks"},()=>"mock-key");
  const reviews=await writer({...brief,action:"story_hook_review",candidates:hookCandidates},()=>"mock-key");
  expect(candidates.status).toBe(200);
  expect(reviews.status).toBe(200);
  const [generate,critic]=fetch.mock.calls.map(([,request])=>JSON.parse(request.body));
  expect(generate.response_format.json_schema).toMatchObject({strict:true,name:"explainer_hook_candidates"});
  expect(critic.response_format.json_schema).toMatchObject({strict:true,name:"explainer_hook_critique"});
  expect(critic.messages[0].content).toContain("independent editorial critic");
});

it("validates a locked opening against the actual short narration and corrects it once", async()=>{
  const {hookCandidates} = await import("./hookFixtures");
  const hook={...hookCandidates[0],openingNarration:"The train stops abruptly."};
  const fetch=vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({choices:[{finish_reason:"stop",message:{content:"Welcome back. Trains have signals."}}]})))
    .mockResolvedValueOnce(new Response(JSON.stringify({choices:[{finish_reason:"stop",message:{content:"The train stops abruptly. The brakes respond to the signal."}}]})));
  const result=await createWriter(fetch)({ action:"story_narration",explainerBrief:"Train signals",format:"illustrated",seconds:60,openingHook:hook },()=>"mock-key");
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result).toMatchObject({status:200,data:{narration:"The train stops abruptly. The brakes respond to the signal."}});
});
