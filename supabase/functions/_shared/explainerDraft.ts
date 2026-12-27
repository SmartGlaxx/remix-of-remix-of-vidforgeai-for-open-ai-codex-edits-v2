import { chapterContinuity, chapterProblems, explainerPassageLimit, maxChapterWords, targetNarrationWords, narrationMaxCharacters, narrationSceneCount, savedNarrationSceneCount, sceneSlices, storyWarnings, type SpokenChapter, type StoryDraft, type StoryOutline } from "./explainerPlan.ts";
import { countSpokenWords } from "./narrationPerformance.ts";

type Scene = { line: string; prompt: string; label: string; chapterIndex?: number; passageIndex?: number; narrationLead?: string; production?: unknown };
export type ExplainerDraft<T = Scene> = { story?: StoryDraft; scenes: T[]; musicBrief?: string };
type Reply = { narration?: string; outline?: StoryOutline; chapter?: SpokenChapter; scenes?: Scene[]; production?: unknown; music_brief?: string };

export async function draftExplainer<T extends Scene>(options: {
  current: ExplainerDraft<T>;
  seconds: number;
  count: number;
  brief: Record<string, unknown>;
  signal?: AbortSignal;
  narrationOnly?: boolean;
  progress: (label: string) => void;
  request: (body: Record<string, unknown>, label: string) => Promise<Reply>;
  checkpoint: (value: ExplainerDraft<T>) => void | Promise<void>;
  context: (scenes: T[], count: number, seconds: number) => { production?: unknown };
  isScene: (value: unknown) => boolean;
}) {
  const { seconds, count, brief, signal, progress, checkpoint, context, isScene } = options;
  const current = options.current;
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
  if (!story) {
    if (targetNarrationWords(seconds) <= maxChapterWords) {
      const { narration } = await request({ action: "story_narration", seconds }, "Writing the full narration…");
      if (typeof narration !== "string" || !countSpokenWords(narration)) throw new Error("The writer returned an empty narration.");
      if (narration.length > narrationMaxCharacters) throw new Error("The writer returned a narration beyond the supported length.");
      story = { narration, sceneCount: narrationSceneCount(narration, count) };
    } else {
      const { outline } = await request({ action: "story_outline", seconds, totalScenes: count }, "Planning the master outline…");
      if (!outline?.chapters.length || outline.chapters.reduce((total, chapter) => total + chapter.scenes, 0) !== count) {
        throw new Error("The writer returned an incomplete master outline.");
      }
      story = { outline, chapters: [] };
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
    if (sceneCount !== story.sceneCount) await save({ story: { narration: story.narration, sceneCount } });
    sections = [{ text: story.narration, scenes: sceneCount }];
  } else {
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
      const problems = chapterProblems(chapter, chapters, outline.chapters[chapterIndex].scenes);
      if (problems.length) throw new Error(problems[0]);
      chapters = [...chapters, chapter];
      await save({ story: { outline, chapters, ...(chapters.length === outline.chapters.length ? { warnings: storyWarnings(outline, chapters) } : {}) } });
    }
    if (options.narrationOnly) return current;
    sections = chapters.map((chapter, i) => ({ text: chapter.text, scenes: outline.chapters[i].scenes, outline: outline.chapters[i] }));
  }

  const totalScenes = sections.reduce((total, section) => total + section.scenes, 0);
  let start = 0;
  for (const [chapterIndex, chapter] of sections.entries()) {
    const chapterOutline = chapter.outline;
    const lines = sceneSlices(chapter.text, chapter.scenes);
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
