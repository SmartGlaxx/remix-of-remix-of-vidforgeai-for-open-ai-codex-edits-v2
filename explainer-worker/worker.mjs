import { planWhiteboardHeadings } from "../src/components/explainer/whiteboardLettering.mjs";
import { workJoinedHook } from "./joinedHookCheck.mjs";
import { finishHookCheck, reviewFinishedHooks } from "./hookCheck.mjs";
import { normalizePictureMentions, pictureRetakeRequest } from "../supabase/functions/_shared/explainerPictures.mjs";
import { brandExport } from "./watermark.mjs";
import { stripPerformanceTags } from "../supabase/functions/_shared/narrationPerformance.ts";
import { savedNarrationSceneCount } from "../supabase/functions/_shared/explainerPlan.ts";
import { draftExplainer } from "../supabase/functions/_shared/explainerDraft.ts";
import { arrangeScenes, boardDescription, previousPlate } from "../src/components/explainer/sceneEditing.mjs";
import { prepareMusic } from "./music.mjs";
import { renderValidatedClip } from "./renderRetry.mjs";
import { retrySave, reuseStoredClip } from "./durableSave.mjs";
import { inspectExport, narrationAlignmentArgs, sceneTimingArgs, fitRetakeNarration, subtitleSrt } from "./exportQuality.mjs";
import { compositeWhiteboardMotion, renderFilmClipFrames, stitchWhiteboardClips, storeWhiteboardMotion } from "./whiteboardExport.mjs";
import { isPlannedScene, planContext, plannedSceneCount } from "./planContext.mjs";
import { choosePresentation } from "../src/components/explainer/dataPresentation.mjs";
import { prepareSceneAssets, speechRequest, sceneVoice, retakeNarrationScene } from "./sceneAssets.mjs";
import { formatArt, sceneArtPrompt, referenceOptions, usesArtReference } from "../src/components/explainer/formatArt.mjs";
import { getWhiteboardStyle } from "../src/components/explainer/whiteboardStyles.mjs";
import { whiteboardTransitionMode } from "../src/components/explainer/whiteboardTransitions.mjs";
import { whiteboardDurationError } from "../src/components/explainer/whiteboardTiming.mjs";
import { chromium } from "playwright";
import { mkdtemp, writeFile, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

// Talks only to the explainer-bridge function; no service-role key on this host.
const BRIDGE=process.env.EXPLAINER_BRIDGE_URL, TOKEN=process.env.EXPLAINER_WORKER_TOKEN;
if(!BRIDGE||!TOKEN)throw new Error("Set EXPLAINER_BRIDGE_URL and EXPLAINER_WORKER_TOKEN");
async function bridge(body, signal){
  const r=await fetch(BRIDGE,{signal,method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+TOKEN},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok||data.error)throw Object.assign(new Error(typeof data.error==="string"?data.error:"Bridge HTTP "+r.status),{status:r.status});
  return data;
}
const hosts={studio:"A slim friendly young man with wavy brown hair, tan skin, teal sweater, navy trousers",finance:"A woman with dark wavy hair reviewing a ledger, amber and teal palette",none:"Use props and scenes without a recurring host"};

function mediaSeconds(path) {
  return Number(execFileSync("ffprobe", ["-v","error","-show_entries","format=duration","-of","csv=p=0",path]));
}

async function downloadNarration(scene, path) {
  const response = await fetch(scene.audio, {signal:AbortSignal.timeout(30_000)});
  if (!response.ok) throw new Error("Could not download saved narration.");
  await writeFile(path, Buffer.from(await response.arrayBuffer()));
  const duration = mediaSeconds(path);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("The saved narration has an unreadable duration.");
  return { path, duration };
}

const usesDataChart = (job, scene) => job.format === "data" && !!scene.chart && scene.presentation?.family !== "illustration";

function priorDataOperations(scenes, index) {
  return scenes.slice(0, index).reduce((history, scene) => {
    const beat = scene.dataBeat;
    return beat ? [...(beat.carry_forward ? history : []), ...beat.operations] : [];
  }, []);
}

async function renderClip(browser,scene,job,local,dir,length,savedVoice){
  const whiteboard = job.format === "whiteboard";
  const frames = whiteboard || !!scene.passage_audio;
  const voice = sceneVoice(job,scene);
  const { motionClipFile, ...renderInput } = scene;
  let renderScene = {...renderInput,
    chartFoley: scene.chartFoley ?? ["animated_presenter","illustrated_host"].includes(job.presenter_mode),
    drawingHand:job.drawing_hand,drawingVoice:voice,drawingGender:job.voice_gender_map?.[voice],
    whiteboardStyle:job.whiteboard_style,
    whiteboardOptions:whiteboard ? job.whiteboard_options : undefined,
  };
  if (scene.passage_audio && scene.audio_start > 0 && (!whiteboard || job.whiteboard_transition == null)) {
    // Preserve the boundary timing of already-queued passage exports.
    renderScene.previousPlate = undefined;
  }
  if (!whiteboard && scene.timelineSeconds && scene.direction?.sound !== "silence" && savedVoice && !usesDataChart(job, scene)) {
    const fitted = join(dir, "voice-fitted.wav");
    execFileSync("ffmpeg", ["-loglevel","error","-y","-i",savedVoice.path,
      "-af",fitRetakeNarration(savedVoice.duration, scene.timelineSeconds),"-ac","1","-ar","48000",fitted]);
    renderScene = {...renderScene,audio:"data:audio/wav;base64," + (await readFile(fitted)).toString("base64")};
  }
  const page=await browser.newPage();
  try{
    await page.addScriptTag({path:"bundle.js"});
    const recording=join(dir,"recording");
    let timing;
    if (frames) {
      timing = await renderFilmClipFrames(page, renderScene, job.caption_config, recording, job.format);
      if (!scene.presenter_url) {
        if (whiteboard && motionClipFile) compositeWhiteboardMotion(recording, motionClipFile, local, timing, getWhiteboardStyle(job.whiteboard_style).monochrome);
        else await rename(recording, local);
        return timing;
      }
    } else {
      const result=await page.evaluate(async ({scene,format,length,captions})=>{
        let timing;
        const blob=await Studio.renderFilm([scene],()=>{},new AbortController().signal,format,length,captions,undefined,
          (_, scenes)=>{timing=scenes?.[0];});
        const bytes=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).slice(String(reader.result).indexOf(";base64,")+8));reader.readAsDataURL(blob);});
        return {bytes,timing};
      },{scene:renderScene,format:job.format,captions:job.caption_config,length});
      await writeFile(recording,Buffer.from(result.bytes,"base64"));
      timing = result.timing;
    }
    const chartDuration=usesDataChart(job,scene) ? timing?.duration : undefined;
    const padChart="tpad=stop_mode=clone:stop_duration=0.6";
    const presenterArgs=[];
    if(scene.presenter_url){
      const response=await fetch(scene.presenter_url);
      if(!response.ok)throw new Error("Could not download saved presenter");
      const hostFile=join(dir,"presenter.mp4");await writeFile(hostFile,Buffer.from(await response.arrayBuffer()));
      presenterArgs.push("-stream_loop","-1","-i",hostFile,"-filter_complex",
        `[0:v]scale=880:496,pad=880:720:0:112:color=0x101923${chartDuration ? ","+padChart : ""}[content];[1:v]scale=400:720:force_original_aspect_ratio=increase,crop=400:720[host];[content][host]hstack=shortest=1[v]`,
        "-map","[v]","-map","0:a:0","-shortest");
    }
    const pictureSeconds=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",recording]));
    const timingArgs=chartDuration
      ? [...(presenterArgs.length ? [] : ["-vf",padChart]),"-af","apad","-t",String(chartDuration)]
      : presenterArgs.length ? [] : scene.timelineSeconds
        ? ["-vf", "tpad=stop_mode=clone:stop_duration=0.2", "-af", "apad", "-t", String(scene.timelineSeconds)]
        : sceneTimingArgs(job.format,pictureSeconds);
    execFileSync("ffmpeg",["-loglevel","error","-y","-i",recording,...(presenterArgs.length ? presenterArgs : ["-map","0:v:0","-map","0:a:0"]),...timingArgs,"-c:v","libx264","-preset","veryfast","-threads","0","-pix_fmt","yuv420p","-c:a","aac","-ar","48000","-r","30",local]);
    return timing;
  }finally{await page.close();}
}

