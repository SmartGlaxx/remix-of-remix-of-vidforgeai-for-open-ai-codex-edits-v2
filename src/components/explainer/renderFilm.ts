import { boardStrokes, drawBoard, drawComic, type StoryFormat } from "./sceneStyles";
export interface FilmScene {
  line: string;
  prompt: string;
  label: string;
  diagram?: {kind: "flow" | "comparison" | "sequence"; labels: string[]};
  image?: string;
  endImage?: string;
  endPrompt?: string;
  transitionText?: string;
  audio?: string;
  job_id?: string;
  endpoint_id?: string;
}

async function loadImage(url: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  return image;
}

export async function renderFilm(scenes: FilmScene[], progress: (seconds: number) => void, signal: AbortSignal, format: StoryFormat = "illustrated", seconds = 60) {
  const mime = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find(type =>
    typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type));
  if (!mime) throw new Error("Video export requires a browser with MediaRecorder support.");
  const ctx = new AudioContext();
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const pen = canvas.getContext("2d")!;
  let stream: MediaStream | undefined;
  let frame = 0;
  try {
    await ctx.resume();
    const assets = await Promise.all(scenes.map(async scene => {
      const [image, response] = await Promise.all([loadImage(scene.image!), fetch(scene.audio!, {signal})]);
      if (!response.ok) throw new Error("Could not load the saved narration.");
      const audio = await ctx.decodeAudioData(await response.arrayBuffer());
      const last = scene.endImage ? await loadImage(scene.endImage) : image;
      return {image, audio, last, strokes: format === "whiteboard" ? boardStrokes(image) : []};
    }));
    signal.throwIfAborted();
    const total = assets.reduce((sum, asset) => sum + asset.audio.duration, 0);
    const rate = 1; const duration = total;
    if (!(duration > 0)) throw new Error("Narration has no playable duration.");
    const output = ctx.createMediaStreamDestination();
    stream = canvas.captureStream(30);
    stream.addTrack(output.stream.getAudioTracks()[0]);
    const recorder = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: 4000000});
    const parts: Blob[] = [];
    const starts: number[] = [];
    let offset = 0;
    for (const asset of assets) {
      starts.push(offset);
      offset += asset.audio.duration / rate;
    }
    function draw(t: number) {
      let i = starts.length - 1;
      while (i > 0 && starts[i] > t) i--;
      const p = Math.min(1, (t - starts[i]) / (assets[i].audio.duration / rate));
      const image = assets[i].image;
      if(format === "whiteboard"){ drawBoard(pen, image, assets[i].strokes, p); return; }
      if(format === "comic"){ drawComic(pen,image,assets[i].last,p,scenes[i].line); return; }
      const scale = Math.max(1280 / image.width, 720 / image.height) * 1.08;
      const w = image.width * scale, h = image.height * scale;
      pen.drawImage(image, (1280-w)*(.35+.3*(i%2 ? 1-p : p)), (720-h)/2, w, h);
      if(scenes[i].endImage && p>.65){
        pen.save(); pen.globalAlpha=Math.min(1,(p-.65)/.25); pen.drawImage(assets[i].last,0,0,1280,720); pen.restore();
      }
      if (format === "data") {
        const tokens = scenes[i].line.match(/[-+]?[$€£]?\d[\d,]*(?:\.\d+)?%?/g)?.slice(0,6) ?? [];
        const values = tokens.map(token=>Number(token.replace(/[$€£,%]/g,"")));
        pen.fillStyle="#101b2cef"; pen.fillRect(0,0,1280,720);
        pen.fillStyle="#ffffff"; pen.font="bold 44px sans-serif";
        pen.fillText(scenes[i].label,80,110,1100);
        if (!tokens.length) { pen.font="30px sans-serif"; pen.fillText(scenes[i].line,80,360,1120); return; }
        const max=Math.max(...values.map(Math.abs),1);
        const step=1100/tokens.length;
        const baseline=values.some(v=>v<0)?390:590;
        const trend = /trend|rose|grew|fell|over time|from .+ to/i.test(scenes[i].line) && tokens.length > 1;
        tokens.forEach((token,j)=>{
          const reveal=Math.min(1,Math.max(0,p*tokens.length*1.5-j));
          const h=(baseline===390?155:335)*values[j]/max*reveal;
          const x=90+j*step;
          pen.fillStyle="#4de1b8";
          if (trend) {
            const y=baseline-(baseline===390?155:335)*values[j]/max;
            if (j>0 && reveal>0) {
              const priorY=baseline-(baseline===390?155:335)*values[j-1]/max;
              pen.strokeStyle="#4de1b8"; pen.lineWidth=6; pen.beginPath();
              pen.moveTo(x-step,priorY); pen.lineTo(x-step+step*reveal,priorY+(y-priorY)*reveal); pen.stroke();
            }
            if (reveal===1) { pen.beginPath(); pen.arc(x,y,8,0,Math.PI*2); pen.fill(); }
          } else {
            pen.fillRect(x,baseline,step*.65,-h);
          }
          pen.fillStyle="#ffffff"; pen.font="bold 30px sans-serif";
          if(reveal>0 && (!trend || reveal===1)) {
            const label = !trend && reveal<1 ? token.replace(/[\d,]+(?:\.\d+)?/,String(Math.round(Math.abs(values[j])*reveal))) : token;
            pen.fillText(label,x,baseline-h+(h<0?35:-15),step*.9);
          }
        });
        return;
      }
      if(format==="motiongraphics"){
        pen.save();
        const phase=(p*3)%1;
        pen.strokeStyle="rgba(98,235,201,"+(1-phase)*.75+")";
        pen.lineWidth=5; pen.beginPath(); pen.arc(640,360,110+phase*170,0,Math.PI*2); pen.stroke(); pen.restore();
      }
      const diagram = scenes[i].diagram;
      if (diagram) {
        pen.save();
        const vertical = diagram.kind === "comparison";
        for (const [step, label] of diagram.labels.entries()) {
          const reveal = Math.min(1, Math.max(0, (p * 4 - step) * 2));
          pen.globalAlpha = reveal;
          const x = vertical ? 846 : 64 + step * 390;
          const y = (vertical ? 72 + step * 70 : 70) + (1-reveal) * 24;
          pen.fillStyle = "#102323eb";
          pen.fillRect(x, y, 350, 54);
          pen.fillStyle = "#edc078";
          pen.fillRect(x, y, 5, 54);
          pen.font = "bold 26px sans-serif";
          pen.fillStyle = "white";
          pen.fillText(label, x+18, y+35, 315);
          if (diagram.kind === "flow" && step < 2) pen.fillText("→", x+354, y+35);
        }
        pen.restore();
      }
      const gradient = pen.createLinearGradient(0, 430, 0, 720);
      gradient.addColorStop(0, "transparent");
      gradient.addColorStop(1, "#051016");
      pen.fillStyle = gradient;
      pen.fillRect(0, 430, 1280, 290);
      pen.fillStyle = "#ffe7b0";
      pen.font = "bold 52px sans-serif";
      pen.fillText(scenes[i].label, 64, 617 + 26*Math.max(0,1-p*8), 1152);
      pen.fillStyle = "#54dab4";
      pen.fillRect(64, 655, 1152 * t / duration, 5);
    }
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
      const start = ctx.currentTime;
      assets.forEach(({audio}, i) => {
        const source = ctx.createBufferSource();
        source.buffer = audio;
        source.playbackRate.value = rate;
        source.connect(output);
        source.start(start + starts[i]);
      });
      function tick() {
        const t = ctx.currentTime - start;
        draw(Math.min(duration,t));
        progress(Math.floor(t));
        if (t >= duration) recorder.stop();
        else frame = requestAnimationFrame(tick);
      }
      tick();
    });
  } finally {
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track => track.stop());
    await ctx.close();
  }
}
