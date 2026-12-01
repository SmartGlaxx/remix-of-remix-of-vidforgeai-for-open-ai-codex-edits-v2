import { inspectExport } from "./exportQuality.mjs";
import { planContext } from "./planContext.mjs";
import { choosePresentation } from "../src/components/explainer/dataPresentation.mjs";
import { prepareSceneAssets } from "./sceneAssets.mjs";
import { formatArt } from "../src/components/explainer/formatArt.mjs";
import { whiteboardArt } from "../src/components/explainer/whiteboardArt.mjs";
import { chromium } from "playwright";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

// Talks only to the explainer-bridge function; no service-role key on this host.
const BRIDGE=process.env.EXPLAINER_BRIDGE_URL, TOKEN=process.env.EXPLAINER_WORKER_TOKEN;
if(!BRIDGE||!TOKEN)throw new Error("Set EXPLAINER_BRIDGE_URL and EXPLAINER_WORKER_TOKEN");
async function bridge(body){
  const r=await fetch(BRIDGE,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+TOKEN},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok||data.error)throw new Error(typeof data.error==="string"?data.error:"Bridge HTTP "+r.status);
  return data;
}
const art={...formatArt,illustrated:"Editorial narrative illustration",whiteboard:whiteboardArt,comic:"Expressive full-color inked comic panel without lettering"};
const hosts={studio:"A slim friendly young man with wavy brown hair, tan skin, teal sweater, navy trousers",finance:"A woman with dark wavy hair reviewing a ledger, amber and teal palette",none:"Use props and scenes without a recurring host"};

