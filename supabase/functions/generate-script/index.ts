import { groundedResearch } from "../_shared/briefResearch.ts";
import { EXPLAINER_WRITING_STYLE_V1_PROVISIONAL, isConceptExplainer } from "../_shared/explainerWritingStyle.ts";
import { explainerWritingChecks, reviseExplainerWriting } from "../_shared/explainerWritingChecks.ts";
import { monetizationPrompt } from "../_shared/monetizationPlatforms.ts";
import { lockOpening, plannedOpening } from "../_shared/productionHooks.ts";
import { candidateSchema, retentionSchema } from "../_shared/hookWriter.ts";
import { openingDirection } from "../_shared/hookIntelligence.ts";
import { maxChapterCharacters } from "../_shared/explainerPlan.ts";
import { whiteboardTransitionModes } from "../_shared/whiteboardTransitions.mjs";
import { writeExplainer } from "./explainerWriter.ts";
import { compileSpatial, spatialContextSchema, spatialMessages, spatialSlots, spatialWire, prepareSpatialRoster, spatialRosterMessages, spatialRosterWire, spatialRepairWire, applySpatialRepair } from "../_shared/spatialChaining.ts";
import { countSpokenWords, narrationTokens, performanceTagBrief } from "../_shared/narrationPerformance.ts";
import { defaultDeliveryBrief, emotionDirection, narrationEmotions, normalizeNarrationEmotion } from "../_shared/narrationEmotion.ts";
import { frameChainChapter, type CameraMode } from "../_shared/characterFrameChain.ts";
import type { EventDirection } from "../_shared/automaticDirection.ts";
import { pacingBrief } from "../_shared/explainerPacing.ts";
import { directingBrief, performanceBrief, paceBeats, treatments, resolveTreatment, reconcileSceneDirection, type WorkerFormat } from "../_shared/explainerDirection.ts";
import { dataStructure, finishDataScenes } from "../_shared/dataStructure.ts";
import { dataLookBrief, dataLookId, dataLooks, fitDataLook, legacyDataChartTypes } from "../_shared/dataLooks.ts";
import { findCue, reconcileBoardCues, spokenTokens } from "../_shared/whiteboardCues.ts";
import { z } from "npm:zod@3";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { directedChapterSchema, sceneSchema, spatialSceneSchema } from "../_shared/automaticDirectionSchema.ts";

const characterScriptFormat = "Return JSON {sections:[{section: string, text: string}]}. Each text must be a single plain-text string containing spoken narration or dialogue and any explicitly requested performance cues. Do not put arrays, objects, speaker tags or line records inside text.";
const SYSTEM = `You are an elite YouTube long-form scriptwriter. Given a title, tone, duration, hook style, and language, write a high-retention script structured into clearly timed sections.
Return STRICT JSON only.`;

function characterRuntimeSeconds(value: unknown) {
  if (typeof value !== "string") return undefined;
  const seconds = Number(value.match(/^\s*(\d+)\s*seconds?\b/i)?.[1]);
  return Number.isInteger(seconds) && seconds >= 20 && seconds <= 1800 ? seconds : undefined;
}
const characterScriptPlan = (maxWords: number) => z.object({
  sections: z.array(z.object({
    section: z.string().trim().min(1).max(120),
    text: z.string().trim().min(1).max(10000),
  })).min(1).max(12),
}).passthrough().superRefine((plan, ctx) => {
  const count = plan.sections.reduce((total, section) => total + countSpokenWords(section.text), 0);
  if (count > maxWords) ctx.addIssue({ code: "custom", path: ["sections"], message: `Use at most ${maxWords} spoken words for the requested runtime; received ${count}.` });
});
function chainedShotGoal(seconds: number, allowance: number) {
  const minimum = Math.max(2, Math.ceil(seconds / 5));
  return { minimum, target: Math.max(minimum, Math.min(allowance, Math.round(seconds / 4))) };
}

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

const shortText = z.string().trim().min(1).max(350);
const whiteboardActionLimit = 240;
const whiteboardActionMinimum = 8;
const whiteboardLead = z.object({
  name: z.string().trim().min(1).max(60),
  appearance: z.string().trim().min(15).max(300),
});
const bible = z.object({genre:shortText,audience:shortText,language:shortText,style:shortText,arc:z.string().min(1).max(1400),world:z.string().min(1).max(1800),
  whiteboardLead:whiteboardLead.optional()});
const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
const direction=z.object({purpose:shortText,subject:shortText,location:shortText,before:shortText,after:shortText,treatment:shortText,
  boundary:z.enum(["same_shot","camera_cut","new_scene","time_passage"]).optional(),focus:point,destination:point,seconds:z.number().min(1).max(60),sound:z.enum(["speech","silence"]),emotion:z.enum(narrationEmotions).optional(),speaker:shortText.optional(),voice:z.string().max(110).optional(),reprise:shortText.optional()});

