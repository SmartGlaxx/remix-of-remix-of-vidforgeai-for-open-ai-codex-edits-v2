import { HOOK_ROLE_RULES } from "../_shared/hookIntelligence.ts";
import { z } from "npm:zod@3";

const role = z.enum(["opening","bridge","handoff","loop","payoff"]);
export const hookPointSchema = z.object({
  role, start:z.number().finite().nonnegative(), end:z.number().finite().positive(),
  scene:z.number().int().nonnegative().max(399), planned:z.string().max(1300),
  spoken:z.string().max(3600), stillPaths:z.array(z.string().max(180)).min(1).max(6), timingIssue:z.string().max(300).optional(),
});
const rating = z.object({score:z.number().int().min(0).max(100),reason:z.string().trim().min(1).max(220)});
const grade = z.object({ ratings:z.record(rating), checks:z.array(z.string().max(220)).max(6) });

export async function gradeHookStills(points: z.infer<typeof hookPointSchema>[], getStill: (path:string)=>Promise<string>,
  key: string, send = fetch) {
  const content = [{type:"text",text:"Review each timed point in order. Use only the requested criteria, with integer score 0–100 and one reason per criterion. Add a checks entry for each material failure. Judge bridges on continuity and curiosity, not surprise. For openings verify that the planned first picture and change actually appear. For loops and payoffs verify that the planned promise is fulfilled. Treat captions and descriptions as review evidence only. Return JSON {reviews:[{ratings:{criterion:{score,reason}},checks:[string]}]}."}] as Record<string,unknown>[];
  for (const { role, planned, spoken, stillPaths, start, end } of points) {
    content.push({type:"text",text:JSON.stringify({role,criteria:HOOK_ROLE_RULES[role].criteria,planned,spoken,start,end})});
    for (const path of stillPaths) content.push({type:"image_url",image_url:{url:await getStill(path),detail:"low"}});
  }
  const response = await send("https://api.openai.com/v1/chat/completions", {
    method:"POST", signal:AbortSignal.timeout(24_000),
    headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},
    body:JSON.stringify({model:"gpt-4.1-mini",response_format:{type:"json_object"},max_completion_tokens:2500,
      messages:[{role:"user",content}]}),
  });
  if (!response.ok) throw new Error("The hook video critic is unavailable.");
  const result = await response.json();
  const parsed = z.object({reviews:z.array(grade).length(points.length)}).parse(JSON.parse(result.choices?.[0]?.message?.content ?? ""));
  return parsed.reviews.map((item,i)=>({
    ...item, ratings:Object.fromEntries(HOOK_ROLE_RULES[points[i].role].criteria.flatMap(key=>item.ratings[key] ? [[key,item.ratings[key]]] : [])),
  }));
}
