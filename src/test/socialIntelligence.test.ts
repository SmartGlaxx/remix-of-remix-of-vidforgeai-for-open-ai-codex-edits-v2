import { expect, it } from "vitest";
import { benchmarkVideos, likeRatio, mobileTitleSafe, scoreTitle } from "../../supabase/functions/_shared/socialIntelligence";

it("uses a mobile target of 60 characters and weighs title curiosity and emotion", () => {
  expect(mobileTitleSafe("x".repeat(60))).toBe(true);
  expect(mobileTitleSafe("x".repeat(61))).toBe(false);
  expect(mobileTitleSafe("🎬".repeat(60))).toBe(true);
  expect(scoreTitle("A useful title with 25 letters", 100, 100)).toBe(100);
  expect(scoreTitle("A useful title with 25 letters", 60, 40)).toBe(63);
  expect(scoreTitle("x".repeat(61), 100, 100)).toBe(87);
});

it("computes like rates, keeps unavailable likes blank, and benchmarks relative to the same result set", () => {
  expect(likeRatio(15, 300)).toBe(5);
  expect(likeRatio(0, 300)).toBe(0);
  expect(likeRatio(null, 300)).toBeNull();
  expect(likeRatio(5, 0)).toBeNull();
  const videos = [100, 100, 100, 900].map(view_count => ({
    title: "Video", channel: "Channel", view_count, like_count: 30, published_at: "2025-01-01",
  }));
  expect(benchmarkVideos(videos).map(video => video.viral_outlier)).toEqual([false, false, false, true]);
  expect(benchmarkVideos([])).toEqual([]);
});
