import { stripPerformanceTags } from "../../../supabase/functions/_shared/narrationPerformance";
import { silhouettePlate } from "./silhouettePlate";
import type { BeatDirection } from "../../../supabase/functions/_shared/explainerDirection";
import { drawKinetic, drawMap, drawTechnical, drawParallax, paintDirected, planBoard } from "./directedScene";
import { dataFrame, planDataCue } from "./dataCue";
import { chartFoley } from "./dataAudio";
import { drawCaption, defaultCaptions, type CaptionConfig } from "./captions";
import { drawChart, drawOperations, type DataOperation, type DataBeat, type Chart } from "./drawChart";
import { boardStrokes, drawBoard, drawComic, type StoryFormat } from "./sceneStyles";
import { handForVoice, loadDrawingHand } from "./drawingHand";
import { boardCueWindows, minimumBoardDrawingSeconds, planBoardLettering } from "./boardTimeline";
import { whiteboardOptions, withWhiteboardCamera } from "./whiteboardMotion";
import { prepareBoardLettering } from "./boardLettering";
import { planWhiteboardHeadings } from "./whiteboardLettering.mjs";
import { whiteboardLetteringTheme } from "./whiteboardStyles.mjs";
import { prepareBoardArtwork, type BoardArtwork, type BoardHeading } from "./whiteboardArtwork";
import { paintsWhiteboardTransition, type WhiteboardTransitionMode } from "./whiteboardTransitions.mjs";
import { whiteboardFps, whiteboardSceneTiming } from "./whiteboardTiming.mjs";
import { whiteboardAudio } from "./whiteboardAudio";
import { drawBoardTransition, finishedBoard, markerFoley, withBoardPalette } from "./boardRenderer";
import type { BoardCue, NarrationWord } from "../../../supabase/functions/_shared/whiteboardCues";
export interface FilmScene {
  timelineSeconds?: number;
  chartFoley?: boolean;
  boardCues?: BoardCue[];
  boardTransition?: WhiteboardTransitionMode;
  whiteboardStyle?: string;
  openingHook?: boolean;
  whiteboardOptions?: unknown;
  boardHeadings?: BoardHeading[];
  boardSeed?: string;
  motionInset?: boolean;
  boardFoley?: boolean;
  wordTimings?: NarrationWord[];
  wordTimingScale?: number;
  legacyDrawingHold?: boolean;
  cameraRange?: {source:number;from:number;to:number;direction:BeatDirection};
  boardRange?: {source:number;from:number;to:number};
  edit?: {effect:string;seconds:number};
  previousPlate?: {image:string;direction?:BeatDirection;boardRange?: FilmScene["boardRange"]; boardHeadings?: BoardHeading[]; motionInset?: boolean};
  drawingHand?: import("./drawingHand").HandTone;
  drawingGender?: import("./drawingHand").HandModel;
  drawingVoice?: string;
  direction?: BeatDirection;
  line: string;
  prompt: string;
  label: string;
  chart?: Chart;
  technical?: {title:string;parts:{id:string;label:string;x:number;y:number;shape:"circle"|"box"|"blade"|"gear"|"pipe"|"vessel"}[];links:{from:string;to:string}[]};
  depth?: {planes:[{kind:"ridge"|"architecture"|"foliage";color:string;height:number;offset:number},{kind:"ridge"|"architecture"|"foliage";color:string;height:number;offset:number}]};
  typography?: {text:string};
  boardLetteringLayer?: BoardHeading["layer"];
  map?: {kind:"route"|"timeline";points:{label:string;x:number;y:number}[]};
  presentation?: {family:string; variant:number; theme?:import("./drawChart").ChartTheme};
  dataBeat?: DataBeat;
  srt?: string;
  voiceParts?: {line:string; audio:string; wordTimings?:NarrationWord[]}[];
  priorOperations?: DataOperation[];
  diagram?: {kind: "flow" | "comparison" | "sequence"; labels: string[]};
  image?: string;
  endImage?: string;
  endPrompt?: string;
  transitionText?: string;
  audio?: string;
  passage_audio?: string;
  audio_start?: number;
  audio_end?: number | null;
  job_id?: string;
  endpoint_id?: string;
}

