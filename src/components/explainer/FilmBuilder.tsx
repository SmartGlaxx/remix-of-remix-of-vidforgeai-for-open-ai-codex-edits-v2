import { generateNarration } from "@/lib/generateNarration";
import AdaptiveVideo from "@/components/common/VideoViewport";
import { narrationEmotions, type NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { whiteboardTransitionModes } from "./whiteboardTransitions.mjs";
import { arrangeScenes, boardDescription, previousPlate } from "./sceneEditing.mjs";
import { WhiteboardStylePicker } from "./WhiteboardStylePicker";
import { getWhiteboardStyle } from "./whiteboardStyles.mjs";
import { HandSelect } from "./HandSelect";
import type { HandTone } from "./drawingHand";
import { referenceOptions, sceneArtPrompt } from "./formatArt.mjs";
import { VoiceSettings, defaultVoice } from "./VoiceSettings";
import { CaptionSettings } from "./CaptionSettings";
import { defaultCaptions } from "./captions";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { renderFilm, type FilmScene } from "./renderFilm";

import { artDirections, type StoryFormat } from "./sceneStyles";

const wordTimingSchema = z.array(z.object({ word:z.string(), start:z.number().nonnegative(), end:z.number().nonnegative() }));
const sceneSchema = z.object({
  boardCues:z.array(z.object({ phrase:z.string(), subject:z.string(), focus:z.tuple([z.number(),z.number()]) })).max(5).optional(),
  boardTransition:z.enum(whiteboardTransitionModes).optional(),
  whiteboardAction:z.string().nullable().optional(),
  wordTimings:wordTimingSchema.optional(),
  srt:z.string().optional(),
  direction:z.object({boundary:z.enum(["same_shot","camera_cut","new_scene","time_passage"]).optional(),purpose:z.string(),subject:z.string(),location:z.string(),before:z.string(),after:z.string(),treatment:z.string(),focus:z.tuple([z.number(),z.number()]),destination:z.tuple([z.number(),z.number()]),seconds:z.number().positive(),voice:z.string().optional(),sound:z.enum(["speech","silence"]),emotion:z.enum(narrationEmotions).optional()}).optional(),
  cameraRange:z.object({source:z.number(),from:z.number(),to:z.number(),direction:z.any()}).optional(),
  technical:z.object({title:z.string(),parts:z.array(z.object({id:z.string(),label:z.string(),x:z.number(),y:z.number(),shape:z.enum(["circle","box","blade","gear","pipe","vessel"])})),links:z.array(z.object({from:z.string(),to:z.string()}))}).optional(),
  depth:z.object({planes:z.tuple([z.object({kind:z.enum(["ridge","architecture","foliage"]),color:z.string(),height:z.number(),offset:z.number()}),z.object({kind:z.enum(["ridge","architecture","foliage"]),color:z.string(),height:z.number(),offset:z.number()})])}).optional(),
  typography:z.object({text:z.string()}).optional(),map:z.object({kind:z.enum(["route","timeline"]),points:z.array(z.object({label:z.string(),x:z.number(),y:z.number()}))}).optional(),
  line: z.string().trim().max(600), prompt: z.string().trim().min(1).max(2200),
  label: z.string().trim().min(1).max(100),
  diagram: z.object({kind:z.enum(["flow","comparison","sequence"]), labels:z.array(z.string().min(1).max(32)).length(3)}).optional(),
  endPrompt: z.string().optional(), transitionText: z.string().optional(), endImage:z.string().url().optional(),
  dataBeat:z.object({ carry_forward:z.boolean(), cue_phrase:z.string(), operations:z.array(z.any()),
    purpose:z.string(), before:z.string(), during:z.string(), after:z.string(), pause_seconds:z.number().nonnegative() }).optional(),
  chart:z.object({type:z.enum(["bar","line","comparison","metric_counter","donut"]),title:z.string(),unit:z.string().optional(),highlight_metric:z.string().optional(),focal_index:z.number().int().nonnegative().optional(),cue_phrase:z.string(),series:z.array(z.object({label:z.string(),value:z.number()})).min(1)}).optional(),
  image: z.string().url().optional(),
  audio: z.string().url().optional(), job_id: z.string().optional(), endpoint_id: z.string().optional(),
});
const draftSchema = z.object({brief: z.string(), warnings: z.array(z.string()).optional(), whiteboardStyle: z.string().optional(), production:z.object({style:z.string(),world:z.string()}).optional(), scenes: z.array(sceneSchema).length(6)});
const scenePlanSchema = z.object({
  warnings: z.array(z.string()).optional(),
  scenes: z.array(sceneSchema.pick({boardCues:true,boardTransition:true,whiteboardAction:true,direction:true,technical:true,depth:true,typography:true,map:true,line: true, prompt: true, label: true, chart:true,dataBeat:true, diagram: true,endPrompt:true,transitionText:true})).length(6),
});
const plannerDeploymentError = "The deployed script function needs the Explainer update. Deploy generate-script from the latest main branch, then retry.";
type Draft = {brief: string; warnings?: string[]; whiteboardStyle?: string; production?: {world?:string;style?:string}; scenes: FilmScene[]};

function load(key: string): Draft {
  try { return draftSchema.parse(JSON.parse(localStorage.getItem(key) || "")) as Draft; }
  catch { return {brief: "", scenes: []}; }
}

async function invoke(name: string, body: Record<string, unknown>, signal: AbortSignal) {
  signal.throwIfAborted();
  const {data, error} = name === "generate-speech"
    ? {data: await generateNarration(body as Record<string, unknown> & {text:string}, undefined, signal), error: null}
    : await supabase.functions.invoke(name, {body, signal});
  signal.throwIfAborted();
  if (error || data?.error) {
    const payload = await error?.context?.json?.().catch(() => null);
    const message = data?.error || payload?.error || error?.message || "Request failed.";
    if (name === "generate-script" && message === "Missing title") {
      throw new Error(plannerDeploymentError);
    }
    throw new Error(message);
  }
  return data;
}

type FormatChoice = StoryFormat | "auto";

function selectFormat(topic: string): StoryFormat {
  return /\b(chart|compare|comparison|compound|interest|percent|percentage|budget|formula|calculate|calculation|step.by.step|diagram|cycle)\b/i.test(topic)
    ? "whiteboard" : "illustrated";
}

export default function FilmBuilder({ format = "illustrated", whiteboardStyle }: { format?: FormatChoice; whiteboardStyle?: string }) {
  const { user } = useAuth();
  return user ? <Builder format={format} initialWhiteboardStyle={whiteboardStyle} key={user.id+format} storageKey={"genvast.film." + user.id + (format==="illustrated"?"":"."+format)}/> : null;
}

function Builder({storageKey,format: choice,initialWhiteboardStyle}: {storageKey: string;format:FormatChoice;initialWhiteboardStyle?:string}) {
  const [selected,setSelected]=useState(0);
  const [draft, setDraft] = useState(() => load(storageKey));
  const [brief, setBrief] = useState(draft.brief);
  const [whiteboardStyle, setWhiteboardStyle] = useState(() => getWhiteboardStyle(draft.whiteboardStyle).id);
  const style = getWhiteboardStyle(initialWhiteboardStyle ?? whiteboardStyle).id;
  const automatic = choice === "auto";
  const format = automatic ? selectFormat(brief) : choice;
  const [status, setStatus] = useState("");
  const [captions,setCaptions]=useState(defaultCaptions);
  const [hand,setHand]=useState<HandTone>("white");
  const [voice,setVoice]=useState(defaultVoice);
  const [emotion,setEmotion]=useState<NarrationEmotion>("neutral");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{url: string; ext: string; subtitles?:string}>();
  const task = useRef<AbortController>();
  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  async function run(render: boolean) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const signal = controller.signal;
    setBusy(true);
    try {
      async function finish(scenes: FilmScene[]) {
        setStatus("Rendering. Keep this tab visible for one minute.");
        let subtitles:string|undefined;
        arrangeScenes(scenes,format);
        const blob = await renderFilm(scenes.map((scene,i)=>({...scene,
          ...(format === "whiteboard" && { whiteboardStyle: style }),
          drawingHand:hand,drawingVoice:scene.direction?.voice ?? voice,previousPlate:previousPlate(scenes,i)})), sec => setStatus("Rendering " + sec + " / 60 seconds. Keep this tab visible."), signal, format,60,captions,text=>{ subtitles=text; });
        signal.throwIfAborted();
        setResult({url: URL.createObjectURL(blob), subtitles, ext: blob.type.includes("mp4") ? "mp4" : "webm"});
        setStatus("Your film is ready.");
      }
      if (render) {
        await finish(draft.scenes);
        return;
      }
      const film = structuredClone(draft);
      function save() {
        signal.throwIfAborted();
        setDraft(structuredClone(film));
        localStorage.setItem(storageKey, JSON.stringify(film));
      }
      if (format === "whiteboard" && getWhiteboardStyle(film.whiteboardStyle).id !== style) {
        setResult(undefined);
        for (const scene of film.scenes) {
          delete scene.image;
          delete scene.endImage;
        }
      }
      if (format === "whiteboard") film.whiteboardStyle = style;
      if (film.brief !== brief.trim() || !film.scenes.length) {
        setStatus("Planning six scenes…");
        const response = await invoke("generate-script", {explainerBrief: brief.trim(), ...(emotion !== "neutral" && {defaultEmotion:emotion}), ...(format==="illustrated"?{}:{format})}, signal);
        if (Array.isArray(response?.sections) && !response?.scenes) {
          throw new Error(plannerDeploymentError);
        }
        const plan = scenePlanSchema.safeParse(response);
        if (!plan.success) throw new Error("The planner returned an incomplete scene list. Click Generate film to try again.");
        film.scenes = plan.data.scenes as FilmScene[];
        film.warnings = plan.data.warnings;
        film.production = response.production;
        film.brief = brief.trim();
        setResult(undefined);
        save();
      }
      arrangeScenes(film.scenes,format);
      for (const [i, scene] of film.scenes.entries()) {
        const shared=scene.boardRange ?? scene.cameraRange;
        if(shared && shared.source<i && !scene.image) scene.image=film.scenes[shared.source].image;
        if (!scene.image && !(format==="data" && scene.chart) && !(format==="scientific" && scene.technical)) {
          setStatus("Illustrating scene " + (i+1) + " of 6…");
          const image = await invoke("generate-visual", {format,...(format === "whiteboard" ? {whiteboard_style:style} : {}),...referenceOptions(format,film.scenes,i),image_quality:"low",index:i, use_prompt_as_is:true, aspect_ratio:"16:9", prompt:sceneArtPrompt(format,artDirections[format],"",film.production,format==="whiteboard"?boardDescription(film.scenes,i):scene.prompt,style)}, signal);
          scene.image = z.string().url().parse(image.image_url);
          save();
        }
        if(!scene.cameraRange && !(format==="data" && scene.chart) && !["whiteboard","scientific","parallax"].includes(format) && scene.endPrompt && !scene.endImage){
          setStatus("Illustrating the ending of scene " + (i+1) + "…");
          const end=await invoke("generate-visual",{format,...(format === "whiteboard" ? {whiteboard_style:style} : {}),...referenceOptions(format,film.scenes),image_quality:"low",index:i,use_prompt_as_is:true,aspect_ratio:"16:9",prompt:sceneArtPrompt(format,artDirections[format],"",film.production,"Same scene and cast. Opening: "+scene.prompt+" Ending: "+scene.endPrompt)},signal);
          scene.endImage=z.string().url().parse(end.image_url); save();
        }
        for (let poll = 0; !scene.audio && scene.direction?.sound!=="silence"; poll++) {
          if (poll >= 12) throw new Error("Voice generation is still queued. Resume to check again.");
          setStatus("Narrating scene " + (i+1) + " of 6…");
          const narrator = /^eleven_[A-Za-z0-9_-]+$/.test(scene.direction?.voice ?? "") ? scene.direction!.voice : voice;
          const speech = await invoke("generate-speech", {text:scene.line, voice:narrator,
            emotion:scene.direction?.emotion ?? emotion, ...(["whiteboard","data"].includes(format) ? { word_timing:true } : {}), job_id:scene.job_id, endpoint_id:scene.endpoint_id}, signal);
          if (speech.status === "processing" && speech.job_id) {
            scene.job_id = speech.job_id;
            scene.endpoint_id = speech.endpoint_id;
          } else {
            scene.audio = z.string().url().parse(speech.audio_url);
            if (format === "whiteboard" || format === "data") {
              const timing = wordTimingSchema.safeParse(speech.wordTimings);
              if (timing.success) scene.wordTimings = timing.data.map(({ word, start, end }) => ({ word, start, end }));
              if (typeof speech.srt === "string") scene.srt = speech.srt;
            }
            delete scene.job_id;
          }
          save();
        }
      }
      if (automatic) await finish(film.scenes);
      else setStatus("All six scenes are ready to render.");
    } catch (error) {
      if (!signal.aborted) setStatus(error instanceof Error ? error.message : "Generation failed. Try again.");
    } finally { task.current = undefined; setBusy(false); }
  }

  const sameStyle = format !== "whiteboard" || getWhiteboardStyle(draft.whiteboardStyle).id === style;
  const resume = sameStyle && draft.brief === brief.trim() && draft.scenes.length > 0;
  const ready = resume && draft.scenes.length === 6 && draft.scenes.every(s => (s.audio || s.direction?.sound==="silence") && (format==="data" && s.chart || format==="scientific" && s.technical || s.image && (s.cameraRange || ["whiteboard","parallax"].includes(format) || !s.endPrompt || s.endImage)));
  return <section className="explainer-panel space-y-4"><VoiceSettings value={voice} onChange={setVoice} emotion={emotion} onEmotionChange={setEmotion} disabled={busy || draft.scenes.some(scene=>!!scene.audio || !!scene.job_id)}/><CaptionSettings value={captions} onChange={setCaptions}/>
    {format==="whiteboard" && <HandSelect value={hand} onChange={setHand} voice={voice}/>}
    {format==="whiteboard" && initialWhiteboardStyle === undefined &&
      <fieldset disabled={busy}><WhiteboardStylePicker value={style} onChange={setWhiteboardStyle}/></fieldset>}
    <h2 className="text-2xl font-semibold">Create a one-minute explainer</h2>
    <label htmlFor="film-brief">{automatic ? "What should your video explain?" : "Video brief"}</label>
    <Textarea id="film-brief" placeholder="Describe your story, audience and what you want them to see…" value={brief} disabled={busy} maxLength={5000} onChange={e => setBrief(e.target.value)}/>
    {automatic && <p className="text-sm text-muted-foreground">{brief.trim() ? (format === "whiteboard" ? "Whiteboard / Hand Reveal" : "Illustrated Stories") + " · " : ""}1 minute · 6 narrated scenes. Generation uses your connected services. Keep this tab open through export.</p>}
    <Button disabled={busy || !brief.trim()} onClick={() => run(ready)}>{automatic ? (busy ? "Creating explainer…" : ready ? "Export again" : resume ? "Resume explainer" : "Create explainer") : ready ? "Render video" : resume ? "Resume generation" : "Generate film"}</Button>
    <p role="status">{status}</p>
    {resume && !!draft.warnings?.length && <ul className="space-y-1 text-xs text-muted-foreground" aria-label="Narration notes">
      {draft.warnings.map(warning => <li key={warning}>{warning}</li>)}
    </ul>}
    {!!draft.scenes.length && <section className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
      <div className="space-y-2"><label className="text-sm">Storyboard scene <select className="rounded border bg-background px-2 py-1" value={selected} onChange={e=>setSelected(Number(e.target.value))}>{draft.scenes.map((s,i)=><option key={i} value={i}>{i+1} · {s.label}</option>)}</select></label>
      <p className="text-sm">{draft.scenes[selected].line}</p><p className="text-xs text-muted-foreground">{draft.scenes[selected].transitionText}</p></div>
      <div className="flex gap-2">{[draft.scenes[selected].image,draft.scenes[selected].endImage].map((url,i)=>url && <figure key={i} className="min-w-0 flex-1"><img className="aspect-video w-full rounded-md object-cover" src={url} alt={i?"Ending illustration":"Scene illustration"}/><figcaption className="text-xs text-muted-foreground">{i?"End frame":format==="whiteboard"?"Artwork":"Start frame"}</figcaption></figure>)}</div>
    </section>}
    {result && <><AdaptiveVideo src={result.url} controls playsInline className="w-full rounded-xl"/><a className="underline" href={result.url} download={"explainer."+result.ext}>Download video</a>{result.subtitles && <a download="subtitles.srt" href={"data:text/plain;charset=utf-8,"+encodeURIComponent(result.subtitles)}>Download SRT</a>}</>}
  </section>;
}
