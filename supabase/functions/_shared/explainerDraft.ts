import { checkWrittenPayoff, type HookPlan, type HookProgress, type HookCandidate, type HookRatings, type HookStrategy } from "./hookIntelligence.ts";
import { candidateFromSpec, planHooks } from "./hookPlanning.ts";
import { chapterContinuity, chapterProblems, conceptLines, conceptTarget, explainerPassageLimit, maxChapterWords, targetNarrationWords, narrationMaxCharacters, narrationSceneCount, savedNarrationSceneCount, sceneSlices, sentences, storyWarnings, type SpokenChapter, type StoryDraft, type StoryOutline } from "./explainerPlan.ts";
import { countSpokenWords } from "./narrationPerformance.ts";

type Scene = { line: string; prompt: string; label: string; chapterIndex?: number; passageIndex?: number; narrationLead?: string; production?: unknown };
export type ExplainerDraft<T = Scene> = { story?: StoryDraft; scenes: T[]; musicBrief?: string };
type Reply = { candidates?: HookCandidate[]; reviews?: HookRatings[]; narration?: string; outline?: StoryOutline; chapter?: SpokenChapter; conceptEnds?: number[]; scenes?: Scene[]; production?: unknown; music_brief?: string };

export async function draftExplainer<T extends Scene>(options: {
  current: ExplainerDraft<T>;
  seconds: number;
  count: number;
  brief: Record<string, unknown>;
  signal?: AbortSignal;
  narrationOnly?: boolean;
  enableHooks?: boolean;
  recentStrategies?: HookStrategy[];
  progress: (label: string) => void;
  request: (body: Record<string, unknown>, label: string) => Promise<Reply>;
  checkpoint: (value: ExplainerDraft<T>) => void | Promise<void>;
  context: (scenes: T[], count: number, seconds: number) => { production?: unknown };
  isScene: (value: unknown) => boolean;
}) {
  const { seconds, count, brief, signal, progress, checkpoint, context, isScene } = options;
  const current = options.current;
  const whiteboard = brief.format === "whiteboard";
  const request = async (body: Record<string, unknown>, label: string) => {
    progress(label);
    if (signal?.aborted) throw signal.reason ?? new Error("Drafting cancelled.");
    const response = await options.request({ ...brief, ...body }, label);
    if (signal?.aborted) throw signal.reason ?? new Error("Drafting cancelled.");
    return response;
  };
  const save = async (patch: Partial<ExplainerDraft<T>>) => {
    Object.assign(current, patch);
    await checkpoint({ ...current });
  };
  let story = current.story;
  let hookPlan: HookPlan | undefined = story?.hookPlan;
  if (options.enableHooks && story?.narration === undefined && !story?.outline && !current.scenes.length && !hookPlan) {
    hookPlan = await planHooks((body, label) => request({ ...body, seconds }, label), story?.hookProgress,
      async (hookProgress: HookProgress, hookPlan?: HookPlan) => {
        story = hookPlan ? { hookPlan } : { hookProgress };
        await save({ story });
      }, options.recentStrategies);
  }
  if (story?.narration === undefined && !story?.outline) {
    if (targetNarrationWords(seconds) <= maxChapterWords) {
      const { narration } = await request({ action: "story_narration", seconds, ...(hookPlan ? { openingHook:candidateFromSpec(hookPlan.selected) } : {}) }, "Writing the full narration…");
      if (typeof narration !== "string" || !countSpokenWords(narration)) throw new Error("The writer returned an empty narration.");
      if (narration.length > narrationMaxCharacters) throw new Error("The writer returned a narration beyond the supported length.");
      story = { narration, ...(whiteboard ? {} : {sceneCount:narrationSceneCount(narration,count)}), ...(hookPlan ? { hookPlan:checkWrittenPayoff(hookPlan, narration.slice(-4000)) } : {}) };
    } else {
      const { outline } = await request({ action: "story_outline", seconds, totalScenes: count, ...(hookPlan ? { openingHook:candidateFromSpec(hookPlan.selected) } : {}) }, "Planning the master outline…");
      if (!outline?.chapters.length || outline.chapters.reduce((total, chapter) => total + chapter.scenes, 0) !== count) {
        throw new Error("The writer returned an incomplete master outline.");
      }
      story = { outline, chapters: [], ...(hookPlan ? { hookPlan:{ ...hookPlan, retention:outline.retention } } : {}) };
    }
    await save({ story });
  }

  let sections: { text: string; scenes: number; outline?: StoryOutline["chapters"][number] }[];
  if (story.narration !== undefined) {
    if (options.narrationOnly) return current;
    if (typeof story.narration !== "string" || story.narration.length > narrationMaxCharacters || !countSpokenWords(story.narration)) {
      throw new Error("The saved narration is empty or beyond the supported length.");
    }
    const sceneCount = savedNarrationSceneCount(story.sceneCount, count) ?? narrationSceneCount(story.narration, count);
    if (!whiteboard && sceneCount !== story.sceneCount) await save({ story:{narration:story.narration, sceneCount, hookPlan:story.hookPlan} });
    sections = [{ text: story.narration, scenes: sceneCount }];
  } else if (story.outline && story.chapters) {
    // Resume from the last chapter that passed validation and was saved.
    let { outline, chapters } = story;
    if (!chapters.length) {
      outline = { ...outline, chapters: outline.chapters.map(chapter => ({
        ...chapter, beats: chapter.beats.map(beat => beat.trim()).filter(Boolean),
      })) };
      if (!outline.hook.trim() || !outline.takeaway.trim() || outline.chapters.some(chapter => !chapter.title.trim() || !chapter.transition.trim() || !chapter.beats.length)) {
        throw new Error("Complete the hook, chapter titles, key points, transitions and takeaway before drafting.");
      }
    }
    while (chapters.length < outline.chapters.length) {
      const chapterIndex = chapters.length;
      const completed = chapterIndex ? ` · ${outline.chapters[chapterIndex - 1].title} complete` : "";
      const { chapter } = await request({
        action: "story_chapter", outline, chapterIndex, continuity: chapterContinuity(chapters),
      }, `Drafting chapter ${chapterIndex + 1} of ${outline.chapters.length}${completed}`);
      if (!chapter?.text) throw new Error("The writer returned an incomplete chapter.");
      const problems = chapterProblems(chapter, chapters, whiteboard ? undefined : outline.chapters[chapterIndex].scenes);
      if (problems.length) throw new Error(problems[0]);
      chapters = [...chapters, chapter];
      const verified = story.hookPlan && (chapters.length === outline.chapters.length
        ? checkWrittenPayoff(story.hookPlan, chapter.text.slice(-4000)) : story.hookPlan);
      await save({ story: { outline, chapters, ...(verified ? { hookPlan:verified } : {}), ...(chapters.length === outline.chapters.length ? { warnings: storyWarnings(outline, chapters) } : {}) } });
    }
    if (options.narrationOnly) return current;
    sections = chapters.map((chapter, i) => ({ text: chapter.text, scenes: outline.chapters[i].scenes, outline: outline.chapters[i] }));
  } else {
    throw new Error("The saved manuscript has no narration or outline.");
  }

  let conceptPassages: string[][] | undefined;
  const savedConcepts = current.story?.conceptEnds;
  if (whiteboard && (savedConcepts || !current.scenes.length)) {
    conceptPassages = [];
    const boundaries = [...(savedConcepts ?? [])];
    for (const [index,section] of sections.entries()) {
      const spans = sentences(section.text);
      const target = conceptTarget(section.text,section.scenes);
      let ends: number[] | undefined = boundaries[index];
      if (!ends) {
        if (target === 1) ends = [spans.length];
        else ({conceptEnds:ends} = await request({
          action:"story_concepts", sentences:spans, conceptCount:target,
        }, `Grouping Whiteboard concepts${sections.length > 1 ? ` · chapter ${index+1} of ${sections.length}` : ""}…`));
        if (!ends || !conceptLines(spans,ends,target)) throw new Error("The Whiteboard planner did not return complete concept groups. Resume planning to try again.");
        boundaries.push(ends);
        await save({story:{...current.story,conceptEnds:[...boundaries]} as StoryDraft});
      }
      const lines = conceptLines(spans,ends,ends.length);
      if (!lines) throw new Error("The saved Whiteboard concept groups no longer match the narration.");
      conceptPassages.push(lines);
    }
  }
  const totalScenes = conceptPassages?.reduce((total,lines)=>total+lines.length,0) ?? sections.reduce((total, section) => total + section.scenes, 0);
  if (conceptPassages && current.story?.sceneCount !== totalScenes) {
    await save({story:{...current.story,sceneCount:totalScenes} as StoryDraft});
  }
  let start = 0;
  for (const [chapterIndex, chapter] of sections.entries()) {
    const chapterOutline = chapter.outline;
    const lines = conceptPassages?.[chapterIndex] ?? sceneSlices(chapter.text, chapter.scenes);
    const passageIndices: number[] = [];
    const leads: string[] = [];
    let passageIndex = 0, passageLength = 0, cursor = 0;
    for (const line of lines) {
      const at = chapter.text.indexOf(line, cursor);
      if (at < cursor) throw new Error("A scene must be a verbatim part of the written chapter.");
      const lead = chapter.text.slice(cursor, at);
      cursor = at + line.length;
      leads.push(lead);
      if (passageLength && passageLength + lead.length + line.length > explainerPassageLimit) {
        passageIndex++;
        passageLength = 0;
      }
      passageIndices.push(passageIndex);
      passageLength += line.length + (passageLength ? lead.length : 0);
    }
    const end = start + lines.length;
    while (current.scenes.length < end) {
      const position = current.scenes.length;
      const narration = lines.slice(position - start, position - start + 6);
      const productionContext = context(current.scenes, totalScenes, seconds);
      const result = await request({
        sceneCount: narration.length, productionContext, visualLines: narration,
        ...(conceptPassages ? {whiteboardConcepts:true} : {}),
        ...(position === 0 && current.story?.hookPlan ? { openingHook:candidateFromSpec(current.story.hookPlan.selected) } : {}),
        ...(chapterOutline ? { chapterContext: { title: chapterOutline.title, beats: chapterOutline.beats, transition: chapterOutline.transition, text: chapter.text } } : {}),
      }, `Planning scenes ${position + 1}–${position + narration.length} of ${totalScenes}…`);
      if (!Array.isArray(result.scenes) || result.scenes.length !== narration.length || !result.scenes.every(isScene)) {
        throw new Error("The visual planner returned an incomplete batch.");
      }
      const mapped = result.scenes.map((scene, i) => ({
        ...scene, line: narration[i], chapterIndex, passageIndex: passageIndices[position - start + i], narrationLead: leads[position - start + i],
      })) as T[];
      if (!productionContext.production && result.production) Object.assign(mapped[0], { production: result.production });
      await save({ scenes: [...current.scenes, ...mapped], musicBrief: current.musicBrief ?? result.music_brief });
    }
    start = end;
  }
  return current;
}