export type FilmSceneTiming = {
  audioOffset: number; narrationSeconds: number; duration: number;
  reveal?: { narration_ms:number; reveal_ms:number; scene_ms:number; line_count:number; compressed_reveal:boolean; alignment_fallback:boolean };
};

async function loadImage(url: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  return image;
}

type WriteBoardFrame = (base64: string) => Promise<void>;

export async function renderFilmFrames(scene: FilmScene, captions: CaptionConfig, writeFrame: WriteBoardFrame, format: StoryFormat = "whiteboard") {
  let timing!: FilmSceneTiming;
  const wav = await renderFilm([scene], () => {}, new AbortController().signal, format, 0, captions,
    undefined, (_, scenes) => { timing = scenes![0]; }, writeFrame);
  const audio = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(wav);
  });
  return { audio, timing };
}

export async function renderFilm(scenes: FilmScene[], progress: (seconds: number) => void, signal: AbortSignal, format: StoryFormat = "illustrated", seconds = 60, captionConfig: CaptionConfig = defaultCaptions, onSubtitles?: (text:string)=>void, onNarrationTiming?: (durations:number[], timing?:FilmSceneTiming[])=>void, writeBoardFrame?: WriteBoardFrame) {
  scenes = scenes.map(scene => ({ ...scene, line: stripPerformanceTags(scene.line ?? "") }));
  const inferredHeadings: BoardHeading[][] = format === "whiteboard" && scenes.some(scene=>scene.boardHeadings === undefined)
    ? planWhiteboardHeadings(scenes,scenes[0]?.boardSeed ?? scenes[0]?.prompt ?? "whiteboard",whiteboardOptions(scenes[0]?.whiteboardOptions))
    : [];
  const mime = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find(type =>
    typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type));
  if (!writeBoardFrame && !mime) throw new Error("Video export requires a browser with MediaRecorder support.");
  const recordingContext = writeBoardFrame ? undefined : new AudioContext();
  const ctx = recordingContext ?? new OfflineAudioContext(1, 1, 48000);
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const pen = canvas.getContext("2d");
  if (!pen) { await recordingContext?.close(); throw new Error("Video export requires a 2D canvas."); }
  // Keep the recording surface attached, even in the headless export worker.
  canvas.style.position = "fixed";
  canvas.style.left = "-9999px";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  let stream: MediaStream | undefined;
  let frame = 0;
  try {
    await recordingContext?.resume();
    const assets = await Promise.all(scenes.map(async (scene, index) => {
      async function decode(url:string) {
        const response = await fetch(url,{signal});
        if (!response.ok) throw new Error("Could not load the saved narration.");
        const audio = await ctx.decodeAudioData(await response.arrayBuffer());
        if (!scene.passage_audio || scene.passage_audio !== url || scene.voiceParts?.length) return audio;
        const start = Math.round((scene.audio_start ?? 0) * audio.sampleRate);
        const end = Math.min(audio.length, scene.audio_end == null ? audio.length : Math.round(scene.audio_end * audio.sampleRate));
        if (!Number.isSafeInteger(start) || start < 0 || !(end > start)) throw new Error("The saved narration passage has an invalid scene boundary.");
        const slice = ctx.createBuffer(audio.numberOfChannels, end - start, audio.sampleRate);
        for (let channel = 0; channel < audio.numberOfChannels; channel++) {
          slice.copyToChannel(audio.getChannelData(channel).subarray(start, end), channel);
        }
        return slice;
      }
      const [image, chunks] = await Promise.all([
        format === "data" && scene.chart && scene.presentation?.family!=="illustration" || format === "scientific" && scene.technical ? null : loadImage(scene.image!),
        scene.direction?.sound==="silence" ? Promise.resolve([ctx.createBuffer(1,Math.max(1,Math.round(ctx.sampleRate*(format === "whiteboard" ? .5 : scene.timelineSeconds ?? scene.direction.seconds))),ctx.sampleRate)]) : Promise.all((scene.voiceParts?.map(part=>part.audio) ?? [scene.audio!]).map(decode)),
      ]);
      const beat = scene.dataBeat;
      const pause = scene.passage_audio ? 0 : Math.min(3,Math.max(0,beat?.pause_seconds || 0));
      let audio = chunks[0];
      if(chunks.length>1 || pause){
        const frames=chunks.reduce((n,part)=>n+part.length,0)+Math.round(ctx.sampleRate*pause);
        audio=ctx.createBuffer(Math.max(...chunks.map(part=>part.numberOfChannels)),frames,ctx.sampleRate);
        let offset=0;
        for(const part of chunks){
          for(let c=0;c<audio.numberOfChannels;c++)
            audio.copyToChannel(part.getChannelData(Math.min(c,part.numberOfChannels-1)),c,offset);
          offset+=part.length;
        }
      }
      const last = scene.endImage ? await loadImage(scene.endImage) : image;
      const speech = chunks.reduce((total, chunk) => total + chunk.duration, 0);
      let timing: ReturnType<typeof planDataCue> | undefined;
      if (format === "data" && scene.chart && !image) {
        let offset = 0;
        const parts = scene.voiceParts?.flatMap((part, i) => {
          const start = offset;
          offset += chunks[i]?.duration ?? 0;
          return (part.wordTimings ?? []).map(word => ({ ...word, start: word.start + start, end: word.end + start }));
        });
        const tail = chunks.length > 1 && scene.voiceParts?.[1]
          ? { start: chunks[0].duration, line: scene.voiceParts[1].line, duration: chunks[1].duration } : undefined;
        timing = planDataCue({ line: scene.line, phrase: beat?.cue_phrase ?? scene.chart.cue_phrase, speech,
          audio: audio.duration, words: parts?.length ? parts : scene.wordTimings, srt:scene.srt, split:tail,
          continuesFrom: !!scene.passage_audio && (scene.audio_start ?? 0) > 0,
          continuesInto: !!scene.passage_audio && scene.audio_end != null });
      }
      const shadow = format === "silhouette" && image ? silhouettePlate(image) : undefined;
      const shadowEnd = shadow && last && last !== image ? silhouettePlate(last) : shadow;
      const prior = scene.previousPlate?.image ? await loadImage(scene.previousPlate.image) : null;
      const priorPlate = format==="silhouette" && prior ? silhouettePlate(prior) : prior;
      const handModel = handForVoice(scene.drawingVoice ?? scene.direction?.voice,scene.drawingGender);
      const boardOptions = whiteboardOptions(scene.whiteboardOptions);
      const hand = format === "whiteboard" && boardOptions.showHand ? {model:handModel,art:await loadDrawingHand(handModel,scene.drawingHand ?? "white")} : undefined;
      const traceOnly = format === "whiteboard" && scene.whiteboardOptions != null;
      const artwork = image && traceOnly ? prepareBoardArtwork(image,scene.whiteboardStyle,boardOptions) : undefined;
      async function lettering(source:BoardArtwork | undefined, headings:BoardHeading[] | undefined, inset?:boolean) {
        if (!traceOnly || !source || !headings?.[0] || boardOptions.lettering === "none") return;
        const {font}=whiteboardLetteringTheme(scene.whiteboardStyle,boardOptions.fontFamily);
        const {loadWhiteboardFont,letteringFontStack}=await import("./whiteboardFonts");
        await loadWhiteboardFont(font);
        return prepareBoardLettering(source,headings[0],scene.whiteboardStyle,boardOptions,letteringFontStack(font),inset);
      }
      const priorArtwork = prior && traceOnly ? prepareBoardArtwork(prior,scene.whiteboardStyle,boardOptions) : undefined;
      const [title,priorTitle]=await Promise.all([
        lettering(artwork?.art,scene.boardHeadings ?? inferredHeadings[index],scene.motionInset),
        lettering(priorArtwork?.art,scene.previousPlate?.boardHeadings ?? inferredHeadings[index-1],scene.previousPlate?.motionInset),
      ]);
      let spokenOffset = 0;
      const voiceWords = format === "whiteboard" ? scene.voiceParts?.flatMap((part,i) => {
        const offset = spokenOffset;
        spokenOffset += chunks[i]?.duration ?? 0;
        return (part.wordTimings ?? []).map(word => ({...word,start:word.start+offset,end:word.end+offset}));
      }) : undefined;
      return {prior,priorPlate,priorArtwork,priorTitle,image, shadow, shadowEnd, audio, last, speech, timing, hand, boardOptions, traceOnly, artwork, title,
        strokes: artwork?.strokes ?? (format === "whiteboard" && image ? boardStrokes(image, scene.whiteboardStyle) : []),
        words:voiceWords?.length ? voiceWords : scene.wordTimings};
    }));
    signal.throwIfAborted();
    const boardTiming: FilmSceneTiming[] = format === "whiteboard" ? assets.map((asset, i) => {
      const scene = scenes[i];
      // Saved browser timelines and resumed legacy drawings keep their authored length.
      const natural = !scene.legacyDrawingHold && (writeBoardFrame || scene.timelineSeconds === undefined);
      if (natural) {
        const drawing = asset.traceOnly ? minimumBoardDrawingSeconds(asset.strokes, scene.boardRange, scene.openingHook) : 0;
        const title = asset.title?.heading.from;
        const drawsTitle = title !== undefined && title >= (scene.boardRange?.from ?? 0) && title < (scene.boardRange?.to ?? 1);
        return whiteboardSceneTiming(asset.audio.duration, scene, !!asset.prior, scene.direction?.sound === "silence",
          drawing && drawsTitle ? drawing + 1.1 : drawing);
      }
      const duration = scene.timelineSeconds ?? asset.audio.duration * (scene.legacyDrawingHold && asset.strokes.length ? 2 : 1);
      return { audioOffset: 0, narrationSeconds: scene.direction?.sound === "silence" ? 0 : asset.audio.duration,
        duration: writeBoardFrame ? Math.ceil(duration * whiteboardFps) / whiteboardFps : duration };
    }) : [];
    const sceneDurations = assets.map((asset, i) => {
      const duration = boardTiming[i]?.duration ?? asset.timing?.duration ?? asset.audio.duration;
      return writeBoardFrame ? Math.ceil(duration * whiteboardFps - 1e-9) / whiteboardFps : duration;
    });
    const boards = boardTiming.map((timing, i) => {
      const scene = scenes[i], asset = assets[i];
      const natural = !scene.legacyDrawingHold && (writeBoardFrame || scene.timelineSeconds === undefined);
      const effect = scene.edit?.effect;
      const firstCue = !natural && asset.prior && scene.boardCues
        ? boardCueWindows(scene.boardCues, scene.wordTimings, scene.srt, scene.wordTimingScale).find(Boolean)?.start : undefined;
      const transition = natural ? timing.audioOffset : asset.prior && paintsWhiteboardTransition(effect)
        ? Math.min(scene.edit?.seconds ?? 0, timing.duration / 3, firstCue ?? timing.duration) : 0;
      // A frame at exactly duration is outside the fixed-rate scene export.
      const lastFrame = (Math.round(timing.duration * whiteboardFps) - 1) / whiteboardFps;
      const end = writeBoardFrame ? lastFrame : timing.duration;
      const letterTiming = asset.title && planBoardLettering(asset.title.heading.from,scene.boardRange,transition,end,asset.title.lines.length);
      const timeline = planBoard(asset.strokes, { lettering:letterTiming, traceOnly: asset.traceOnly, openingHero:scene.openingHook, duration: timing.duration, speechDuration: asset.audio.duration, transition,
        drawingEnd: writeBoardFrame ? lastFrame : undefined,
        range: scene.boardRange, cues: scene.boardCues, words: asset.words, srt: scene.srt,
        ...(natural ? { speechStart: timing.audioOffset } : { timingScale: scene.wordTimingScale }) });
      const revealEnd = Math.max(timeline.marks.at(-1)?.end ?? transition, letterTiming?.sweeps?.at(-1)?.end ?? transition);
      timing.reveal = {
        narration_ms: Math.round(timing.narrationSeconds * 1000),
        reveal_ms: Math.round(Math.max(0, revealEnd - transition) * 1000),
        scene_ms: Math.round(timing.duration * 1000),
        line_count: letterTiming?.sweeps?.length ?? 0,
        compressed_reveal: false,
        alignment_fallback: !asset.words?.length && !scene.srt,
      };
      let previous;
      if (transition && asset.prior) {
        const prior = scene.previousPlate;
        const priorArtwork = asset.priorArtwork;
        const priorStrokes = priorArtwork?.strokes ?? boardStrokes(asset.prior, scene.whiteboardStyle);
        const stillSeconds=asset.traceOnly ? Math.max(1,minimumBoardDrawingSeconds(priorStrokes,prior?.boardRange)) : 1;
        previous = finishedBoard(priorArtwork?.art ?? asset.prior, planBoard(priorStrokes, {
          duration: stillSeconds, speechDuration: stillSeconds, range: prior?.boardRange, traceOnly: asset.traceOnly,
          lettering: asset.priorTitle && asset.priorTitle.heading.from < (prior?.boardRange?.to ?? 1) ? {initial:true} : undefined,
        }), canvas.width, canvas.height, scene.whiteboardStyle, asset.boardOptions.camera, prior?.boardRange?.to ?? 1, asset.traceOnly, prior?.motionInset, asset.priorTitle);
      }
      return { timeline, transition, previous, effect, lastFrame, options: asset.boardOptions };
    });
    const duration = sceneDurations.reduce((sum, seconds) => sum + seconds, 0);
    // Give the recorder time to deliver the final held frame. Worker exports
    // trim this tail against the same authored chart duration.
    const stopAt = duration + (assets[assets.length - 1]?.timing ? .25 : 0);
    if (!(duration > 0)) throw new Error("Narration has no playable duration.");
    const narration = assets.map((asset, i) => boardTiming[i] ?? ({
      audioOffset: asset.timing?.audioOffset ?? 0,
      narrationSeconds: scenes[i].direction?.sound === "silence" ? 0 : asset.timing ? asset.speech : asset.audio.duration,
      duration: sceneDurations[i],
    }));
    onNarrationTiming?.(narration.map(scene => scene.narrationSeconds), narration);
    const starts: number[] = [];
    let offset = 0;
    for (const seconds of sceneDurations) {
      starts.push(offset);
      offset += seconds;
    }
    if(onSubtitles && captionConfig.enabled){
      const stamp=(seconds:number)=>new Date(Math.round(seconds*1000)).toISOString().slice(11,23).replace(".",",");
      onSubtitles(scenes.flatMap((scene,i)=>scene.line && narration[i].narrationSeconds > 0 ? [[i+1,stamp(starts[i]+narration[i].audioOffset)+" --> "+stamp(starts[i]+narration[i].audioOffset+narration[i].narrationSeconds),scene.line].join("\n")] : []).join("\n\n")+"\n");
    }
    function paintScene(t: number, i: number) {
      const p = Math.min(1, (t - starts[i]) / sceneDurations[i]);
      const image = assets[i].image;
      const chart = scenes[i].chart;
      if(format==="data" && chart && scenes[i].presentation?.family==="illustration" && image){
        const v=scenes[i].presentation!.variant;
        const scale=Math.max(1280/image.width,720/image.height)*(1+.07*(v%2?p:1-p));
        const w=image.width*scale,h=image.height*scale;
        pen.drawImage(image,(1280-w)*(v%3===0?p:1-p),(720-h)/2,w,h);
        // Keep factual labels separate from the generated artwork.
        if(chart.highlight_metric && p>.45){
          pen.save();
          pen.font="bold 32px sans-serif";pen.fillStyle="white";
          pen.shadowColor="black";pen.shadowBlur=8;
          pen.fillText(chart.highlight_metric,60,85,1060);pen.restore();
        }
        return;
      }
      if (format === "data" && chart) {
        const beat = scenes[i].dataBeat;
        const frame = dataFrame(assets[i].timing!, t - starts[i]);
        if (beat) {
          let history = scenes[i].priorOperations ?? [];
          if (!scenes[i].priorOperations) for (const previous of scenes.slice(0,i)) {
            const b = previous.dataBeat;
            history = b ? [...(b.carry_forward ? history : []), ...b.operations] : [];
          }
          drawOperations(pen, beat.carry_forward ? history : [], beat.operations,
            frame.progress, chart.unit ?? "", scenes[i].presentation?.variant, frame.setup);
          return;
        }
        drawChart(pen, chart, frame, scenes[i].presentation?.variant, scenes[i].presentation?.theme);
        return;
      }
      if(format==="scientific" && scenes[i].technical){drawTechnical(pen,image,scenes[i].technical!,p,scenes[i].direction?.treatment);return;}
      if(format==="parallax" && scenes[i].depth){drawParallax(pen,image,scenes[i].depth!,p,scenes[i].direction?.treatment);return;}
      if(format==="kinetic") { drawKinetic(pen, image, scenes[i].typography?.text ?? scenes[i].line, p, scenes[i].direction?.treatment); return; }
      if(format==="maps" && scenes[i].map) { drawMap(pen,image,scenes[i].map!,p); return; }
      if (!image) return;
      if(format === "whiteboard"){
        const time = t - starts[i], board = boards[i];
        if (board.previous && time < board.transition) {
          drawBoardTransition(pen, board.previous, time / board.transition, board.effect);
        } else {
          const hand = writeBoardFrame && board.timeline.exit && time >= board.lastFrame - 1e-9
            ? undefined : assets[i].hand;
          const range = scenes[i].boardRange;
          const end = writeBoardFrame ? board.lastFrame : board.timeline.duration;
          const elapsed = Math.max(0, Math.min(1, (time - board.transition) / Math.max(1 / whiteboardFps, end - board.transition)));
          const position = range ? range.from + elapsed * (range.to - range.from) : elapsed;
          withWhiteboardCamera(pen, board.options.camera, position, () => drawBoard(pen, assets[i].artwork?.art ?? image, assets[i].strokes, p, hand, {
            timeline: board.timeline, time, whiteboardStyle: scenes[i].whiteboardStyle, floatObjects: board.options.floatObjects,
            traceOnly: assets[i].traceOnly, motionInset: scenes[i].motionInset, lettering: assets[i].title,
          }), scenes[i].motionInset);
        }
        return;
      }
      if(format === "comic"){ drawComic(pen,image,assets[i].last ?? image,p,scenes[i].line,scenes[i].direction?.treatment); return; }
      const camera=scenes[i].cameraRange;
      if(camera){
        paintDirected(pen,assets[i].shadow ?? image,camera.direction,camera.from+p*(camera.to-camera.from));
        return;
      }
      const direction=scenes[i].direction;
      if(direction){
        paintDirected(pen,assets[i].shadow ?? image,direction,p);
        if(scenes[i].endImage && assets[i].last && p>.72){
          pen.save();pen.globalAlpha=Math.min(1,(p-.72)/.2);
          paintDirected(pen,assets[i].shadowEnd ?? assets[i].last!,direction,p);pen.restore();
        }
        return;
      }
      const scale = Math.max(1280 / image.width, 720 / image.height) * 1.08;
      const w = image.width * scale, h = image.height * scale;
      pen.drawImage(assets[i].shadow ?? image, (1280-w)*(.35+.3*(i%2 ? 1-p : p)), (720-h)/2, w, h);
      if(scenes[i].endImage && p>.65){
        pen.save(); pen.globalAlpha=Math.min(1,(p-.65)/.25); pen.drawImage(assets[i].shadowEnd ?? assets[i].last ?? image,0,0,1280,720); pen.restore();
      }
      if(format==="motiongraphics"){
        pen.save();
        const phase=(p*3)%1;
        pen.strokeStyle="rgba(98,235,201,"+(1-phase)*.75+")";
        pen.lineWidth=5; pen.beginPath(); pen.arc(640,360,110+phase*170,0,Math.PI*2); pen.stroke(); pen.restore();
      }
    }
    function draw(t:number){
      let i=starts.length-1;while(i>0 && starts[i]>t)i--;
      if (format === "whiteboard") withBoardPalette(pen, scenes[i].whiteboardStyle, () => drawScene(t, i));
      else drawScene(t, i);
    }
    function drawScene(t: number, i: number) {
      paintScene(t, i);
      const prior=assets[i].priorPlate, edit=scenes[i].edit;
      const span=Math.min(edit?.seconds ?? 0,assets[i].audio.duration/3);
      const elapsed=t-starts[i];
      if(format !== "whiteboard" && prior && span>0 && elapsed<span){
        const t=elapsed/span, ease=t*t*(3-2*t);
        pen.save();
        if(edit?.effect==="paper_wipe"){
          pen.beginPath();pen.rect(ease*canvas.width,0,(1-ease)*canvas.width,canvas.height);pen.clip();
        }else pen.globalAlpha=1-ease;
        const dir=scenes[i].previousPlate?.direction;
        if(dir)paintDirected(pen,prior,dir,1);
        else pen.drawImage(prior,0,0,canvas.width,canvas.height);
        pen.restore();
      }
      if(captionConfig?.enabled && captionConfig.burnIn){
        const time = elapsed - narration[i].audioOffset, speech = narration[i].narrationSeconds;
        if (scenes[i].line && speech > 0 && time >= 0 && time < speech) drawCaption(pen, scenes[i].line, time / speech, captionConfig);
      }
    }
    const foley = assets.map(({ timing }, i) => {
      if (typeof ctx.createBuffer !== "function") return;
      if (boards[i] && scenes[i].boardFoley !== false) return markerFoley(ctx, boards[i].timeline);
      const chart = scenes[i].chart;
      if (timing && chart && scenes[i].chartFoley) return chartFoley(ctx, chart, timing);
    });
    if (writeBoardFrame) {
      const frames = Math.round(duration * whiteboardFps);
      for (let i = 0; i < frames; i++) {
        signal.throwIfAborted();
        draw(i / whiteboardFps);
        await writeBoardFrame(canvas.toDataURL("image/png").slice("data:image/png;base64,".length));
      }
      return await whiteboardAudio(assets[0].audio, narration[0], foley[0]);
    }
    if (!recordingContext || !mime) throw new Error("Video export requires MediaRecorder.");
    const output = recordingContext.createMediaStreamDestination();
    stream = canvas.captureStream(30);
    const videoTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
    if (!videoTrack || videoTrack.readyState === "ended") throw new Error("The browser returned no video recording track.");
    stream.addTrack(output.stream.getAudioTracks()[0]);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4000000 });
    const parts: Blob[] = [];
    draw(0);
    return await new Promise<Blob>((resolve, reject) => {
      const abort = () => { if (recorder.state !== "inactive") recorder.stop(); reject(new Error("Render interrupted. Your scenes are saved.")); };
      recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      recorder.onerror = () => { abort(); };
      recorder.onstop = () => {
        signal.removeEventListener("abort", abort);
        if (parts.length) resolve(new Blob(parts, {type: recorder.mimeType}));
        else reject(new Error("The browser returned an empty recording."));
      };
      recorder.start(1000);
      signal.addEventListener("abort", abort, {once: true});
      const start = recordingContext.currentTime;
      assets.forEach(({audio}, i) => {
        const source = recordingContext.createBufferSource();
        source.buffer = audio;
        source.connect(output);
        source.start(start + starts[i] + narration[i].audioOffset);
        if (foley[i]) {
          const marker = recordingContext.createBufferSource();
          marker.buffer = foley[i]!;
          marker.connect(output);
          marker.start(start + starts[i]);
        }
      });
      function tick() {
        const t = recordingContext.currentTime - start;
        draw(Math.min(duration,t));
        videoTrack?.requestFrame?.();
        progress(Math.floor(Math.min(duration, t)));
        if (t >= stopAt) recorder.stop();
        else frame = requestAnimationFrame(tick);
      }
      tick();
    });
  } finally {
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track => track.stop());
    canvas.remove();
    await recordingContext?.close();
  }
}