function decodeClip(local) {
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-err_detect", "explode", "-i", local,
    "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"], {stdio:["ignore","ignore","pipe"]});
}

function clipDurations(scenes, dir) {
  return scenes.map((scene, i) => scene.board_timing?.duration ?? scene.passage_timing?.duration ?? mediaSeconds(join(dir,i+".mp4")));
}

async function assembleClips(dir,job,bucket,output){
  const joined=join(dir,"joined.mp4");
  if (job.scenes.some(scene => scene.board_timing || scene.passage_timing)) {
    await stitchWhiteboardClips(dir, clipDurations(job.scenes, dir), joined);
  } else {
    await writeFile(join(dir,"clips"),job.scenes.map((_,i)=> "file '"+i+".mp4'").join("\n"));
    execFileSync("ffmpeg",["-loglevel","error","-y","-f","concat","-safe","1","-i",join(dir,"clips"),"-c","copy","-movflags","+faststart",joined]);
  }
  const musicSource=job.music_path || (job.music_config?.enabled && job.music_url);
  let mixed=false;
  if(musicSource){
    try{
      const response=job.music_path ? await bucket.download(job.music_path) : {data:await fetch(job.music_url,{signal:AbortSignal.timeout(30000)})};
      if(response.error || !response.data || response.data.ok===false)throw new Error("Music download failed");
      const music=join(dir,"music.audio");
      await writeFile(music,Buffer.from(await response.data.arrayBuffer()));
      const seconds=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",joined]));
      const gain=job.format==="whiteboard" ? 0.035 : 0.09;
      execFileSync("ffmpeg",["-loglevel","error","-y","-i",joined,"-stream_loop","-1","-i",music,
        "-filter_complex",`[0:a:0]asplit=2[voice][key];[1:a:0]volume=${gain},afade=t=in:d=1.5,afade=t=out:st=${Math.max(0,seconds-2)}:d=2[m];[m][key]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=400[ducked];[voice][ducked]amix=inputs=2:duration=first:normalize=0[a]`,
        "-map","0:v:0","-map","[a]","-c:v","copy","-c:a","aac","-movflags","+faststart",output]);
      mixed=true;
    }catch(error){console.warn("Music skipped:",String(error.message).slice(0,450));}
  }
  if(!mixed)await writeFile(output,await readFile(joined));
  const probe = path => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", path], {encoding:"utf8"}));
  function logTiming(stage, metadata) {
    const durations = metadata.streams.map(({codec_type, duration}) => ({type: codec_type, seconds: duration}));
    console.info("Export timing", job.id, stage, JSON.stringify(durations));
  }
  let metadata = probe(output);
  logTiming("before alignment", metadata);
  const alignment = narrationAlignmentArgs(metadata);
  if (alignment) {
    const aligned = join(dir, "aligned.mp4");
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", output, ...alignment, aligned]);
    metadata = probe(aligned);
    logTiming("after alignment", metadata);
    inspectExport(metadata);
    await writeFile(output, await readFile(aligned));
    console.info("Aligned export picture to its complete narration track.");
  }
  inspectExport(metadata);
}

