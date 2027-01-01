import { MonetizationReminder } from "@/components/social/MonetizationCheck";
import { preferredPlatform } from "@/components/social/monetizationPreference";
import type { MonetizationPlatform } from "../../../supabase/functions/_shared/monetizationPlatforms";
import HookQualityReport from "./HookQualityReport";
import HookCheck from "./HookCheck";
import { useProductionHooks, type ProductionHookDraft } from "./useProductionHooks";
import { candidateFromSpec } from "../../../supabase/functions/_shared/hookPlanning";
import { checkWrittenPayoff, type HookPlan, type HookReport } from "../../../supabase/functions/_shared/hookIntelligence";
import { lockOpening, productionChapterAnchors } from "../../../supabase/functions/_shared/productionHooks";
import VideoDurationPicker, { CustomVideoDuration, useVideoDuration } from "./VideoDurationPicker";
import AdaptiveVideo from "@/components/common/VideoViewport";
import { countSpokenWords } from "../../../supabase/functions/_shared/narrationPerformance";
import { VoiceSettings, defaultVoice, narrationVoice } from "./VoiceSettings";
import type { NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { animationDensities, mixedBudget, type FilmImage, type FilmStyle } from "../../../supabase/functions/_shared/characterCreative";
import { assembleScript } from "../../../supabase/functions/_shared/spokenScript";
import { NARRATION_FPS } from "../../../supabase/functions/_shared/narratedCuts";
import CharacterVideoHistory from "./CharacterVideoHistory";
import CharacterFilmEditor, { type EditableTake } from "./CharacterFilmEditor";
import { CaptionTrack, ClosedCaptionToggle } from "./ClosedCaptions";
import { timedCues, toSrt } from "./closedCaptions";
import CharacterImageStylePicker from "./CharacterImageStylePicker";
import { characterImageStyle, type CharacterImageStyleId } from "../../../supabase/functions/_shared/characterImageStyles";
import FallbackNotice from "./FallbackNotice";
import ShotBoard from "./ShotBoard";
import { referencePng } from "./referencePng";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Film, Loader2, Pause, Play, RefreshCw, Upload, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { defaultParallelShots } from "../../../supabase/functions/_shared/filmLimits";
import { MIN_FILM_SECONDS, filmPresets, planCharacterFilm } from "../../../supabase/functions/_shared/characterFilmPlan";
import { ESTIMATED_COST, imageError } from "../../../supabase/functions/character-animation/contract";
import { automaticBudget, openingImageEstimate, singleOpening, type Preparation, type SceneRecord, type EventDirection, type FrameCheck } from "../../../supabase/functions/_shared/automaticDirection";
import ProductionProgress from "./ProductionProgress";
import { clipProductionProgress } from "./productionProgress";

type Shot = { fallback?:string; direction?:EventDirection;frame_check?:FrameCheck;board_start_path?:string;board_end_path?:string; id: string; index: number; chapter: number; duration: number; line: string; purpose: string; visual: string; action: string; transition: "cut" | "continue"; state: string; error: string | null; video_path: string | null; video_url?: string | null };
type Chapter = { key: string; indices: number[]; state: string; error?: string };
type Film = { hook_plan?:HookPlan; cap_cents?:number; reserved_cents?:number; asset_paths?:FilmImage[]; planned_seconds?:number; preparation?:Preparation;scenes?:SceneRecord[]; id: string; state: string; seconds: number; script: string; audio_mode: string; image_path: string; estimated_usd: number; final_video_url: string | null; final_video_path?: string | null; music_path?: string | null; error: string | null; mismatch: boolean; spoken_seconds: number; narration: { chapter: number; path: string; seconds: number }[]; chapters: Chapter[] };
type View = { hook_check?:{state:string;report?:HookReport}; film: Film; shots: Shot[]; takes?: EditableTake[]; progress: { running?:number; queued?:number; completed?:number; clips?:number; eta?:number|null; ceiling?:number; saved: number; total: number; chapter: number; chapters: number; phase: string } };

const hosts = [
  { id: "studio", name: "Studio presenter", image: "/explainer/studio-host.webp" },
  { id: "ledger", name: "Finance storyteller", image: "/explainer/scene-0.webp" },
] as const;

const presets = filmPresets.map(seconds => [seconds < 60 ? `${seconds} seconds` : `${seconds / 60} ${seconds === 60 ? "minute" : "minutes"}`, seconds] as const);
const shotLabels: Record<string, string> = { pending: "Waiting", submitting: "Submitting", checking: "Checking", queued: "Queued", generating: "Generating", saving: "Saving", ready: "Saved", failed: "Failed", save_failed: "Save failed" };

async function call(body: object) {
  const { data, error } = await supabase.functions.invoke("character-film", { body });
  if (error) {
    let message = error.message;
    try { message = (await error.context.json()).error ?? message; } catch { /* Keep the transport message. */ }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data as View;
}

export default function CharacterFilm({simple=false, initialPlatform}:{simple?:boolean; initialPlatform?:MonetizationPlatform}={}) {
  const { user } = useAuth();
  return user ? <Builder simple={simple} initialPlatform={initialPlatform} key={user.id} owner={user.id} /> : null;
}

function Builder({ owner,simple,initialPlatform }: { owner: string; simple:boolean; initialPlatform?: MonetizationPlatform }) {
  const [platform, setPlatform] = useState(() => initialPlatform ?? (!simple ? preferredPlatform(owner) : undefined));
  const publishingTarget = platform ? {monetizationPlatform: platform} : {};
  const [view, setView] = useState<View>();
  const preference = `film-host-${owner}`;
  const [host, setHost] = useState(() => hosts.find(h => h.id === localStorage.getItem(preference)) ?? hosts[0]);
  const [image, setImage] = useState<string>(simple ? "" : host.image);
  const [style, setStyle] = useState<FilmStyle>("animated");
  const [density, setDensity] = useState<number>(20);
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageStyle, setImageStyle] = useState<CharacterImageStyleId>();
  const selectedImageStyle = style === "talking" ? undefined : imageStyle;
  const [assets, setAssets] = useState<FilmImage[]>([]);
  const [path, setPath] = useState("");
  const [script, setScript] = useState("");
  const [topic, setTopic] = useState("");
  const [hookDraft,setHookDraft] = useState<ProductionHookDraft>();
  const [prompt, setPrompt] = useState("");
  const [parallel,setParallel] = useState("");
  const [cap,setCap] = useState("");
  const duration = useVideoDuration(30, MIN_FILM_SECONDS);
  const { seconds, setSeconds } = duration;
  const [narrator,setNarrator] = useState(defaultVoice);
  const [emotion,setEmotion] = useState<NarrationEmotion>("neutral");
  const [audioMode, setAudioMode] = useState<"native" | "uploaded">("native");
  const [busy, setBusy] = useState("");
  const scriptController = useRef<AbortController | null>(null);
  const [captions,setCaptions]=useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [hookEditShot,setHookEditShot] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);
  const narrationInput = useRef<HTMLInputElement>(null);
  const polling = useRef<number>();

  const brief = [topic.trim(),prompt.trim()].filter(Boolean).join("\nCreative direction: ");
  const matchesSavedScript = view && (script.trim() ? script.trim() === view.film.script.trim() :
    (view.film.preparation?.topic ?? "") === topic.trim() && (view.film.preparation?.prompt ?? "") === prompt.trim());
  const activeText = script || (matchesSavedScript ? view.film.script : "");
  const savedPlan = matchesSavedScript && view.film.hook_plan && activeText
    ? checkWrittenPayoff(view.film.hook_plan,activeText) : undefined;
  const hooks = useProductionHooks({
    draft:hookDraft ?? (savedPlan ? {plan:savedPlan} : undefined),save:setHookDraft,
    brief,format:"character",seconds,platform,text:activeText,
    hasAssets:!!view?.shots.some(shot=>shot.board_start_path || shot.video_url),
    replace:(plan,prior)=>setScript(lockOpening([{text:activeText}],plan.selected.openingNarration,prior?.selected.openingNarration)[0].text),
  });
  const adjustedFilm = useRef<string>();
  const deletedFilm = useRef<string>();
  const load = useCallback(async (id: string) => {
    const next = await call({ action: "status", id });
    if (deletedFilm.current !== id) {
      setView(next);
      if (next.film.preparation?.auto_adjusted_seconds && adjustedFilm.current !== id) {
        adjustedFilm.current = id;
        setSeconds(current => current === next.film.preparation?.requested_seconds ? next.film.seconds : current);
      }
    }
  }, [setSeconds]);

  function historyChanged(id: string, action: "retry" | "delete") {
    if (view?.film.id !== id) return;
    if (action === "retry") {
      void load(id).catch(e => setError(e.message));
      return;
    }
    deletedFilm.current = id;
    setView(undefined);
    setError("");
    const url = new URL(window.location.href);
    if (url.searchParams.get("film") === id) {
      url.searchParams.delete("film");
      window.history.replaceState(null, "", url);
    }
  }

  // A planned film is restored from the backend, so closing or refreshing the tab never loses it.
  useEffect(() => {
    (async () => {
      setBusy("Loading");
      try {
        const filmId = new URLSearchParams(window.location.search).get("film");
        const pending = localStorage.getItem(`film-create-${owner}`);
        if (simple && !filmId && !pending) return;
        const first = await call(filmId ? { action: "status", id: filmId } : pending ? JSON.parse(pending) : { action: "prepare" });
        if(pending&&!filmId)localStorage.removeItem(`film-create-${owner}`);
        setView(first); setScript(first.film.preparation?.topic || first.film.preparation?.prompt ? "" : first.film.script); setTopic(first.film.preparation?.topic ?? ""); setPrompt(first.film.preparation?.prompt ?? ""); setSeconds(first.film.seconds); setEmotion(first.film.preparation?.voice_emotion ?? "neutral"); setNarrator(narrationVoice(first.film.preparation?.narrator_voice)); setAudioMode(first.film.audio_mode as "native" | "uploaded");
        setParallel(first.film.preparation?.maxParallelShots?.toString() ?? "");
        setCap(first.film.cap_cents ? (first.film.cap_cents/100).toFixed(2) : "");
        setStyle(first.film.preparation?.style ?? "animated");
        setDensity(first.film.preparation?.animation_density ?? 20);
        setImagePrompt(first.film.preparation?.image_prompt ?? "");
        setImageStyle(characterImageStyle(first.film.preparation?.image_style)?.id);
        setAssets(first.film.asset_paths ?? []);
        if (first.film.image_path && !first.film.image_path.includes("awaiting-illustration")) {
          if (!first.film.preparation?.auto_reference) setPath(first.film.image_path);
          const { data } = await supabase.storage.from("character-inputs").createSignedUrl(first.film.image_path, 3600);
          if (data?.signedUrl) setImage(data.signedUrl);
        }
      } catch (e) { setError(e instanceof Error ? e.message : "Could not open the film builder."); }
      finally { setBusy(""); }
    })();
    return () => window.clearInterval(polling.current);
  }, []);

  // The worker owns progress; the browser only reads it, so closing the tab cannot stop a render.
  useEffect(() => {
    window.clearInterval(polling.current);
    const editingActive = view?.takes?.some(take => ["pending", "submitting", "checking", "queued", "generating", "saving"].includes(take.state));
    if (!view || !["preparing", "running", "assembling"].includes(view.film.state) && !editingActive) return;
    polling.current = window.setInterval(() => { void load(view.film.id).catch(e => { if (deletedFilm.current !== view.film.id) setError(e instanceof Error ? e.message : "Could not check progress."); }); }, 5000);
    return () => window.clearInterval(polling.current);
  }, [view, load]);

  // Resolve private previews when a film is reopened or its generated reference arrives.
  const savedReference = simple && view?.film.image_path && !view.film.image_path.includes("awaiting-illustration") ? view.film.image_path : "";
  useEffect(() => {
    if (!savedReference || path) return;
    let current = true;
    void supabase.storage.from("character-inputs").createSignedUrl(savedReference,3600).then(({data}) => {
      if (current && data?.signedUrl) setImage(data.signedUrl);
    });
    return () => { current = false; };
  },[savedReference,path]);

  function selectImage(asset: FilmImage) {
    setPath(asset.path);
    if (asset.url) setImage(asset.url);
    else void supabase.storage.from("character-inputs").createSignedUrl(asset.path,3600).then(({data})=>setImage(data?.signedUrl ?? ""));
  }

  async function addImage(asset: FilmImage) {
    setAssets(list => [...list.filter(item => item.path !== asset.path),asset].slice(-24));
    selectImage(asset);
    if (view?.film.preparation?.phase === "ready" && view.film.state === "draft") {
      try { setView(await call({action:"add_image",id:view.film.id,path:asset.path})); }
      catch (e) { setError(e instanceof Error ? e.message : "Could not save the asset to this draft."); }
    }
  }

  async function createImage() {
    setBusy("Generating image"); setError("");
    try {
      const {data,error} = await supabase.functions.invoke("character-film", {body:{
        action:"generate_image", request_id:crypto.randomUUID(), prompt:imagePrompt.trim(), talking:style==="talking",
        ...(selectedImageStyle && { image_style: selectedImageStyle }),
      }});
      if (error) {
        const detail = await error.context?.json?.().catch(() => null);
        throw new Error(detail?.error ?? error.message);
      }
      if (!data?.asset) throw new Error("No image was returned.");
      await addImage(data.asset);
    } catch (e) {setError(e instanceof Error ? e.message : "Could not generate the image.");}
    finally {setBusy("");}
  }

  async function upload(file?: File) {
    if (!file) return;
    const invalid = imageError(file.type, file.size);
    if (invalid) { setError(invalid); return; }
    setBusy("Uploading"); setError("");
    try {
      const png = await referencePng(file);
      const next = `${owner}/${crypto.randomUUID()}.png`;
      const { error: uploaded } = await supabase.storage.from("character-inputs").upload(next, png, { contentType: "image/png" });
      if (uploaded) throw uploaded;
      const { data } = await supabase.storage.from("character-inputs").createSignedUrl(next, 3600);
      if (simple) await addImage({path:next,url:data?.signedUrl});
      else { setPath(next); setImage(data?.signedUrl ?? ""); }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not upload this illustration."); }
    finally { setBusy(""); }
  }

  async function referencePath() {
    if (path) return path;
    const response = await fetch(host.image);
    if (!response.ok) throw new Error("The selected host could not be loaded.");
    const png = await referencePng(await response.blob());
    const destination = `${owner}/template-${host.id}-v2.png`;
    const { error } = await supabase.storage.from("character-inputs").upload(destination, png, { contentType: "image/png", upsert: false });
    if (error && String(error.statusCode) !== "409" && error.name !== "Duplicate" && !/already exists/i.test(error.message)) throw error;
    setPath(destination);
    return destination;
  }

  async function writeScript() {
    if (busy || duration.error || (!topic.trim()&&!prompt.trim())) return;
    const controller = new AbortController();
    scriptController.current = controller;
    setBusy("Writing"); setError("");
    try {
      const opening = await hooks.prepare(controller.signal);
      const { data, error: failed } = await supabase.functions.invoke("generate-script", { body: { ...(opening ? {openingHook:candidateFromSpec(opening.selected)} : {}), characterScript:true, ...publishingTarget, title: [topic.trim(),prompt.trim()].filter(Boolean).join("\nCreative direction: "), duration: `${seconds} seconds`, tone: "Warm and clear", hook: "Plain opening", language: "English" }, signal: controller.signal });
      if (failed || data?.error) throw new Error(data?.error ?? failed?.message ?? "The writer is unavailable.");
      if (controller.signal.aborted) return;
      const text = assembleScript(data.sections);
      if (!text.trim()) throw new Error("The writer returned no script.");
      const finished = opening ? lockOpening([{text}],opening.selected.openingNarration)[0].text : text;
      setScript(finished.trim());
      if (opening) hooks.save({key:hooks.key,plan:checkWrittenPayoff({...opening,retention:data.retention ?? opening.retention,chapterAnchors:data.retention ? productionChapterAnchors(data.sections) : opening.chapterAnchors},finished)});
      if (Number.isInteger(data.adjustedSeconds) && data.adjustedSeconds >= seconds && data.adjustedSeconds <= 1800)
        setSeconds(data.adjustedSeconds);
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not write a script."); }
    finally { if (scriptController.current === controller) scriptController.current = null; setBusy(""); }
  }

  async function plan() {
    if (duration.error) return;
    setBusy("Planning"); setError("");
    try {
      const opening = await hooks.prepare(undefined,true);
      const next = await call({ action: "plan", ...(opening ? {hook_plan:opening} : {}), request_id: crypto.randomUUID(), script: script.trim(), seconds, image_path: await referencePath(), audio_mode: audioMode });
      setView(next); setSelected(0);
      let previousBeat="";
      for(const chapter of Array.from(new Set(next.shots.map(item=>item.chapter)))){
        const group=next.shots.filter(item=>item.chapter===chapter);
        setBusy("Directing chapter "+(chapter+1));
        const result=await supabase.functions.invoke("generate-script",{body:{...publishingTarget, shotLines:group.map(item=>item.line),previousBeat,...(chapter === 0 && opening ? {openingHook:{...candidateFromSpec(opening.selected),openingNarration:opening.selected.openingNarration.slice(0,220)}} : {})}});
        if(result.error || result.data?.shots?.length!==group.length)throw new Error("Your draft is saved. Chapter "+(chapter+1)+" could not be directed.");
        for(const [index,item] of group.entries()){
          const direction=result.data.shots[index];
          const saved=await call({action:"update_shot",id:item.id,purpose:direction.purpose,visual:direction.visual,direction:direction.action,transition:item.index===0?"cut":direction.transition});
          previousBeat=direction.action;
          setView(saved);
        }
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not plan this film."); }
    finally { setBusy(""); }
  }

  async function buildBoards(){
    if(!view)return;
    setError("");
    try{
      for(const item of view.shots){
        for(const side of (singleOpening(item)?["start"]:["start","end"]) as ("start"|"end")[]){
          if(side==="start"?item.board_start_path:item.board_end_path)continue;
          setBusy("Drawing shot "+(item.index+1)+" of "+view.shots.length);
          const {data,error}=await supabase.functions.invoke("character-film",{body:{action:"board_frame",id:item.id,side}});
          if(error||!data?.path)throw new Error(data?.error||error?.message||"Could not generate frame");
        }
      }
    }catch(e){setError(e instanceof Error?e.message:"Storyboard generation failed");}
    finally{try{await load(view.film.id);}finally{setBusy("");}}
  }

  async function generate() {
    if (!view || duration.error) return;
    setBusy("Starting"); setError("");
    try { setView(await call({ action: "generate", id: view.film.id })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not start this film."); }
    finally { setBusy(""); }
  }

  const matchesBrief = Boolean(topic.trim() || prompt.trim())
    ? (view?.film.preparation?.topic ?? "") === topic.trim() && (view?.film.preparation?.prompt ?? "") === prompt.trim() && !script.trim()
    : view?.film.script === script.trim();
  const matchesStyle = !simple || ((view?.film.preparation?.style ?? "animated") === style &&
    (style !== "mixed" || view?.film.preparation?.animation_density === density));
  const matchesDelivery = !simple || ((view?.film.preparation?.voice_emotion ?? "neutral") === emotion &&
    narrationVoice(view?.film.preparation?.narrator_voice) === narrator);
  const matchesImage = Boolean(view &&
    (view.film.preparation?.auto_reference ? !path : view.film.image_path === path) &&
    view.film.preparation?.image_style === selectedImageStyle &&
    (!(view.film.preparation?.auto_reference || view.film.preparation?.image_policy === "independent" || selectedImageStyle) ||
      (view.film.preparation?.image_prompt ?? "") === imagePrompt.trim()));

  async function createVideo(prepareOnly = false) {
    if (duration.error) return;
    const selected = hookDraft?.plan?.selected;
    const savedHook = view?.film.hook_plan?.selected;
    const sameContent = matchesBrief && (!selected || !view || selected.firstFrame === savedHook?.firstFrame && selected.openingNarration === savedHook?.openingNarration);
    if (prepareOnly && view?.film.state === "stopped" && view.film.preparation?.authorized === false && view.film.preparation.phase !== "ready" && !view.film.preparation.task && sameContent && matchesStyle && matchesDelivery && matchesImage && view.film.seconds === seconds && view.film.audio_mode === audioMode) {
      await act({ action: "resume", id: view.film.id });
      return;
    }
    if(view?.film.state==="draft" && view.film.preparation?.phase==="ready" && sameContent && matchesStyle && matchesDelivery && matchesImage && view.film.seconds===seconds && view.film.audio_mode===audioMode){if(!prepareOnly)await generate();return;}
    setBusy(prepareOnly?"Preparing draft":"Creating video");setError("");
    const key=`film-create-${owner}`;
    try {
      const opening = await hooks.prepare(undefined,!!script.trim());
      const input={action:"create",...publishingTarget,...(opening ? {hook_plan:opening} : {}),script:script.trim(),topic:topic.trim(),prompt:prompt.trim(),seconds,image_path:simple ? path : await referencePath(),audio_mode:audioMode,prepare_only:prepareOnly,...(simple ? {
        style, ...(style !== "talking" && {
          maxParallelShots:parallel ? Number(parallel) : undefined, cap_cents:capCents,
        }), ...(emotion !== "neutral" && {voice_emotion:emotion}), ...(narrator !== defaultVoice && {narrator_voice:narrator}), image_prompt:imagePrompt.trim(), image_style:selectedImageStyle, animation_density:style==="mixed" ? density : undefined, asset_paths:assets.map(a=>a.path),
      } : {})};
      const pending=localStorage.getItem(key);
      const previous=pending?JSON.parse(pending):null;
      const body=previous&&Object.entries(input).every(([field,value])=>JSON.stringify(previous[field])===JSON.stringify(value))?previous:{...input,request_id:crypto.randomUUID()};
      localStorage.setItem(key,JSON.stringify(body));
      const next=await call(body);setView(next);setSelected(0);
      localStorage.removeItem(key);
      const url=new URL(window.location.href);url.searchParams.set("film",next.film.id);window.history.replaceState(null,"",url);
    }catch(e){setError(e instanceof Error?e.message:"Could not create this video. Your request is retained for a safe retry.");}
    finally{setBusy("");}
  }

  async function openEditor(id: string) {
    setError(""); setEditing(true);
    const url = new URL(window.location.href); url.searchParams.set("film", id); window.history.replaceState(null, "", url);
    try { await load(id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open this film for editing."); }
  }

  async function act(body: object) {
    if (!view) return;
    setBusy("Working"); setError("");
    try { setView(await call(body)); }
    catch (e) { setError(e instanceof Error ? e.message : "That action did not complete."); }
    finally { setBusy(""); }
  }

  async function uploadNarration(file?: File) {
    if (!file || !view) return;
    if (!file.type.startsWith("audio/")) { setError("Choose an audio file."); return; }
    setBusy("Uploading narration"); setError("");
    try {
      const next = `${owner}/narration-${crypto.randomUUID()}.${file.type.includes("wav") ? "wav" : file.type.includes("mp4") ? "m4a" : "mp3"}`;
      const { error: uploaded } = await supabase.storage.from("film-media").upload(next, file, { contentType: file.type });
      if (uploaded) throw uploaded;
      const seconds = await new Promise<number>(resolve => { const audio = new Audio(URL.createObjectURL(file)); audio.onloadedmetadata = () => resolve(Math.max(1, Math.round(audio.duration))); audio.onerror = () => resolve(0); });
      if (!seconds) { setError("Could not read that audio file."); return; }
      setView(await call({ action: "narration", id: view.film.id, chapter: view.shots[selected]?.chapter ?? 0, path: next, seconds }));
      setAudioMode("uploaded");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not upload narration."); }
    finally { setBusy(""); }
  }

  async function download() {
    if (!view?.film.final_video_url) return;
    setDownloading(true); setError("");
    try {
      const response = await fetch(view.film.final_video_url);
      if (!response.ok) throw new Error("Could not download the film.");
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob); link.download = `film-${view.film.id}.mp4`; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) { setError(e instanceof Error ? e.message : "Download failed."); }
    finally { setDownloading(false); }
  }

  const plan_ = duration.error ? null : (() => { try { return planCharacterFilm(seconds, simple && style !== "talking"); } catch { return null; } })();
  const shot = view?.shots[selected];
  useEffect(()=>{
    if (!view?.film.final_video_url || !view.film.hook_plan || view.hook_check?.report) return;
    const id = view.film.id;
    // Read only the check: a full reload re-signs the film's address and restarts playback.
    const interval = window.setInterval(()=>void call({action:"status",id})
      .then(next=>setView(current=>current?.film.id === id ? {...current,hook_check:next.hook_check} : current)).catch(()=>{}),5000);
    return ()=>window.clearInterval(interval);
  },[view?.film.id,!!view?.film.final_video_url,!!view?.film.hook_plan,!!view?.hook_check?.report]);
  const running = view ? ["preparing", "running", "assembling"].includes(view.film.state) : false;
  const draft = view?.film.state === "draft";
  const estimate = plan_ ? plan_.shotCount * ESTIMATED_COST : 0;
  const independentArt = simple && style === "animated";
  const allowance=simple ? style === "mixed" ? mixedBudget(seconds) : automaticBudget(seconds,"independent") : automaticBudget(seconds,"paired");
  const suggestedCap = 50 + allowance.max_video_clips * 40;
  const capCents = cap ? Math.round(Number(cap)*100) : suggestedCap;
  const invalidLimits = style!=="talking" && (capCents<4 || capCents>1000000 ||
    Boolean(parallel && (!Number.isSafeInteger(Number(parallel)) || Number(parallel)<1)));
  const imageCount = simple ? (style==="talking" ? 0 : allowance.max_image_calls) + Number(!independentArt && !path) : allowance.max_image_calls;
  const imageEstimate=imageCount*0.05;
  const animatedShots=view?.shots.filter(item=>!item.direction?.still_motion) ?? [];
  const timelineSeconds=(item:Shot)=>(item.direction?.narration_frames ?? item.duration*NARRATION_FPS)/NARRATION_FPS;
  const captionCues=captions&&view?timedCues([...view.shots].sort((a,b)=>a.index-b.index).map(item=>({text:item.line,seconds:timelineSeconds(item)}))):[];
  const hookQuality = hooks.state.plan ? <HookQualityReport plan={hooks.state.plan} busy={!!busy || hooks.busy || running}
    needsReview={hooks.stale} hasAssets={!!savedPlan} onStyle={style=>void hooks.change(style)}
    onRewrite={()=>void hooks.change(hooks.state.plan!.selected.strategy,true)}
    onEdit={()=>{const input=document.querySelector<HTMLTextAreaElement>(simple ? "#simple-film-script" : "#film-script");
      const details=input?.closest("details"); if (details) details.open=true; input?.focus();}}
    onReview={()=>void hooks.review()} /> : script.trim() ? <Button variant="outline" size="sm" disabled={!!busy || hooks.busy || running} onClick={()=>void hooks.review()}>Review my opening</Button> : null;
  const finishedHook = view?.film.final_video_url && <HookCheck report={view.hook_check?.report}
    planned={!!view.film.hook_plan} onScene={view.film.preparation?.style === "talking" ? undefined : index=>{
      const shot = view.shots[index]; if (shot) {setHookEditShot(shot.id);setEditing(true);}
    }}/>;
  const captionControls=view?.film.final_video_url?<div className="space-y-2"><ClosedCaptionToggle checked={captions} onChange={setCaptions} note="Show this film's spoken lines as captions viewers can switch on or off, and download them as an SRT file."/></div>:null;
  const speedExport = view?.film.final_video_url ? {
    kind: "character" as const, id: view.film.id, downloadOriginal: () => void download(), originalDisabled: downloading,
    subtitlesAtRate: captions && captionCues.length ? (rate: number) => {
      const cues = captionCues.map(cue => ({ ...cue, start: cue.start / rate, end: cue.end / rate }));
      return "data:text/plain;charset=utf-8," + encodeURIComponent(toSrt(cues));
    } : undefined,
  } : undefined;
  const plannedAnimation=animatedShots.reduce((total,shot)=>total+timelineSeconds(shot),0);
  const plannedIllustrated=(view?.shots ?? []).filter(item=>item.direction?.still_motion).reduce((total,shot)=>total+timelineSeconds(shot),0);
  const displaySeconds=(value:number)=>Number(value.toFixed(1));
  const imageAssets=[...new Map([...(view?.film.asset_paths ?? []),...assets].map(asset=>[asset.path,asset])).values()];
  const sameContent=matchesBrief;
  const prepared=view?.film.state==="draft" && view.film.preparation?.phase==="ready" && sameContent && matchesStyle && matchesDelivery && matchesImage && view.film.seconds===seconds && view.film.audio_mode===audioMode;
  const createEstimate=prepared&&view?animatedShots.length*ESTIMATED_COST:allowance.max_video_clips*ESTIMATED_COST;
  const editor = view && editing && (view.film.final_video_url || view.film.state === "ready") ? <CharacterFilmEditor key={`${view.film.id}:${hookEditShot ?? ""}`} initialShotId={hookEditShot} owner={owner} film={view.film} shots={view.shots} takes={view.takes ?? []} onChanged={() => { void load(view.film.id).catch(cause => setError(cause instanceof Error ? cause.message : "Could not refresh the edited film.")); }} /> : null;
  const editToggle = view && (view.film.final_video_url || view.film.state === "ready") ? <Button variant="outline" disabled={!!busy} onClick={() => {setHookEditShot(undefined);setEditing(value => !value);}}>{editing ? "Close scene editor" : "Edit scenes & music"}</Button> : null;

  if(simple) return <section className="grid items-start gap-5 lg:grid-cols-2"><div className="explainer-panel space-y-4">
    <label className="block">Topic<Input value={topic} maxLength={300} disabled={running} onChange={e=>{setTopic(e.target.value);setScript("");}} placeholder="What should the video explain?"/></label>
    <label className="block">Prompt<Textarea value={prompt} rows={5} maxLength={4500} disabled={running} onChange={e=>{setPrompt(e.target.value);setScript("");}} placeholder="Describe the story, visual style, host actions and what viewers should learn…"/></label>
    <VideoDurationPicker label="Target length" presets={filmPresets} duration={duration} disabled={running||!!busy} onChange={()=>setCap("")}
      selectClassName="block w-full rounded border bg-background p-2" />
    <label className="block">Video style<select className="block w-full rounded border bg-background p-2" value={style} disabled={running||!!busy} onChange={e=>{setCap("");setStyle(e.target.value as FilmStyle);}}>
      <option value="animated">Fully animated</option><option value="mixed">Mixed animation and stills</option><option value="talking">Talking person</option>
    </select></label>
    {style==="mixed" && <label className="block">Animation per minute<select className="block w-full rounded border bg-background p-2" value={density} disabled={running||!!busy} onChange={e=>setDensity(Number(e.target.value))}>
      {animationDensities.map(n=><option key={n} value={n}>{n} seconds</option>)}
    </select></label>}
    {style!=="talking" && <p className="text-sm text-muted-foreground">Each animation clip uses storyboard opening and ending images and renders 10 seconds of silent motion. Narration and optional music are added at assembly.</p>}
    {style!=="talking" && <fieldset disabled={running||!!busy} className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <label>Parallel clips<Input type="number" min="1" step="1" placeholder={`Auto (${view?.progress.ceiling ?? defaultParallelShots})`}
          value={parallel} onChange={e=>setParallel(e.target.value)}/></label>
        <label>Film budget (US$)<Input type="number" min="0.04" max="10000" step="0.01" placeholder={(suggestedCap/100).toFixed(2)}
          value={cap} onChange={e=>setCap(e.target.value)}/></label>
      </div>
      <p className="text-xs text-muted-foreground">New films stop starting work when estimated charges reach this limit. Provider bills vary with usage. Parallel clips are capped by available workers.</p>
      {invalidLimits && <p role="alert">Enter a positive whole number of clips and a budget between $0.04 and $10,000.</p>}
    </fieldset>}
    <MonetizationReminder value={platform} disabled={running||!!busy} onChange={setPlatform} />
    <VoiceSettings value={narrator} onChange={setNarrator} emotion={emotion} onEmotionChange={setEmotion} disabled={running||!!busy} />
    <details><summary>Use your own script</summary><Label htmlFor="simple-film-script">Script</Label><Textarea id="simple-film-script" value={script} disabled={running||!!busy} maxLength={20000} onChange={e=>{setScript(e.target.value);setTopic("");setPrompt("");}} /></details>
    {hookQuality}
    {style !== "talking" && <CharacterImageStylePicker value={selectedImageStyle} disabled={running || !!busy} onChange={setImageStyle} />}
    <div className="space-y-2"><Label htmlFor="film-image-prompt">Image prompt</Label>
      {style==="talking" && <div className="flex flex-wrap gap-2">
        {[
          ["News desk","A news anchor behind a studio desk, looking directly into the camera."],
          ["Microphone","A podcast presenter speaking to the camera, with the microphone below their chin."],
          ["Podium","A speaker at a podium, facing the camera, with a softly lit auditorium behind them."],
        ].map(([name,brief])=><Button key={name} type="button" variant="outline" size="sm" disabled={running||!!busy} onClick={()=>setImagePrompt(brief)}>{name}</Button>)}
      </div>}
      <Textarea id="film-image-prompt" rows={3} value={imagePrompt} maxLength={4500} disabled={running||!!busy} onChange={e=>setImagePrompt(e.target.value)} placeholder={style==="talking" ? "A news presenter behind a desk, looking into the camera…" : "Describe the setting, cast, and visual style…"} />
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Import an image" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={running||!!busy||imagePrompt.trim().length<3} onClick={createImage}><Wand2 className="mr-2 h-4 w-4" />Generate image with OpenAI</Button>
        <Button variant="outline" disabled={running||!!busy} onClick={() => fileInput.current?.click()}><Upload className="mr-2 h-4 w-4" />Import image</Button>
        {path && <Button variant="ghost" disabled={running||!!busy} onClick={()=>{setPath("");setImage("");}}>Generate from script instead</Button>}
      </div>
      <p className="text-xs text-muted-foreground">{style==="talking" ? "Use one front-facing person with their mouth visible. Narration drives the lip movements." : independentArt ? "Speed generates a fresh opening image for each shot. An uploaded image can guide the character and setting." : "Images are optional. If you skip this step, Genvast creates an opening image for your story and cast."}</p>
      {image && view?.film.final_video_url && <img alt="Selected film image" src={image} className="aspect-video w-full rounded-xl bg-muted object-contain"/>}
      {!!imageAssets.length && <FilmImages assets={imageAssets} selected={path||savedReference} onSelect={selectImage} disabled={running||!!busy}/>}
    </div>
    <div className="flex flex-wrap gap-2"><Button disabled={!prepared||!!duration.error||running||!!busy} onClick={()=>generate()}>{style==="talking" ? "Render talking person" : `Generate video · estimated US${createEstimate.toFixed(2)}`}</Button>
    {style!=="talking" && !prepared && <Button disabled={!!duration.error||invalidLimits||running||!!busy||(!topic.trim()&&!prompt.trim()&&!script.trim())}
      onClick={()=>createVideo(false)}>Prepare and render · US${(capCents/100).toFixed(2)} budget</Button>}
    <Button variant="outline" disabled={!!duration.error||invalidLimits||(!topic.trim()&&!prompt.trim()&&!script.trim())||running||!!busy} onClick={()=>createVideo(true)}><Wand2 className="mr-2 h-4 w-4"/>Prepare storyboard</Button>
    </div>
    {!prepared && <p className="text-xs text-muted-foreground">Prepare storyboard pauses for review. {style!=="talking" && "Prepare and render starts paid clips as soon as they’re ready."}</p>}
    <p className="text-xs text-muted-foreground">Storyboard image allowance: approximately US${imageEstimate.toFixed(2)} for up to {imageCount} storyboard images, plus reference-image input charges. OpenAI image generation and narration use credits. {style==="talking" ? "Talking-person rendering is billed separately." : "Video rendering is billed separately."}</p>
    </div><div className="min-w-0 space-y-5"><div className="explainer-panel space-y-4"><h3 className="font-semibold">Film preview</h3>{!view?.film.final_video_url && image && <img alt="Selected film image" src={image} className="aspect-video w-full rounded-xl bg-muted object-contain"/>}<FallbackNotice reason={view?.shots.find(s=>s.fallback)?.fallback} ready={view?.film.state==="ready"}/>
    {view && style!=="talking" && view.progress.clips !== undefined && <div className="space-y-1 text-sm">
      <p>{view.progress.completed} of {view.progress.clips} clips saved · {view.progress.running} rendering · {view.progress.queued} queued</p>
      {running && (view.progress.completed ?? 0) < view.progress.clips && <p>{view.progress.eta ? `Estimated clip time left · ${Math.ceil(view.progress.eta/60)} min` : "Waiting for measured clip times"}</p>}
      {!!view.film.cap_cents && <p>Reserved US${((view.film.reserved_cents ?? 0)/100).toFixed(2)} of US${(view.film.cap_cents/100).toFixed(2)}</p>}
    </div>}
    {view?.film.preparation?.auto_adjusted_seconds && <p className="text-sm text-muted-foreground">Target length extended from {view.film.preparation.requested_seconds}s to {view.film.seconds}s to fit the written story. A longer film may cost more. Your spending limit remains in place.</p>}
    {view && <ProductionProgress percent={clipProductionProgress(view.progress.completed ?? view.progress.saved, view.progress.clips ?? view.progress.total, !!view.film.final_video_url)}
      detail={`${view.progress.completed ?? view.progress.saved} of ${view.progress.clips ?? view.progress.total} clips saved · Chapter ${view.progress.chapter} of ${view.progress.chapters}`}
      status={view.film.error ? "Paused — saved clips are kept." : busy || view.progress.phase} />}
    <p role="status">{busy||view?.film.error||view?.progress.phase}</p>{view?.film.preparation?.phase==="ready" && <p className="text-sm text-muted-foreground">Planned runtime · {view.film.planned_seconds ?? view.shots.reduce((total, shot) => total + shot.duration, 0)} seconds</p>}{error&&<p role="alert">{error}</p>}
    {view?.film.final_video_url&&<><AdaptiveVideo key={view.film.final_video_path ?? view.film.id} speedExport={speedExport} controls src={view.film.final_video_url} className="w-full">{captionCues.length>0&&<CaptionTrack cues={captionCues}/>}</AdaptiveVideo><div className="flex flex-wrap gap-2">{editToggle}</div>{captionControls}{finishedHook}</>}
    {!view?.film.final_video_url && editToggle}{editor}
    {view?.film.preparation?.style === "mixed" && view.film.preparation.phase === "ready" && <p className="text-sm text-muted-foreground">Planned mix · {displaySeconds(plannedAnimation)}s animated · {displaySeconds(plannedIllustrated)}s illustrated</p>}
    {view?.film.preparation?.master_components && <details className="rounded-xl border p-3 text-sm">
      <summary className="cursor-pointer font-medium">Cast, props and landmarks · {view.film.preparation.master_components.length}</summary>
      <ul className="mt-3 max-h-64 space-y-3 overflow-y-auto">
        {view.film.preparation.master_components.map(component => <li key={component.id}>
          <span className="mr-2 font-mono text-xs text-primary">{component.id}</span>
          <strong>{component.name}</strong> · {component.kind}
          <p className="text-muted-foreground">{component.visual_spec}</p>
        </li>)}
      </ul>
    </details>}
    {view?.film.preparation?.style !== "talking" && view?.film.preparation?.camera_mode && view.film.preparation.phase === "ready" && view.film.state==="draft" && (
      <StoryboardReview shots={view.shots} selected={Math.min(selected, view.shots.length - 1)} onSelect={setSelected}/>
    )}
  </div><CharacterVideoHistory owner={owner} currentFilm={view?.film} onChanged={historyChanged} onEdit={openEditor}/></div></section>;

  return <section aria-label="Create a film" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-xl font-semibold">Create a film</h3>
      <span className="text-xs text-muted-foreground">20 seconds to 30 minutes · one finished MP4</span>
    </div>

    <div className="grid items-start gap-4 lg:grid-cols-[minmax(17rem,.8fr)_minmax(0,1.65fr)]">
      <div className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
        <details open className="group"><summary className="cursor-pointer text-sm font-semibold">Film setup</summary><div className="mt-4 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="film-topic">Topic</Label>
          <div className="flex gap-2">
            <Input id="film-topic" value={topic} maxLength={300} disabled={!!busy || running} placeholder="Why saving $5 a day changes a year" onChange={e => {setTopic(e.target.value);if(e.target.value.trim())setScript("");}} />
            {busy === "Writing" ? <Button variant="outline" onClick={() => scriptController.current?.abort()}>Stop writing</Button> : <Button variant="outline" disabled={!!busy || running || !!duration.error || !topic.trim()} onClick={writeScript}><Wand2 className="mr-2 h-4 w-4" />Write</Button>}
          </div>
        </div>

        <div className="space-y-2"><Label htmlFor="film-prompt">Prompt</Label><Textarea id="film-prompt" rows={4} maxLength={4500} value={prompt} disabled={!!busy || running} onChange={e => {setPrompt(e.target.value);setScript("");}} placeholder="Describe the story, visual style, host actions and what viewers should learn…" /></div>

        <details><summary className="cursor-pointer text-sm">Customize host</summary>        <div className="space-y-2">
          <label htmlFor="host-template">Host template</label>
          <select id="host-template" className="block w-full rounded border bg-background p-2" disabled={!!busy || running}
            value={path && !hosts.some(h => path === `${owner}/template-${h.id}-v1.webp`) ? "custom" : hosts.find(h => path.endsWith("/template-"+h.id+"-v1.webp"))?.id ?? host.id}
            onChange={event => {
              const chosen = hosts.find(h => h.id === event.target.value);
              if (!chosen) return;
              setHost(chosen); setPath(""); setImage(chosen.image); localStorage.setItem(preference, chosen.id);
            }}>
            {path && <option hidden value="custom">Film reference</option>}
            {hosts.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
          <input ref={fileInput} id="film-image" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => void upload(e.target.files?.[0])} />
          <div className="flex min-h-48 items-center justify-center rounded-lg border border-border bg-muted">
            {image ? <img src={image} alt="Character illustration" className="max-h-72 w-full object-contain" /> : <Upload className="h-8 w-8 text-muted-foreground" />}
          </div>
          <Button variant="outline" size="sm" disabled={!!busy || running} onClick={() => fileInput.current?.click()}><Upload className="mr-2 h-4 w-4" />{image ? "Replace illustration" : "Upload illustration"}</Button>
        </div>

        </details>
        <div className="space-y-2">
          <Label htmlFor="film-script">Script · {countSpokenWords(script)} words</Label>
          <Textarea id="film-script" rows={6} maxLength={20000} value={script} disabled={!!busy || running} onChange={e => {setScript(e.target.value);if(e.target.value.trim())setTopic("");}} placeholder="Paste a finished script, or write one from a topic." />
        </div>

        {hookQuality}
        <div className="space-y-2">
          <Label>Length</Label>
          <div className="flex flex-wrap gap-2">{presets.map(([label, value]) => <Button key={value} size="sm" variant={seconds === value ? "default" : "outline"} disabled={!!busy || running} onClick={() => setSeconds(value)}>{label}</Button>)}</div>
          <CustomVideoDuration duration={duration} disabled={!!busy || running} />
        </div>

        <div className="space-y-2">
          <Label>Sound</Label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={audioMode === "native" ? "default" : "outline"} disabled={!!busy || running} onClick={() => setAudioMode("native")}>Automatic narration</Button>
            <Button size="sm" variant={audioMode === "uploaded" ? "default" : "outline"} disabled={!!busy || running} onClick={() => setAudioMode("uploaded")}>Uploaded narration</Button>
          </div>
          {audioMode === "uploaded" && <div className="space-y-2">
            <input ref={narrationInput} id="film-narration" type="file" accept="audio/mpeg,audio/wav,audio/mp4" className="sr-only" onChange={e => void uploadNarration(e.target.files?.[0])} />
            <Button variant="outline" size="sm" disabled={!!busy || running || !view} onClick={() => narrationInput.current?.click()}>Upload narration for chapter {(view?.shots[selected]?.chapter ?? 0) + 1}</Button>
            {!!view?.film.narration?.length && <ul className="space-y-1 text-xs text-muted-foreground">{view.film.narration.map(n => <li key={n.chapter}>Chapter {n.chapter + 1} · {n.seconds}s narration</li>)}</ul>}
          </div>}
        </div>

        </div></details>
        <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
          <p className="font-medium">Estimated US${estimate.toFixed(2)}</p>
          <p className="text-muted-foreground">{plan_ ? `${plan_.seconds}s runtime · ${plan_.shotCount} clips · ${plan_.chapters.length} chapter${plan_.chapters.length === 1 ? "" : "s"}` : "Choose a length from 30 to 1,800 seconds."}</p>
          <p className="text-xs text-muted-foreground">Automatic video allowance: up to {allowance.max_video_clips} clips · estimated US${(allowance.max_video_clips*ESTIMATED_COST).toFixed(2)}. Estimates are not a billing cap.</p>
          {!prepared && <p className="text-xs text-muted-foreground">Prepare storyboard pauses for review. {style!=="talking" && "Prepare and render starts paid clips as soon as they’re ready."}</p>}
    <p className="text-xs text-muted-foreground">New draft images: approximately US${imageEstimate.toFixed(2)} for up to {allowance.max_image_calls} storyboard images, plus reference-image input charges. No automatic image corrections or separate scene-reference images.</p>
          <p className="text-xs text-muted-foreground">Separate charges: chapter narration for new automatic drafts, video, script planning and Lovable AI scene checks (up to {allowance.max_check_calls}). Estimates are not a dollar cap; existing drafts keep their saved allowance. Saved ready drafts are reused.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button disabled={!!busy || running || !prepared} onClick={()=>generate()}><Play className="mr-2 h-4 w-4" />Create video · {seconds}s · {prepared?"":"up to "}US${createEstimate.toFixed(2)}</Button>
          {running && view && <Button variant="outline" onClick={() => act({ action: "stop", id: view.film.id })}><Pause className="mr-2 h-4 w-4" />Stop</Button>}
          {view && ["stopped", "attention", "billing_paused"].includes(view.film.state) && <Button variant="outline" onClick={() => act({ action: "resume", id: view.film.id })}><Play className="mr-2 h-4 w-4" />Resume</Button>}
        </div>
        {busy && <p role="status" className="text-sm text-muted-foreground">{busy}…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {view?.film.mismatch && <p role="alert" className="text-sm text-destructive">Narration is estimated at {view.film.spoken_seconds}s. Your selected {view.film.seconds}s is a planning target; final runtime follows the clips.</p>}
      </div>

      <div className="min-w-0 space-y-4">
        {view && <ProductionProgress percent={clipProductionProgress(view.progress.completed ?? view.progress.saved, view.progress.clips ?? view.progress.total, !!view.film.final_video_url)}
          detail={`${view.progress.completed ?? view.progress.saved} of ${view.progress.clips ?? view.progress.total} clips saved · Chapter ${view.progress.chapter} of ${view.progress.chapters}`}
          status={view.film.error ? "Paused — saved clips are kept." : busy || view.progress.phase} />}
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
          {view ? <><span className={view.film.state === "ready" ? "text-primary" : ""}>{view.progress.phase}</span><span className="text-muted-foreground">Chapter {view.progress.chapter} of {view.progress.chapters} · {view.progress.saved} of {view.progress.total} clips saved</span></> : <span>Opening the film builder…</span>}
        </div>

        {view?.film.final_video_url
          ? <div className="space-y-2">
            <AdaptiveVideo key={view.film.final_video_path ?? view.film.id} speedExport={speedExport} controls playsInline preload="metadata" src={view.film.final_video_url} className="max-h-96 w-full rounded-lg bg-muted object-contain" aria-label="Finished film" onError={() => setError("The finished film could not play. Try downloading it.")}>{captionCues.length>0&&<CaptionTrack cues={captionCues}/>}</AdaptiveVideo>
            <div className="flex flex-wrap items-center gap-3">{editToggle}<span className="text-xs text-muted-foreground">{view.film.planned_seconds ?? view.film.seconds}s planned · US${Number(view.film.estimated_usd).toFixed(2)} video generation</span></div>
            {captionControls}{finishedHook}
          </div>
          : <div className="grid aspect-video place-items-center overflow-hidden rounded-xl border bg-muted text-muted-foreground">{image?<img src={image} alt="Film reference preview" className="h-full w-full object-contain"/>:<span className="flex items-center gap-2 text-sm"><Film className="h-5 w-5"/>Film preview</span>}</div>}

        {!view?.film.final_video_url && editToggle}{editor}
        {view?.film.error && <p role="alert" className="text-sm text-destructive">{view.film.error}</p>}
        {view && ["attention", "billing_paused"].includes(view.film.state) && <Button variant="outline" onClick={() => act({ action: "retry_stitch", id: view.film.id })}><RefreshCw className="mr-2 h-4 w-4" />Retry assembly from saved clips</Button>}

        <details className="space-y-4"><summary className="cursor-pointer font-semibold">Director details &amp; storyboard</summary>
        <div className="flex flex-wrap gap-2 pt-3">
          <Button variant="outline" disabled={!!busy||running||(!script.trim()&&!topic.trim()&&!prompt.trim())||!plan_} onClick={()=>createVideo(true)}><Wand2 className="mr-2 h-4 w-4"/>Prepare draft only</Button>
          <Button variant="outline" disabled={!!busy||running||!script.trim()||!plan_} onClick={plan}><Film className="mr-2 h-4 w-4"/>Plan film manually</Button>
          {draft&&view&&<Button variant="outline" disabled={!!busy} onClick={buildBoards}>Illustrate storyboard</Button>}
          {draft&&view&&!view.film.preparation&&<Button variant="outline" disabled={!!busy||!plan_} onClick={generate}><Play className="mr-2 h-4 w-4"/>Generate film · US${estimate.toFixed(2)}</Button>}
        </div>
        {!!view?.film.scenes?.length&&<div className="space-y-2">{view.film.scenes.map(scene=><div key={scene.id} className="border-b py-2 text-sm"><p className="font-medium">{scene.id}</p><p className="text-muted-foreground">{scene.layout}</p><p>{scene.props.map(prop=>`${prop.id}: ${prop.position} · ${prop.owner}, ${prop.hand}`).join("; ")}</p></div>)}</div>}
        {!!view?.shots.length && <div className="space-y-2">
          <h4 className="font-semibold">Scene outline · {view.shots.length} shots</h4>
          <div className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2">
            <label className="text-xs text-muted-foreground">Chapter
              <select className="mt-1 block h-10 w-full rounded-md border bg-background px-2 text-sm text-foreground" value={shot?.chapter ?? 0} onChange={e => setSelected(view.shots.findIndex(s=>s.chapter===Number(e.target.value)))}>
                {Array.from(new Set(view.shots.map(s=>s.chapter))).map(c=><option key={c} value={c}>Chapter {c+1}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">Shot
              <select className="mt-1 block h-10 w-full rounded-md border bg-background px-2 text-sm text-foreground" value={selected} onChange={e=>setSelected(Number(e.target.value))}>
                {view.shots.map((s,i)=>s.chapter===shot?.chapter && <option key={s.id} value={i}>Shot {s.index+1} · {s.duration}s · {shotLabels[s.state] ?? s.state}</option>)}
              </select>
            </label>
            <div className="flex justify-between sm:col-span-2"><Button size="sm" variant="ghost" disabled={!selected} onClick={()=>setSelected(selected-1)}>Previous shot</Button><Button size="sm" variant="ghost" disabled={selected>=view.shots.length-1} onClick={()=>setSelected(selected+1)}>Next shot</Button></div>
          </div>
        </div>}

        {shot && <div className="space-y-3 rounded-lg border border-border p-3"><FallbackNotice reason={shot.fallback} ready={shot.state==="ready"}/>
          <div className="flex items-center justify-between"><h4 className="font-semibold">Shot {shot.index + 1}</h4><span className="text-xs text-muted-foreground">{shotLabels[shot.state] ?? shot.state}</span></div>
          <ShotBoard key={shot.id} id={shot.id} start={shot.board_start_path} end={shot.board_end_path} onSaved={async()=>{if(view)await load(view.film.id);}} continuation={shot.transition==="continue"} shared={shot.direction?.continuity==="shared"} independent={singleOpening(shot)} enabled={!!draft && !busy}/>
          {shot.direction?.boundary_note && <p className="text-xs text-muted-foreground">{shot.direction.boundary_note}</p>}
          {shot.direction&&<div className="space-y-1 text-sm"><p><strong>Opening:</strong> {shot.direction.start_pose}</p><p><strong>Ending:</strong> {shot.direction.end_pose}</p><p>{shot.direction.camera}</p><p>{shot.direction.motion_prompt}</p></div>}
          {draft ? <div className="space-y-2">
            <Label htmlFor="shot-purpose">Purpose</Label>
            <Input id="shot-purpose" value={shot.purpose} maxLength={300} disabled={!!busy} onChange={e => setView(current=>current?{ ...current, shots: current.shots.map((s, i) => i === selected ? { ...s, purpose: e.target.value } : s) }:current)} />
            <Label htmlFor="shot-visual">Visual</Label>
            <Textarea id="shot-visual" rows={2} maxLength={2200} value={shot.visual} disabled={!!busy} onChange={e => setView(current=>current?{ ...current, shots: current.shots.map((s, i) => i === selected ? { ...s, visual: e.target.value } : s) }:current)} />
            <Label htmlFor="shot-action">Physical action</Label>
            <Textarea id="shot-action" rows={2} maxLength={600} value={shot.action} disabled={!!busy} onChange={e => setView(current=>current?{ ...current, shots: current.shots.map((s, i) => i === selected ? { ...s, action: e.target.value } : s) }:current)} />
            <Label htmlFor="shot-line">Line</Label>
            <Textarea id="shot-line" rows={2} maxLength={600} value={shot.line} disabled={!!busy} onChange={e => setView(current=>current?{ ...current, shots: current.shots.map((s, i) => i === selected ? { ...s, line: e.target.value } : s) }:current)} />
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="shot-transition" className="text-xs">Transition</Label>
              <select id="shot-transition" className="h-8 rounded-md border bg-background px-2 text-sm" value={shot.transition} disabled={!!busy} onChange={e => setView(current=>current?{ ...current, shots: current.shots.map((s, i) => i === selected ? { ...s, transition: e.target.value as "cut" | "continue" } : s) }:current)}>
                <option value="cut">Cut to a new scene</option>
                <option value="continue" disabled={shot.index===0}>Continue the action</option>
              </select>
            </div>
            <Button size="sm" disabled={!!busy} onClick={() => act({ action: "update_shot", id: shot.id, line: shot.line, purpose: shot.purpose, visual: shot.visual, direction: shot.action, transition: shot.transition })}><Check className="mr-2 h-4 w-4" />Save direction</Button>
          </div> : <div className="space-y-1 text-sm">
            <p className="font-medium">{shot.purpose}</p><p className="text-muted-foreground">{shot.visual}</p><p>{shot.action}</p><p className="italic">“{shot.line}”</p>
          </div>}
          {shot.error && <p role="alert" className="text-sm text-destructive">{shot.error}</p>}

        </div>}
        </details>
      </div>
    </div>
  </section>;
}


function StoryboardReview({shots, selected, onSelect}: {shots: Shot[]; selected: number; onSelect: (index: number) => void}) {
  const shot = shots[selected];
  const start = shot?.board_start_path, end = shot?.board_end_path;
  const still = Boolean(shot?.direction?.still_motion);
  const [frames,setFrames] = useState<{start:string; end?:string}>();
  const [error,setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setFrames(undefined);
    setError(false);
    if (start && (still || end)) {
      const paths = end ? [start,end] : [start];
      void Promise.all(paths.map(path => supabase.storage.from("character-inputs").createSignedUrl(path,3600))).then(([a,b]) => {
        if (cancelled) return;
        if (a.data?.signedUrl && (!end || b?.data?.signedUrl)) setFrames({start:a.data.signedUrl,end:b?.data?.signedUrl});
        else setError(true);
      }).catch(() => { if (!cancelled) setError(true); });
    }
    return () => { cancelled = true; };
  }, [start,end,still]);
  if (!shot) return null;
  return <section className="space-y-3 border-t pt-4" aria-label="Storyboard review">
    <label className="block">Storyboard · {shots.length} clips
      <select className="block w-full rounded border bg-background p-2" value={selected} onChange={e=>onSelect(Number(e.target.value))}>
        {shots.map((item,i)=><option key={item.id} value={i}>{item.direction?.still_motion ? "Illustration" : "Clip"} {i+1} · {item.duration}s · {item.purpose}</option>)}
      </select>
    </label>
    <p className="text-sm text-muted-foreground">{shot.line}</p>
    {shot.direction?.spatial && <details className="text-sm">
      <summary className="cursor-pointer font-medium">{shot.transition === "continue" ? "Continues from the previous frame" : shot.direction.continuity_fallback ? "New opening after a continuity change" : "New camera shot"} · {shot.direction.spatial.kinematic_movements.length} movements</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5">{shot.direction.spatial.kinematic_movements.map((move, i) =>
        <li key={i}><span className="font-mono text-xs text-primary">{move.component_id}</span> {move.action}</li>)}</ol>
    </details>}
    {frames ? <div className={frames.end ? "grid grid-cols-2 gap-3" : ""}>{(["start","end"] as const).filter(side=>frames[side]).map(side => <figure key={side}>
      <img className="aspect-video w-full rounded-lg bg-muted object-contain" src={frames[side]} alt={still ? "Planned illustration" : side === "start" ? "Planned opening frame" : "Planned ending frame"}/>
      <figcaption className="mt-1 text-sm">{still ? "Illustration" : side === "start" ? "Opening" : "Ending"}</figcaption>
    </figure>)}</div> : <p role="status">{error ? "Could not load storyboard images." : "Loading storyboard images…"}</p>}
  </section>;
}

function FilmImages({assets,selected,onSelect,disabled}:{assets:FilmImage[];selected:string;onSelect:(asset:FilmImage)=>void;disabled:boolean}) {
  const [previews,setPreviews]=useState<Record<string,string>>({});
  const paths=assets.map(asset=>asset.path).join("|");
  useEffect(()=>{
    let current=true;
    void Promise.all(paths.split("|").map(async path=>{
      const {data}=await supabase.storage.from("character-inputs").createSignedUrl(path,3600);
      return [path,data?.signedUrl ?? ""] as const;
    })).then(entries=>{if(current)setPreviews(Object.fromEntries(entries));}).catch(()=>{});
    return ()=>{current=false;};
  },[paths]);
  return <div className="space-y-2"><h4 className="text-sm font-medium">Film image assets</h4><div className="grid grid-cols-3 gap-2">{assets.map((asset,i)=>
    <Button key={asset.path} type="button" variant="outline" size="sm" className="h-auto min-w-0 flex-col p-1" disabled={disabled} aria-pressed={selected===asset.path} onClick={()=>onSelect({...asset,url:previews[asset.path]||asset.url})}>
      {(previews[asset.path]||asset.url) && <img src={previews[asset.path]||asset.url} alt="" className="aspect-video w-full rounded object-cover"/>}
      <span>Image {i+1}</span>
    </Button>)}</div></div>;
}