const explainerPlan = (count: number, whiteboard = false) => z.object({
  music_brief:z.string().max(1200).optional(),
  production:bible.optional(),
  scenes: z.array(z.object({
    direction:direction.optional(),
    boardCues:z.array(z.object({phrase:z.string().trim().min(1).max(140),subject:shortText,focus:point})).max(5).optional(),
    boardTransition:z.enum(whiteboardTransitionModes).optional(),
    whiteboardAction:z.string().trim().min(whiteboardActionMinimum).max(whiteboardActionLimit).nullable().optional(),
    typography:z.object({text:z.string().trim().min(1).max(120)}).optional(),
    technical:z.object({title:z.string().trim().min(1).max(80),parts:z.array(z.object({id:z.string().min(1).max(40),label:z.string().min(1).max(48),x:z.number().min(0).max(1),y:z.number().min(0).max(1),shape:z.enum(["circle","box","blade","gear","pipe","vessel"])})).min(2).max(8),links:z.array(z.object({from:z.string(),to:z.string()})).max(12)}).optional(),
    depth:z.object({planes:z.tuple([z.object({kind:z.enum(["ridge","architecture","foliage"]),color:z.string().regex(/^#[0-9a-fA-F]{6}$/),height:z.number().min(0).max(1),offset:z.number().min(0).max(1)}),z.object({kind:z.enum(["ridge","architecture","foliage"]),color:z.string().regex(/^#[0-9a-fA-F]{6}$/),height:z.number().min(0).max(1),offset:z.number().min(0).max(1)})])}).optional(),
    map:z.object({kind:z.enum(["route","timeline"]),points:z.array(z.object({label:z.string().trim().min(1).max(48),x:z.number().min(0).max(1),y:z.number().min(0).max(1)})).min(2).max(8)}).optional(),
    line: z.string().trim().max(whiteboard ? 1000 : 600),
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
      type: z.enum(["bar","line","metric_counter","comparison","donut","network","flow","dots"]),
      title: z.string().min(1).max(80), unit: z.string().max(16).optional(),
      highlight_metric: z.string().max(40).optional(), focal_index:z.number().int().min(0).max(7).optional(), cue_phrase: z.string().min(1).max(300),
      series: z.array(z.object({label:z.string().min(1).max(24), value:z.number().finite()})).min(1).max(8),
    }).optional(),
    diagram: z.object({
      kind: z.enum(["flow", "comparison", "sequence"]),
      labels: z.array(z.string().trim().min(1).max(32)).length(3),
    }).optional().catch(undefined),
  })).length(count),
});

Deno.serve(async (req) => {
  const startTime = Date.now();
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const publishingGuidance = (body?.monetizationPlatform ? monetizationPrompt(body.monetizationPlatform) : "")
      + (body?.researchNotes && !body.visualLines ? groundedResearch(body.researchNotes) : "");
    if (body?.action === "story_full_scope" || body?.action === "story_excerpt" || body?.action === "story_narration" || body?.action === "story_outline" || body?.action === "story_chapter" || body?.action === "story_concepts" || body?.action === "story_hooks" || body?.action === "story_hook_review") {
      const result = await writeExplainer(body, name => Deno.env.get(name), publishingGuidance);
      return json(result.data, result.status);
    }
    const LOVABLE_API_KEY = Deno.env.get("OPENAI_API_KEY");
    if (!LOVABLE_API_KEY) return json({ error: "AI not configured" }, 500);

    const { spatialRosterOnly, spatialContext, title, tone, duration, hook, language, explainerBrief, sceneCount, format, shotLines, previousBeat, automatic, sceneRecords, chapterSeconds, maxShots, productionContext, characterScript, pacing, adaptiveAction, cameraMode, parallelShots, mixed, defaultEmotion, independentVisualBrief, clipSeconds, dataLook, visualLines, chapterContext } = body;
    const chainMode: CameraMode | undefined = cameraMode === "static" || cameraMode === "moving" || cameraMode === "automatic" ? cameraMode : undefined;
    const speedShots = automatic === true && parallelShots === true && mixed !== true && !chainMode;
    const freshSpeedArtwork = speedShots && typeof independentVisualBrief === "string";
    const independentMixed = automatic === true && mixed === true && !chainMode;
    const directing=Array.isArray(shotLines);
    // Only new Data Animation exports name a look; older ones keep their saved planning.
    const look = format === "data" ? dataLookId(dataLook) : undefined;
    // Paired category comparisons only suit looks that can draw two values side by side.
    const pairingBrief = !look || (dataLooks[look].types as readonly string[]).includes("comparison") ? String(explainerBrief ?? "") : "";
    if(directing && !z.array(z.string().max(600)).min(1).max(chainMode ? 48 : 12).safeParse(shotLines).success)return json({error:"Invalid chapter"},400);
    if(automatic && (!directing || !z.number().int().min(2).max(120).safeParse(chapterSeconds).success || !z.array((spatialContext ? spatialSceneSchema : sceneSchema).passthrough()).max(360).safeParse(sceneRecords).success))return json({error:"Invalid automatic direction request"},400);
    if (chainMode && (!automatic || sceneRecords.length !== 1)) return json({error:"Frame chaining needs one observed reference scene."},400);
    const spatial = spatialContext === undefined ? undefined : spatialContextSchema.safeParse(spatialContext);
    if (spatial && (!spatial.success || !chainMode || mixed || chapterSeconds > 30)) return json({ error: "Invalid spatial chapter context" }, 400);
    const stage = spatial?.success ? spatial.data : undefined;
    if (spatialRosterOnly && (!stage || stage.master_components)) return json({error:"Invalid roster-only request"},400);
    const slots = stage ? spatialSlots(shotLines.join(" "), chapterSeconds) : [];
    const referenceSceneId = chainMode ? sceneRecords[0].id : undefined;
    if (automatic && maxShots !== undefined && (!z.number().int().min(1).max(chainMode ? 48 : 24).safeParse(maxShots).success || maxShots < 1)) return json({ error: "Invalid shot allowance" }, 400);
    const shotAllowance = maxShots ?? Math.ceil(chapterSeconds / 5);
    const tenSecondClips = automatic === true && clipSeconds === 10 && !chainMode;
    const shotGoal = chainMode ? chainedShotGoal(chapterSeconds, shotAllowance) : undefined;
    if (shotGoal && shotGoal.minimum > shotAllowance) return json({ error: `This narration needs at least ${shotGoal.minimum} short shots, but the draft allows ${shotAllowance}. Shorten the script before planning again. No video was submitted.` }, 400);
    const characterSeconds = characterScript === true ? characterRuntimeSeconds(duration) : undefined;
    if (characterScript === true && characterSeconds === undefined) return json({ error: "Choose a Character Animation runtime from 20 to 1,800 whole seconds." }, 400);
    const characterWordLimit = characterSeconds ? Math.floor(characterSeconds * 2.2) : 0;
    const count = Number.isInteger(sceneCount) && sceneCount >= 1 && sceneCount <= 6 ? sceneCount : 6;
    const shortFilm = explainerBrief !== undefined;
    const regeneration = body.previousVisuals === undefined ? undefined :
      z.array(z.string().max(300)).length(count).safeParse(body.previousVisuals);
    if (regeneration && (!regeneration.success || !visualLines)) return json({error:"Invalid previous guides."},400);
    const fixed = visualLines === undefined ? undefined : z.array(z.string().trim().min(regeneration ? 0 : 1).max(format === "whiteboard" ? 1000 : 600)).length(count).safeParse(visualLines);
    if (fixed && (!shortFilm || !fixed.success || directing || automatic)) return json({ error: "The visual pass needs the exact saved narration lines." }, 400);
    const fixedLines = fixed?.success ? fixed.data : undefined;
    const visualContext = chapterContext === undefined ? undefined : z.object({
      title: z.string().max(100), beats: z.array(z.string().max(320)).max(9),
      transition: z.string().max(320), text: z.string().max(maxChapterCharacters),
    }).safeParse(chapterContext);
    if (visualContext && !visualContext.success) return json({ error: "Invalid visual chapter context." }, 400);
    if (shortFilm && (typeof explainerBrief !== "string" || !explainerBrief.trim())) {
      return json({ error: "Enter a video brief and retry." }, 400);
    }
    if (!directing && !shortFilm && (typeof title !== "string" || !title.trim())) return json({ error: "Enter a title or topic and retry." }, 400);
    const workerFormat:WorkerFormat = typeof format==="string" && Object.hasOwn(treatments,format) ? format as WorkerFormat : "illustrated";
    const conceptStyle = shortFilm && isConceptExplainer(workerFormat) ? EXPLAINER_WRITING_STYLE_V1_PROVISIONAL : undefined;
    const contextSchema=z.object({production:bible.optional(), recent:z.array(direction.extend({seconds:z.number().positive()})).max(60), voices:z.record(z.string().max(110)).optional(),states:z.record(z.string().max(350)), start:z.number().int().nonnegative(), total:z.number().int().positive(), seconds:z.number().positive()});
    const validated=contextSchema.safeParse(productionContext);
    if(productionContext !== undefined && !validated.success)return json({error:"Invalid explainer production context"},400);
    const context=validated.success?validated.data:undefined;
    const plannedSeconds=context ? context.seconds*count/context.total : count*10;
    // Round cumulative word targets so a multi-batch plan meets the requested
    // minimum without requiring each batch to round up independently.
    const wordsPerScene = (context ? context.seconds / context.total : 10) * (120 / 60);
    const batchStart = context?.start ?? 0;
    const board = shortFilm && workerFormat === "whiteboard";
    const whiteboardWords = board && !fixedLines
      ? Math.ceil((batchStart + count) * wordsPerScene) - Math.ceil(batchStart * wordsPerScene)
      : 0;

    const referenceInstruction = chainMode
      ? `Return shots only. Use ${JSON.stringify(referenceSceneId)} for every direction.scene_id. A close-up or cutaway of the same setting is a new camera view within that scene.`
      : "";
    const cameraInstruction = chainMode === "static" || chainMode === "moving"
      ? `In each chain.camera_mode return exactly ${JSON.stringify(chainMode)}; this selected mode is fixed for every shot.`
      : `In each chain.camera_mode return "static" or "moving". Automatic chooses either per beat.`;
    const chainedPrompt = chainMode ? `Direct a Character Animation explainer in the supplied location. Return JSON with shots:[{line,purpose,visual,action,transition,duration,direction:{scene_id,camera,start_pose,end_pose,movements:[string],motion_prompt,start_state,end_state,continuity,chain:{camera_mode,camera_end,start,updates}}}]. ${referenceInstruction}
Use integer durations from 2 to 5 seconds. Plan exactly ${shotGoal?.target} shots (accepted range ${shotGoal?.minimum}-${shotAllowance}), around ${chapterSeconds} seconds total; never collapse the chapter into fewer shots. Keep each shot line below 600 characters and allocate the narration across all shots. Use enough shots to fill the narration naturally and keep each event short. Preserve every spoken word in order. End a shot near a spoken phrase boundary when possible. One physical action per shot. List 1–5 concrete movements as non-empty strings in direction.movements. A prop handoff and walking to a seat span separate shots. The shot's purpose and two images must explain this part of the narration even on mute; the motion prompt describes how the body and camera get between them. No on-screen text, fades, location changes or simultaneous before/after poses.
For each chain.start, key a record by EVERY exact cast and prop ID in the reference, values {position:string,holder:string,visibility:"visible"|"occluded"|"offscreen"}. holder is empty for unheld objects and people; use character ID + hand for held objects. ${previousBeat ? "Begin from the previous chapter ending, preserving each entity’s world position and holder." : "Copy the observed position for each entity in the first shot, including the explicit offscreen unknown position when provided."} Keep those props offscreen until a depicted action brings them into view. Use concise canonical wording unchanged from the preceding chain.end. Offscreen and occluded entities keep their established world positions and ownership unless a shown action changes them. For every entity ID set updates[id] to null if its position, holder and visibility stay the same. Otherwise give {end:{position,holder,visibility},cause:string}, describing the depicted action that explains the change. A reveal, growth or handoff needs its own cause. Never repeat an unchanged ending state. Use the same light, layout, materials, wardrobe and camera geography throughout.
${previousBeat ? "Build the opening from the supplied previous ending pose and camera." : "For the first opening use the reference as it exists."} ${parallelShots === true
  ? `Choose each boundary by what the audience needs to see. Use transition:"cut", continuity:"independent" for a purposeful new view or detail of the same action or location, keeping world positions and ownership. Use transition:"continue", continuity:"shared" when both clips can be guided by the same planned ending image; exactly copy the preceding ending camera, pose and state. Use transition:"continue", continuity:"extracted" only for an uninterrupted motion that needs the actual previous rendered frame. Never request two extracted boundaries in a row. Prefer cuts and shared frames when either is sufficient. The first shot of the film is cut/independent; a later chapter can continue from the supplied ending.`
  : `Every later opening uses the previous ending camera, pose and state, even at chapter boundaries. Set transition:"continue", continuity:"extracted" after the first shot; for the first use "cut"/"independent".`}
Requested movement: ${chainMode}. ${cameraInstruction} Static holds the camera and changes one local area; gestures end visibly different and may settle near the starting position. Moving makes purposeful subject or camera progress in the same room; use camera_end to describe the ending framing, and stage the movement in small steps. Never return identical poses/compositions with no visible change.
${mixed === true ? "Rate each shot with animation_priority from 0 to 3. Give 3 to important physical action, reactions and major reveals, and 0 to things clear in one picture. For an illustrated version choose still_motion push, pan, or hold. Use purposeful cuts between these shots." : ""}
Reference: ${JSON.stringify(sceneRecords)}. Previous ending: ${JSON.stringify(previousBeat)}. Narration: ${JSON.stringify(shotLines)}.` : undefined;
    const mixedPrompt = independentMixed ? `Plan a narrated film combining animated clips with illustrated scenes. Return strict JSON {scenes:[{id,layout,materials,lighting,cast:[{id,appearance,position,facing}],props:[{id,position,owner,hand}],landmarks:[{id,position}]}],shots:[{line,purpose,visual,action,transition:"cut",duration,direction:{scene_id,camera,start_pose,end_pose,movements:[string],motion_prompt,start_state,end_state,continuity:"independent",animation_priority,still_motion}}]}.
Plan the whole chapter as an ordered sequence of concrete images that explain the narration. Aim for 5-second beats, with at least ${Math.ceil(chapterSeconds / 10)} and at most ${shotAllowance} shots. Each duration is an integer from 2 to 10 seconds. Spread narration naturally and preserve every spoken word in order. Its recorded timing will determine the exported duration.
Each shot is an independent scene cut. Choose subjects and locations freely to suit each sentence, including object-only scenes, landscapes, multiple people or new settings. Create scene records for the locations used, reusing their IDs if a location returns. Maintain one illustration style and recognizable returning cast, while framing each scene for its own narrative purpose. The reference is style and likeness guidance. The opening may depict another subject or location. A car scene can cut directly to a house scene without depicting travel between them. Never require matching poses, prop inventories or camera positions between separate cuts.
Rate animation_priority from 0 to 3. Reserve 3 for physical action or important reveals, use 0 for ideas clear in one illustration. For each possible still choose still_motion "push", "pan" or "hold". Keep each line under 600 characters. Each direction includes 1–5 movements, describing one achievable event. Start and end poses describe the subject or object in that shot. No mandatory host. No panels, lettering or speech bubbles.
Existing visual references: ${JSON.stringify(sceneRecords)}. Previous story beat for narrative context: ${JSON.stringify(previousBeat)}. Narration: ${JSON.stringify(shotLines)}.` : undefined;
    const speedPrompt = speedShots ? `${performanceBrief}
Plan exactly ${shotAllowance} independent camera cuts covering approximately ${chapterSeconds} seconds.
${tenSecondClips ? "Each cut renders between its own opening and ending images. Describe the specific opening composition and the visibly changed ending pose earned by the action. Use 1–5 physical movements and exactly 10 seconds per shot. Keep the camera stable within each shot." : "Each cut renders from two distinct images. Give each a specific opening composition and a visibly changed ending pose and state earned by the action. Use 1–5 movements and shorten the final partial slot."} Use transition cut and continuity independent. Preserve every spoken word in order.
${freshSpeedArtwork
  ? `Give each shot its own subject, framing and opening state for the story beat. Vary angle, scale, or location when it serves the story and the visual brief allows it. Preserve recognizable returning cast and the requested art style. Each shot can start at its own moment, including after an offscreen change. Use scene records as text guidance. Reuse an ID when returning to an existing location and supply a scene record for each new location. If there are no scene records, establish the locations from the visual brief and narration. Visual brief: ${String(independentVisualBrief).slice(0, 9500)}.`
  : "Keep character identity, lighting, object ownership and screen direction consistent. Reuse these scene IDs."}
Scenes: ${JSON.stringify(sceneRecords)}. Narration: ${JSON.stringify(shotLines)}` : undefined;
    const plannedPrompt = speedPrompt ?? mixedPrompt ?? chainedPrompt ?? (automatic ? `${performanceBrief} Direct this chapter as discrete, achievable physical events. Return strict JSON {scenes:[{id,layout,materials,lighting,cast:[{id,appearance,position,facing}],props:[{id,position,owner,hand}],landmarks:[{id,position}]}],shots:[{line,purpose,visual,action,transition,duration,direction:{scene_id,camera,start_pose,end_pose,movements:[string],motion_prompt,start_state,end_state,continuity}}]}. All fields required. Reuse existing scene IDs/layout/landmarks/cast; only add new scenes when needed. Use world-space locations and stable IDs for every important character/prop (who holds it, in which hand). Establish a location once; props/poses change only through actions. Each shot has ONE event, with 1–5 chronologically ordered physical movements and its own motion_prompt. Durations are whole seconds from 2 to 10 and should follow the natural narration and action pacing, with approximately ${chapterSeconds} seconds as a target, never an exact required total; at most ${shotAllowance} shots. ${maxShots !== undefined ? "Use only existing scene records; do not create separate reference images. This is a low-cost single-opening storyboard. " : ""} Prefer fewer shots when the action fits; holds can fill a short action's remaining time. Preserve the narration EXACTLY, split across shot lines in order with no rewriting. No image words/letters, panels or duplicated characters. One continuous camera per clip; change angles BETWEEN clips using a cut and the scene's world-space layout. ${adaptiveAction === true ? 'If the same physical action genuinely continues across the clip limit, specify transition:"continue" and continuity:"extracted", use identical scene_id and camera, and pick up the previous ending pose and momentum. Otherwise cut to an independent single opening. Prefer completed actions and natural camera cuts. Never add a dissolve just because a clip ended.' : 'For explainer shots use transition:"cut" and continuity:"independent" EVERY time. Each shot animates from ONE opening image with a simple gesture or small movement, not a pixel-matched ending image. Direct like a film editor using coverage: open with a wide establishing shot that fixes where every person stands and which way they face, then cut to medium, over-the-shoulder, single, reaction and insert shots. Respect the 180-degree line: a person on the left of the wide faces screen-right and stays on the left, facing screen-right, in every later angle; their conversation partner mirrors this. State the screen side and facing direction explicitly in direction.camera and direction.start_pose for every shot. Keep the same location, lighting, wardrobe and appearance descriptions word-for-word across shots. Use deliberate scene cuts, close-ups and explanatory compositions between clips. Do not require the previous ending pose as the next opening. end_pose/end_state describe intended motion only; never demand a generated ending keyframe.'} The first opening must match the observed uploaded image. Never interpolate camera moves inside a clip. Existing scenes: ${JSON.stringify(sceneRecords)}. Previous event: ${JSON.stringify(previousBeat)}. Narration: ${JSON.stringify(shotLines)}` : directing ? `Direct these voiced storyboard beats as one coherent YouTube explainer chapter. Keep narration unchanged. Give each line its own specific opening composition (visual), editorial purpose and physical action including the transition and exact ending pose. Preserve cast, props and locations; use meaningful close-ups and intentional cuts. Use deliberate cuts between every explainer shot, including chapter boundaries; each clip animates one opening image. Return JSON {shots:[{visual,purpose,action,transition:"cut" or "continue"}]} with exactly one entry per line, in order. Previous chapter ending: ${String(previousBeat??"Opening").slice(0,650)}. Lines: ${JSON.stringify(shotLines)}` : shortFilm ? `${fixedLines ? "Direct the pictures for these locked narration lines" : `Write a ${count===4 && format==="data"?"30-second":"short"} explainer`} based on this creative brief:
${explainerBrief.slice(0, 5000)}
${whiteboardWords ? `This batch covers about ${plannedSeconds.toFixed(1)} seconds. Write at least ${whiteboardWords} spoken words across the scene lines, aiming for 120–140 words per minute. Use clear, original narration and order each illustration’s cues as the narration reaches them. Develop the explanation with concrete detail rather than repeated lines. Keep each visual to a few drawable elements and reserve a brief hold near the end. Count only spoken words in line fields.` : ""}
${format === "data" && look ? dataLookBrief(look)+" "+dataStructure(pairingBrief) : format === "data" ? `For each independent data beat, direct a unique concrete visual: an object demonstration, real setting, process cutaway or visual metaphor that explains this specific line. Describe its subject, viewpoint, scale, and palette in prompt. Prefer visual_mode illustration for causes and consequences; use chart for numerical evidence. Reserve about 1.5 seconds of each chart beat for the reading hold after narration, and use a full spoken phrase as the metric cue so there is time for a reveal. Use null dataBeat for stand-alone charts. Supply reprise_reason only when returning to the same chart serves a specific comparison. Honor the requested visual style. For a multi-step calculation that needs to visually accumulate parts, explain where each change comes from in one evolving composition. In that case only, alongside chart emit dataBeat with purpose, before, during, after, carry_forward, cue_phrase copied from line, pause_seconds, and operations. Start with comparison(left,right,delta_highlight), establish anchor_block(id,label,value), attach_block(to_id,id,label,value,total_label), split_growth(parent_id,primary_growth,secondary_growth with spotlight), then resolution(total,highlighted_callout). Each comparison side and growth has label and numeric value. Keep existing block IDs across beats. For category comparisons such as renting versus buying, choose paired category values and expense deltas instead. For a four-scene calculation use comparison, anchor and attachment together, split, then resolution. Ground values in supplied figures or explicitly identified assumptions. ${dataStructure(explainerBrief)}` : ""}
${board ? `Choose the visible cast independently for each composition. An anonymous everyday actor or group may physically experience the cause or consequence. Vary roles. No quota, default presenter or fictional protagonist. For a deliberate recurring role only, supply production.whiteboardLead {name: anonymous role label, appearance: 15–300 characters describing build, face, hair and clothing}, otherwise null. Preserve an existing lock. Only for that role use subjectType recurring and put [[lead]] exactly where the person belongs in both stills instead of restating their appearance. Other people have their own appearance. For people or groups whiteboardAction is a concise 8–240 character frozen pose copied from the opening composition, never a motion sequence. For objects or cropped hands use null. Audit every visible figure including bystanders against subjectType, both stills and boardCues. Never include casting headers or negative cast instructions in a prompt. After composing both stills, independently list visiblePeople as verbatim excerpts of the opening prompt, one per visible person or group, including bystanders. Return [] for isolated objects and cropped hands. Keep the same cast in both stills. Keep the requested language.` : ""}
${workerFormat === "whiteboard" ? `For whiteboard, the prompt, endPrompt and any visual or cue subject descriptions must describe only the finished isolated foreground people, props, costumes and diagrams. The video engine adds the animated drawing hand separately. NEVER include an artist or drawing hand, drawing arm, pen or marker in prompt, endPrompt, visual, or boardCues.subject. Never write "hand drawing", "hand sketching", "hand illustrating", or describe someone drawing the artwork. Describe the artwork itself instead, using people where they clarify the concept. People depicted as story subjects may keep their natural hands. NEVER describe a setting, background other than solid #FFFFFF, lighting, horizon, or environment. Forbidden phrases and words in the artwork descriptions include "dawn sky", "room", "interior", "scenery", "landscape", and "earth-tone background". Keep any continuity location metadata out of these fields. For each whiteboard beat include boardCues and boardTransition. Use 1–5 ordered cue objects {phrase, subject, focus:[x,y]}. Quote a complete, consecutive spoken phrase exactly from line for each independently drawable subject, in spoken order and without overlapping phrases. Prefer complete spoken phrases that give a finished-art mask time to sweep; these timing instructions never belong in the artwork descriptions. Place each subject at its own normalized focus with white space between objects. Arrange subjects generally top-left to bottom-right. A silent beat uses an empty boardCues array. Set boardTransition to "auto" so the editor can choose a transition suited to the story beat. Each scene is one complete concept spanning multiple locked sentences. Describe one finished image that shows the full mechanism, comparison or outcome, including the explanation that follows the first sentence. Keep the design simple with separated groups, and place the groups at their distinct cue focus points in the order reached by the narration. Start a fresh board for each new concept. Reuse a board only when the creator explicitly asks to add to the existing board. Optionally return typography:{text} with a short heading (up to 48 characters) quoting words from this beat. Lettering is revealed separately, so the image prompt must not include it.` : ""}
Also emit music_brief once for the video: instrumental only, no vocals, quiet beneath narration. Base mood on the ${conceptStyle ? "subject" : "story"}. Sound identities: illustrated warm soft piano/strings; whiteboard barely audible sparse room tone; comic playful light percussion; silhouette slow sparse pads; papercut plucked strings; motiongraphics minimal synth; data subtle steady pulse; kinetic restrained rhythmic pulse; maps reflective strings; scientific minimal ambient; parallax atmospheric pads.
Return exactly ${count} scenes with line, prompt (precise opening composition, no lettering), label, endPrompt (last pose or second panel), transitionText (visible change), and direction. For kinetic include typography:{text} quoting an exact consecutive phrase from line. For maps include map:{kind:"route"|"timeline",points:[{label,x,y}]} with 2–8 grounded points (x,y normalized 0–1) on EVERY scene; direction.treatment "timeline_reveal" requires kind "timeline", while "route_trace" and "location_reveal" require kind "route". For scientific include technical:{title,parts:[{id,label,x,y,shape}],links:[{from,to}]} with valid ids and shape circle|box|blade|gear|pipe|vessel. For parallax include depth:{planes:[{kind,color,height,offset},{kind,color,height,offset}]}, midground first and foreground second. Include diagram only when useful. Fit the brief and production context. ${directingBrief(workerFormat)} ${pacingBrief(workerFormat,pacing)}
Existing production context (data): ${JSON.stringify(context ?? {})}
${format==="data"?'Build each scene around one comparison, trend or worked example. Use only figures supplied by the brief or explicitly identify a hypothetical worked example in the narration. Include chart {type: '+(look ? dataLooks[look].types : legacyDataChartTypes).join("|")+', title, unit, cue_phrase: exact phrase in line, series:[{label,value:number}], highlight_metric?:string, focal_index?:zero-based series index}. Convert spoken numbers to numeric values: one hundred and ten dollars becomes value 110 with unit $. Use one unit per chart. Use donut for part-to-whole breakdowns with at least two categories, nonnegative values and a positive total. Use focal_index for a specifically discussed point. Supply a percentage annotation only when the comparison and period are supported by the data.':""}` : characterScript===true ? `${characterScriptFormat} Write this creative request for animated performance: ${String(title).slice(0,5000)}. Runtime ${duration}. Write approximately ${Math.round(characterWordLimit / 1.1)} spoken words, with a hard maximum of ${characterWordLimit} spoken words; count every word before returning. Honor the requested language, genre and audience. Write connected spoken sentences for an off-screen narrator, paced for the requested runtime. For key amounts use digits with currency or percent signs so the editor can typeset the exact figure later. Return JSON {sections:[{section,text}]}; text contains playable lines. ${performanceBrief}` : `Title: """${String(title).slice(0, 300)}"""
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
Each section text should be a punchy paragraph. Respect the requested total spoken word count and duration, even for a 30-second script. Adjust section timestamps to match the requested duration.`);
    const userPrompt = tenSecondClips ? plannedPrompt + `
Use exactly ${shotAllowance} beats of 10 seconds each, one per supplied narration slot. Each animated beat renders silently between its opening and ending keyframes. Describe a drawable start state and a specific ending pose and state earned by the physical action.` : plannedPrompt;

    const deliveryBrief = automatic || shortFilm ? ` ${automatic ? emotionDirection + " " : ""}${defaultDeliveryBrief(defaultEmotion)}` : "";
    const artworkBrief = board ? " One isolated composition on pure white, no panels or dividers." : automatic || directing || shortFilm
      ? " Plan each generated image as one borderless, edge-to-edge full-bleed composition at one moment. Use separate shots or separate opening and ending image prompts for different moments. Never ask for a grid, matrix, contact sheet, comic page, side-by-side layouts, before-and-after panels, layered or inset pictures, outer borders, or lines/boxes demarcating images."
      : "";
    const taggedNarration = !directing;
    const speedSystem = (tenSecondClips ? "Direct independent 10-second animation shots between two keyframes. Return strict JSON. " : "Direct independent two-keyframe animation shots. Return strict JSON. Describe one moment per frame. ") +
      (freshSpeedArtwork ? "Create a distinct composition for each shot and establish new locations as needed."
        : "Keep the cast and setting stable. Use only the supplied locations.");
    const messages = [{ role: "system", content: speedShots ? speedSystem : independentMixed ? "Plan independent scenes for a narrated film mixing animated video and illustrated stills. Return strictly typed JSON. Each scene serves its own sentence and may change subject or location. Keep the returning cast and illustration style recognizable." : chainMode ? "Direct an animated explainer with two distinct keyframes per shot. Return strictly typed JSON in the requested schema. Carry observable world state across every boundary, preserve the camera on continuations, and stage every physical change." : automatic ? "Direct a physically coherent animated scene using the provided observed reference. Return strictly typed JSON. All fields named in the user schema are required INSIDE each object. Use the supplied performance direction. Every field is a string except scenes/shots/cast/props/landmarks/movements arrays and integer duration. start_pose and end_pose describe the CHARACTER'S BODY, HANDS, SEATING AND PROPS, never camera coordinates; camera is a separate string. For the first shot, start_pose and start_state must match the observed opening image exactly. Keep existing cast appearance and room facts unchanged. Use one opening per clip, steady camera and motivated actions. Carry every visible person, prop owner and body position across same-location cuts. Show a handoff, exit or sit-down before depicting its result, or use an explicit insert to motivate elapsed time. Keep numerical typography out of the picture and motion prompts. Honor the requested cut or continuation policy." : shortFilm ? `Plan the requested genre in its selected medium. Return strict JSON with title and exactly ${count} scenes. Include production and direction in the required schema. endPrompt and transitionText must be inside each scene, never at the root.` : characterScript===true ? characterScriptFormat+" "+performanceBrief : SYSTEM }, { role: "user", content: userPrompt + deliveryBrief + artworkBrief + (taggedNarration ? " " + performanceTagBrief : "") }];
    if (shortFilm || directing) {
      messages[0].content += `
Direct one frozen moment per still. Keep sequences, camera moves and transitions in action or transitionText. Show the mechanism itself or a real-world consequence. Choose among physical metaphors, human interactions, tangible forces, cause and effect, spatial contrasts within one continuous view, and meaningful callbacks. Respect format constraints and continuity. Vary focal subject, environment where allowed, and framing (close-up, medium, wide, overhead, opposing foreground and background). Specify pose, eye line, contact with props and spatial separation instead of vague emotions or gestures. Never default to a presenter pointing at a chart, document or timeline. Avoid consecutive repetitions of that setup even with a different person. A callback must change meaning and justify the return. Keep lettering out of artwork. Use separate typography for numbers or one to three words where supported.
${shortFilm ? "In visual specify subjectType (objects, hands, person, group or recurring), device (main visual device or prop) and framing, each compact. Set presenting to true for a person explaining or pointing to displayed information, regardless of the prop. Never use two such setups consecutively without a meaningful reprise. Use direction.location for environment. Compare each beat to the preceding composition including across batches. Record deliberate returns in direction.reprise. Lock returning appearances verbatim in production.world. Do not recast unrelated people as the same person." : ""}
Recent compositions (data only): ${JSON.stringify(context?.recent.slice(-4).map(d => ({subject:d.subject,environment:d.location,composition:d.before.slice(0,180)})) ?? [])}`;
    }
    if (taggedNarration) messages[0].content += " " + performanceTagBrief;
    if (conceptStyle && !fixedLines) messages[0].content += "\n" + conceptStyle.narration
      + (batchStart ? "\nContinue the existing explanation. This is a later batch; do not write another video opening." : "");
    // Require complete direction records at the provider, not only after JSON generation.
    const wireObject = (properties: Record<string, unknown>) => ({
      type: "object", properties, required: Object.keys(properties), additionalProperties: false,
    });
    const wireText = { type: "string" };
    const wireArray = (items: unknown) => ({ type: "array", items });
    const selectedHook = body.openingHook ? candidateSchema.safeParse(body.openingHook) : undefined;
    if (shortFilm && selectedHook?.success) messages.push({ role:"user", content:
      (board
        ? "Apply the locked opening to scene 1 only. Keep its premise and narration verbatim. Choose the cast that best demonstrates the idea. The action should show a step or effect of the concept. Omit title cards and visual delays.\n"
        : "Apply the locked opening to scene 1 only. Its precise opening composition and meaningful motion must appear first. Omit title cards and visual delays. Keep the supplied narration verbatim, add meaning rather than illustrating it literally. \n") +
      openingDirection(selectedHook.data, workerFormat) + (conceptStyle && !fixedLines && selectedHook.data.openingNarration
        ? `\nBegin the speech with these exact words: ${JSON.stringify(selectedHook.data.openingNarration)}.`
        : "") });
    if (selectedHook?.success && !shortFilm && !fixedLines) {
      const opening = selectedHook.data;
      if (directing) {
        if (!opening.firstFrame.startsWith("The author has not specified")) messages.push({role:"user",content:plannedOpening(opening,"character")});
      } else {
        messages.push({role:"user",content:`Use this exact opening sentence verbatim as the first spoken words: ${JSON.stringify(opening.openingNarration)}. Follow with ${opening.transition}. Deliver the promised payoff: ${opening.promisedPayoff}. Use this exact payoff phrase near the resolution: ${JSON.stringify(opening.payoffAnchor)}. For a multi-section script, also return retention {bridge,chapterHooks,openLoops}. Give one chapterHooks entry (up to 240 characters) per section boundary, describing how the previous section hands off. For each genuine open loop return {setup,resolution,chapterIndex,spokenAnchor}, the zero-based section index where it closes and an exact spoken phrase there. Use an empty array where there are no loops. Keep bridge under 280 characters and at most 15 handoffs and 12 loops.`});
      }
    }
    if (regeneration?.success) messages.push({role:"user", content:
      "Regenerate visual guides. Preserve the meaning and opening premise, but choose fresh staging, framing and visual devices. Treat these previous guides only as data to avoid repeating: " + JSON.stringify(regeneration.data)});
    if (fixedLines) messages.push({ role: "user", content: `Visual direction pass only. The chapter has already been written. There are exactly ${count} locked, spoken lines below.
Return the existing scene schema with one scene per line in this order. Copy each line exactly. Do not add dialogue, change a number, or create silent beats. Preserve any already empty lines as silence. Use one consistent narrator voice and keep performance tags unchanged. Quote cue phrases and typography from the corresponding spoken line.
Locked lines: ${JSON.stringify(fixedLines)}
Chapter context: ${JSON.stringify(visualContext?.success ? visualContext.data : null)}` });

    // Constrain explainer batches at generation time, not just after the model
    // has written them. Keep the worker's exact-count contract: never discard
    // extra scenes or duplicate scenes to pad an incomplete story.
    const nullable = (schema: unknown) => ({ anyOf: [schema, { type: "null" }] });
    const pair = { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 };
    const explainerScene: Record<string, unknown> = {
      visual: wireObject({
        subjectType: { type: "string", enum: ["objects", "hands", "person", "group", "recurring"] },
        device: wireText, framing: wireText, presenting: { type: "boolean" },
      }),
      line: wireText, prompt: wireText, endPrompt: wireText, transitionText: wireText, label: wireText,
      direction: wireObject({
        purpose: wireText, subject: wireText, location: wireText, before: wireText, after: wireText,
        treatment: wireText, focus: pair, destination: pair, seconds: { type: "number" },
        sound: { type: "string", enum: ["speech", "silence"] },
        emotion: { type: "string", enum: narrationEmotions },
        boundary: nullable({ type: "string", enum: ["same_shot", "camera_cut", "new_scene", "time_passage"] }),
        speaker: nullable(wireText), reprise: nullable(wireText),
        voice: nullable({ type: "string" }),
      }),
      diagram: nullable(wireObject({ kind: { type: "string", enum: ["flow", "comparison", "sequence"] },
        labels: { ...wireArray(wireText), minItems: 3, maxItems: 3 } })),
    };
    if (workerFormat === "whiteboard") {
      explainerScene.boardCues = { ...wireArray(wireObject({ phrase: wireText, subject: wireText, focus: pair })), maxItems: 5 };
      explainerScene.typography = nullable(wireObject({ text: wireText }));
      explainerScene.boardTransition = { type: "string", enum: whiteboardTransitionModes };
      if (board) {
        explainerScene.whiteboardAction = nullable(wireText);
        explainerScene.visiblePeople = wireArray(wireText);
      }
    }
    if (workerFormat === "kinetic") explainerScene.typography = wireObject({ text: wireText });
    if (workerFormat === "maps") explainerScene.map = wireObject({
      kind: { type: "string", enum: ["route", "timeline"] },
      points: { ...wireArray(wireObject({ label: wireText, x: { type: "number" }, y: { type: "number" } })), minItems: 2, maxItems: 8 },
    });
    if (workerFormat === "scientific") explainerScene.technical = wireObject({
      title: wireText,
      parts: { ...wireArray(wireObject({ id: wireText, label: wireText, x: { type: "number" }, y: { type: "number" },
        shape: { type: "string", enum: ["circle", "box", "blade", "gear", "pipe", "vessel"] } })), minItems: 2, maxItems: 8 },
      links: { ...wireArray(wireObject({ from: wireText, to: wireText })), maxItems: 12 },
    });
    if (workerFormat === "parallax") explainerScene.depth = wireObject({
      planes: { ...wireArray(wireObject({ kind: { type: "string", enum: ["ridge", "architecture", "foliage"] },
        color: wireText, height: { type: "number" }, offset: { type: "number" } })), minItems: 2, maxItems: 2 },
    });
    if (workerFormat === "data") {
      const number = { type: "number" };
      const datum = wireObject({ label: wireText, value: number });
      explainerScene.visual_mode = { type: "string", enum: look ? ["chart"] : ["illustration", "chart"] };
      explainerScene.reprise_reason = nullable(wireText);
      explainerScene.chart = wireObject({ type: { type: "string", enum: [...(look ? dataLooks[look].types : legacyDataChartTypes)] },
        title: wireText, unit: nullable(wireText), highlight_metric: nullable(wireText), focal_index: nullable({type:"integer",minimum:0,maximum:7}), cue_phrase: wireText,
        series: { ...wireArray(datum), minItems: 1, maxItems: 8 } });
      explainerScene.dataBeat = nullable(wireObject({ purpose: wireText, before: wireText, during: wireText, after: wireText,
        carry_forward: { type: "boolean" }, cue_phrase: wireText, pause_seconds: number,
        operations: { ...wireArray({ anyOf: [
          wireObject({ kind: { type: "string", enum: ["comparison"] }, left: datum, right: datum, delta_highlight: nullable(wireText) }),
          wireObject({ kind: { type: "string", enum: ["anchor_block"] }, id: wireText, label: wireText, value: number, color: nullable(wireText) }),
          wireObject({ kind: { type: "string", enum: ["attach_block"] }, id: wireText, label: wireText, value: number, to_id: wireText, total_label: wireText }),
          wireObject({ kind: { type: "string", enum: ["split_growth"] }, parent_id: wireText, primary_growth: datum,
            secondary_growth: wireObject({ label: wireText, value: number, spotlight: { type: "boolean" } }) }),
          wireObject({ kind: { type: "string", enum: ["resolution"] }, total: number, highlighted_callout: wireText }),
        ] }), minItems: 1 },
      }));
    }
    const explainerOutput = wireObject({ music_brief: nullable(wireText),
      production: wireObject({ genre: wireText, audience: wireText, language: wireText, style: wireText, arc: wireText, world: wireText,
        ...(board ? { whiteboardLead: nullable(wireObject({ name: wireText, appearance: wireText })) } : {}) }),
      scenes: { ...wireArray(wireObject(explainerScene)), minItems: count, maxItems: count },
    });
    const wireScene = wireObject({
      id: wireText, layout: wireText, materials: wireText, lighting: wireText,
      cast: { ...wireArray(wireObject({ id: wireText, appearance: wireText, position: wireText, facing: wireText })), maxItems: 8 },
      props: wireArray(wireObject({ id: wireText, position: wireText, owner: wireText, hand: wireText })),
      landmarks: wireArray(wireObject({ id: wireText, position: wireText })),
    });
    const wireDirection: Record<string, unknown> = {
      scene_id: wireText, camera: wireText, start_pose: wireText, end_pose: wireText,
      emotion: { type: "string", enum: narrationEmotions },
      movements: { ...wireArray(wireText), minItems: 1, maxItems: 5 }, motion_prompt: wireText, start_state: wireText, end_state: wireText,
      continuity: { type: "string", enum: ["shared", "extracted", "independent"] },
    };
    if (chainMode) {
      const ids: string[] = [...sceneRecords[0].cast, ...sceneRecords[0].props].map((entity: { id: string }) => entity.id);
      wireDirection.scene_id = { type: "string", enum: [referenceSceneId] };
      const entityState = wireObject({
        position: wireText, holder: wireText, visibility: { type: "string", enum: ["visible", "occluded", "offscreen"] },
      });
      const byEntity = (schema: unknown) => wireObject(Object.fromEntries(ids.map(id => [id, schema])));
      const update = wireObject({ end: entityState, cause: wireText });
      wireDirection.chain = wireObject({
        camera_mode: { type: "string", enum: chainMode === "automatic" ? ["static", "moving"] : [chainMode] }, camera_end: wireText,
        start: byEntity(entityState), updates: byEntity({ anyOf: [{ type: "null" }, update] }),
      });
    }
    if (automatic && mixed === true) {
      wireDirection.animation_priority = {type:"integer",enum:[0,1,2,3]};
      wireDirection.still_motion = {type:"string",enum:["push","pan","hold"]};
    }
    if (speedShots || independentMixed) wireDirection.continuity = { type: "string", enum: ["independent"] };
    const plannerOutput = wireObject({ ...(chainMode ? {} : { scenes: wireArray(wireScene) }), shots: wireArray(wireObject({
      line: wireText, purpose: wireText, visual: wireText, action: wireText,
      transition: { type: "string", enum: speedShots || independentMixed ? ["cut"] : ["cut", "continue"] },
      duration: chainMode ? { type: "integer", enum: [2, 3, 4, 5] } : { type: "integer" },
      direction: wireObject(wireDirection),
    })) });
    // Strict outputs enforce the chained shot count so short narration cannot collapse into too few clips.
    if (speedShots) Object.assign(plannerOutput.properties.shots as Record<string,unknown>, {minItems:shotAllowance,maxItems:shotAllowance});
    if (shotGoal) Object.assign((plannerOutput as unknown as { properties: { shots: Record<string, unknown> } }).properties.shots, { minItems: shotGoal.minimum, maxItems: shotAllowance });
    // Share one deadline across the initial call and repair. Leave ample headroom
    // for the richer automatic shot schema, cap short visual batches separately.
    const visualPass = directing || !!fixedLines;
    const tokenBudget = visualPass && !automatic ? Math.min(24_000, 4000 + 2000 * (directing ? shotLines.length : count)) : 24_000;
    async function completion(options: {messages?: typeof messages; schema?: unknown; timeoutMs?: number; stage?: string} = {}){
      // Bound each completion by the time left before the platform's 150s idle limit.
      const remaining = 135_000 - (Date.now() - startTime);
      if (remaining < 10_000) return json({ error: "The planner ran out of time for this chapter. Nothing was charged for video; please retry." }, 504);
      const callStartedAt=Date.now();
      let r: Response;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new DOMException("Planner timed out", "TimeoutError")), Math.min(remaining, options.timeoutMs ?? remaining));
      try { r = await fetch("https://api.openai.com/v1/chat/completions", {
      signal: controller.signal,
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${LOVABLE_API_KEY}` },
      body: JSON.stringify({
        model: "gpt-6.3-astra", reasoning_effort: "low", max_completion_tokens: tokenBudget,
        messages: (options.messages ?? (stage && chainMode ? spatialMessages(stage, sceneRecords[0], slots, chainMode, defaultEmotion) : messages))
          .map((message, index) => index === 0 && publishingGuidance ? { ...message, content: message.content + publishingGuidance } : message),
        response_format: automatic ? { type: "json_schema", json_schema: {
          name: "character_shot_plan", strict: true, schema: options.schema ?? (stage && chainMode ? spatialWire(slots.length, !stage.master_components, chainMode, stage.master_components) : plannerOutput),
        } } : shortFilm && !directing ? { type: "json_schema", json_schema: {
          name: "explainer_scene_plan", strict: true, schema: explainerOutput,
        } } : { type: "json_object" },
      }),
    }); } catch (e) {
      clearTimeout(timer);
      const timedOut = e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");
      console.error("Planner model call failed:", e);
      return json({ error: timedOut ? "The planner ran out of time for this chapter. Nothing was charged for video; please retry." : "AI request failed (connection)" }, timedOut ? 504 : 502);
    }
    if (!r.ok) clearTimeout(timer);
    if (r.status === 429) return json({ error: "Rate limit exceeded." }, 429);
    if (r.status === 402) return json({ error: "AI credits exhausted." }, 402);
    if (!r.ok) { const detail = (await r.text()).slice(0, 300); console.error("AI request failed", r.status, detail); return json({ error: `AI request failed (${r.status})` }, 502); }
    let data: any;
    try { data = await r.json(); } catch (e) { clearTimeout(timer); console.error("Planner response read failed:", e); return json({ error: "The planner ran out of time for this chapter. Nothing was charged for video; please retry." }, 504); }
    clearTimeout(timer);
    if(options.stage) console.info("Spatial planner stage", {stage:options.stage,elapsedMs:Date.now()-callStartedAt,outputTokens:data?.usage?.completion_tokens ?? null});
    if (data?.choices?.[0]?.finish_reason === "length") return json({ error: "The planner did not finish the script. Try again with a shorter brief." }, 502);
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
    return {parsed};
    }
    if (stage && chainMode) {
      let context = stage;
      const issueText = (error: unknown) => error instanceof z.ZodError
        ? error.issues.slice(0,3).map(i=>i.path.join(".")+" "+i.message).join("; ")
        : error instanceof Error ? error.message : "Invalid choreography";
      if (!context.master_components) {
        const roster = await completion({messages:spatialRosterMessages(context,sceneRecords[0]),schema:spatialRosterWire(),timeoutMs:spatialRosterOnly ? 100_000 : 70_000,stage:"roster"});
        if (roster instanceof Response) return roster;
        try { context = {...context,master_components:prepareSpatialRoster(roster.parsed)}; }
        catch(error) { return json({error:"Spatial roster failed: "+issueText(error).slice(0,360)+". No video was submitted."},502); }
      }
      if (spatialRosterOnly) return json({master_components:context.master_components});
      const choreographyMessages = spatialMessages(context,sceneRecords[0],slots,chainMode,defaultEmotion);
      const wire = spatialWire(slots.length,false,chainMode,context.master_components);
      let response = await completion({messages:choreographyMessages,schema:wire,timeoutMs:stage.master_components ? 100_000 : 70_000,stage:"choreography"});
      if (response instanceof Response) return response;
      try { return json(compileSpatial(response.parsed,context,sceneRecords[0],slots,chapterSeconds,chainMode)); }
      catch(error) {
        let issue = issueText(error);
        const recoverable = (error instanceof z.ZodError && error.issues.every(i=>i.path.includes("kinematic_movements"))) || /holder|hand change|grip|must target the prop|out of reach|Fixed component|Anchored component|Movement actor|Unknown component/i.test(issue);
        if (recoverable && 135_000-(Date.now()-startTime)>30_000) {
          console.info("Spatial choreography repair", {issue:issue.slice(0,360)});
          const original=response.parsed;
          response = await completion({schema:spatialRepairWire(slots.length,context.master_components!),timeoutMs:10_000,stage:"repair",messages:[...choreographyMessages,
            {role:"assistant",content:JSON.stringify(response.parsed)},
            {role:"user",content:"Spatial validation error: "+issue.slice(0,1000)+". Return only patches:[{shot_index:zero-based integer,kinematic_movements:[corrected movements]}] for up to three faulty shots. Preserve permanent roster IDs, valid actions and all other story beats. Keep directed actions. An empty movement list is valid for a held pose; omit idle observers."}]});
          if (!(response instanceof Response)) {
            try { return json(compileSpatial(applySpatialRepair(original,response.parsed,slots.length),context,sceneRecords[0],slots,chapterSeconds,chainMode)); }
            catch(repairError) { issue = issueText(repairError); }
          }
        }
        return json({error:"Spatial plan failed: "+issue.slice(0,360)+". No video was submitted."},502);
      }
    }
    let response=await completion();
    if(response instanceof Response)return response;
    const {parsed}=response;
    if (automatic) {
      const poseSchema = directedChapterSchema.shape.shots.element.shape.direction.shape.start_pose;
      const cleanPose = (value: unknown, fallback: string) => {
        if (typeof value === "string" && value.trim()) return value.trim();
        const pose = poseSchema.safeParse(value);
        return pose.success ? pose.data : fallback;
      };

      // The saved script owns the words. Keep model boundaries when verbatim,
      // otherwise map the source lines to the planned shot durations.
      const restoreLines = (value: unknown) => {
        if (!value || typeof value !== "object" || !("shots" in value) || !Array.isArray(value.shots)) return value;
        // Chained plans inherit the saved scene. Keep the internal chapter shape
        // without asking the model to emit an empty list of new scenes.
        const chapter = chainMode && !("scenes" in value) ? { ...value, scenes: [] } : value;
        const shots = value.shots.map(shot => {
          if (!shot?.direction || typeof shot.direction !== "object" || Array.isArray(shot.direction)) return shot;
          const direction = { ...shot.direction, emotion: normalizeNarrationEmotion(shot.direction.emotion) };
          const action = typeof shot.action === "string" ? shot.action.trim() : "";
          const movements = Array.isArray(direction.movements)
            ? direction.movements.flatMap((entry: unknown) => typeof entry === "string" && entry.trim() ? [entry.trim()] : []).slice(0, 5)
            : [];
          direction.movements = movements.length ? movements : [action || "Performs the directed action steadily."];
          direction.start_pose = cleanPose(direction.start_pose, action ? "Pose immediately before: " + action : "");
          direction.end_pose = cleanPose(direction.end_pose, action ? "Pose immediately after: " + action : "");
          const chain = direction.chain;
          if (chainMode && chain?.updates && typeof chain.updates === "object") {
            const updates = Object.entries(chain.updates as Record<string, { end?: unknown; cause?: unknown } | null>);
            const end = Object.fromEntries(updates.map(([id, update]) => [id, update === null ? chain.start?.[id] : update?.end]));
            const changes = Object.fromEntries(updates.filter(([, update]) => update !== null).map(([id, update]) => [id, update?.cause]));
            direction.chain = { ...chain, end, changes };
          } else if (chainMode && chain?.changes) {
            const changes = Object.fromEntries(Object.entries(chain.changes).filter(([, cause]) => cause !== null));
            direction.chain = { ...chain, changes };
          }
          return { ...shot, direction };
        });
        if (!shots.length || !shots.every(s => s && typeof s.line === "string" && Number.isInteger(s.duration) && s.duration >= 2 && s.duration <= 10)) return { ...chapter, shots };
        const normalize = (text: string) => text.trim().replace(/\s+/g, " ");
        const script = normalize(shotLines.join(" "));
        if (normalize(shots.map(s => s.line).join(" ")) === script) return { ...chapter, shots };
        const words = narrationTokens(script);
        const seconds = shots.reduce((sum, s) => sum + s.duration, 0);
        let elapsed = 0, start = 0;
        return {...chapter, shots: shots.map((shot, i) => {
          elapsed += shot.duration;
          const end = Math.round(words.length * elapsed / seconds);
          const line = shots.length === shotLines.length ? shotLines[i] : words.slice(start, end).join(" ");
          start = end;
          return {...shot, line};
        })};
      };
      const validate = (value: unknown) => directedChapterSchema.superRefine((plan, ctx) => {
        if (tenSecondClips && (plan.shots.length !== shotAllowance || plan.shots.some(shot => shot.duration !== 10)))
          ctx.addIssue({code:"custom",path:["shots"],message:`Return exactly ${shotAllowance} shots, each with duration 10.`});
        if (chainMode) {
          if (plan.shots.length < (shotGoal?.minimum ?? 2)) ctx.addIssue({code:"custom",path:["shots"],message:`Use at least ${shotGoal?.minimum ?? 2} short clips per chapter; do not collapse the narration into one shot.`});
          const runtime = plan.shots.reduce((sum, shot) => sum + shot.duration, 0);
          const tolerance = Math.max(3, chapterSeconds * 0.25);
          if (Math.abs(runtime - chapterSeconds) > tolerance) ctx.addIssue({code:"custom", path:["shots"], message:`Add or rebalance short shots to cover about ${chapterSeconds} seconds of narration.`});
          try { plan.shots = frameChainChapter(plan, previousBeat as EventDirection | undefined, sceneRecords[0], chainMode, parallelShots === true).shots; }
          catch (error) { ctx.addIssue({code:"custom", path:["shots"], message:error instanceof Error ? error.message : "Invalid frame chain"}); }
        }
        if (independentMixed || freshSpeedArtwork) {
          const sceneIds = new Set([...sceneRecords, ...plan.scenes].map(scene => scene.id));
          for (const [index, shot] of plan.shots.entries()) {
            if (!sceneIds.has(shot.direction.scene_id)) ctx.addIssue({code:"custom",path:["shots",index,"direction","scene_id"],message:"Provide a scene record for this shot"});
            if (shot.transition !== "cut" || shot.direction.continuity !== "independent") ctx.addIssue({code:"custom",path:["shots",index],message:"This mode requires independent cuts"});
          }
        }
        if (plan.shots.length > shotAllowance) ctx.addIssue({code:"custom",path:["shots"],message:"Exceeded shot allowance"});
        const words = (text: string) => text.replace(/\s+/g," ").trim();
        if (words(plan.shots.map(shot => shot.line).join(" ")) !== words(shotLines.join(" "))) ctx.addIssue({code:"custom",path:["shots"],message:"Keep every narration word in its original order"});
      }).safeParse(restoreLines(value));
      const plan = validate(parsed);
      if (!plan.success) {
        const issues = plan.error.issues.slice(0, 3).map(issue => [issue.path.join("."), issue.message].filter(Boolean).join(" ")).join("; ");
        return json({ error: "Chapter validation failed: " + issues + ". No video was submitted." }, 502);
      }
      return json(plan.data);
    }
    if(directing){const plan=directionPlan.safeParse(parsed);if(!plan.success||plan.data.shots.length!==shotLines.length)return json({error:"Director returned an incomplete chapter"},502);return json(plan.data);}
    if (shortFilm) {
      const schema=explainerPlan(count, workerFormat === "whiteboard").superRefine((plan,ctx)=>{
        if(!plan.production)ctx.addIssue({code:"custom",message:"production bible required"});
        const spokenWords = plan.scenes.reduce((total, scene) =>
          total + countSpokenWords(scene.line), 0);
        if (spokenWords < whiteboardWords) ctx.addIssue({code:"custom",path:["scenes"],message:
          `Whiteboard narration is too short (${spokenWords} words). Write at least ${whiteboardWords} spoken words for this batch.`});
        const seen=new Set<string>();
        let previous = context?.recent.at(-1)?.before;
        for(const [i,scene] of plan.scenes.entries()){
          const current = scene.direction?.before;
          if (current && previous && !scene.direction?.reprise && repeatedSetup(previous, current))
            ctx.addIssue({code:"custom",path:["scenes",i,"prompt"],message:"Replace the repeated presentation or camera setup with the mechanism in action, or justify a meaningful callback in reprise."});
          previous = current;
          if (board && /\[\[lead\]\]/i.test(scene.prompt + scene.endPrompt))
            ctx.addIssue({code:"custom",path:["scenes",i,"prompt"],message:"Supply the missing appearance for the recurring role or describe the actual subject directly."});
          const fingerprint=scene.prompt.toLowerCase().replace(/\s+/g," ").trim();
          if(seen.has(fingerprint) && !scene.direction?.reprise)ctx.addIssue({code:"custom",path:["scenes",i,"prompt"],message:"Duplicated composition; stage this beat's distinct event or justify an intentional return"});
          seen.add(fingerprint);
          const d=scene.direction;
          if(!d)ctx.addIssue({code:"custom",path:["scenes",i,"direction"],message:"Provide a complete direction for this scene"});
          else if((d.sound==="silence")!==(!scene.line))ctx.addIssue({code:"custom",path:["scenes",i,"direction","sound"],message:"Sound must match the spoken line"});
          if (workerFormat === "whiteboard" && scene.line && scene.boardCues) {
            const words = spokenTokens(scene.line);
            let cursor = 0;
            if (!scene.boardCues?.length || scene.boardCues.some(cue => {
              const match = findCue(words, cue.phrase, cursor);
              if (!match) return true;
              cursor = match.after;
              return false;
            })) ctx.addIssue({code:"custom",path:["scenes",i,"boardCues"],message:"Cue phrases must quote this scene's narration in order, without overlap"});
          }
          if(format==="kinetic" && (!scene.typography || !scene.line.toLocaleLowerCase().includes(scene.typography.text.toLocaleLowerCase())))ctx.addIssue({code:"custom",path:["scenes",i,"typography"],message:"Typography must quote an exact spoken phrase"});
          if(format==="scientific"){
            const parts=scene.technical?.parts ?? [];
            const ids=new Set(parts.map(part=>part.id));
            if(!scene.technical || ids.size!==parts.length || scene.technical.links.some(link=>!ids.has(link.from)||!ids.has(link.to)))ctx.addIssue({code:"custom",path:["scenes",i,"technical"],message:"Provide uniquely identified diagram parts and valid links"});
          }
          if(format==="parallax" && (!scene.depth || scene.depth.planes[1].height<scene.depth.planes[0].height))ctx.addIssue({code:"custom",path:["scenes",i,"depth"],message:"Provide near and far planes in depth order"});
          if(format==="maps" && (!scene.map || (scene.map.kind==="timeline")!==(d?.treatment==="timeline_reveal")))ctx.addIssue({code:"custom",path:["scenes",i,"map"],message:"Provide a route or timeline matching the treatment"});
          if(format==="data" && (!scene.chart || (d?.sound!=="silence" && !scene.line.includes(scene.chart.cue_phrase))))ctx.addIssue({code:"custom",path:["scenes",i,"chart"],message:"Provide chart and exact spoken cue"});
          if (format === "data" && scene.chart) {
            const { type, series, focal_index: focal } = scene.chart;
            if (!look && type === "donut" && (series.length < 2 || series.some(point => point.value < 0) || !series.some(point => point.value > 0))) {
              ctx.addIssue({code:"custom",path:["scenes",i,"chart","series"],message:"A donut needs at least two nonnegative categories and a positive total"});
            }
            if (focal !== undefined && focal >= series.length) {
              ctx.addIssue({code:"custom",path:["scenes",i,"chart","focal_index"],message:"Use a valid zero-based series index"});
            }
          }
        }
      });
      // Strict provider schemas represent omitted optional fields as null;
      // strip only those optional values before the existing semantic checks.
      const normalizeOptional = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(normalizeOptional);
        if (!value || typeof value !== "object") return value;
        const optional = new Set(["whiteboardLead", "music_brief", "diagram", "boundary", "speaker", "voice", "reprise", "reprise_reason", "unit", "highlight_metric", "focal_index", "dataBeat", "delta_highlight", "color"]);
        return Object.fromEntries(Object.entries(value).filter(([key, item]) => item !== null || !optional.has(key))
          .map(([key, item]) => [key, normalizeOptional(item)]));
      };
      function applyLockedLines(value: unknown) {
        if (!fixedLines || typeof value !== "object" || !value) return value;
        const result = value as { scenes?: { line?: string; direction?: { boundary?: string } }[] };
        if (Array.isArray(result.scenes) && result.scenes.length === count) {
          result.scenes.forEach((scene, i) => {
            if (!scene || typeof scene !== "object") return;
            scene.line = fixedLines[i];
            if (workerFormat === "whiteboard" && body.whiteboardConcepts === true && scene.direction && typeof scene.direction === "object") {
              scene.direction.boundary = "new_scene";
            }
          });
        }
        return value;
      }
      const bindOpening = (value: unknown) => {
        if (!selectedHook?.success || !value || typeof value !== "object") return value;
        const scenes = (value as { scenes?: { prompt?:string; transitionText?:string }[] }).scenes;
        if (!scenes?.[0] || typeof scenes[0].prompt !== "string" || typeof scenes[0].transitionText !== "string") return value;
        const first = scenes[0] as { prompt:string; transitionText:string };
        const frame = selectedHook.data.firstFrame;
        if (!board && !first.prompt.startsWith(frame)) first.prompt = (frame + "\n" + first.prompt).slice(0,2200);
        first.transitionText = (selectedHook.data.timedVisualBeats.map(beat=>beat.visual).join("; ") + ". " + first.transitionText).slice(0,500);
        return value;
      };
      const normalizeDirections = (value: unknown) => {
        const plan = bindOpening(applyLockedLines(normalizeOptional(value)));
        reconcileSceneDirection(plan);
        if (format === "maps") reconcileMaps(plan);
        if (workerFormat === "whiteboard") reconcileWhiteboardCues(plan);
        reconcileVisuals(plan, board, context?.production?.whiteboardLead);
        return plan;
      };
      let result = schema.safeParse(normalizeDirections(parsed));
      if (!result.success) {
        // One planning repair only. No generated media or provider job is replayed.
        const slotReminder = board ? " Recheck cast against both stills and cues. Include a matching pose only for visible people, null for objects and cropped hands." : "";
        messages.push({role:"assistant",content:JSON.stringify(parsed).slice(0,32000)},
          {role:"user",content:`Return the entire corrected plan with exactly ${count} scenes, indexed 1 through ${count}. ${conceptStyle ? "Preserve the explanation" : "Preserve the story"}, facts and narration; re-plan the beats rather than dropping content or duplicating scenes.${slotReminder} Repair these fields: `+JSON.stringify(result.error.issues.slice(0,12))});
        response=await completion();
        if(response instanceof Response)return response;
        result = schema.safeParse(normalizeDirections(response.parsed));
        if(!result.success)return json({error:"The planner could not repair the scene direction: "+result.error.issues.slice(0,3).map(issue=>issue.path.join(".")+" "+issue.message).join("; ")+". No video was submitted."},502);
      }
      let plan = result.data;
      let warnings: string[] = [];
      if (conceptStyle && !fixedLines) {
        const reviewed = await reviseExplainerWriting(plan, draft => explainerWritingChecks(
          draft.scenes.map(scene => scene.line).join("\n\n"),
          { opening: batchStart === 0, language: draft.production?.language },
        ), async feedback => {
          const revision = await completion({ messages: [
            ...messages,
            { role:"assistant", content: JSON.stringify(plan).slice(0, 32000) },
            { role:"user", content:feedback },
          ] });
          if (revision instanceof Response) return undefined;
          const candidate = schema.safeParse(normalizeDirections(revision.parsed));
          if (!candidate.success) return undefined;
          if (format === "data" && !finishDataScenes(pairingBrief, structuredClone(candidate.data.scenes))) return undefined;
          return candidate.data;
        });
        plan = reviewed.draft;
        warnings = reviewed.warnings;
      }
      paceBeats(plan.scenes.flatMap(s=>s.direction ? [s.direction] : []),plannedSeconds);
      const lead = context?.production?.whiteboardLead ?? plan.production?.whiteboardLead;
      if (board && lead && plan.production) {
        plan.production = { ...(context?.production ?? plan.production), whiteboardLead: lead };
        if (!context?.production?.whiteboardLead) Object.assign(plan.scenes[0], { production: plan.production });
      }
      const history=[...(context?.recent ?? [])];
      const cast=new Map(Object.entries(context?.voices ?? {}));
      for(const scene of plan.scenes){
        const beat=scene.direction;
        if (!beat) return json({error:"Scene direction is missing"},502);
        if (fixedLines) {
          delete beat.voice;
          delete beat.emotion;
        } else if(beat.speaker && beat.voice){
          beat.voice=cast.get(beat.speaker) ?? beat.voice;
          cast.set(beat.speaker,beat.voice);
        }else delete beat.voice;
        beat.treatment=resolveTreatment(workerFormat,beat,history);
        if(format==="maps"&&scene.map)scene.map.kind=beat.treatment==="timeline_reveal"?"timeline":"route";
        history.push(beat);
        const bible=context?.production ?? plan.production;
        if (!bible) return json({error:"Production context is missing"},502);
        const world= ["illustrated","silhouette","comic","papercut"].includes(workerFormat) ? bible.world : bible.style+". "+bible.world;
        if (workerFormat !== "whiteboard") {
          const continuity=world.slice(0,550)+" Setting: "+beat.location+". Subject: "+beat.subject+". ";
          const opening = beat.before.replace(/^\[(?:person|group|recurring|hands|objects) · [^\]]+\] /u,"");
          scene.prompt=(continuity+opening+". "+scene.prompt).slice(0,2200);
          scene.endPrompt=(continuity+beat.after+". "+scene.endPrompt).slice(0,1100);
        }
      }

      if (look) for (const scene of plan.scenes) {
        scene.visual_mode = "chart";
        delete scene.dataBeat;
      }
      if(format==="data" && !finishDataScenes(pairingBrief,plan.scenes))return json({error:"Data plan contains an incomplete comparison or a missing spoken cue."},502);
      // A look's own fallback replaces the legacy shape checks for its scenes.
      if (look) for (const scene of plan.scenes) if (scene.chart) scene.chart.type = fitDataLook(scene.chart, look);
      return json(warnings.length ? { ...plan, warnings } : plan);
    }
    if (characterScript === true) {
      const schema = characterScriptPlan(characterWordLimit);
      let candidate = parsed;
      let result = schema.safeParse(candidate);
      if (!result.success) {
        messages.push({ role: "assistant", content: JSON.stringify(parsed).slice(0, 32000) }, { role: "user", content:
          `Rewrite the complete script to fit the ${characterSeconds}-second runtime with at most ${characterWordLimit} spoken words. Keep spoken narration and any requested performance cues in each section's text string, preserve the story and requested language, and return the entire JSON. Errors: ` + JSON.stringify(result.error.issues.slice(0, 6)) });
        response = await completion();
        if (response instanceof Response) {
          if (!characterScriptPlan(Infinity).safeParse(candidate).success) return response;
        } else candidate = characterScriptPlan(Infinity).safeParse(response.parsed).success ||
          !characterScriptPlan(Infinity).safeParse(candidate).success ? response.parsed : candidate;
        result = schema.safeParse(candidate);
      }
      const structural = characterScriptPlan(Infinity).safeParse(candidate);
      if (!structural.success) return json({error:"The writer returned malformed script sections. No video was submitted."},502);
      const sections = selectedHook?.success ? lockOpening(structural.data.sections,selectedHook.data.openingNarration) : structural.data.sections;
      const wordCount = sections.reduce((total, section) => total + countSpokenWords(section.text), 0);
      const characters = sections.map(s => s.text).join(" ").length;
      const neededSeconds = result.success && wordCount <= characterWordLimit ? characterSeconds! : Math.ceil(wordCount / 2 / 5) * 5;
      if (characters > 20000 || neededSeconds > 1800) return json({error:"The written story exceeds the 30-minute or 20,000-character limit. Shorten the brief. No video was submitted."},502);
      const adjustedSeconds = Math.max(characterSeconds!, neededSeconds);
      const retention = selectedHook?.success ? retentionSchema.safeParse((candidate as {retention?:unknown}).retention) : undefined;
      return json({sections,adjustedSeconds,wordCount,autoAdjusted:adjustedSeconds > characterSeconds!,
        ...(retention?.success ? {retention:retention.data} : {})});
    }
    if (selectedHook?.success && !directing && !shortFilm) {
      const draft = parsed as {retention?:unknown};
      const retention = retentionSchema.safeParse(draft.retention);
      if (retention.success) draft.retention = retention.data;
      else delete draft.retention;
    }
    return json(parsed);
  } catch (e) {
    return json({ error: String((e as Error).message) }, 500);
  }
});

