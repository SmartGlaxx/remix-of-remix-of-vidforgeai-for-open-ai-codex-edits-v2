import { readFileSync } from "node:fs";
import { expect,it,vi } from "vitest";
import { firstBeatRules, gateHook, hookBand, hookStrategies, hookWeights, reviewHookPoint, type HookPlan, type HookPoint } from "../../supabase/functions/_shared/hookIntelligence";
import { chooseHookStyle, planHooks, reviewAuthoredHook } from "../../supabase/functions/_shared/hookPlanning";
import { draftExplainer } from "../../supabase/functions/_shared/explainerDraft";
import { finishHookCheck, hookStillTimes, hookWindows } from "../../explainer-worker/hookCheck.mjs";
import { formats } from "../components/explainer/explainerTypes";
import { hookCandidates, hookRatings, mockHookReply } from "./hookFixtures";
import { hookReview } from "../../supabase/functions/_shared/hookWriter";

it("keeps the worker mirror exact, all 27 strategies, and a first beat for all Explainer formats and Director",()=>{
  expect(readFileSync("explainer-worker/hookIntelligence.ts","utf8").split('from "../supabase/functions/_shared/').join('from "./')).toBe(readFileSync("supabase/functions/_shared/hookIntelligence.ts","utf8"));
  expect(hookStrategies).toHaveLength(27);
  expect(Object.keys(firstBeatRules).sort()).toEqual([...Object.keys(formats),"director"].sort());
  expect(Object.values(hookWeights).reduce((a,b)=>a+b,0)).toBe(100);
  expect([74.9,75,85,90,95].map(hookBand)).toEqual(["Rejected","Needs revision","Approved","Excellent","Exceptional"]);
});

it.each(["Welcome back.","In this video we talk about trains.","Today we study trains.","Have you ever wondered?","Like and subscribe.","This opener has far too many words for five seconds of natural clear narration."])("flags inadmissible opening %s", openingNarration=>{
  expect(gateHook({...hookCandidates[0],openingNarration}, hookRatings(99),1).status).toBe("weak");
});

it("rejects delayed visuals, unsupported payoff and mismatch even with a high total",()=>{
  const ratings=hookRatings(100);
  ratings.truthfulness={score:69,reason:"Unsupported payoff."};
  ratings.synergy={score:15,reason:"The first picture contradicts the words."};
  const result = gateHook({...hookCandidates[0],firstFrame:"A title card",payoffLocation:""},ratings,1);
  expect(result.score).toBeGreaterThan(85);
  expect(result.status).toBe("weak");
  expect(result.failedChecks).toHaveLength(4);
});

it("caps automatic scoring at twelve requests and preserves the best weak hook",async()=>{
  let calls=0;
  const request=vi.fn(async body=>{
    calls++;
    if(body.action==="story_hooks") return {candidates:body.revise ? [body.revise] : hookCandidates};
    return {reviews:body.candidates.map(()=>hookRatings(calls===2?82:75))};
  });
  const save=vi.fn(async (_progress:import("../../supabase/functions/_shared/hookIntelligence").HookProgress)=>{});
  const result=await planHooks(request,undefined,save);
  expect(request).toHaveBeenCalledTimes(12);
  expect(result.selected).toMatchObject({status:"weak",score:82,attempts:6});
  expect(result.candidates).toHaveLength(5);
});

it("resumes at the critic after a candidate set is saved and never retries an uncertain request automatically",async()=>{
  const save=vi.fn(async (_progress:import("../../supabase/functions/_shared/hookIntelligence").HookProgress)=>{});
  const dropped=vi.fn(async body=>{
    if(body.action==="story_hooks") return {candidates:hookCandidates};
    throw new Error("Connection lost");
  });
  await expect(planHooks(dropped,undefined,save)).rejects.toThrow("Connection lost");
  expect(dropped).toHaveBeenCalledTimes(2);
  const resumed=vi.fn(async body=>mockHookReply(body)!);
  await planHooks(resumed,save.mock.calls[0][0],save);
  expect(resumed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({action:"story_hook_review"}),expect.any(String));
});

it("uses exactly two requests for a weak menu choice and leaves a user-authored opening intact",async()=>{
  const request=vi.fn(async body=>body.action==="story_hooks" ? mockHookReply(body)! : {reviews:[hookRatings(70)]});
  const selected=await chooseHookStyle("Prediction",request);
  expect(selected).toMatchObject({status:"weak",strategy:"Prediction",strategySource:"user"});
  expect(request).toHaveBeenCalledTimes(2);
  const written={...hookCandidates[0],openingNarration:"Welcome to the channel."};
  const checked=await reviewAuthoredHook(written,request,"Welcome to the channel. Trains respond to signals.");
  expect(checked).toMatchObject({openingNarration:written.openingNarration,userAuthored:true,status:"weak"});
  expect(request).toHaveBeenCalledTimes(3);
});

