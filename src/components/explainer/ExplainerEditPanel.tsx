import AdaptiveVideo from "@/components/common/VideoViewport";
import { ManuscriptLine } from "./ManuscriptTagBar";
import { countSpokenWords } from "../../../supabase/functions/_shared/narrationPerformance";
import { EmotionSelect } from "./VoiceSettings";
import { normalizeNarrationEmotion, type NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Download, Music2, Play, Search } from "lucide-react";
import { Pill, pad2, clock } from "@/components/dashboard/WorkspaceUI";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProjectThumbnail } from "@/components/projects/ProjectThumbnail";
import { projectArtwork } from "@/components/projects/projectArt";
import { useProjectThumbnails } from "@/components/projects/projectThumbnail";
import { supabase } from "@/integrations/supabase/client";
import ExplainerPictureRetake from "./ExplainerPictureRetake";
import { pictureTypes, scenePicture, supportsPictureReferences } from "../../../supabase/functions/_shared/explainerPictures.mjs";

type Scene = { image?:string; image_url?:string; image_path?:string; label?:string; line?:string; clip_path?:string; previous_clips?:string[]; timelineSeconds?:number; narration_seconds?:number; direction?:{emotion?:NarrationEmotion;voice?:string;sound?:string} };
type SceneFilter = "all"|"edited"|"spoken"|"silent";
export type EditableExport = {
  id:string; format?:string; seconds:number; state:string; progress?:string; voice?:string; output_path:string|null; scenes?:Scene[];
  edit_request?:{kind:string;stage?:string;index?:number;candidate_path?:string;image?:string}|null;
  music_path?:string|null; output_history?:string[];
};

function PictureDownload({ available, replacement, onClick }: { available: boolean; replacement?: boolean; onClick: () => void }) {
  const hint = useId();
  return <div className="mt-2 space-y-1">
    <Button variant="outline" size="sm" disabled={!available} aria-describedby={!available ? hint : undefined} onClick={onClick}>
      <Download size={14}/>{replacement ? "Download replacement image" : "Download image"}
    </Button>
    {!available && <p id={hint} className="text-xs text-muted-foreground">There is no saved image for this {replacement ? "replacement" : "scene"}.</p>}
  </div>;
}

