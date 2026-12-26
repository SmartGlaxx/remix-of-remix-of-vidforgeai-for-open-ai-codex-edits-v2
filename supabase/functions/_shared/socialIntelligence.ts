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
  channel_id?: string;
  thumbnail_url?: string;
  channel_subscriber_count?: number | null;
  comment_count?: number | null;
  duration_seconds?: number | null;
  tags?: string[];
  category_id?: string;
  age_days?: number | null;
  views_per_day?: number | null;
  engagement_ratio?: number | null;
  views_to_subs_ratio?: number | null;
  small_channel_breakout?: boolean;
};

export const researchRecencies = ["24h", "7d", "30d", "90d", "any"] as const;
export type ResearchRecency = typeof researchRecencies[number];
const day = 86_400_000;
export function ageDays(published: string, now: number) {
  const timestamp = Date.parse(published);
  return Number.isFinite(timestamp) ? Math.max(0, (now - timestamp) / day) : null;
}

export function viewsPerDay(views: number, age: number | null) {
  // Clip the denominator to a day so a brand-new upload cannot dominate the rankings with a few minutes of data.
  return age === null ? null : views / Math.max(1, age);
}

export function engagementRatio(likes: number | null, comments: number | null, views: number) {
  return likes === null || comments === null ? null : likeRatio(likes + comments, views);
}

export function viewsToSubsRatio(views: number, subscribers: number | null) {
  return subscribers === null || subscribers <= 0 ? null : views / subscribers;
}

export function smallChannelBreakout(subscribers: number | null, ratio: number | null) {
  return subscribers !== null && subscribers < 100_000 && ratio !== null && ratio >= 2;
}

export function parseIsoDuration(duration?: string) {
  const parts = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration ?? "");
  if (!parts || !parts.slice(1).some(Boolean)) return null;
  return parts.slice(1).reduce((seconds, part, index) => seconds + Number(part ?? 0) * [86400, 3600, 60, 1][index], 0);
}

export function publishedAfter(recency: ResearchRecency, now: number) {
  return recency === "any" ? undefined : new Date(now - Number.parseInt(recency,10) * (recency === "24h" ? 3_600_000 : day)).toISOString();
}

export function benchmarkVideos(videos: BenchmarkVideo[], now = Date.now()) {
  const average = videos.reduce((sum, item) => sum + item.view_count, 0) / videos.length;
  return videos.map(video => {
    const age = ageDays(video.published_at, now);
    const subscribers = video.channel_subscriber_count ?? null;
    const ratio = viewsToSubsRatio(video.view_count, subscribers);
    return {
      ...video, age_days: age, views_per_day: viewsPerDay(video.view_count, age),
      like_ratio: likeRatio(video.like_count, video.view_count),
      engagement_ratio: engagementRatio(video.like_count, video.comment_count ?? null, video.view_count),
      views_to_subs_ratio: ratio, small_channel_breakout: smallChannelBreakout(subscribers, ratio),
      viral_outlier: average > 0 && video.view_count >= 3 * average,
    };
  });
}

export type RankedVideo = ReturnType<typeof benchmarkVideos>[number];
export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

export function titleStyleOf(title: string): TitleStyle {
  if (/^how (?:to|i|we)\b/i.test(title)) return /^how (?:i|we)\b/i.test(title) ? "Story Hook" : "How-To";
  if (/^\d+\b/.test(title)) return "Numbered";
  if (/\b(?:myth|wrong|stop|mistake)\b/i.test(title)) return "Contrarian";
  if (/\b(?:my|our|i)\b/i.test(title)) return "Story Hook";
  return "Curiosity";
}

export function summarizeCompetitors(videos: RankedVideo[]) {
  const top = [...videos].sort((a,b)=>b.view_count-a.view_count).slice(0, Math.ceil(videos.length / 4));
  const counts = top.map(video=>titleStyleOf(video.title));
  const styleCount = (style: TitleStyle) => counts.filter(value=>value===style).length;
  const winning = videos.filter(video=>video.viral_outlier || video.small_channel_breakout || top.includes(video))
    .sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))[0];
  return {
    sample_size: videos.length,
    median_views: median(videos.map(video=>video.view_count)),
    median_duration: median(videos.flatMap(video=>video.duration_seconds == null ? [] : [video.duration_seconds])),
    top_style: top.length ? [...titleStyles].sort((a,b)=>styleCount(b)-styleCount(a))[0] : null,
    outlier_count: videos.filter(video=>video.viral_outlier).length,
    breakout_count: videos.filter(video=>video.small_channel_breakout).length,
    newest_winner: winning ? {id: winning.id, title:winning.title, published_at:winning.published_at} : null,
    recency: {
      last_24h: videos.filter(v=>v.age_days !== null && v.age_days <= 1).length,
      last_7d: videos.filter(v=>v.age_days !== null && v.age_days <= 7).length,
      last_30d: videos.filter(v=>v.age_days !== null && v.age_days <= 30).length,
    },
  };
}

export type CompetitorSnapshot = {
  source: "demo" | "youtube"; videos: RankedVideo[]; summary: ReturnType<typeof summarizeCompetitors>;
  fetched_at: string; cached: boolean; reason?: string;
};
export type LiveTrend = { topic: string; why_now: string; freshness_label: string; source_title: string; source_url: string };
export type ActionGuide = {
  summary: string; content_gaps: string[];
  recommended_specs: { title_length: string; title_style: string; video_duration: string; posting_cadence: string };
  next_steps: string[];
};
export type BrainstormResult = {
  ideas: (TitleIdea & {mobile_character_safe: boolean})[];
  competitors?: Omit<CompetitorSnapshot, "videos"> & {videos?: RankedVideo[]};
  live_trends?: LiveTrend[];
  trend_research?: {fetched_at: string; cached: boolean; available: boolean};
  action_guide?: ActionGuide;
};

export type TitleStyle = typeof titleStyles[number];
export type TitleIdea = { title: string; style: TitleStyle | null; angle: string; backed_by?: string; target_format?: string; hook_suggestion?: string };

/** Lower-cased, single-spaced form used to tell whether two titles are the same idea. */
export const titleKey = (title: string) => title.normalize("NFKC").toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Tidies brainstormed titles: strips wrapping quotes and numbering, drops empty or over-long ones,
 * and removes repeats of each other or of titles the user already has.
 */
export function cleanTitleIdeas(raw: unknown, count: number, existing: string[] = []): TitleIdea[] {
  const seen = new Set(existing.map(titleKey));
  const ideas: TitleIdea[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (ideas.length >= count) break;
    const source = typeof item === "string" ? { title: item } : item as Partial<Record<keyof TitleIdea, unknown>> | null;
    if (typeof source?.title !== "string") continue;
    const title = source.title.replace(/\s+/g, " ").trim().replace(/^\d+[.)]\s*/, "").replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
    const length = Array.from(title).length;
    if (!length || length > 100 || seen.has(titleKey(title))) continue;
    seen.add(titleKey(title));
    ideas.push({
      title,
      style: titleStyles.find(style => style === source.style) ?? null,
      angle: typeof source.angle === "string" ? source.angle.trim().slice(0, 200) : "",
      ...(typeof source.backed_by === "string" ? { backed_by: source.backed_by.trim().slice(0, 400) } : {}),
      ...(typeof source.target_format === "string" ? { target_format: source.target_format.trim().slice(0, 80) } : {}),
      ...(typeof source.hook_suggestion === "string" ? { hook_suggestion: source.hook_suggestion.trim().slice(0, 300) } : {}),
    });
  }
  return ideas;
}