it.each([0, 47, 7999, 8000, 11999, 12000, 12001, 1000000])("reviews a %i-character authored script within the critic schema", async length=>{
  const manuscript = length >= 20
    ? "Opening. " + "x".repeat(length - 18) + " Payoff. "
    : "x".repeat(length);
  const candidate = hookCandidates[0];
  const request = vi.fn(async body=>{
    const parsed = hookReview.safeParse({...body, explainerBrief:"Train signals", format:"whiteboard", seconds:600});
    expect(parsed.success).toBe(true);
    const context = body.manuscript as string | undefined;
    if (length <= 12000) expect(context ?? "").toBe(manuscript);
    else {
      expect(context).toHaveLength(12000);
      expect(context).toBe(manuscript.slice(0,4000) + "\n" + manuscript.slice(-7999));
    }
    return {reviews:[hookRatings()]};
  });
  const result = await reviewAuthoredHook(candidate, request, manuscript);
  expect(request).toHaveBeenCalledTimes(1);
  expect(result).toMatchObject({openingNarration:candidate.openingNarration, userAuthored:true, status:"passed"});
});

it("prepares hooks before prose and sends its visual directions only to the first batch", async()=>{
  const narration = Array.from({length:14},(_,i)=>`The train reaches station ${i+1} and a signal at the crossing confirms that the track ahead is clear before it can move onward again and reach the next platform safely.`).join(" ");
  const request=vi.fn(async body=>mockHookReply(body) ?? (body.action==="story_narration"
    ? {narration} : body.action==="story_concepts" ? {conceptEnds:[2,4,6,8,10,12,14]}
      : {scenes:body.visualLines.map((line:string)=>({line,prompt:"A train",label:"Train"}))}));
  const result=await draftExplainer({current:{scenes:[]},seconds:160,count:7,brief:{format:"whiteboard"},enableHooks:true,
    checkpoint:vi.fn(),progress:vi.fn(),request,context:()=>({}),isScene:()=>true});
  expect(request.mock.calls.map(([body])=>body.action)).toEqual(["story_hooks","story_hook_review","story_narration","story_concepts",undefined,undefined]);
  expect(request.mock.calls[4][0].openingHook).toEqual(hookCandidates[0]);
  expect(request.mock.calls[5][0].openingHook).toBeUndefined();
  expect(result.story?.hookPlan?.selected.status).toBe("weak");
  expect(result.scenes).toHaveLength(7);
});

it("grades each timed point by its role and checks three points for unchaptered exports",()=>{
  const opening = gateHook({...hookCandidates[0],openingNarration:"The signal turned red."},hookRatings(),1);
  const plan:HookPlan={selected:opening,candidates:[opening]};
  const scenes=[{wordTimings:[{word:"The signal turned red.",start:0,end:4},{word:"The brakes respond to the signal.",start:16,end:17}]}];
  const points=hookWindows(plan,scenes,[20],20) as HookPoint[];
  expect(points.map(p=>p.role)).toEqual(["opening","bridge","payoff"]);
  expect(hookStillTimes(points[0])).toHaveLength(6);
  expect(hookStillTimes(points[0])[0]).toBe(0);
  expect(points[0].timingIssue).toBeUndefined();
  const ratings=hookRatings();
  ratings.attention={score:22,reason:"Quiet bridge."};
  expect(reviewHookPoint(points[0],ratings,[]).status).toBe("weak");
  expect(reviewHookPoint(points[1],ratings,[]).status).toBe("passed");
  expect(reviewHookPoint(points[2],ratings,["The promise was not answered."]).status).toBe("weak");
});

it("checks a chapter handoff and a loop at their actual positions",()=>{
  const selected=gateHook({...hookCandidates[0],openingNarration:"A signal stops the train."},hookRatings(),1);
  const plan:HookPlan={selected,candidates:[selected],retention:{bridge:"Show the signal.",chapterHooks:["Show how the brake responds."],
    openLoops:[{setup:"Which brake?",resolution:"The rear brake activates.",chapterIndex:1,spokenAnchor:"The rear brake activates."}]}};
  const points=hookWindows(plan,[
    {chapterIndex:0,wordTimings:[{word:"A signal stops the train.",start:0,end:3}]},
    {chapterIndex:1,wordTimings:[{word:"The rear brake activates.",start:2,end:4}]},
  ],[15,15],30) as HookPoint[];
  expect(points.find(point=>point.role==="handoff")).toMatchObject({start:13,end:17});
  expect(points.find(point=>point.role==="loop")).toMatchObject({start:15,end:21,spoken:"The rear brake activates."});
  const missing=hookWindows(plan,[{chapterIndex:0},{chapterIndex:1}],[15,15],30) as HookPoint[];
  const loop=missing.find(point=>point.role==="loop")!;
  expect(reviewHookPoint(loop,hookRatings(99),[]).status).toBe("weak");
});

it("contains an unavailable visual critic and a failed report write",async()=>{
  const selected = gateHook(hookCandidates[0],hookRatings(),1);
  const record=vi.fn().mockRejectedValue(new Error("Lost report connection"));
  await expect(finishHookCheck({plan:{selected,candidates:[selected]},record,
    run:vi.fn().mockRejectedValue(new Error("Vision timeout"))})).resolves.toBeUndefined();
  expect(record).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({status:"unavailable",openingScore:92}));
});