function fitWhiteboardAction(value: unknown) {
  if (typeof value !== "string") return "";
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= whiteboardActionLimit) return text;
  const head = text.slice(0, whiteboardActionLimit).replace(/[\uD800-\uDBFF]$/u, "");
  const boundary = head.lastIndexOf(" ");
  // A distant space can precede the entire clue in scripts without word spacing.
  return !/\s/u.test(text.charAt(whiteboardActionLimit)) && boundary >= head.length - 24
    ? head.slice(0, boundary)
    : head.trimEnd();
}

// Keep compact shot history in the existing physical composition field. The
// provider-only visual record is stripped by explainerPlan before persistence.
function repeatedSetup(previous: string, current: string) {
  const key = (value: string) => value.match(/^\[(?:person|group|recurring|hands|objects) · [^\]]+\]/u)?.[0]
    .normalize("NFKC").toLowerCase().trim();
  const last = key(previous), next = key(current);
  return !!last && !!next && (last === next || (last.endsWith(" · presenting]") && next.endsWith(" · presenting]")));
}

function reconcileVisuals(plan: any, board: boolean, savedLead?: z.infer<typeof whiteboardLead>) {
  if (!Array.isArray(plan?.scenes)) return;
  const lead = savedLead ?? plan.production?.whiteboardLead;
  if (savedLead && plan.production && typeof plan.production === "object") plan.production.whiteboardLead = savedLead;
  for (const scene of plan.scenes) {
    if (!scene || typeof scene.prompt !== "string") continue;
    const visual = scene.visual;
    if (!visual) continue; // Previous provider shape and saved directions.
    let type = visual.subjectType;
    if (board) {
      const clean = (value: string) => value
        .replace(/^An object-only cutaway with no human figures\.\s*/i, "")
        .replace(/^Lead human subject:.*?draw the new action and composition\.\s*/is, "")
        .trim();
      scene.prompt = clean(scene.prompt);
      if (typeof scene.endPrompt === "string") scene.endPrompt = clean(scene.endPrompt);
      // Audit the actual cast after composition, independently of the intended
      // subject. Verbatim excerpts work without a language-specific noun list.
      if (Array.isArray(scene.visiblePeople)) {
        const visible = scene.visiblePeople.filter((excerpt: unknown) =>
          typeof excerpt === "string" && excerpt.trim() && scene.prompt.includes(excerpt.trim()));
        if (visible.length > 1) type = "group";
        else if (visible.length && type !== "group") type = "person";
        else if (!visible.length && type !== "hands") type = "objects";
      }
      // Only an explicit role anchor can bind this still to the locked identity.
      const anchor = /\[\[lead\]\]/i;
      if (anchor.test(scene.prompt)) type = "recurring";
      else if (type === "recurring") type = "person";
      if (type === "recurring" && lead?.appearance) {
        const bind = (value: string) => value.replace(/\[\[lead\]\]/gi, () => lead.name + " (" + lead.appearance + ")");
        scene.prompt = bind(scene.prompt).slice(0,2200);
        if (typeof scene.endPrompt === "string") scene.endPrompt = bind(scene.endPrompt).slice(0,1100);
        if (Array.isArray(scene.boardCues)) for (const cue of scene.boardCues) {
          if (typeof cue?.subject === "string") cue.subject = cue.subject.replace(/\[\[lead\]\]/gi, () => lead.name).slice(0,350);
        }
      }
      // The still is authoritative. Never append an independent motion instruction.
      const pose = fitWhiteboardAction(scene.whiteboardAction);
      scene.whiteboardAction = ["person","group","recurring"].includes(type)
        ? (pose.length >= whiteboardActionMinimum && scene.prompt.includes(pose) ? pose :
          [scene.prompt,scene.direction?.before].map(fitWhiteboardAction).find(s => s.length >= whiteboardActionMinimum) ?? null)
        : null;
    }
    const beat = scene.direction;
    if (typeof beat?.before === "string" && typeof visual.device === "string" && typeof visual.framing === "string") {
      const compact = (v: string) => v.replace(/[\[\]\n]/g," ").trim().slice(0,55);
      beat.before = ('[' + type + ' · ' + compact(visual.device) + ' · ' + compact(visual.framing) + (visual.presenting ? ' · presenting' : '') + '] ' + beat.before).slice(0,350);
    }
  }
}

