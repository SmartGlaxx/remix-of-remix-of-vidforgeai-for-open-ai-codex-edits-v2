import type { Film, Shot } from "./filmEngine.ts";
import { NARRATION_FPS } from "./narratedCuts.ts";

export const classicHookKey = (path:string) => `character:${path}`;

export function classicHookRow(film:Film, path:string, shots:Shot[]) {
  if (!film.hook_plan || !path.startsWith(`${film.owner_id}/film-${film.id}-`)) return;
  const ordered = [...shots].sort((a,b)=>a.index-b.index);
  const hasSinglePresenter = film.preparation?.style === "talking";
  const timeline = hasSinglePresenter
    ? [...film.narration].sort((a,b)=>a.chapter-b.chapter).map(track=>({chapter:track.chapter,seconds:track.seconds}))
    : ordered.map(shot=>({chapter:shot.chapter,seconds:shot.direction?.narration_frames ? shot.direction.narration_frames / NARRATION_FPS : shot.duration}));
  return {
    owner_id:film.owner_id,stitch_id:classicHookKey(path),media_path:path,
    hook:{selected:film.hook_plan.selected,retention:film.preparation?.hook_retention ?? film.hook_plan.retention,
      chapterAnchors:film.preparation?.hook_chapter_anchors ?? film.hook_plan.chapterAnchors},words:[],clip_words:[],
    clip_seconds:timeline.map(item=>item.seconds),clip_chapters:timeline.map(item=>item.chapter),
  };
}

type HookQueue = {from(table:"joined_film_hook_checks"): {
  upsert(row:NonNullable<ReturnType<typeof classicHookRow>>, options:{onConflict:string;ignoreDuplicates:boolean}):
    PromiseLike<{error:{code?:string}|null}>;
}};
export async function queueClassicHook(db:HookQueue,film:Film,path:string,shots:Shot[]) {
  const row = classicHookRow(film,path,shots);
  if (!row) return;
  const {error} = await db.from("joined_film_hook_checks").upsert(row,{onConflict:"stitch_id",ignoreDuplicates:true});
  if (error) console.warn("Could not queue Classic Character hook check",error.code);
}
