import type { NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import type { TablesInsert } from "@/integrations/supabase/types";
import { HandSelect } from "./HandSelect";
import type { HandTone } from "./drawingHand";
import { VoiceSettings, defaultVoice } from "./VoiceSettings";
import { CaptionSettings } from "./CaptionSettings";
import { defaultCaptions } from "./captions";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Image, PenTool, Drama, PanelsTopLeft, Film, Eclipse, Layers, Shapes, ChartColumn, Type, MapPinned, Microscope, Mountain } from "lucide-react";
import CharacterFilm from "./CharacterFilm";
import StoryFramesPage from "@/components/dashboard/StoryFramesPage";
import ExplainerEditPanel, { type EditableExport } from "./ExplainerEditPanel";

const formats = {
  character: [Drama,"Character Animation","Bring a recurring host to life."],
  illustrated: [Image,"Illustrated Stories","Narrate a sequence of illustrations."],
  whiteboard: [PenTool,"Whiteboard / Hand Reveal","Reveal each idea stroke by stroke."],
  comic: [PanelsTopLeft,"Motion Comics","Tell your story in moving panels."],
  silhouette: [Eclipse,"Silhouette Animation","Stage shadow figures against a vivid sky."],
  papercut: [Layers,"Paper Cutout","Build scenes from layers of textured paper."],
  motiongraphics: [Shapes,"Motion Graphics","Animate icons and diagrams around one idea."],
  data: [ChartColumn,"Data Animation","Bring narrated numbers into view."],
  kinetic: [Type,"Kinetic Typography","Choreograph words to the voice."],
  maps: [MapPinned,"Maps and Timelines","Trace places, journeys, and dated events."],
  scientific: [Microscope,"Scientific and Technical","Reveal how a system works, part by part."],
  parallax: [Mountain,"2.5D Parallax","Move through layered illustrated scenes."],
} as const;
type Format = keyof typeof formats;
type Job = EditableExport & { topic:string; progress:string; error:string|null; operation?:string|null; created_at:string; caption_config?: {enabled?:boolean} | null };
const field = "w-full rounded-md border bg-background px-3 py-2";
export default function FormatStudio() {
  const [params,setParams] = useSearchParams();
  const selected = params.get("format");
  const format:Format = selected && Object.prototype.hasOwnProperty.call(formats,selected) ? selected as Format : "character";
  const [SelectedIcon, selectedName] = formats[format];
  const {user} = useAuth();
  return <section className="mx-auto w-full max-w-7xl space-y-6 p-3 sm:p-6">
    <h2 className="text-3xl font-semibold tracking-tight">Explainer Studio</h2>
    <div className="max-w-md space-y-2">
      <label htmlFor="explainer-video-type" className="block font-medium">Video type</label>
      <Select value={format} onValueChange={id=>setParams({format:id})}>
        <SelectTrigger id="explainer-video-type" className="rounded-2xl bg-card text-left hover:border-primary/50">
          <div className="flex items-center gap-3">
            <SelectedIcon aria-hidden className="size-5 shrink-0 text-primary"/>
            <strong>{selectedName}</strong>
          </div>
        </SelectTrigger>
        <SelectContent className="max-h-[min(20rem,var(--radix-select-content-available-height))] rounded-xl">
          {Object.entries(formats).map(([id,[Icon,name,description]])=>(
            <SelectItem key={id} value={id} textValue={name} className="cursor-pointer rounded-lg py-2 data-[state=checked]:bg-primary/10">
              <span className="flex items-center gap-3">
                <Icon aria-hidden className="size-5 shrink-0 text-primary"/>
                <span><strong className="block">{name}</strong><span className="block text-xs text-muted-foreground">{description}</span></span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
    {format==="character" ? <div className="space-y-8"><section className="rounded-lg border p-4"><h3 className="mb-2 text-xl font-semibold">Story pictures (director plan)</h3><StoryFramesPage /></section><details><summary className="cursor-pointer font-medium">Classic Character Animation</summary><CharacterFilm simple/></details></div> : user && <ExportForm key={user.id+format} owner={user.id} format={format}/>}
  </section>;
}
function ExportForm({owner,format}:{owner:string;format:Exclude<Format,"character">}) {
  const [mode,setMode]=useState(format==="whiteboard"?"voice_only":"illustrated_host");
  const [topic,setTopic]=useState("");
  const [prompt,setPrompt]=useState("");
  const [ideas,setIdeas]=useState<string[]>([]);
  const [music,setMusic]=useState(true);
  const [pacing,setPacing]=useState("adaptive");
  const [seconds,setSeconds]=useState(60);
  const [host,setHost]=useState("auto");
  const [jobs,setJobs]=useState<Job[]>([]);
  const [page,setPage]=useState(0);
  const [pageSize,setPageSize]=useState(10);
  const [total,setTotal]=useState(0);
  const [deleteCandidate,setDeleteCandidate]=useState<Job|null>(null);
  const [retryCandidate,setRetryCandidate]=useState<Job|null>(null);
  const [managing,setManaging]=useState(false);
  const [voiceCatalog,setVoiceCatalog]=useState<{id:string;gender?:"male"|"female"}[]>([]);
  const [editorId,setEditorId]=useState<string|null>(null);
  const [refreshKey,setRefreshKey]=useState(0);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [captions,setCaptions]=useState(defaultCaptions);
  const [hand,setHand]=useState<HandTone>("white");
  const [voice,setVoice]=useState(defaultVoice);
  const [emotion,setEmotion]=useState<NarrationEmotion>("neutral");
  const [sending,setSending]=useState(false);
  const [file,setFile]=useState("");
  const pending=useRef({signature:"",id:""});
  const table=supabase.from("explainer_exports");
  useEffect(()=>{
    let active=true;
    async function refresh(){
      const response=await supabase.from("explainer_exports").select("id,topic,seconds,state,progress,output_path,error,operation,created_at,voice,caption_config,scenes,edit_request,music_path,output_history",{count:"exact"}).eq("owner_id",owner).eq("format",format).order("created_at",{ascending:false}).range(page*pageSize,(page+1)*pageSize-1);
      if(active)setLoading(false);
      if(active && response.data)setJobs(response.data as Job[]);
      if(active && response.count!==null && response.count!==undefined){
        setTotal(response.count);
        if(page>0 && page*pageSize>=response.count)setPage(Math.max(0,Math.ceil(response.count/pageSize)-1));
      }
      if(active && response.error)setError(response.error.message);
    }
    void refresh(); const timer=setInterval(refresh,5000);
    return ()=>{active=false;clearInterval(timer);};
  },[owner,format,refreshKey,page,pageSize]);
  async function suggest(){
    setSending(true);setError("");
    try{
      const {data,error}=await supabase.functions.invoke("explainer-ideas",{body:{title:topic,prompt,format}});
      if(error||data?.error)throw new Error(data?.error||error?.message);
      if(!topic.trim())setTopic(data.title);
      setIdeas(data.ideas);
    }catch(e){setError((e as Error).message);}finally{setSending(false);}
  }
  async function create(){
    if(sending||!(topic.trim()||prompt.trim()))return;
    if(topic.trim()&&!prompt.trim()){await suggest();return;}
    setSending(true);setError("");
    try{
      let title=topic.trim();
      if(!title){
        const {data,error}=await supabase.functions.invoke("explainer-ideas",{body:{prompt,format}});
        if(error||data?.error)throw new Error(data?.error||error?.message);
        title=data.title;setTopic(title);
      }
      const chosen=host==="auto" ? format==="whiteboard"?"none":/money|financ|budget|interest|debt/i.test(topic)?"finance":"studio" :host;
      const input={...(pacing!=="adaptive"?{pacing}:{}),...(format==="whiteboard"?{drawing_hand:hand}:{}),voice,...(emotion !== "neutral" ? {voice_emotion:emotion} : {}),format,topic:title,prompt:prompt.trim(),music_config:{enabled:music},seconds,host:mode==="illustrated_host"?chosen:"none",
        presenter_mode:mode};
      const signature=JSON.stringify(input);
      const captionOptions=captions.enabled?{caption_config:{...captions}}:{};
      const requestSignature=JSON.stringify([signature,captionOptions]);
      if(requestSignature!==pending.current.signature)pending.current={signature:requestSignature,id:crypto.randomUUID()};
      const id=pending.current.id;
      // Keep application-owned narration fields compatible with generated types
      // that may not yet include the latest input-column migration.
      const submission:TablesInsert<"explainer_exports">={...input,...captionOptions,id};
      const {error}=await table.insert(submission);
      if(error && error.code!=="23505")throw error;
      pending.current={signature:"",id:""};setTopic("");setPrompt("");setIdeas([]);
      setPage(0);setRefreshKey(v=>v+1);
    }catch(e){setError((e as Error).message);}finally{setSending(false);}
  }
  async function open(path:string,download:boolean){
    const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,download?{download:"explainer.mp4"}:undefined);
    if(error){setError(error.message);return;}
    if(download)location.assign(data.signedUrl);else setFile(data.signedUrl);
  }
  async function manage(action:"retry"|"delete",job:Job,ackUncertain=false){
    if(managing)return;
    setManaging(true);setError("");
    try{
      const {data,error}=await supabase.functions.invoke("explainer-manage",{body:{action,export_id:job.id,...(ackUncertain?{ack_uncertain:true}:{})}});
      if(action==="retry"&&data?.requires_confirmation){setRetryCandidate(job);return;}
      if(error || data?.error){
        const details=error?.context && typeof error.context.json==="function" ? await error.context.json().catch(()=>null) : null;
        throw new Error(data?.error||details?.error||error?.message||"Video action failed.");
      }
      if(action==="delete"){setDeleteCandidate(null);setEditorId(null);setFile("");}
      if(action==="retry")setRetryCandidate(null);
      setRefreshKey(v=>v+1);
    }catch(e){setError((e as Error).message);}finally{setManaging(false);}
  }
  return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><div className="explainer-panel space-y-5">
    <VoiceSettings value={voice} onChange={setVoice} onCatalog={setVoiceCatalog} emotion={emotion} onEmotionChange={setEmotion}/>
    <CaptionSettings value={captions} onChange={setCaptions}/>
    {format==="whiteboard" && <HandSelect value={hand} onChange={setHand} voice={voice} gender={voiceCatalog.find(item=>item.id===voice)?.gender}/>}
    <label className="block">Title<Input value={topic} maxLength={300} onChange={e=>setTopic(e.target.value)} placeholder="Give your video a title (optional)"/></label>
    <label className="block">Prompt<textarea className={field} rows={5} maxLength={4500} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Describe the story, audience, scenes, style and what viewers should learn…"/></label>
    <Button variant="outline" disabled={sending||!(topic.trim()||prompt.trim())} onClick={suggest}>Suggest ideas</Button>
    {ideas.map((idea,i)=><button key={i} type="button" className="block w-full rounded-xl border p-3 text-left text-sm hover:border-primary" onClick={()=>{setPrompt(idea);setIdeas([]);}}>{idea}</button>)}
    <label className="flex items-center gap-2"><input type="checkbox" checked={music} onChange={e=>setMusic(e.target.checked)}/>Generate background music</label>
    <label className="block">Length<select className={field} value={seconds} onChange={e=>setSeconds(Number(e.target.value))}>{[30,60,180,300,600,900,1800].map(s=><option key={s} value={s}>{s<60?"30 seconds":s/60+" min"}</option>)}</select></label>
    <label className="block">Visual pacing<select className={field} value={pacing} onChange={e=>setPacing(e.target.value)}>
      {Object.entries({adaptive:"Automatic",very_fast:"Very fast",fast:"Fast",balanced:"Balanced",relaxed:"Relaxed",cinematic:"Cinematic"}).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select></label>
    <label>Presenter mode<select className={field} value={mode} onChange={e=>setMode(e.target.value)}>
      <option value="voice_only">Voice only</option>{format!=="whiteboard" && <option value="illustrated_host">Illustrated host</option>}</select></label>
    {mode==="illustrated_host" && format!=="whiteboard" && <details><summary>Host preference</summary><select aria-label="Host" className={field} value={host} onChange={e=>setHost(e.target.value)}><option value="auto">Recommend a host</option><option value="studio">Studio presenter</option><option value="finance">Finance storyteller</option><option value="none">No host</option></select></details>}
    <Button disabled={sending||!(topic.trim()||prompt.trim())} onClick={create}>{sending?"Submitting…":"Generate video"}</Button>
    {error&&<p role="alert">{error}</p>}
    </div><section className="explainer-panel space-y-4"><div className="flex items-center justify-between gap-3"><h3 className="text-xl font-semibold">Your videos</h3><label className="text-xs text-muted-foreground">Per page <select aria-label="Videos per page" className="ml-1 rounded-lg border bg-background p-2 text-foreground" value={pageSize} onChange={e=>{setPage(0);setPageSize(Number(e.target.value));}}>{[10,20,30,40,50].map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
    {file && <video src={file} controls className="aspect-video w-full rounded-xl bg-black"/>}
    {!jobs.length && <div role="status" className="grid min-h-44 place-content-center justify-items-center gap-3 rounded-xl bg-muted/40 text-sm text-muted-foreground"><Film/>{loading?"Loading videos…":"Your generated videos will appear here."}</div>}
    <div className="max-h-[72vh] space-y-3 overflow-y-auto pr-1">{jobs.map(job=><article key={job.id} className="space-y-2 rounded-xl border bg-background/50 p-4"><span className={`rounded-full px-2 py-1 text-xs ${job.error?"bg-destructive/15 text-destructive":job.state==="done"?"bg-primary/15 text-primary":"bg-muted"}`}>{job.state}</span> <time className="text-xs text-muted-foreground">{new Intl.RelativeTimeFormat(undefined,{numeric:"auto"}).format(Math.min(0,Math.round((Date.parse(job.created_at)-Date.now())/60000)),"minute")}</time><strong className="block">{job.topic}</strong><p>{job.error||job.progress}</p><div className="flex flex-wrap gap-2">{job.state==="attention" && <Button variant="outline" disabled={managing} onClick={()=>job.operation?setRetryCandidate(job):manage("retry",job)}>Retry</Button>}{job.output_path && <><Button variant="outline" onClick={()=>open(job.output_path!,false)}>Play</Button> <Button onClick={()=>open(job.output_path!,true)}>Download MP4</Button>{job.caption_config?.enabled && <Button onClick={async()=>{const path=job.output_path!.replace(/final(?:-[0-9a-f-]{36})?\.mp4$/,"subtitles.srt");const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,{download:"subtitles.srt"});if(error)setError(error.message);else location.assign(data.signedUrl);}}>Download SRT</Button>} <Button variant="outline" aria-expanded={editorId===job.id} onClick={()=>setEditorId(editorId===job.id?null:job.id)}>{editorId===job.id?"Close editor":"Edit scenes & music"}</Button></>}<Button variant="outline" disabled={managing} onClick={()=>setDeleteCandidate(job)}>Delete</Button></div>{editorId===job.id&&job.output_path&&<ExplainerEditPanel job={job} onChanged={()=>setRefreshKey(v=>v+1)}/>}</article>)}</div>
    <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground"><span>{total} videos · Page {page+1} of {Math.max(1,Math.ceil(total/pageSize))}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</Button><Button variant="outline" size="sm" disabled={(page+1)*pageSize>=total} onClick={()=>setPage(page+1)}>Next</Button></div></div>
    <AlertDialog open={!!deleteCandidate} onOpenChange={open=>!open&&setDeleteCandidate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this video?</AlertDialogTitle><AlertDialogDescription>This removes the video, its saved scenes and previous takes. A running export will stop. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep video</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={managing} onClick={e=>{e.preventDefault();if(deleteCandidate)void manage("delete",deleteCandidate);}}>Delete video</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!retryCandidate} onOpenChange={open=>!open&&setRetryCandidate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Retry this video?</AlertDialogTitle><AlertDialogDescription>The previous provider call may already have been charged, but its result was not saved. Retrying can incur another charge. Saved scenes and clips will be reused.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={managing} onClick={e=>{e.preventDefault();if(retryCandidate)void manage("retry",retryCandidate,true);}}>Retry anyway</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </section>

  </div>;
}