async function work(job,token){
  const invoke=(name,body)=>bridge({action:"invoke",id:job.id,token,name,body:name === "generate-visual" ? {...body,format:job.format,...(job.format === "whiteboard" ? {whiteboard_style:job.whiteboard_style} : {})} : body});
  const sceneSpeech = (part, scene = part, continuous = false) => invoke("generate-speech", speechRequest(job,part,scene,continuous));
  if(job.format==="whiteboard"){
    try{
      const catalog=await invoke("generate-speech",{action:"list_voices"});
      job.voice_gender_map=Object.fromEntries((catalog.voices??[]).map(voice=>[voice.id,voice.gender]));
    }catch(error){console.warn("Voice catalog unavailable; using existing hand voice mapping",String(error.message).slice(0,150));}
  }
  const bucket={
    async download(path){const {url}=await bridge({action:"download_url",id:job.id,token,path});const r=await fetch(url);return r.ok?{data:r}:{error:new Error("Download HTTP "+r.status)};},
    async upload(path, bytes, {contentType}) {
      const {url} = await bridge({action:"upload_url", id:job.id, token, path});
      for(let attempt=0;attempt<3;attempt++){
      const response = await fetch(url, {
        method: "PUT",
        headers: {"Content-Type": contentType, "x-upsert": "true"},
        body: bytes,
      }).catch(error=>{if(attempt===2)throw error;return null;});
      if(!response || (attempt<2 && (response.status===429 || response.status>=500))){await response?.body?.cancel();await wait(1000*2**attempt);continue;}
      if (response.ok) return {};
      const detail = (await response.text()).replace(/([?&]token=)[^&\s"']+/gi, "$1[redacted]").trim();
      return {error: new Error(`Upload HTTP ${response.status} (${path.split("/").pop()}): ${detail || response.statusText}`)};
      }
      throw new Error("Upload retries exhausted");
    },
  };
  const dir=await mkdtemp(join(tmpdir(),"explainer-"));
  const scenes=job.scenes;
  const boardStyle = getWhiteboardStyle(job.whiteboard_style);
  const whiteboardStyle = boardStyle.id;
  const whiteboard = job.format === "whiteboard" && job.whiteboard_options != null;
  const motionClip = whiteboard ? job.whiteboard_options.motionClip : undefined;
  const motionIndex = motionClip?.beat - 1;
  let localMotion;
  const motionOnPage = index => index >= 0 && (index === motionIndex ||
    (scenes[index]?.boardRange != null && scenes[index].boardRange.source === scenes[motionIndex]?.boardRange?.source));

  async function loadMotionClip() {
    if (!motionClip || localMotion) return;
    if (!Number.isInteger(motionIndex) || motionIndex < 0 || motionIndex >= scenes.length) {
      throw new Error("Select an existing scene for the whiteboard motion clip.");
    }
    const { url } = await bridge({ action:"download_url", id:job.id, token, path:motionClip.path });
    const response = await fetch(url, { signal:AbortSignal.timeout(45_000) });
    if (!response.ok) throw new Error("Could not download the saved whiteboard motion clip.");
    const destination = join(dir, "whiteboard-motion.mp4");
    await storeWhiteboardMotion(response, destination);
    localMotion = destination;
  }
  let headings;
  async function withBoardPage(scene, index) {
    const prior = previousPlate(scenes,index);
    const openingHook = index === 0 && !!job.story_draft?.hookPlan;
    if (!whiteboard) return { ...scene, previousPlate:prior, openingHook };
    headings ??= planWhiteboardHeadings(scenes,job.id,job.whiteboard_options);
    if (index === motionIndex) await loadMotionClip();
    return {
      ...scene, openingHook,
      boardHeadings: headings[index],
      previousPlate: prior && { ...prior, boardHeadings:headings[index-1], motionInset:motionOnPage(index-1) },
      motionInset: motionOnPage(index),
      motionClipFile: index === motionIndex ? localMotion : undefined,
    };
  }
  const artPrompt = (shot, style = formatArt[job.format]) =>
    sceneArtPrompt(job.format, style, hosts[job.host], scenes.find(scene => scene.production)?.production, shot, whiteboardStyle);
  async function deliver(output) {
    const branding = await bridge({action:"branding",id:job.id,token});
    await assembleClips(dir,job,bucket,output);
    const branded = join(dir,"branded.mp4");
    const progress = "Preparing final export";
    await save({progress});
    const heartbeat = setInterval(() => {
      void save({progress}).catch(error => console.warn("Export lease refresh failed:", error.message));
    }, 60_000);
    try {
      if (await brandExport(output, branded, dir, { ...branding, monochrome: job.format === "whiteboard" && boardStyle.monochrome })) {
        const metadata = JSON.parse(execFileSync("ffprobe", ["-v","error","-show_format","-show_streams","-of","json",branded], {encoding:"utf8"}));
        inspectExport(metadata, ...(branding.resolution === "3840x2160" ? [3840,2160] : []));
        await rename(branded,output);
      }
    } finally { clearInterval(heartbeat); }
  }
  async function savePoster(output, videoPath) {
    const path = videoPath.replace(/\.mp4$/, "-poster.jpg");
    try {
      const seconds = mediaSeconds(output);
      const poster = join(dir, "poster.jpg");
      execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.min(60, seconds * .4)), "-i", output,
        "-frames:v", "1", "-vf", "scale=480:270:force_original_aspect_ratio=decrease", "-q:v", "4", poster], { timeout: 15_000 });
      const { error } = await bucket.upload(path, await readFile(poster), { contentType: "image/jpeg" });
      if (!error) return path;
    } catch { /* The finished video can still be delivered when its optional poster fails. */ }
    console.warn("Export poster unavailable for", job.id);
    return null;
  }
  async function verifyWhiteboard(output) {
    if (job.format !== "whiteboard") return;
    let totalNarration = 0;
    const timing = [];
    for (const [scene_index,scene] of scenes.entries()) {
      let narration = scene.direction?.sound === "silence" ? 0 : scene.board_timing?.narrationSeconds ?? scene.narration_seconds;
      if (!Number.isFinite(narration)) {
        // Resumed clips can predate board_timing. Measure their saved source
        // audio, since the rendered track can contain arbitrary old padding.
        if (scene.passage_audio && Number.isFinite(scene.audio_end)) narration = scene.audio_end-(scene.audio_start ?? 0);
        else {
          const sources = scene.voiceParts?.length ? scene.voiceParts : [{audio:scene.passage_audio ?? scene.audio}];
          narration = 0;
          for (const source of sources) {
            if (!source.audio) { narration = NaN; break; }
            const voice = await downloadNarration(source,join(dir,"timing-voice"));
            narration += voice.duration;
          }
          if (scene.passage_audio) narration -= scene.audio_start ?? 0;
        }
      }
      totalNarration += narration;
      timing.push({
        scene_index, narration_ms:Number.isFinite(narration) ? Math.round(narration*1000) : null,
        reveal_ms:null, scene_ms:Math.round(mediaSeconds(join(dir,scene_index+".mp4"))*1000), line_count:null,
        ...scene.board_timing?.reveal,
      });
    }
    const totals = {selected_duration_seconds:job.seconds,narration_seconds:Number.isFinite(totalNarration) ? totalNarration : null,
      final_duration_seconds:mediaSeconds(output)};
    await save({whiteboard_export_timing:{...totals,scenes:timing}});
    const failure = whiteboardDurationError(totals,scenes.length);
    if (failure) throw new Error(failure);
  }
  // Saves are merges, so a blip is retried instead of losing a finished item.
  let lastSave=Date.now();
  async function save(patch){
    await retrySave(()=>bridge({action:"save",id:job.id,token,patch}),{wait});
    lastSave=Date.now();
  }
  // One finished picture, narration track or clip goes into its own scene only.
  async function saveScene(index,patch,extra={}){
    await retrySave(()=>bridge({action:"save_scene",id:job.id,token,index,patch,...extra}),{wait});
    lastSave=Date.now();
  }
  // Hold the job through a long step so no second worker repeats it. A worker that
  // has saved nothing for 20 minutes stops holding it and the job can be picked up again.
  const holding=setInterval(()=>{
    if(Date.now()-lastSave<20*60_000)void bridge({action:"save",id:job.id,token,patch:{}}).catch(()=>{});
  },60_000);
  async function operation(label,fn){
    // Persist intent before a billable call. A crashed submission needs reconciliation.
    await save({progress:label,operation:label});
    const result=await fn();
    return result;
  }
  async function ensureClips(){
    const missing=[];
    for(const [i,scene] of scenes.entries()){
      const path=scene.clip_path ?? `${job.owner_id}/${job.id}/scene-${i}.mp4`;
      const {data,error}=await bucket.download(path).catch(error=>({error}));
      if(error){if(scene.clip_path || !/not found|does not exist|404/i.test(error.message))throw error;missing.push(i);continue;}
      await writeFile(join(dir,i+".mp4"),Buffer.from(await data.arrayBuffer()));
      if(!scene.clip_path){scene.clip_path=path;await saveScene(i,{clip_path:path});}
    }
    if(!missing.length)return;
    if(!job.output_path)throw new Error("The earlier export has no video to recover clips from.");
    await save({progress:"Recovering scene clips from the earlier export"});
    const {data,error}=await bucket.download(job.output_path);if(error)throw error;
    const original=join(dir,"original.mp4");await writeFile(original,Buffer.from(await data.arrayBuffer()));
    const total=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",original]));
    const lengths=[];
    for(const [i,scene] of scenes.entries()){
      if(scene.data_timing?.duration) {lengths.push(scene.data_timing.duration);continue;}
      if(scene.board_timing?.duration || scene.passage_timing?.duration || scene.timelineSeconds) {
        lengths.push(scene.board_timing?.duration ?? scene.passage_timing?.duration ?? scene.timelineSeconds);continue;
      }
      if(scene.direction?.sound==="silence") {lengths.push(scene.direction.seconds || job.seconds/scenes.length);continue;}
      if(scene.passage_audio && Number.isFinite(scene.audio_end)) {lengths.push(scene.audio_end-scene.audio_start);continue;}
      const urls=scene.voiceParts?.map(part=>part.audio).filter(Boolean) ?? [scene.audio];
      if(!urls.length || urls.some(url=>!url))throw new Error("The earlier scene narration is unavailable for clip recovery.");
      let length=Number(scene.dataBeat?.pause_seconds || 0);
      for(const [part,url] of urls.entries()){
        const response=await fetch(url);if(!response.ok)throw new Error("The earlier scene narration is unavailable for clip recovery.");
        const file=join(dir,`narration-${i}-${part}`);await writeFile(file,Buffer.from(await response.arrayBuffer()));
        length+=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",file]));
      }
      lengths.push(length - (scene.passage_audio ? scene.audio_start : 0));
    }
    const sum=lengths.reduce((a,b)=>a+b,0);if(!sum || !Number.isFinite(total))throw new Error("Could not locate the earlier scene boundaries.");
    let start=0;
    for(const i of scenes.keys()){
      const duration=i===scenes.length-1?total-start:lengths[i]*total/sum;
      if(missing.includes(i)){
        const local=join(dir,i+".mp4");
        execFileSync("ffmpeg",["-loglevel","error","-y","-ss",String(start),"-i",original,"-t",String(duration),"-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-c:a","aac",local]);
        const path=`${job.owner_id}/${job.id}/scene-${i}-recovered.mp4`;
        const uploaded=await bucket.upload(path,await readFile(local),{contentType:"video/mp4"});if(uploaded.error)throw uploaded.error;
        scenes[i].clip_path=path;await saveScene(i,{clip_path:path});
      }
      start+=duration;
    }
  }

  async function saveSubtitles() {
    if(job.caption_config?.enabled){
      const durations = clipDurations(scenes, dir);
      const cues = subtitleSrt(scenes.map(scene => ({...scene, line:stripPerformanceTags(scene.line)})), durations);
      const {error}=await bucket.upload(job.owner_id+"/"+job.id+"/subtitles.srt",Buffer.from(cues),{contentType:"text/plain"});
      if(error)throw error;
    }
  }

  async function editWork(){
    const edit=job.edit_request;
    await ensureClips();
    if(edit.kind==="retake"){
      const i=edit.index;
      if(!Number.isInteger(i)||!scenes[i])throw new Error("Scene to regenerate is missing.");
      const original=scenes[i];
      if (edit.emotion) {
        const narration = retakeNarrationScene(original, edit);
        if (!edit.audio) {
          const result = await operation("Recording replacement narration", () => sceneSpeech(narration));
          if (!result.audio_url) throw new Error("Replacement narration was not returned.");
          edit.audio = result.audio_url;
          if (Array.isArray(result.wordTimings)) edit.wordTimings = result.wordTimings;
          if (typeof result.srt === "string") edit.srt = result.srt;
          await save({edit_request:edit,operation:null});
        }
        const source = join(dir,i+".mp4");
        const whiteboard = job.format === "whiteboard";
        const voice = whiteboard ? undefined : await downloadNarration({ audio:edit.audio }, join(dir,"retake-voice"));
        const duration = mediaSeconds(source);
        if (!Number.isFinite(duration) || duration <= 0) throw new Error("The original scene duration is unavailable.");
        const local = join(dir,"retake.mp4");
        const dataChart = usesDataChart(job, original);
        const changedLine = narration.line !== original.line;
        const needsCaptionUpdate = changedLine && job.caption_config?.enabled && job.caption_config.burnIn;
        if (whiteboard || dataChart || needsCaptionUpdate || (changedLine && job.format === "comic")) {
          const browser = await chromium.launch({ args:["--autoplay-policy=no-user-gesture-required","--disable-dev-shm-usage","--no-sandbox"] });
          try {
            await renderValidatedClip(async () => {
              const timing = await renderClip(browser, await withBoardPage({
                ...narration, audio:edit.audio, wordTimings:edit.wordTimings, srt:edit.srt, voiceParts:undefined,
                timelineSeconds:duration,
                ...(original.dataBeat ? {priorOperations:priorDataOperations(scenes,i)} : {}),
              }, i), job, local, dir, duration, voice);
              if (dataChart) edit.data_timing = timing;
              if (whiteboard) edit.board_timing = timing;
              edit.narration_seconds = timing?.narrationSeconds ?? duration;
            }, () => decodeClip(local));
          } finally { await browser.close(); }
        } else {
          execFileSync("ffmpeg", ["-loglevel","error","-y","-i",source,"-i",voice.path,
            "-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","aac","-ar","48000",
            "-af",fitRetakeNarration(voice.duration,duration)+",apad","-t",String(duration),"-movflags","+faststart",local]);
          decodeClip(local);
          edit.narration_seconds = duration;
        }
        const path = `${job.owner_id}/${job.id}/scene-${i}-take-${edit.request_id}.mp4`;
        const uploaded = await bucket.upload(path,await readFile(local),{contentType:"video/mp4",upsert:true});
        if(uploaded.error)throw uploaded.error;
        await save({edit_request:{...edit,stage:"ready",candidate_path:path},state:"done",progress:`Narration for scene ${i+1} ready for review`,operation:null});
        return;
      }
      const pictures = pictureRetakeRequest(job, edit);
      const artworkReferences = pictures.picture_retake ? pictures : referenceOptions(job.format, scenes, i);
      const candidate={...original,
        prompt:`Replacement direction: ${normalizePictureMentions(edit.prompt)}. Original scene: ${original.prompt ?? ""}`.slice(0,2200)};

      if(original.technical){candidate.direction={...original.direction,treatment:["assemble","cutaway","flow"].find(t=>t!==original.direction?.treatment)};}
      else if(original.depth && !pictures.picture_retake){candidate.direction={...original.direction,treatment:["push_depth","lateral_depth","reveal_depth"].find(t=>t!==original.direction?.treatment)};}
      else if(original.chart && original.presentation?.family!=="illustration"){
        candidate.presentation={...original.presentation,variant:(original.presentation?.variant??0)+1};
      }
      else if(!edit.image){
        const result=await operation("Generating replacement artwork",()=>invoke("generate-visual",{
          ...artworkReferences,image_quality:"low",use_prompt_as_is:true,prompt:artPrompt(candidate.prompt)
        }));
        if(!result.image_url)throw new Error("Replacement artwork was not returned.");
        edit.image=result.image_url;await save({edit_request:edit,operation:null});
      }
      if(edit.image){candidate.image=edit.image;candidate.endImage=undefined;}
      if(job.format==="comic" && edit.image && !edit.endImage){
        const result=await operation("Generating replacement comic panel",()=>invoke("generate-visual",{
          ...artworkReferences,image_quality:"low",use_prompt_as_is:true,prompt:artPrompt("Same cast and scene, a later instant. "+candidate.prompt)
        }));
        if(!result.image_url)throw new Error("Replacement panel was not returned.");
        edit.endImage=result.image_url;await save({edit_request:edit,operation:null});
      }
      if(edit.endImage)candidate.endImage=edit.endImage;
      if(original.dataBeat)candidate.priorOperations=priorDataOperations(scenes,i);
      const browser=await chromium.launch({args:["--autoplay-policy=no-user-gesture-required","--disable-dev-shm-usage","--no-sandbox"]});
      try {
        const timing=await renderClip(browser,await withBoardPage(candidate,i),job,join(dir,"candidate.mp4"),dir,job.seconds/scenes.length);
        if (usesDataChart(job,candidate)) edit.data_timing=timing;
        if (job.format === "whiteboard") edit.board_timing = timing;
      } finally { await browser.close(); }
      const path=`${job.owner_id}/${job.id}/scene-${i}-take-${edit.request_id}.mp4`;
      const uploaded=await bucket.upload(path,await readFile(join(dir,"candidate.mp4")),{contentType:"video/mp4"});if(uploaded.error)throw uploaded.error;
      await save({edit_request:{...edit,stage:"ready",candidate_path:path},state:"done",progress:`Replacement for scene ${i+1} ready for review`,operation:null});
      return;
    }
    if(edit.kind!=="assemble")throw new Error("Unknown edit request.");
    await save({progress:"Reassembling the approved scenes"});
    const output=join(dir,"final.mp4");await deliver(output);
    await verifyWhiteboard(output);
    await saveSubtitles();
    const path=`${job.owner_id}/${job.id}/final-${edit.request_id}.mp4`;
    const uploaded=await bucket.upload(path,await readFile(output),{contentType:"video/mp4"});if(uploaded.error)throw uploaded.error;
    await save({output_path:path,thumbnail_path:await savePoster(output,path),output_history:[...(job.output_history??[]),job.output_path].filter(Boolean).slice(-100),edit_request:null,state:"done",progress:"Ready",error:""});
  }
  let browser;
  try{
    if(job.operation==="Generating background music"){
      job.music_attempted=true;job.operation=null;
      await save({operation:null,music_attempted:true,music_note:"Interrupted music request skipped to avoid duplicate charges."});
    }
    if(job.operation)throw new Error("Interrupted during "+job.operation+". Check provider history before retrying.");
    if(job.edit_request){await editWork();return;}
    const sceneBudget = plannedSceneCount(job.format, job.seconds);
    let count = savedNarrationSceneCount(job.story_draft?.sceneCount, sceneBudget) ?? sceneBudget;
    if (scenes.some(scene => !scene?.saved && !isPlannedScene(scene))) throw new Error("The saved manuscript contains an incomplete scene.");
    const monetizationPlatform = job.story_draft?.monetizationPlatform;
    const researchNotes = job.story_draft?.researchNotes;
    if (scenes.length < count && (job.story_draft || !scenes.length)) {
      await draftExplainer({
        current: { story: job.story_draft ?? undefined, scenes: [...scenes], musicBrief: job.music_brief ?? undefined },
        count: sceneBudget, seconds: job.seconds, narrationMode: job.story_draft?.narrationMode, enableHooks:true, context: planContext, isScene: isPlannedScene,
        brief: { explainerBrief: [job.topic,job.prompt].filter(Boolean).join("\n"), format: job.format,
          pacing: job.pacing, ...(researchNotes?.length ? {researchNotes} : {}), ...(monetizationPlatform ? {monetizationPlatform} : {}), defaultEmotion: job.voice_emotion ?? undefined, ...(job.data_look ? {dataLook:job.data_look} : {}) },
        progress: () => {},
        request: (body, label) => operation(label, () => invoke("generate-script", body)),
        checkpoint: async ({ story, scenes: planned, musicBrief }) => {
          if (researchNotes?.length && story) story = { ...story, researchNotes };
          if (monetizationPlatform && story) story = { ...story, monetizationPlatform };
          await save({ story_draft: story, scenes: planned, ...(musicBrief ? {music_brief:musicBrief} : {}), operation: null });
          scenes.splice(0, scenes.length, ...planned);
          job.story_draft = story;
          count = savedNarrationSceneCount(story?.sceneCount, sceneBudget) ?? sceneBudget;
          job.music_brief = musicBrief;
        },
      });
    }
    while(scenes.length<count){
      const sceneCount=Math.min(6,count-scenes.length);
      const context=planContext(scenes,count,job.seconds);
      const plan=await operation("Planning scenes",()=>invoke("generate-script",{
        explainerBrief:[job.topic,job.prompt].filter(Boolean).join("\n"),format:job.format,pacing:job.pacing,...(researchNotes?.length ? {researchNotes} : {}),...(monetizationPlatform ? {monetizationPlatform} : {}),sceneCount,productionContext:context,defaultEmotion:job.voice_emotion,...(job.data_look?{dataLook:job.data_look}:{}),
      }));
      if(!Array.isArray(plan.scenes)||plan.scenes.length!==sceneCount||!plan.scenes.every(isPlannedScene))throw new Error("Incomplete scene plan");
      if(!context.production && plan.production)plan.scenes[0].production=plan.production;
      if(!job.music_brief && plan.music_brief){
        job.music_brief=plan.music_brief;await save({music_brief:job.music_brief});
      }
      scenes.push(...plan.scenes);
      await save({scenes,operation:null});
    }
    const assemblyOnly = scenes.length > 0 && scenes.every(scene => scene.saved);
    // Later saves touch one scene each, so the arranged edit and shared-picture ranges are stored here.
    if (!assemblyOnly) { arrangeScenes(scenes, job.format, job.whiteboard_transition == null ? null : whiteboardTransitionMode(job.whiteboard_transition), whiteboard); await save({scenes}); }
    if (!assemblyOnly && motionClip && !scenes[motionIndex]?.saved) await loadMotionClip();
    if (!assemblyOnly) await prepareMusic(job,{save,invoke,wait,operation});
    if (!assemblyOnly) await prepareSceneAssets({
      scenes, lockArtwork: usesArtReference(job.format, scenes), data: job.format === "data", comic: job.format === "comic", saveScene, operation, wait,
      imageConcurrency: process.env.EXPLAINER_IMAGE_CONCURRENCY,
      speechConcurrency: process.env.EXPLAINER_SPEECH_CONCURRENCY,
      image: (scene, secondPanel) => invoke("generate-visual", {
        ...referenceOptions(job.format,scenes,scenes.indexOf(scene)), ...(job.format==="whiteboard"?{format:"whiteboard"}:{}), image_quality: "low", use_prompt_as_is: true,
        prompt: artPrompt(secondPanel ? scene.endPrompt || scene.prompt : job.format==="whiteboard" ? boardDescription(scenes,scenes.indexOf(scene),whiteboard) : scene.prompt),
      }),
      speech: sceneSpeech,
      continuousNarration: job.continuous_narration || !!job.story_draft,
      voiceKey: scene => [sceneVoice(job,scene), scene.direction?.emotion ?? job.voice_emotion ?? "neutral"],
    });
    browser=await chromium.launch({args:["--autoplay-policy=no-user-gesture-required","--disable-dev-shm-usage","--no-sandbox"]});
    const history=[];
    let elapsed=0;
    function remember(scene,local){
      if(job.format!=="data")return;
      elapsed+=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",local]));
      history.push({...scene.presentation,family:scene.presentation?.family??scene.chart?.type,variant:scene.presentation?.variant??0,end:elapsed});
    }
    for(const [i,s] of scenes.entries()){
      let clipPath=s.clip_path ?? job.owner_id+"/"+job.id+"/scene-"+i+".mp4";
      const local=join(dir,i+".mp4");
      if(s.saved){
        const {data,error}=await bucket.download(clipPath);if(error)throw error;
        await writeFile(local,Buffer.from(await data.arrayBuffer()));
        try {
          decodeClip(local);
          remember(s,local);
          continue;
        } catch (error) {
          console.warn("Cached clip failed validation", job.id, clipPath.split("/").pop(), error.message.slice(-300));
          clipPath = job.owner_id+"/"+job.id+"/scene-"+i+"-take-"+crypto.randomUUID()+".mp4";
        }
      }
      if(!s.saved && job.format==="data" && s.chart && !s.dataBeat){
        s.presentation ??= choosePresentation(s,history,elapsed,!!job.data_look);
        if(s.presentation.family==="illustration" && !s.image){
          const earlier=scenes.slice(0,i).filter(sc=>sc.presentation?.family==="illustration").slice(-3);
          const result=await operation("Illustrating scene "+(i+1),()=>invoke("generate-visual",{
            image_quality:"low",use_prompt_as_is:true,
            prompt:artPrompt(s.prompt+" Narration: "+s.line+" Earlier compositions to avoid: "+earlier.map(sc=>sc.label).join(", "), "Crisp editorial illustration of the event itself. Exclude charts, text, numbers and dashboard frames.")
          }));
          if(!result.image_url)throw new Error("Missing scene illustration");
          s.image=result.image_url;
        }
        await saveScene(i,{presentation:s.presentation,...(s.image?{image:s.image}:{})},{operation:null});
      }
      if(s.saved && job.presenter_mode==="animated_presenter" && s.direction?.sound!=="silence" && !s.presenter_url) throw new Error("Missing cached presenter for scene "+(i+1));
      if(!s.saved && s.direction?.sound!=="silence" && job.presenter_mode==="animated_presenter" && !s.presenter_url){
        if(!s.presenter_request){s.presenter_request=crypto.randomUUID();await saveScene(i,{presenter_request:s.presenter_request});}
        for(;;){
          const result=await bridge({action:"presenter",id:job.id,token,index:i,request_id:s.presenter_request,job_id:s.presenter_id});
          const take=result.job;
          if(!take?.id || ["failed","save_failed"].includes(take.state))throw new Error(take?.error||"Presenter unavailable");
          s.presenter_id=take.id;s.presenter_url=take.video_url;await saveScene(i,{presenter_id:s.presenter_id,...(s.presenter_url?{presenter_url:s.presenter_url}:{})},{progress:"Animating presenter "+(i+1)});
          if(s.presenter_url)break;
          await wait(4000);
        }
      }
      // A clip already in storage from before an interruption is kept, not rendered again.
      const presenterReady=job.presenter_mode!=="animated_presenter" || s.direction?.sound==="silence" || !!s.presenter_url;
      if(!s.saved && !s.clip_path && presenterReady && !usesDataChart(job,s) && await reuseStoredClip(clipPath,{
        download:path=>bucket.download(path),
        keep:async data=>writeFile(local,Buffer.from(await data.arrayBuffer())),
        check:()=>decodeClip(local),
      })){
        s.saved=true;s.clip_path=clipPath;
        await saveScene(i,{saved:true,clip_path:clipPath},{progress:"Kept saved scene "+(i+1)+" of "+count});
        remember(s,local);
        continue;
      }
      await save({progress:"Rendering scene "+(i+1)+" of "+count});
      const directed=s.dataBeat ? {...s,priorOperations:priorDataOperations(scenes,i)} : s;
      let timing;
      await renderValidatedClip(
        async () => {
          timing=await renderClip(browser,await withBoardPage(directed,i),job,local,dir,job.seconds/count);
        },
        () => decodeClip(local),
      );
      if (timing && (job.format === "whiteboard" || s.passage_audio)) {
        const resumeLegacy = job.format !== "whiteboard" && !s.passage_audio && !s.timelineSeconds && scenes.some(saved => saved.saved && !saved.timelineSeconds);
        const key = job.format === "whiteboard" ? "board_timing" : "passage_timing";
        s[key] = timing;
        s.narration_seconds = timing.narrationSeconds;
        if (!resumeLegacy) s.timelineSeconds = timing.duration;
        // A retry can discover the uploaded clip before the final scene save.
        await saveScene(i,{[key]:timing,narration_seconds:s.narration_seconds,
          ...(s.timelineSeconds !== undefined ? {timelineSeconds:s.timelineSeconds} : {})});
      }
      const {error}=await bucket.upload(clipPath,await readFile(local),{contentType:"video/mp4",upsert:true});if(error)throw error;
      if(usesDataChart(job,s))s.data_timing=timing;
      s.saved=true;s.clip_path=clipPath;
      await saveScene(i,{saved:true,clip_path:clipPath,...(s.data_timing?{data_timing:s.data_timing}:{})});
      remember(s,local);
    }
    await save({progress:"Saving final MP4"});
    const out=join(dir,"final.mp4");
    await deliver(out);
    await verifyWhiteboard(out);
    await saveSubtitles();
    const path=job.owner_id+"/"+job.id+"/final.mp4";
    const {error}=await bucket.upload(path,await readFile(out),{contentType:"video/mp4",upsert:true});if(error)throw error;
    await save({state:"done",progress:"Ready",output_path:path,thumbnail_path:await savePoster(out,path)});
    const hookPlan = job.story_draft?.hookPlan;
    await finishHookCheck({
      plan:hookPlan,
      record:report=>bridge({action:"hook_report",id:job.id,token,output_path:path,report},AbortSignal.timeout(10_000)),
      onError:error=>console.warn("Optional hook check unavailable",job.id,error instanceof Error ? error.name : "Error"),
      run:()=>reviewFinishedHooks({
        plan:hookPlan, scenes, durations:clipDurations(scenes,dir), filmSeconds:mediaSeconds(out), source:out, dir,
        prefix:`${job.owner_id}/${job.id}`,
        upload:async (still,bytes)=>{
          const {error} = await bucket.upload(still,bytes,{contentType:"image/jpeg"});
          if (error) throw error;
        },
        review:async points=>(await bridge({action:"hook_review",id:job.id,token,output_path:path,points},AbortSignal.timeout(32_000))).reviews,
      }),
    });
  }catch(e){
    const detail=String(e.message).slice(0,450);
    // Only replay assembly from fully saved clips; never replay a paid operation.
    const attempt=job.assembly_retries??0;
    if(!job.edit_request && attempt<2 && scenes.length && scenes.every(scene=>scene.saved) && !job.operation && /Upload HTTP (408|429|5\d\d)|fetch failed|network/i.test(detail)){
      await save({assembly_retries:attempt+1,state:"running",progress:"Retrying delivery after lease expiry"});
    }else{
      await save({state:"attention",error:detail});
    }
  }
  finally{clearInterval(holding);await browser?.close();await rm(dir,{recursive:true,force:true});}
}
void (async function joinedHookQueue() {
  for (;;) {
    try {
      const token=crypto.randomUUID();
      const {job}=await bridge({action:"claim_joined_hook",token},AbortSignal.timeout(10000));
      if (job) {await workJoinedHook(job,token,bridge);continue;}
    } catch (error) {
      console.warn("Joined hook queue:",error.message);
    }
    await wait(5000);
  }
})();
while(true){
  try{
    const token=crypto.randomUUID();
    const {job}=await bridge({action:"claim",token});
    if(job){await work(job,token);continue;}
  }catch(e){console.error("Worker:",e.message);}
  await wait(5000);
}