async function work(job,token){
  const invoke=(name,body)=>bridge({action:"invoke",id:job.id,token,name,body});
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
  async function save(patch){
    await bridge({action:"save",id:job.id,token,patch});
  }
  async function operation(label,fn){
    // Persist intent before a billable call. A crashed submission needs reconciliation.
    await save({progress:label,operation:label});
    const result=await fn();
    return result;
  }
  let browser;
  try{
    if(job.operation)throw new Error("Interrupted during "+job.operation+". Check provider history before retrying.");
    const count=job.format==="data" && job.seconds===30 ? 4 : Math.ceil(job.seconds/10);
    while(scenes.length<count){
      const sceneCount=Math.min(6,count-scenes.length);
      const context=planContext(scenes,count,job.seconds);
      const plan=await operation("Planning scenes",()=>invoke("generate-script",{
        explainerBrief:job.topic,format:job.format,sceneCount,productionContext:context,
      }));
      if(!Array.isArray(plan.scenes)||plan.scenes.length!==sceneCount||plan.scenes.some(s=>(!s.line && s.direction?.sound!=="silence")||!s.prompt||!s.label))throw new Error("Incomplete scene plan");
      if(!context.production && plan.production)plan.scenes[0].production=plan.production;
      scenes.push(...plan.scenes);
      await save({scenes,operation:null});
    }
    await prepareSceneAssets({
      scenes, data: job.format === "data", comic: job.format === "comic", save, operation, wait,
      image: (scene, secondPanel) => invoke("generate-visual", {
        image_quality: "low", use_prompt_as_is: true,
        prompt: (art[job.format] + ". " + hosts[job.host] + ". " +
          (secondPanel ? scene.endPrompt || scene.prompt : scene.prompt)).slice(0, 2500),
      }),
      speech: scene => invoke("generate-speech", {
        text: scene.line, voice: scene.direction?.voice || job.voice || "af_heart", job_id: scene.job_id, endpoint_id: scene.endpoint_id,
      }),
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
      const clipPath=job.owner_id+"/"+job.id+"/scene-"+i+".mp4";
      const local=join(dir,i+".mp4");
      if(s.saved){
        const {data,error}=await bucket.download(clipPath);if(error)throw error;
        await writeFile(local,Buffer.from(await data.arrayBuffer()));remember(s,local);continue;
      }
      if(job.format==="data" && s.chart && !s.dataBeat){
        s.presentation ??= choosePresentation(s,history,elapsed);
        if(s.presentation.family==="illustration" && !s.image){
          const earlier=scenes.slice(0,i).filter(sc=>sc.presentation?.family==="illustration").slice(-3);
          const result=await operation("Illustrating scene "+(i+1),()=>invoke("generate-visual",{
            image_quality:"low",use_prompt_as_is:true,
            prompt:("Create crisp editorial explainer artwork. Depict the event or objects themselves. Exclude charts, text, numbers and dashboard frames. "+s.prompt+" Narration: "+s.line+" Earlier compositions to avoid: "+earlier.map(sc=>sc.label).join(", ")).slice(0,2500)
          }));
          if(!result.image_url)throw new Error("Missing scene illustration");
          s.image=result.image_url;
        }
        await save({scenes,operation:null});
      }
      if(s.direction?.sound!=="silence" && job.presenter_mode==="animated_presenter" && !s.presenter_url){
        if(!s.presenter_request){s.presenter_request=crypto.randomUUID();await save({scenes});}
        for(;;){
          const result=await bridge({action:"presenter",id:job.id,token,index:i,request_id:s.presenter_request,job_id:s.presenter_id});
          const take=result.job;
          if(!take?.id || ["failed","save_failed"].includes(take.state))throw new Error(take?.error||"Presenter unavailable");
          s.presenter_id=take.id;s.presenter_url=take.video_url;await save({scenes,progress:"Animating presenter "+(i+1)});
          if(s.presenter_url)break;
          await wait(4000);
        }
      }
      await save({progress:"Rendering scene "+(i+1)+" of "+count});
      const page=await browser.newPage();
      try{
        await page.addScriptTag({path:"bundle.js"});
        const bytes=await page.evaluate(async ({scene,format,length,captions})=>{
          const blob=await Studio.renderFilm([scene],()=>{},new AbortController().signal,format,length,captions);
          return await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).slice(String(reader.result).indexOf(";base64,")+8));reader.readAsDataURL(blob);});
        },{scene:s.dataBeat ? {...s,priorOperations:scenes.slice(0,i).reduce((history,previous)=>{
          const beat=previous.dataBeat;
          return beat ? [...(beat.carry_forward ? history : []),...beat.operations] : [];
        },[])} : s,format:job.format,captions:job.caption_config,length:job.seconds/count});
        const recording=join(dir,"recording");await writeFile(recording,Buffer.from(bytes,"base64"));
        const presenterArgs=[];
        if(s.presenter_url){
          const response=await fetch(s.presenter_url);
          if(!response.ok)throw new Error("Could not download saved presenter");
          const hostFile=join(dir,"presenter.mp4");await writeFile(hostFile,Buffer.from(await response.arrayBuffer()));
          presenterArgs.push("-stream_loop","-1","-i",hostFile,"-filter_complex",
            "[0:v]scale=880:496,pad=880:720:0:112:color=0x101923[content];[1:v]scale=400:720:force_original_aspect_ratio=increase,crop=400:720[host];[content][host]hstack=shortest=1[v]",
            "-map","[v]","-map","0:a:0","-shortest");
        }
        execFileSync("ffmpeg",["-loglevel","error","-y","-i",recording,...presenterArgs,"-c:v","libx264","-preset","veryfast","-threads","0","-pix_fmt","yuv420p","-c:a","aac","-ar","48000","-r","30",local]);
      }finally{await page.close();}
      const {error}=await bucket.upload(clipPath,await readFile(local),{contentType:"video/mp4",upsert:true});if(error)throw error;
      s.saved=true;await save({scenes});remember(s,local);
    }
    await save({progress:"Saving final MP4"});
    await writeFile(join(dir,"clips"),scenes.map((_,i)=> "file '"+i+".mp4'").join("\n"));
    if(job.caption_config?.enabled){
      let elapsed=0;
      const stamp=seconds=>new Date(Math.round(seconds*1000)).toISOString().slice(11,23).replace(".",",");
      const cues=scenes.map((scene,i)=>{
        const duration=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",join(dir,i+".mp4")]));
        const start=elapsed; elapsed+=duration;
        if(!scene.line.trim())return null;
        return [i+1,stamp(start)+" --> "+stamp(elapsed),scene.line].join("\n");
      }).filter(Boolean);
      const {error}=await bucket.upload(job.owner_id+"/"+job.id+"/subtitles.srt",Buffer.from(cues.length ? cues.join("\n\n")+"\n" : ""),{contentType:"text/plain"});
      if(error)throw error;
    }
    const out=join(dir,"final.mp4");
    execFileSync("ffmpeg",["-loglevel","error","-y","-f","concat","-safe","1","-i",join(dir,"clips"),"-c","copy","-movflags","+faststart",out]);
    const metadata=JSON.parse(execFileSync("ffprobe",["-v","error","-show_format","-show_streams","-of","json",out],{encoding:"utf8"}));
    inspectExport(metadata);
    const path=job.owner_id+"/"+job.id+"/final.mp4";
    const {error}=await bucket.upload(path,await readFile(out),{contentType:"video/mp4",upsert:true});if(error)throw error;
    await save({state:"done",progress:"Ready",output_path:path});
    await bridge({action:"cleanup",id:job.id,token}).catch(()=>console.warn("Temporary clip cleanup deferred"));
  }catch(e){
    const detail=String(e.message).slice(0,450);
    // Only replay assembly from fully saved clips; never replay a paid operation.
    const attempt=job.assembly_retries??0;
    if(attempt<2 && scenes.length && scenes.every(scene=>scene.saved) && !job.operation && /Upload HTTP (408|429|5\d\d)|fetch failed|network/i.test(detail)){
      await save({assembly_retries:attempt+1,state:"running",progress:"Retrying delivery after lease expiry"});
    }else{
      await save({state:"attention",error:detail});
    }
  }
  finally{await browser?.close();await rm(dir,{recursive:true,force:true});}
}
while(true){
  try{
    const token=crypto.randomUUID();
    const {job}=await bridge({action:"claim",token});
    if(job){await work(job,token);continue;}
  }catch(e){console.error("Worker:",e.message);}
  await wait(5000);
}
