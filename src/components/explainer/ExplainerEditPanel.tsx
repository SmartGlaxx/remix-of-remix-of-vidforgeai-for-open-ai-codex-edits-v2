import AdaptiveVideo from "@/components/common/VideoViewport";
import { ManuscriptLine } from "./ManuscriptTagBar";
import { countSpokenWords } from "../../../supabase/functions/_shared/narrationPerformance";
import { EmotionSelect } from "./VoiceSettings";
import { normalizeNarrationEmotion, type NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

type Scene = { label?:string; line?:string; clip_path?:string; previous_clips?:string[]; direction?:{emotion?:NarrationEmotion;voice?:string;sound?:string} };
export type EditableExport = {
  id:string; seconds:number; state:string; voice?:string; output_path:string|null; scenes?:Scene[];
  edit_request?:{kind:string;stage?:string;index?:number;candidate_path?:string}|null;
  music_path?:string|null; output_history?:string[];
};

export default function ExplainerEditPanel({job,onChanged}:{job:EditableExport;onChanged:()=>void}){
  const [selected,setSelected]=useState(0);
  const [instruction,setInstruction]=useState("");
  const [delivery,setDelivery]=useState<{index:number;emotion:NarrationEmotion}>();
  const [script,setScript]=useState<{index:number;original:string;line:string}>();
  const [music,setMusic]=useState<File|null>(null);
  const [urls,setUrls]=useState<{active?:string;candidate?:string}>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const scenes=job.scenes??[];
  const scene=scenes[selected];
  const emotion=delivery?.index===selected ? delivery.emotion : normalizeNarrationEmotion(scene?.direction?.emotion);
  const originalLine=scene?.line ?? "";
  const line=script?.index===selected && script?.original===originalLine ? script.line : originalLine;
  const canRetakeNarration=!!scene?.line?.trim() && scene.direction?.sound!=="silence";
  const edit=job.edit_request;
  const candidate=edit?.kind==="retake"&&edit.index===selected&&edit.stage==="ready"?edit.candidate_path:undefined;
  const current=scene?.clip_path??`${job.output_path?.split("/").slice(0,2).join("/")}/scene-${selected}.mp4`;
  useEffect(()=>{
    let live=true;
    setUrls({});
    async function sign(path:string){const {data}=await supabase.storage.from("film-media").createSignedUrl(path,3600);return data?.signedUrl;}
    void Promise.all([current?sign(current):undefined,candidate?sign(candidate):undefined]).then(([active,next])=>{
      if(live)setUrls({active,candidate:next});
    });
    return()=>{live=false;};
  },[current,candidate]);
  async function action(name:string,extras:Record<string,unknown>={}){
    setBusy(true);setError("");
    try{
      const {data,error}=await supabase.functions.invoke("explainer-edit",{body:{action:name,export_id:job.id,...extras}});
      if(error||data?.error)throw new Error(data?.error??error?.message??"The edit could not be saved.");
      onChanged();
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function open(path:string){
    const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,{download:"explainer.mp4"});
    if(error)setError(error.message);else location.assign(data.signedUrl);
  }
  async function addMusic(){
    if(!music)return;
    setBusy(true);setError("");
    try{
      if(music.size>30_000_000)throw new Error("Choose a music file under 30 MB.");
      const ext=music.name.split(".").pop()?.toLowerCase();
      if(!ext||!["mp3","wav","m4a"].includes(ext))throw new Error("Choose MP3, WAV, or M4A music.");
      const path=`${job.output_path?.split("/").slice(0,2).join("/")}/music-${crypto.randomUUID()}.${ext}`;
      const mime={mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4"}[ext];
      const {error:uploadError}=await supabase.storage.from("film-media").upload(path,music,{contentType:mime});
      if(uploadError)throw uploadError;
      const {data,error}=await supabase.functions.invoke("explainer-edit",{body:{action:"music",export_id:job.id,request_id:crypto.randomUUID(),path}});
      if(error||data?.error)throw new Error(data?.error??error?.message??"Music could not be applied.");
      setMusic(null);onChanged();
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  if(!scenes.length)return <p className="text-sm text-muted-foreground">Scene details will appear after planning finishes.</p>;
  const ready=job.state==="done";
  return <section className="space-y-4 border-t pt-4" aria-label="Edit video scenes">
    <div><h4 className="font-semibold">Edit scenes</h4><p className="text-sm text-muted-foreground">Select a scene. Your current film stays available while a replacement renders.</p></div>
    <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto rounded-xl border bg-muted/20 p-2 sm:grid-cols-3" role="group" aria-label="Scenes">
      {scenes.map((item,i)=><button type="button" key={i} aria-pressed={selected===i} onClick={()=>setSelected(i)} className="rounded-lg border bg-background p-2 text-left text-sm transition hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10">
        <span className="block font-medium">Scene {i+1} <span className="text-muted-foreground">· ~{Math.round(job.seconds/scenes.length)}s</span></span>
        <span className="line-clamp-1 text-xs text-muted-foreground">{item.label||item.line||"Visual scene"}</span>
      </button>)}
    </div>
    {scene&&<div className="grid gap-3 sm:grid-cols-2">
      <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">In the film</p>{urls.active?<AdaptiveVideo key={current} src={urls.active} controls className="aspect-video w-full rounded-lg bg-black"/>:<p className="grid aspect-video place-items-center rounded-lg bg-muted text-sm">Earlier clips recover on your first edit.</p>}</div>
      {candidate&&<div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-primary">Replacement to review</p>{urls.candidate&&<AdaptiveVideo key={candidate} src={urls.candidate} controls className="aspect-video w-full rounded-lg bg-black"/>}</div>}
    </div>}
    {edit?.kind==="retake"&&job.state==="attention"?<Button onClick={()=>action("discard")}>Discard failed replacement</Button>:edit?.kind==="retake"&&edit.stage!=="ready"?<p role="status" className="text-sm">Creating the replacement. The original remains in the film.</p>:candidate?<div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>action("accept",{request_id:crypto.randomUUID()})}>Use replacement in film</Button><Button variant="outline" disabled={busy} onClick={()=>action("discard")}>Discard replacement</Button></div>:<div className="space-y-2">
      <label className="block text-sm font-medium">Direction for the replacement<Input value={instruction} maxLength={600} onChange={e=>setInstruction(e.target.value)} placeholder="Change the scene's visual treatment…"/></label>
      <Button variant="outline" disabled={!ready||busy||!!edit} onClick={()=>action("retake",{index:selected,request_id:crypto.randomUUID(),prompt:instruction.trim()||"Create a distinct visual take of this scene"})}>Regenerate this scene</Button>
      <p className="text-xs text-muted-foreground">Artwork retakes keep the saved narration and may use image credits.</p>
      {canRetakeNarration && <div className="space-y-2 border-t pt-3">
        <ManuscriptLine label="Scene narration" line={line} disabled={!ready||busy||!!edit}
          onChange={line=>setScript({index:selected,original:originalLine,line})} />
        <EmotionSelect value={emotion} onChange={emotion=>setDelivery({index:selected,emotion})} disabled={!ready||busy||!!edit} />
        <Button variant="outline" disabled={!ready||busy||!!edit||!countSpokenWords(line)}
          onClick={()=>action("retake",{index:selected,request_id:crypto.randomUUID(),prompt:"Keep the scene and replace its narration",emotion,
            ...(line.trim()!==originalLine.trim()?{line:line.trim()}:{})})}>Regenerate narration</Button>
        <p className="text-xs text-muted-foreground">Uses the same voice and saved scene artwork. Review the replacement before applying it. Uses narration credits.</p>
      </div>}
    </div>}
    {!!scene?.previous_clips?.length&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm">Previous takes ({scene.previous_clips.length})</summary><div className="mt-2 space-y-2">{scene.previous_clips.map(path=><div key={path} className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>open(path)}>Download previous</Button><Button size="sm" variant="outline" disabled={!ready||busy||!!edit} onClick={()=>action("restore_previous",{index:selected,path,request_id:crypto.randomUUID()})}>Restore</Button><Button size="sm" variant="ghost" disabled={!ready||busy||!!edit} onClick={()=>action("discard_previous",{index:selected,path})}>Discard permanently</Button></div>)}</div></details>}
    <div className="space-y-2 rounded-xl border bg-muted/20 p-3"><h4 className="font-medium">Background music</h4><p className="text-xs text-muted-foreground">Upload your own MP3, WAV, or M4A. Music plays softly beneath narration across the finished film.</p>
      <input aria-label="Music file" type="file" accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4" onChange={e=>setMusic(e.target.files?.[0]??null)}/>
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!ready||busy||!music||!!edit} onClick={addMusic}>Add music to film</Button>{job.music_path&&<Button variant="ghost" disabled={!ready||busy||!!edit} onClick={()=>action("music",{request_id:crypto.randomUUID(),path:null})}>Remove music</Button>}</div>
      {job.music_path&&<p className="text-xs text-primary">Music added · {job.music_path.split("/").pop()}</p>}
    </div>
    {!!job.output_history?.length&&<details><summary className="cursor-pointer text-sm">Earlier finished films ({job.output_history.length})</summary><div className="mt-2 flex flex-wrap gap-2">{job.output_history.map((path,i)=><Button key={path+i} size="sm" variant="outline" onClick={()=>open(path)}>Download version {i+1}</Button>)}</div></details>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
