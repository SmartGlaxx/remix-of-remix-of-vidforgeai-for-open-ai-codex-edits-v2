import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { chapterBudget, chapterProblems, lockedVoicePrefix, sceneSlices, storyWarnings, type StoryOutline } from "../../supabase/functions/_shared/explainerPlan";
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

it("maps exact text at complete sentences, including numbers and abbreviations", () => {
  const line = "Dr. Uzo measured 2.5 metres.\n\nNext, she measured the full length!";
  const cuts = sceneSlices(line, 2);
  expect(cuts).toEqual(["Dr. Uzo measured 2.5 metres.", "Next, she measured the full length!"]);
  expect(chapterBudget(60, 600).reduce((sum, chapter) => sum+chapter.scenes, 0)).toBe(60);
  expect(chapterProblems({...chapters[0],text:"This explanation includes more than nine words and repeats itself exactly. This explanation includes more than nine words and repeats itself exactly."},[],2)).toContain("The chapter repeats an explanation already present in the manuscript.");
  expect(storyWarnings({...outline,targetWords:300},chapters)[0]).toMatch(/words against an outline target/);
});

it("keeps a locked outline and chapter memory through a stopped and resumed draft", async () => {
  let saved: ExplainerDraft = { scenes: [] };
  let interrupted = true;
  const request = vi.fn(async (body: Record<string, unknown>) => {
    if (body.action === "story_outline") return { outline };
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
  expect(request.mock.calls.filter(([body])=>body.action==="story_outline")).toHaveLength(1);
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

it.each([false, true])("uses the configured chapter prose provider, Claude connected: %s", async anthropic => {
  const source = readFileSync("supabase/functions/generate-script/explainerWriter.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace("export async function", "async function");
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022 });
  const content = JSON.stringify(chapters[0]);
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(anthropic
    ? {content:[{type:"text",text:content}]} : {choices:[{message:{content}}]})));
  const writer = new Function("z", "chapterBudget", "lockedVoicePrefix", "sceneSlices", "fetch", "AbortSignal", code+"\nreturn writeExplainer;")(
    z, chapterBudget, lockedVoicePrefix, sceneSlices, fetch, {timeout: () => new AbortController().signal},
  );
  const result = await writer({
    action:"story_chapter", format:"whiteboard", explainerBrief:"Explain the changes in telephone access.", outline,
    chapterIndex:0, continuity:{previousEnding:"",covered:"",openings:[]},
  }, (name: string) => name === "OPENAI_API_KEY" || (anthropic && name === "ANTHROPIC_API_KEY") ? "test-only" : undefined);
  expect(result).toMatchObject({status:200,data:{chapter:chapters[0]}});
  expect(fetch).toHaveBeenCalledOnce();
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe(anthropic ? "https://api.anthropic.com/v1/messages" : "https://api.openai.com/v1/chat/completions");
  const payload = JSON.parse(options.body);
  expect(payload.model).toBe(anthropic ? "claude-sonnet-4-6" : "gpt-4.1");
  expect(anthropic ? payload.system[0].text : payload.messages[0].content).toContain(lockedVoicePrefix(outline.voice));
  const included = payload.messages.at(-1).content.split("Full locked outline: ")[1].split("\nHandoff:")[0];
  expect(JSON.parse(included)).toEqual(outline);
});
