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
