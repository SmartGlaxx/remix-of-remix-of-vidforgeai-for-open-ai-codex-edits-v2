import type { MonetizationPlatform } from "../../../supabase/functions/_shared/monetizationPlatforms";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readFunctionError } from "@/lib/functionError";
import { candidateFromSpec, chooseHookStyle, planHooks, reviewAuthoredHook } from "../../../supabase/functions/_shared/hookPlanning";
import { authoredOpening, spokenOpening } from "../../../supabase/functions/_shared/productionHooks";
import type { HookPlan, HookProgress, HookStrategy } from "../../../supabase/functions/_shared/hookIntelligence";

export type ProductionHookDraft = {key?:string; plan?:HookPlan; progress?:HookProgress; reviewed?:string; unavailable?:boolean};

function checkCancelled(signal?:AbortSignal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException("The request was cancelled.","AbortError");
}

export function productionHookRequest(brief:string, format:string, seconds:number, signal?:AbortSignal, platform?: MonetizationPlatform) {
  return async (body:Record<string,unknown>) => {
    checkCancelled(signal);
    const {data,error} = await supabase.functions.invoke("generate-script",{
      body:{explainerBrief:brief.trim().slice(0,5000),format,seconds:Math.min(1800,Math.max(1,Math.round(seconds))),...(platform ? {monetizationPlatform: platform} : {}),...body},
      ...(signal ? {signal} : {}),
    });
    checkCancelled(signal);
    if (error) throw new Error(await readFunctionError(error));
    if (data?.error) throw new Error(data.error);
    return data;
  };
}

export async function assessProductionOpening(text:string, picture:string | undefined, current: HookPlan | undefined,
  request:ReturnType<typeof productionHookRequest>): Promise<HookPlan> {
  const authored = authoredOpening(text,picture);
  const selected = await reviewAuthoredHook(current ? {...candidateFromSpec(current.selected),
    openingNarration:authored.openingNarration,...(picture?.trim() ? {firstFrame:authored.firstFrame} : {})} : authored,
    request,text);
  return {...current,selected,candidates:current?.candidates ?? [selected]};
}

export function useProductionHooks({
  draft, save, brief, format, seconds, text, picture, replace, hasAssets, platform,
}:{
  draft?:ProductionHookDraft; save:(next:ProductionHookDraft)=>void; brief:string; format:string; seconds:number;
  text:string; picture?:string; replace:(plan:HookPlan, previous?:HookPlan)=>void; hasAssets?:boolean; platform?: MonetizationPlatform;
}) {
  const [busy,setBusy] = useState(false);
  const state = draft ?? {};
  const key = JSON.stringify([brief,format,seconds,...(platform ? [platform] : [])]);
  const fingerprint = JSON.stringify([spokenOpening(text),picture || ""]);
  const request = (signal?:AbortSignal)=>productionHookRequest(brief || text,format,seconds,signal,platform);
  async function prepare(signal?:AbortSignal, authored = false):Promise<HookPlan | undefined> {
    const current = state.plan;
    if (authored && current && (state.reviewed === fingerprint || (current.selected.openingNarration && spokenOpening(text) === current.selected.openingNarration && !current.selected.userAuthored && !picture))) return current;
    if (!authored && state.key === key && current) return current;
    let progress = state.key === key ? state.progress : undefined;
    try {
      if (authored) {
        const plan = await assessProductionOpening(text,picture,current,request(signal));
        save({key,plan,reviewed:fingerprint});
        return plan;
      }
      return await planHooks(request(signal),progress,async (next,plan)=>{
        progress = next;
        save({key,plan,progress:plan ? undefined : next});
      }, current ? [current.selected.strategy] : []);
    } catch (error) {
      checkCancelled(signal);
      save({key,progress,unavailable:true});
      return undefined;
    }
  }
  async function change(style:HookStrategy,rewrite = false) {
    setBusy(true);
    try {
      const earlier = !rewrite && state.plan?.candidates.find(candidate=>candidate.strategy===style);
      const selected = earlier ? {...earlier,strategySource:"user" as const} : await chooseHookStyle(style,request(),state.plan?.selected,rewrite);
      const plan = {selected,candidates:state.plan?.candidates ?? [selected],sceneNeedsRegeneration:hasAssets};
      replace(plan,state.plan);
      save({key,plan});
    } catch { toast.error("The selected hook could not be reviewed."); }
    finally { setBusy(false); }
  }
  async function review() {
    setBusy(true);
    try {
      const plan = await assessProductionOpening(text,picture,state.plan,request());
      save({key,plan,reviewed:fingerprint});
    } catch { toast.error("The opening could not be reviewed."); }
    finally { setBusy(false); }
  }
  const stale = Boolean(state.plan && (state.plan.selected.openingNarration !== spokenOpening(text) ||
    picture && picture !== state.plan.selected.firstFrame) && state.reviewed !== fingerprint);
  return {state,prepare,change,review,busy,stale,save,key};
}