export default function ExplainerEditPanel({job,onChanged,owner,initialScene}:{job:EditableExport;onChanged:()=>void;owner?:string;initialScene?:number}){
  const [selected,setSelected]=useState(initialScene ?? 0);
  useEffect(()=>{if(initialScene!==undefined)setSelected(initialScene);},[initialScene]);
  const [delivery,setDelivery]=useState<{index:number;emotion:NarrationEmotion}>();
  const [script,setScript]=useState<{index:number;original:string;line:string}>();
  const [music,setMusic]=useState<File|null>(null);
  const [urls,setUrls]=useState<{active?:string;candidate?:string}>({});
  const [film,setFilm]=useState("");
  const [musicUrl,setMusicUrl]=useState("");
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState<SceneFilter>("all");
  const filmPlayer=useRef<HTMLVideoElement>(null);
  const picked=useMemo(()=>music&&typeof URL.createObjectURL==="function"?URL.createObjectURL(music):"",[music]);
  useEffect(()=>()=>{if(picked)URL.revokeObjectURL(picked);},[picked]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const scenes=job.scenes??[];
  const archiveThumbnails = useProjectThumbnails(owner, "export", [], (job.output_history ?? []).map(path => ({
    kind: "export", id: path, scene: null, scene_bucket: null, poster: path.replace(/\.mp4$/, "-poster.jpg"), video: path,
  })));
  const fallback = projectArtwork({ category: "explainer", project_type: job.format ?? null });
  const scene=scenes[selected];
  const emotion=delivery?.index===selected ? delivery.emotion : normalizeNarrationEmotion(scene?.direction?.emotion);
  const originalLine=scene?.line ?? "";
  const line=script?.index===selected && script?.original===originalLine ? script.line : originalLine;
  const canRetakeNarration=!!scene?.line?.trim() && scene.direction?.sound!=="silence";
  const edit=job.edit_request;
  const candidate=edit?.kind==="retake"&&edit.index===selected&&edit.stage==="ready"?edit.candidate_path:undefined;
  const pictureOwner = owner ?? job.output_path?.split("/")[0] ?? "";
  const pictureFor = (saved?: { image?: string; image_url?: string; image_path?: string }) =>
    scenePicture(saved, pictureOwner, job.id, import.meta.env.VITE_SUPABASE_URL);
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
  useEffect(()=>{
    let live=true;
    setFilm("");setMusicUrl("");
    const sign=async(path?:string|null)=>path?(await supabase.storage.from("film-media").createSignedUrl(path,3600)).data?.signedUrl??"":"";
    void Promise.all([sign(job.output_path),sign(job.music_path)]).then(([video,audio])=>{if(live){setFilm(video);setMusicUrl(audio);}});
    return()=>{live=false;};
  },[job.output_path,job.music_path]);
  async function action(name:string,extras:Record<string,unknown>|(()=>Promise<Record<string,unknown>>)={}){
    setBusy(true);setError("");
    try{
      const details = typeof extras === "function" ? await extras() : extras;
      const {data,error}=await supabase.functions.invoke("explainer-edit",{body:{action:name,export_id:job.id,...details}});
      if(error||data?.error) {
        const payload = await error?.context?.json?.().catch(() => null);
        throw new Error(data?.error??payload?.error??error?.message??"The edit could not be saved.");
      }
      onChanged();
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function retakePicture(prompt: string, reference: File | null) {
    return action("retake", async () => {
      const request_id = crypto.randomUUID();
      if (!reference) return { index: selected, request_id, prompt };
      const extension = pictureTypes[reference.type];
      const reference_path = `${pictureOwner}/${job.id}/ref-${request_id}.${extension}`;
      const { error } = await supabase.storage.from("film-media").upload(reference_path, reference, { contentType: reference.type });
      if (error) throw error;
      return { index: selected, request_id, prompt, reference_path };
    });
  }
  async function downloadPicture(candidate: boolean) {
    setError("");
    const { data, error } = await supabase.functions.invoke("explainer-edit", {
      body: { action: "download_picture", export_id: job.id, index: selected, candidate },
    });
    if (error || !data?.download_url) {
      const payload = await error?.context?.json?.().catch(() => null);
      setError(payload?.error ?? "The saved picture could not be downloaded.");
      return;
    }
    const link = document.createElement("a");
    link.href = data.download_url;
    link.download = "";
    link.click();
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
  const even=job.seconds/scenes.length;
  const lengths=scenes.map(item=>item.timelineSeconds??item.narration_seconds??even);
  const starts=lengths.map((_,i)=>lengths.slice(0,i).reduce((sum,value)=>sum+value,0));
  const wordsOf=(item:Scene)=>item.direction?.sound==="silence"?0:countSpokenWords(item.line??"");
  const term=search.trim().toLowerCase();
  const visible=scenes.map((item,i)=>({item,i})).filter(({item,i})=>
    (!term||`${i+1} ${item.label??""} ${item.line??""}`.toLowerCase().includes(term))
    &&(filter==="all"||filter==="edited"&&!!item.previous_clips?.length||filter==="silent"&&item.direction?.sound==="silence"||filter==="spoken"&&item.direction?.sound!=="silence"));
  const rendering=edit?.kind==="retake"&&edit.stage!=="ready"&&job.state!=="attention";
  const status=job.state==="attention"?"Needs attention":rendering?"Replacement rendering":candidate||edit?.kind==="retake"&&edit.stage==="ready"?"Replacement ready to review":ready?"Ready to edit":"Updating your film";
  function playFromScene(){
    const player=filmPlayer.current;
    if(!player)return;
    player.currentTime=starts[selected];
    void player.play?.()?.catch?.(()=>undefined);
    player.scrollIntoView?.({block:"center",behavior:"smooth"});
  }
  return <section className="space-y-5" aria-label="Edit video scenes">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="text-lg font-semibold">Edit scenes</h4><p className="text-sm text-muted-foreground">Select a scene. Your current film stays available while a replacement renders.</p></div>
      <div role="status" className="flex items-center gap-2 text-sm"><Pill tone={job.state==="attention"?"warn":ready&&!edit?"ok":"iris"}>{status}</Pill>{!ready&&job.progress&&<span className="text-muted-foreground">{job.progress}</span>}</div></div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Current film · {scenes.length} scenes · {clock(job.seconds)}</p>
        {film?<AdaptiveVideo ref={filmPlayer} src={film} controls aria-label="Current film" className="aspect-video w-full rounded-xl bg-black"/>:<p className="grid aspect-video place-items-center rounded-xl bg-muted text-sm text-muted-foreground">Loading your film…</p>}
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={!film} onClick={playFromScene}><Play size={14}/>Play film from scene {selected+1}</Button>{job.output_path&&<Button size="sm" variant="outline" onClick={()=>open(job.output_path!)}><Download size={14}/>Download film</Button>}</div>
      </div>
      <div className="flex min-h-0 flex-col gap-2 rounded-xl border bg-muted/20 p-3">
        <div className="flex gap-2"><label className="relative flex-1"><span className="sr-only">Search scenes</span><Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden/><Input className="pl-8" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search scenes"/></label>
          <select aria-label="Show scenes" className="rounded-md border bg-background px-2 text-sm" value={filter} onChange={e=>setFilter(e.target.value as SceneFilter)}><option value="all">All</option><option value="edited">Edited</option><option value="spoken">Narrated</option><option value="silent">Silent</option></select></div>
        <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-1" role="group" aria-label="Scenes">
          {visible.map(({item,i})=><button type="button" key={i} aria-pressed={selected===i} onClick={()=>setSelected(i)} className="rounded-lg border bg-background p-2 text-left text-sm transition hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10">
            <span className="flex items-center justify-between gap-2"><span className="font-medium"><span className="ws-mono text-primary">{pad2(i+1)}</span> Scene {i+1}</span><span className="ws-mono text-xs text-muted-foreground">{clock(starts[i])} · ~{Math.round(lengths[i])}s · {wordsOf(item)}w</span></span>
            <span className="line-clamp-1 text-xs text-muted-foreground">{item.label||item.line||"Visual scene"}</span>
            {(!!item.previous_clips?.length||edit?.kind==="retake"&&edit.index===i)&&<span className="mt-1 flex flex-wrap gap-1">{edit?.kind==="retake"&&edit.index===i&&<Pill tone="iris">{edit.stage==="ready"?"Review replacement":"Rendering"}</Pill>}{!!item.previous_clips?.length&&<Pill>{item.previous_clips.length} earlier {item.previous_clips.length===1?"take":"takes"}</Pill>}</span>}
          </button>)}
          {!visible.length&&<p className="p-3 text-sm text-muted-foreground">No scenes match. Clear the search or filter.</p>}
        </div>
      </div>
    </div>
    {scene&&<div className="space-y-3 rounded-xl border p-4">
      <h5 className="font-semibold"><span className="ws-mono text-primary">{pad2(selected+1)}</span> {scene.label||`Scene ${selected+1}`} <span className="text-sm font-normal text-muted-foreground">· starts at {clock(starts[selected])} · ~{Math.round(lengths[selected])}s · {wordsOf(scene)} words</span></h5>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">In the film</p>{urls.active?<AdaptiveVideo key={current} src={urls.active} controls className="aspect-video w-full rounded-lg bg-black"/>:<p className="grid aspect-video place-items-center rounded-lg bg-muted text-sm">Earlier clips recover on your first edit.</p>}
          <PictureDownload available={!!pictureFor(scene)} onClick={() => void downloadPicture(false)}/></div>
        {candidate&&<div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-primary">Replacement to review</p>{urls.candidate&&<AdaptiveVideo key={candidate} src={urls.candidate} controls className="aspect-video w-full rounded-lg bg-black"/>}
          <PictureDownload replacement available={!!pictureFor(edit ?? undefined)} onClick={() => void downloadPicture(true)}/></div>}
      </div>
      {edit?.kind==="retake"&&job.state==="attention"?<Button onClick={()=>action("discard")}>Discard failed replacement</Button>:edit?.kind==="retake"&&edit.stage!=="ready"?<p role="status" className="text-sm">Creating the replacement{edit.index!==undefined?` for scene ${edit.index+1}`:""}. The original remains in the film.</p>:candidate?<div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>action("accept",{request_id:crypto.randomUUID()})}>Use replacement in film</Button><Button variant="outline" disabled={busy} onClick={()=>action("discard")}>Discard replacement</Button></div>:<div className="grid gap-4 md:grid-cols-2">
        <ExplainerPictureRetake key={`${job.id}-${selected}`} allowReferences={supportsPictureReferences(scene, job.format)}
          scenes={scenes.map(item => ({ label: item.label || "Visual scene", picture: pictureFor(item) }))}
          disabled={busy ? "Wait for the current edit to finish." : !ready || edit ? "Finish the current replacement first." : undefined}
          onRetake={(prompt, reference) => void retakePicture(prompt, reference)}/>
        {canRetakeNarration?<div className="space-y-2 rounded-lg bg-muted/30 p-3"><h6 className="text-sm font-semibold">Narration</h6>
          <ManuscriptLine label="Scene narration" line={line} disabled={!ready||busy||!!edit}
            onChange={line=>setScript({index:selected,original:originalLine,line})} />
          <EmotionSelect value={emotion} onChange={emotion=>setDelivery({index:selected,emotion})} disabled={!ready||busy||!!edit} />
          <Button variant="outline" disabled={!ready||busy||!!edit||!countSpokenWords(line)}
            onClick={()=>action("retake",{index:selected,request_id:crypto.randomUUID(),prompt:"Keep the scene and replace its narration",emotion,
              ...(line.trim()!==originalLine.trim()?{line:line.trim()}:{})})}>Regenerate narration</Button>
          <p className="text-xs text-muted-foreground">Uses the same voice and saved scene artwork. Review the replacement before applying it. Uses narration credits.</p>
        </div>:<p className="rounded-lg bg-muted/30 p-3 text-sm text-muted-foreground">This is a silent visual beat, so it has no narration to retake.</p>}
      </div>}
      {!!edit&&edit.kind==="retake"&&edit.index!==selected&&<p className="text-xs text-muted-foreground">Scene {(edit.index??0)+1} has a replacement in progress. Finish it before changing another scene.</p>}
      {!!scene.previous_clips?.length&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm">Previous takes ({scene.previous_clips.length})</summary><div className="mt-2 space-y-2">{scene.previous_clips.map((path,i)=><div key={path} className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">Take {i+1}</span><Button size="sm" variant="outline" onClick={()=>open(path)}>Download previous</Button><Button size="sm" variant="outline" disabled={!ready||busy||!!edit} onClick={()=>action("restore_previous",{index:selected,path,request_id:crypto.randomUUID()})}>Restore</Button><Button size="sm" variant="ghost" disabled={!ready||busy||!!edit} onClick={()=>action("discard_previous",{index:selected,path})}>Discard permanently</Button></div>)}</div></details>}
    </div>}
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-2 rounded-xl border bg-muted/20 p-4"><h4 className="flex items-center gap-2 font-medium"><Music2 size={16} aria-hidden/>Background music</h4><p className="text-xs text-muted-foreground">Upload your own MP3, WAV, or M4A. Music plays softly beneath narration across the finished film.</p>
        {job.music_path&&<div className="space-y-1"><p className="text-xs text-primary">Music added · {job.music_path.split("/").pop()}</p>{musicUrl&&<audio controls src={musicUrl} aria-label="Current music" className="w-full"/>}</div>}
        <input aria-label="Music file" type="file" accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4" onChange={e=>setMusic(e.target.files?.[0]??null)}/>
        {picked&&<audio controls src={picked} aria-label="Preview of the chosen music" className="w-full"/>}
        <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!ready||busy||!music||!!edit} onClick={addMusic}>Add music to film</Button>{job.music_path&&<Button variant="ghost" disabled={!ready||busy||!!edit} onClick={()=>action("music",{request_id:crypto.randomUUID(),path:null})}>Remove music</Button>}</div>
      </div>
      <div className="space-y-2 rounded-xl border bg-muted/20 p-4"><h4 className="font-medium">Earlier finished films</h4>
        {job.output_history?.length?<><p className="text-xs text-muted-foreground">Every edit keeps the film it replaced.</p><div className="flex flex-wrap gap-2">{job.output_history.map((path,i)=><Button key={path+i} className="h-auto min-h-8 justify-start gap-2" size="sm" variant="outline" onClick={()=>open(path)}><ProjectThumbnail className="aspect-video w-14 rounded" fallback={fallback} candidates={archiveThumbnails[path]} />Download version {i+1}</Button>)}</div></>:<p className="text-sm text-muted-foreground">No earlier versions yet. Each accepted change keeps the film it replaced here.</p>}
      </div>
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
