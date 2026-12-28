import { expect,it,vi } from "vitest";
import { classicHookRow,queueClassicHook } from "../../supabase/functions/_shared/classicHookCheck";
import type { Film, Shot } from "../../supabase/functions/_shared/filmEngine";
import { authoredOpening,lockOpening,plannedOpening,productionChapterAnchors } from "../../supabase/functions/_shared/productionHooks";
import { gateHook } from "../../supabase/functions/_shared/hookIntelligence";
import { hookCandidates,hookRatings } from "./hookFixtures";
import { candidateSchema } from "../../supabase/functions/_shared/hookWriter";

it("locks only the opening sentence and preserves the rest of a multi-section draft verbatim",()=>{
  const draft = [{section:"Start",text:"Old opener. Keep this fact."},{section:"Next",text:"The train slows."}];
  expect(lockOpening(draft,"Look at the signal.")).toEqual([
    {section:"Start",text:"Look at the signal. Keep this fact."},draft[1],
  ]);
  expect(productionChapterAnchors(draft)).toEqual(["the train slows"]);
  expect(authoredOpening(draft[0].text,"A real reference.").openingNarration).toBe("Old opener.");
  expect(plannedOpening(hookCandidates[0],"director")).toContain("Frame one: A red signal");
});

it("queues a new Classic film from its owner-scoped saved media, using measured cut timing and chapter order",async()=>{
  const selected = gateHook(hookCandidates[0],hookRatings(),1);
  const film:Film = {id:"film",owner_id:"owner",state:"ready",seconds:30,audio_mode:"native",narration:[],chapters:[],hook_plan:{selected,candidates:[selected]}};
  const shots = [
    {index:1,chapter:1,duration:10,direction:{narration_frames:96}},
    {index:0,chapter:0,duration:10,direction:{narration_frames:48}},
  ] as Shot[];
  const path = "owner/film-film-final.mp4";
  expect(classicHookRow(film,"other/film-film-final.mp4",shots)).toBeUndefined();
  expect(classicHookRow({...film,hook_plan:undefined},path,shots)).toBeUndefined();
  const upsert = vi.fn(async()=>({error:null}));
  await queueClassicHook({from:()=>({upsert})},film,path,shots);
  expect(upsert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    owner_id:"owner",stitch_id:`character:${path}`,media_path:path,clip_chapters:[0,1],clip_seconds:[2,4],
  }),{onConflict:"stitch_id",ignoreDuplicates:true});
});

it("gives a user-written opening a payoff anchor the hook critic accepts, with or without a picture",()=>{
  const authored = authoredOpening("Old opener. Keep this fact. The train finally slows down at the red signal tonight.");
  expect(authored.payoffAnchor).toBe("the train finally slows down at the");
  expect(candidateSchema.safeParse(authored).success).toBe(true);
  expect(candidateSchema.safeParse(authoredOpening("","A real reference.")).success).toBe(true);
});