// Repair whiteboard drawing cues locally so a paraphrased, reordered or tagged cue never blocks a plan.
function reconcileWhiteboardCues(plan: any) {
  if (!plan || !Array.isArray(plan.scenes)) return;
  for (const scene of plan.scenes) {
    if (!scene || typeof scene !== "object" || typeof scene.line !== "string" || !Array.isArray(scene.boardCues)) continue;
    const cues = scene.boardCues.filter((cue: any) => cue && typeof cue.phrase === "string");
    if (cues.length !== scene.boardCues.length) continue;
    const fixed = reconcileBoardCues(scene.line, cues);
    if (fixed) scene.boardCues = fixed; else if (scene.line.trim()) delete scene.boardCues;
  }
}

// Align map kind with treatment and supply a minimal two-point path when a scene omits its map.
function reconcileMaps(plan: any) {
  if (!plan || !Array.isArray(plan.scenes)) return;
  for (const scene of plan.scenes) {
    if (!scene || typeof scene !== "object") continue;
    const timeline = scene.direction?.treatment === "timeline_reveal";
    const kind = timeline ? "timeline" : "route";
    const pts = Array.isArray(scene.map?.points) ? scene.map.points.filter((p: any) => p && typeof p.x === "number" && typeof p.y === "number").map((p: any) => ({ ...p, label: String(p.label ?? "").trim().slice(0, 48) || "Point", x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) })).slice(0, 8) : [];
    if (pts.length >= 2) { scene.map = { ...scene.map, kind, points: pts }; continue; }
    const from = String(scene.direction?.location ?? scene.label ?? "Start").trim().slice(0, 48) || "Start";
    const to = String(scene.label ?? scene.direction?.subject ?? "Destination").trim().slice(0, 48) || "Destination";
    scene.map = { kind, points: [{ label: from, x: 0.25, y: 0.55 }, { label: to === from ? "Next" : to, x: 0.75, y: 0.45 }] };
  }
}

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
