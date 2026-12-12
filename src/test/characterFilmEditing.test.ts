import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { musicForAssembly, replacementDirection, restartFilmAssembly, shotForTake, validFilmMusicPath } from "../../supabase/functions/_shared/filmEditing";
import type { Film, Shot } from "../../supabase/functions/_shared/filmEngine";

const film: Film = {
  id: "6d27a59e-c2f4-4b1f-b78d-3c61492f10f4", owner_id: "owner", state: "ready", seconds: 60,
  audio_mode: "uploaded", narration: [{ chapter: 0, path: "owner/narration.wav", seconds: 30 }],
  final_video_path: "owner/film-old-final.mp4", output_history: [],
  chapters: [
    { key: "chapter-0", indices: [0, 1], state: "ready", video_path: "owner/chapter-0.mp4", job_id: "old-0" },
    { key: "chapter-1", indices: [2, 3], state: "ready", video_path: "owner/chapter-1.mp4" },
    { key: "final", indices: [0, 1], state: "ready", video_path: "owner/film-old-final.mp4" },
  ],
};

it("accepting a take rebuilds only its chapter and the final while retaining saved media", () => {
  const result = restartFilmAssembly(film, 1, "new-version");
  expect(result.chapters.map(chapter => chapter.state)).toEqual(["ready", "pending", "pending"]);
  expect(result.chapters[1]).toMatchObject({ video_path: "owner/chapter-1.mp4", version: "new-version" });
  expect(result.chapters[1].job_id).toBeUndefined();
  expect(film.chapters[1].state).toBe("ready");
  expect(result.output_history).toEqual(["owner/film-old-final.mp4"]);
  expect(film.final_video_path).toBe("owner/film-old-final.mp4");
  expect(film.narration[0].seconds).toBe(30);
});

it("a music change rebuilds only the final mix for a multi-chapter film", () => {
  const result = restartFilmAssembly(film, undefined, "music-version");
  expect(result.chapters.map(chapter => chapter.state)).toEqual(["ready", "ready", "pending"]);
  expect(result.chapters[2].version).toBe("music-version");
});

it("a one-chapter music change rebuilds that deliverable", () => {
  const single = { ...film, chapters: [film.chapters[0]] };
  const result = restartFilmAssembly(single, undefined, "music-version");
  expect(result.chapters).toHaveLength(1);
  expect(result.chapters[0]).toMatchObject({ key: "chapter-0", state: "pending", version: "music-version" });
});

it("a replacement prompt adds direction without changing narration or shot duration", () => {
  const shot = { action: "Wave", visual: "Same room", duration: 5, line: "Keep this exact narration", direction: { motion_prompt: "Existing camera direction" } } as Shot;
  const result = replacementDirection(shot, "Turn toward the window");
  expect(result.action).toBe("Turn toward the window");
  expect(result.motion_prompt).toContain("Existing camera direction");
  expect(result.motion_prompt).toContain("Turn toward the window");
  expect(shot.line).toBe("Keep this exact narration");
  expect(shot.duration).toBe(5);
});

it("renders a candidate with its stable request ID without mutating the current shot", () => {
  const current = { id: "shot", request_id: "original-request", action: "Original", duration: 5, direction: { motion_prompt: "Original motion", scene_render: { key: "scene", state: "ready", indices: [0] } } } as Shot;
  const candidate = shotForTake(current, { request_id: "candidate-request", action: "Replacement", motion_prompt: "Replacement motion" });
  expect(candidate).toMatchObject({ request_id: "candidate-request", action: "Replacement", duration: 5 });
  expect(candidate.direction?.motion_prompt).toBe("Replacement motion");
  expect(candidate.direction?.scene_render).toBeUndefined();
  expect(current.request_id).toBe("original-request");
  expect(current.direction?.motion_prompt).toBe("Original motion");
  expect(current.direction?.scene_render?.state).toBe("ready");
});

it("adds music only to the final deliverable, not scene or chapter intermediates", () => {
  const withMusic = { ...film, music_path: `owner/${film.id}/music-6f5f2c42-1cf4-45f5-a991-f76b83f1431b.mp3` };
  expect(musicForAssembly(withMusic, "final")).toBe(withMusic.music_path);
  expect(musicForAssembly(withMusic, "chapter-0")).toBeUndefined();
  expect(musicForAssembly(withMusic, "scene-request")).toBeUndefined();
  const single = { ...withMusic, chapters: [film.chapters[0]] };
  expect(musicForAssembly(single, "chapter-0")).toBe(withMusic.music_path);
});

it("accepts only this owner's film-scoped MP3, WAV, or M4A music path", () => {
  const id = film.id;
  expect(validFilmMusicPath("owner", id, `owner/${id}/music-6f5f2c42-1cf4-45f5-a991-f76b83f1431b.mp3`)).toBe(true);
  expect(validFilmMusicPath("owner", id, `other/${id}/music-6f5f2c42-1cf4-45f5-a991-f76b83f1431b.mp3`)).toBe(false);
  expect(validFilmMusicPath("owner", id, `owner/${id}/music-6f5f2c42-1cf4-45f5-a991-f76b83f1431b.exe`)).toBe(false);
});

it("allows authenticated owners to upload music only to their own character films", () => {
  const policy = readFileSync("drizzle/migrations/0025_allow_character_film_music_uploads.sql", "utf8");
  expect(policy).toContain("ON storage.objects\nFOR INSERT\nTO authenticated");
  expect(policy).toContain("bucket_id = 'film-media'");
  expect(policy).toContain("FROM public.character_films f");
  expect(policy).toContain("f.owner_id = (select auth.uid())");
  expect(policy).toContain("music-[0-9a-f-]{36}\\.(mp3|wav|m4a)$");
});
