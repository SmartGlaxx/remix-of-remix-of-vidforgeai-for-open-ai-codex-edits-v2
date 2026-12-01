import { dataStructure, finishDataScenes } from "../_shared/dataStructure.ts";
import { z } from "npm:zod@3.25.76";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { directedChapterSchema, sceneSchema } from "../_shared/automaticDirectionSchema.ts";

const SYSTEM = `You are an elite YouTube long-form scriptwriter. Given a title, tone, duration, hook style, and language, write a high-retention script structured into clearly timed sections.
Return STRICT JSON only.`;

const directionPlan=z.object({shots:z.array(z.object({
  purpose:z.string().min(1).max(300), visual:z.string().min(1).max(1200),
  action:z.string().min(1).max(600), transition:z.enum(["cut","continue"])
})).min(1).max(12)});
const datum = z.object({ label: z.string().min(1), value: z.number().finite() });
const block = datum.extend({ id: z.string().min(1) });
const operation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("comparison"), left: datum, right: datum, delta_highlight: z.string().optional() }),
  block.extend({ kind: z.literal("anchor_block"), color: z.string().optional() }),
  block.extend({ kind: z.literal("attach_block"), to_id: z.string(), total_label: z.string() }),
  z.object({ kind: z.literal("split_growth"), parent_id: z.string(), primary_growth: datum, secondary_growth: datum.extend({ spotlight: z.boolean() }) }),
  z.object({ kind: z.literal("resolution"), total: z.number().finite(), highlighted_callout: z.string() }),
]);

