import type { RetentionPlan } from "./hookIntelligence.ts";
import { checkedScript } from "./spokenScript.ts";
import { assemblies, draftDirections } from "./filmWorkflow.ts";
import { automaticBudget } from "./automaticDirection.ts";
import { mixedBudget } from "./characterCreative.ts";
import { frameChainBudget } from "./characterFrameChain.ts";
import type { Film, Shot } from "./filmEngine.ts";

export function runtimeScriptUpdate(film: Film, shots: Shot[], written: {script:string;adjustedSeconds:number;retention?:RetentionPlan;chapterAnchors?:string[]}) {
  const script = checkedScript(written.script);
  const seconds = written.adjustedSeconds;
  if (script.length > 20000 || !Number.isInteger(seconds) || seconds < film.seconds || seconds > 1800)
    throw new Error("The writer returned an invalid runtime or oversized script.");
  const p = {...film.preparation!,...(written.retention ? {hook_retention:written.retention,hook_chapter_anchors:written.chapterAnchors} : {})};
  const values: Partial<Film> = {script,preparation:{...p,phase:"scene",task:null}};
  if (seconds === film.seconds) return {values};
  if (film.narration.length || shots.some(s => s.state !== "pending" || s.animation_id || s.video_path ||
      s.board_start_path || s.board_end_path || s.direction)) throw new Error("Started media cannot be resized.");
  const chained = !!p.schedule || !!p.camera_mode;
  const budget = p.style === "talking" ? {...p.budget} : p.style === "mixed" ? mixedBudget(seconds)
    : p.camera_mode ? frameChainBudget(seconds,!!p.parallel_shots) : automaticBudget(seconds,p.image_policy);
  if (p.style !== "talking" && p.image_policy !== "independent") {
    budget.max_image_calls += Number(!!p.auto_reference || !!p.camera_mode);
  }
  budget.image_calls = p.budget.image_calls;
  budget.check_calls = p.budget.check_calls;
  values.seconds = seconds;
  values.chapters = assemblies(seconds,chained);
  values.estimated_usd = budget.max_video_clips * .08;
  values.preparation = {...p,phase:"scene",chapter:0,task:null,budget,
    requested_seconds:p.requested_seconds ?? film.seconds,auto_adjusted_seconds:seconds};
  return {values,directions:draftDirections(script,seconds,film.image_path,chained)};
}
