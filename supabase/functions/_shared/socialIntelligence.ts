export const titleStyles = ["Curiosity", "How-To", "Contrarian", "Numbered", "Story Hook"] as const;
export const mobileTitleSafe = (title: string) => Array.from(title.trim()).length <= 60;

export function scoreTitle(title: string, curiosity: number, emotionalValence: number) {
  const length = Array.from(title.trim()).length;
  const lengthScore = length > 60 ? 35 : length >= 25 ? 100 : length * 4;
  const clamp = (value: number) => Math.min(100, Math.max(0, value));
  return Math.round(0.55 * clamp(curiosity) + 0.25 * clamp(emotionalValence) + 0.20 * lengthScore);
}

export function likeRatio(likes: number | null, views: number) {
  return likes === null || views <= 0 ? null : 100 * likes / views;
}

export type BenchmarkVideo = {
  id?: string;
  title: string;
  channel: string;
  published_at: string;
  view_count: number;
  like_count: number | null;
};

export function benchmarkVideos(videos: BenchmarkVideo[]) {
  const average = videos.reduce((sum, item) => sum + item.view_count, 0) / videos.length;
  return videos.map(video => ({
    ...video, like_ratio: likeRatio(video.like_count, video.view_count),
    viral_outlier: average > 0 && video.view_count >= 3 * average,
  }));
}

export type TitleStyle = typeof titleStyles[number];
export type TitleIdea = { title: string; style: TitleStyle | null; angle: string };

/** Lower-cased, single-spaced form used to tell whether two titles are the same idea. */
export const titleKey = (title: string) => title.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Tidies brainstormed titles: strips wrapping quotes and numbering, drops empty or over-long ones,
 * and removes repeats of each other or of titles the user already has.
 */
export function cleanTitleIdeas(raw: unknown, count: number, existing: string[] = []): TitleIdea[] {
  const seen = new Set(existing.map(titleKey));
  const ideas: TitleIdea[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (ideas.length >= count) break;
    const source = typeof item === "string" ? { title: item } : item as { title?: unknown; style?: unknown; angle?: unknown } | null;
    if (typeof source?.title !== "string") continue;
    const title = source.title.replace(/\s+/g, " ").trim().replace(/^\d+[.)]\s*/, "").replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
    const length = Array.from(title).length;
    if (!length || length > 100 || seen.has(titleKey(title))) continue;
    seen.add(titleKey(title));
    ideas.push({
      title,
      style: titleStyles.find(style => style === source.style) ?? null,
      angle: typeof source.angle === "string" ? source.angle.trim().slice(0, 200) : "",
    });
  }
  return ideas;
}
