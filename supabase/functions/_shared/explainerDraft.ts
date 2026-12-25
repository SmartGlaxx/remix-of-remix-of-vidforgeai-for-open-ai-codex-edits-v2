import { chapterContinuity, chapterProblems, explainerPassageLimit, sceneSlices, storyWarnings, type SpokenChapter, type StoryDraft, type StoryOutline } from "./explainerPlan.ts";

type Scene = { line: string; prompt: string; label: string; chapterIndex?: number; passageIndex?: number; narrationLead?: string; production?: unknown };
export type ExplainerDraft<T = Scene> = { story?: StoryDraft; scenes: T[]; musicBrief?: string };
type Reply = { outline?: StoryOutline; chapter?: SpokenChapter; scenes?: Scene[]; production?: unknown; music_brief?: string };

export async function draftExplainer<T extends Scene>(options: {
  current: ExplainerDraft<T>;
  seconds: number;
  count: number;
  brief: Record<string, unknown>;
  signal?: AbortSignal;
  outlineOnly?: boolean;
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
  if (!current.story) {
    const { outline } = await request({ action: "story_outline", seconds, totalScenes: count }, "Planning the whole story…");
    if (!outline?.chapters?.length || outline.chapters.reduce((sum, chapter) => sum + chapter.scenes, 0) !== count) {
      throw new Error("The writer returned an incomplete story outline.");
    }
    await save({ story: { outline, chapters: [] } });
  }
  if (options.outlineOnly) return current;
  let { outline } = current.story!;
  let chapters = current.story!.chapters;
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
  let start = 0;
  for (const [chapterIndex, chapter] of chapters.entries()) {
    const chapterOutline = outline.chapters[chapterIndex];
    const lines = sceneSlices(chapter.text, chapterOutline.scenes);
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
      const productionContext = context(current.scenes, count, seconds);
      const result = await request({
        sceneCount: narration.length, productionContext, visualLines: narration,
        chapterContext: { title: chapterOutline.title, beats: chapterOutline.beats, transition: chapterOutline.transition, text: chapter.text },
      }, `Mapping visuals for chapter ${chapterIndex + 1} of ${chapters.length}…`);
      if (!Array.isArray(result.scenes) || result.scenes.length !== narration.length || !result.scenes.every(isScene)) {
        throw new Error("The visual planner returned an incomplete chapter.");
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
