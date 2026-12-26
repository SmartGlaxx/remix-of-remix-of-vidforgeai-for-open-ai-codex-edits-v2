import { countSpokenWords, narrationTokens } from "./narrationPerformance.ts";
import { defaultParallelShots } from "./filmLimits.ts";
import { planCharacterFilm, stitchInputs } from "./characterFilmPlan.ts";
import { hasPreparedFrames, requiresExtraction, sharesBoundary } from "./automaticDirection.ts";
import type { Shot } from "./filmEngine.ts";
export type FilmDirection = {index:number; chapter:number; duration:number; line:string; purpose:string; visual:string; action:string; transition:"cut"|"continue"; image_path:string};
export type Assembly = {version?:string;key:string; indices:number[]; state:string; job_id?:string; video_path?:string; error?:string; output_url?:string};
export function narrationSeconds(script:string) { return countSpokenWords(script) / 2.5; }
export function narrationMismatch(script:string, seconds:number) { return Math.abs(narrationSeconds(script)-seconds)>seconds*0.25; }
export function draftDirections(script:string, seconds:number, image_path="", chained=false):FilmDirection[] {
  const plan=planCharacterFilm(seconds, chained);
  const words=narrationTokens(script);
  return plan.chapters.flatMap(c=>c.shots.map(s=>{
    const line=words.slice(Math.floor(s.index*words.length/plan.shotCount),Math.floor((s.index+1)*words.length/plan.shotCount)).join(" ");
    return {...s,chapter:c.chapterIndex,line,purpose:s.index===0?"Introduce the idea":s.index===plan.shotCount-1?"Resolve the story":"Develop the next idea",visual:`Same character, face, hairstyle, clothing and palette in the reference scene. Shot ${s.index+1}: ${line}`,action:s.index===0?"Look toward the viewer, then gesture to the main subject":s.index===plan.shotCount-1?"Complete the demonstration and return attention to the viewer":`Demonstrate this idea with a distinct physical gesture: ${line}`,transition:s.index===0?"cut" as const:"continue" as const,image_path};
  }));
}
export const FILM_VIDEO_CONCURRENCY = defaultParallelShots;
export function pendingExtraction(shots: Shot[], parallel = false) {
  const needed = parallel ? new Set(shots.filter(shot => shot.state === "pending" && requiresExtraction(shot))
    .map(shot => shot.index - 1)) : undefined;
  return shots.find(shot => shot.state === "ready" && shot.video_path && shot.direction?.chain &&
    !shot.direction.chain.last_frame && (!needed || needed.has(shot.index)));
}
export function readyShots(shots: Shot[], limit = FILM_VIDEO_CONCURRENCY, parallel = false, openingClips = false) {
  const active = shots.filter(shot => ["submitting","checking","queued","generating","saving"].includes(shot.state)).length;
  const byIndex = new Map(shots.map(shot => [shot.index, shot]));
  const ready = shots.filter(shot => {
    if (shot.state !== "pending" || shot.direction?.still_motion || (shot.direction && !hasPreparedFrames(shot))) return false;
    if (openingClips) return true;
    const previous = byIndex.get(shot.index - 1);
    if (parallel && shot.transition === "continue" && shot.direction?.continuity === "shared") return sharesBoundary(shot, previous);
    if (!requiresExtraction(shot)) return true;
    return previous?.state === "ready" && (!parallel || !shot.direction?.chain || Boolean(previous.direction?.chain?.last_frame));
  });
  if (parallel && !openingClips) {
    const priority = (shot: Shot) => {
      if (requiresExtraction(shot)) return 0;
      const next = byIndex.get(shot.index + 1);
      return next?.state === "pending" && requiresExtraction(next) ? 1 : 2;
    };
    ready.sort((a,b) => priority(a) - priority(b) || a.index - b.index);
  }
  return ready.slice(0, Math.max(0, limit - active));
}
export function assemblies(seconds:number, chained=false):Assembly[] {
  return planCharacterFilm(seconds, chained).chapters.map(c=>({key:`chapter-${c.chapterIndex}`,indices:c.shots.map(s=>s.index),state:"pending"}));
}
export function orderedInputs(a:Assembly, saved:ReadonlyMap<number,string>) { return stitchInputs(a.indices,saved); }
export const SAMPLE_SCRIPT="A small habit can change your whole day. Daniel puts his phone aside and opens a notebook. Instead of trying to do everything, he writes down one useful task. He takes a breath, starts with the first step, and finishes it before reaching for his phone again. One clear choice creates momentum. Tomorrow, he can repeat the same simple routine and build on the progress he made today.";