const explainerPlan = (count: number) => z.object({
  scenes: z.array(z.object({
    line: z.string().trim().min(1).max(600),
    prompt: z.string().trim().min(1).max(2200),
    endPrompt:z.string().trim().min(1).max(1100), transitionText:z.string().trim().min(1).max(500),
    label: z.string().trim().min(1).max(100),
    visual_mode:z.enum(["illustration","chart"]).optional(),
    reprise_reason:z.string().max(200).optional(),
    dataBeat: z.object({
      purpose: z.string().min(1),
      before: z.string(), during: z.string(), after: z.string(),
      carry_forward: z.boolean(), cue_phrase: z.string().min(1),
      pause_seconds: z.number().nonnegative(),
      operations: z.array(operation).min(1),
    }).optional(),
    chart: z.object({
      type: z.enum(["bar","line","metric_counter","comparison"]),
      title: z.string().min(1).max(80), unit: z.string().max(16).optional(),
      highlight_metric: z.string().max(40).optional(), cue_phrase: z.string().min(1).max(300),
      series: z.array(z.object({label:z.string().min(1).max(24), value:z.number().finite()})).min(1).max(8),
    }).optional(),
    diagram: z.object({
      kind: z.enum(["flow", "comparison", "sequence"]),
      labels: z.array(z.string().trim().min(1).max(32)).length(3),
    }).optional().catch(undefined),
  })).length(count),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const LOVABLE_API_KEY = Deno.env.get("TOGETHER_API_KEY");
    if (!LOVABLE_API_KEY) return json({ error: "AI not configured" }, 500);

    const { title, tone, duration, hook, language, explainerBrief, sceneCount, format, shotLines, previousBeat, automatic, sceneRecords, chapterSeconds, maxShots } = await req.json().catch(() => ({}));
    const directing=Array.isArray(shotLines);
    if(directing && !z.array(z.string().max(600)).min(1).max(12).safeParse(shotLines).success)return json({error:"Invalid chapter"},400);
    if(automatic && (!directing || !z.number().int().min(2).max(120).safeParse(chapterSeconds).success || !z.array(sceneSchema.passthrough()).max(360).safeParse(sceneRecords).success))return json({error:"Invalid automatic direction request"},400);
    if (automatic && maxShots !== undefined && (!z.number().int().min(1).max(24).safeParse(maxShots).success || maxShots < Math.ceil(chapterSeconds / 10) || maxShots > Math.ceil(chapterSeconds / 5))) return json({ error: "Invalid shot allowance" }, 400);
    const shotAllowance = maxShots ?? Math.ceil(chapterSeconds / 5);
    const count = format === "data" && Number.isInteger(sceneCount) && sceneCount >= 1 && sceneCount <= 6 ? sceneCount : 6;
    const shortFilm = explainerBrief !== undefined;
    if (shortFilm && (typeof explainerBrief !== "string" || !explainerBrief.trim())) {
      return json({ error: "Enter a video brief and retry." }, 400);
    }
    if (!directing && !shortFilm && (typeof title !== "string" || !title.trim())) return json({ error: "Enter a title or topic and retry." }, 400);
    const userPrompt = automatic ? `Direct this chapter as discrete, achievable physical events. Return strict JSON {scenes:[{id,layout,materials,lighting,cast:[{id,appearance,position,facing}],props:[{id,position,owner,hand}],landmarks:[{id,position}]}],shots:[{line,purpose,visual,action,transition,duration,direction:{scene_id,camera,start_pose,end_pose,movements:[string],motion_prompt,start_state,end_state,continuity}}]}. All fields required. Reuse existing scene IDs/layout/landmarks/cast; only add new scenes when needed. Use world-space locations and stable IDs for every important character/prop (who holds it, in which hand). Establish a location once; props/poses change only through actions. Each shot has ONE event, with 1–5 chronologically ordered physical movements and its own motion_prompt. Durations are whole seconds from 2 to 10 and must sum EXACTLY to ${chapterSeconds}; at most ${shotAllowance} shots. ${maxShots !== undefined ? "Use only existing scene records; do not create separate reference images. This is a low-cost single-opening storyboard. " : ""} Prefer fewer shots when the action fits; holds can fill a short action's remaining time. Preserve the narration EXACTLY, split across shot lines in order with no rewriting. No image words/letters, panels or duplicated characters. One continuous camera per clip; change angles BETWEEN clips using a cut and the scene's world-space layout. For explainer shots use transition:"cut" and continuity:"independent" EVERY time. Each shot animates from ONE opening image with a simple gesture or small movement, not a pixel-matched ending image. Use deliberate scene cuts, close-ups and explanatory compositions between clips. Do not require the previous ending pose as the next opening. end_pose/end_state describe intended motion only; never demand a generated ending keyframe. The first opening must match the observed uploaded image. Never interpolate camera moves inside a clip. Existing scenes: ${JSON.stringify(sceneRecords)}. Previous event: ${JSON.stringify(previousBeat)}. Narration: ${JSON.stringify(shotLines)}` : directing ? `Direct these voiced storyboard beats as one coherent YouTube explainer chapter. Keep narration unchanged. Give each line its own specific opening composition (visual), editorial purpose and physical action including the transition and exact ending pose. Preserve cast, props and locations; use meaningful close-ups and intentional cuts. Use deliberate cuts between every explainer shot, including chapter boundaries; each clip animates one opening image. Return JSON {shots:[{visual,purpose,action,transition:"cut" or "continue"}]} with exactly one entry per line, in order. Previous chapter ending: ${String(previousBeat??"Opening").slice(0,650)}. Lines: ${JSON.stringify(shotLines)}` : shortFilm ? `Write a ${count===4 && format==="data"?"30-second":"short"} explainer based on this creative brief:
${explainerBrief.slice(0, 5000)}
${format === "data" ? `For each independent data beat, direct a unique concrete visual: an object demonstration, real setting, process cutaway or visual metaphor that explains this specific line. Describe its subject, viewpoint, scale, and palette in prompt. Prefer visual_mode illustration for causes and consequences; use chart for numerical evidence. Supply reprise_reason only when returning to the same chart serves a specific comparison. Honor the requested visual style. For data calculations, explain where each change comes from in one evolving composition. Alongside chart, emit dataBeat with purpose, before, during, after, carry_forward, cue_phrase copied from line, pause_seconds, and operations. Start with comparison(left,right,delta_highlight), establish anchor_block(id,label,value), attach_block(to_id,id,label,value,total_label), split_growth(parent_id,primary_growth,secondary_growth with spotlight), then resolution(total,highlighted_callout). Each comparison side and growth has label and numeric value. Keep existing block IDs across beats. For category comparisons such as renting versus buying, choose paired category values and expense deltas instead. For a four-scene calculation use comparison, anchor and attachment together, split, then resolution. Ground values in supplied figures or explicitly identified assumptions. ${dataStructure(explainerBrief)}` : ""}
Output JSON with a title and exactly ${count} scenes. EACH of the requested scene objects MUST contain all these fields: line (16–21 spoken words), prompt (one concrete opening illustration; repeat exact identity, outfit, scene and palette for recurring characters), label (a short takeaway, four words maximum), endPrompt (a string describing THAT scene's final pose/composition), transitionText (a string describing exactly what changes WITHIN THAT scene), and diagram {kind: "flow" | "comparison" | "sequence", labels: [three short labels, up to 14 characters each]}. Do not place endPrompt or transitionText at the root: they belong INSIDE EVERY scene. Required shape: {"title":"...","scenes":[{"line":"...","prompt":"...","label":"...","endPrompt":"...","transitionText":"...","diagram":{"kind":"flow","labels":["...","...","..."]}}]} with exactly ${count} complete entries. Make each scene advance the explanation. Use examples from the brief accurately. No words or letters in image prompts; labels are separate overlays. Start with a hook and close with a useful payoff. Style: ${format==="data"?"Build each scene around one comparison, trend or worked example. Use only figures supplied by the brief or explicitly identify a hypothetical worked example in the narration. Include chart {type: bar|line|metric_counter|comparison, title, unit, cue_phrase: exact phrase in line, series:[{label,value:number}], highlight_metric?:string}. Convert spoken numbers to numeric values: one hundred and ten dollars becomes value 110 with unit $. Use one unit per chart.":format==="motiongraphics"?"Geometric icons and process diagrams":format==="papercut"?"Layered paper collage":format==="silhouette"?"Black silhouette storytelling":format==="comic"?"graphic novel panels with dialogue":format==="whiteboard"?"crisp vector-style artwork, flat solid colors, clear outlines, white background, one readable idea per scene":"illustrated narrative"}.` : `Title: """${String(title).slice(0, 300)}"""
Tone: ${tone || "Engaging & Dramatic"}
Duration: ${duration || "8-10 min"}
Hook style: ${hook || "Shocking Fact"}
Language: ${language || "English"}

Write a full script. Reply with ONLY this JSON:
{
  "sections": [
    { "section": "HOOK (0:00 - 0:30)", "text": "..." },
    { "section": "CONTEXT (0:30 - 2:00)", "text": "..." },
    { "section": "RISING ACTION (2:00 - 5:00)", "text": "..." },
    { "section": "CLIMAX (5:00 - 8:00)", "text": "..." },
    { "section": "RESOLUTION (8:00 - 10:00)", "text": "..." }
  ],
  "meta": { "words": number, "minutes": number, "retention": number }
}
Each section text should be a punchy paragraph. Respect the requested total spoken word count and duration, even for a 30-second script. Adjust section timestamps to match the requested duration.`;

    const r = await fetch("https://api.together.xyz/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${LOVABLE_API_KEY}` },
      body: JSON.stringify({
        model: "deepseek-ai/DeepSeek-V4.1-Flash",
        messages: [{ role: "system", content: automatic ? "Direct a physically coherent animated scene using the provided observed reference. Return strictly typed JSON. All fields named in the user schema are required INSIDE each object. Every field is a string except scenes/shots/cast/props/landmarks/movements arrays and integer duration. start_pose and end_pose describe the CHARACTER'S BODY, HANDS, SEATING AND PROPS, never camera coordinates; camera is a separate string. For the first shot, start_pose and start_state must match the observed opening image exactly. Keep existing cast appearance and room facts unchanged. Use independent explainer shots with deliberate cuts, one opening image and a simple achievable motion per clip. Do not require matched ending frames or shared boundaries." : shortFilm ? `Direct a clear illustrated short film. Return strict JSON with title and exactly ${count} scenes. Every scene must contain line, prompt, label, endPrompt, transitionText and diagram. endPrompt and transitionText must be inside each scene, never at the root.` : SYSTEM }, { role: "user", content: userPrompt }],
        response_format: { type: "json_object" },
      }),
    });
    if (r.status === 429) return json({ error: "Rate limit exceeded." }, 429);
    if (r.status === 402) return json({ error: "AI credits exhausted." }, 402);
    if (!r.ok) { console.error(await r.text()); return json({ error: "AI request failed" }, 502); }
    const data = await r.json();
    const content: string = data?.choices?.[0]?.message?.content ?? "{}";
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      try {
        parsed = extractJson(content);
      } catch (e) {
        console.error("Invalid JSON from AI:", content);
        return json({ error: "AI returned invalid JSON" }, 502);
      }
    }
    if(automatic){const plan=directedChapterSchema.safeParse(parsed);if(!plan.success){console.error("Automatic direction validation",JSON.stringify(plan.error.issues));return json({error:"Director returned an incomplete event or scene record: "+plan.error.issues.slice(0,3).map(issue=>issue.path.join(".")+" "+issue.message).join("; ")},502);}if(plan.data.shots.length > shotAllowance)return json({error:"Director exceeded the shot allowance; no images generated."},502);return json(plan.data);}
    if(directing){const plan=directionPlan.safeParse(parsed);if(!plan.success||plan.data.shots.length!==shotLines.length)return json({error:"Director returned an incomplete chapter"},502);return json(plan.data);}
    if (shortFilm) {
      const result = explainerPlan(count).safeParse(parsed);
      if (!result.success) {
        console.error("Explainer plan validation", JSON.stringify(result.error.issues.map(issue=>({path:issue.path,code:issue.code,message:issue.message}))));
        return json({ error: "The planner returned an incomplete scene list. Click Generate film to try again." }, 502);
      }
      if (format === "data" && result.data.scenes.some(scene => !scene.chart || !scene.line.includes(scene.chart.cue_phrase))) return json({error:"Planner returned an incomplete chart or cue."},502);
      if(format==="data" && !finishDataScenes(explainerBrief,result.data.scenes))return json({error:"Data plan contains an incomplete comparison or a missing spoken cue."},502);
      return json(result.data);
    }
    return json(parsed);
  } catch (e) {
    return json({ error: String((e as Error).message) }, 500);
  }
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function extractJson(raw: string): unknown {
  let s = raw.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const start = s.search(/[\{\[]/);
  const open = s[start];
  const close = open === "[" ? "]" : "}";
  const end = s.lastIndexOf(close);
  if (start === -1 || end === -1) throw new Error("No JSON found");
  s = s.substring(start, end + 1);
  try { return JSON.parse(s); } catch {
    s = s.replace(/,\s*}/g, "}").replace(/,\s*]/g, "]").replace(/[\x00-\x1F\x7F]/g, " ");
    return JSON.parse(s);
  }
}