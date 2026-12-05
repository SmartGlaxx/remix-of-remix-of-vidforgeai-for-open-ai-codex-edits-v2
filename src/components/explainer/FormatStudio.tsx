import { HandSelect } from "./HandSelect";
import type { HandTone } from "./drawingHand";
import { VoiceSettings, defaultVoice } from "./VoiceSettings";
import { CaptionSettings } from "./CaptionSettings";
import { defaultCaptions } from "./captions";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Image, PenTool, Drama, PanelsTopLeft, Film, Eclipse, Layers, Shapes, ChartColumn, Type, MapPinned, Microscope, Mountain } from "lucide-react";
import CharacterFilm from "./CharacterFilm";
import ExplainerEditPanel, { type EditableExport } from "./ExplainerEditPanel";

const formats = {
  illustrated: [Image,"Illustrated Stories","Narrate a sequence of illustrations."],
  whiteboard: [PenTool,"Whiteboard / Hand Reveal","Reveal each idea stroke by stroke."],
  character: [Drama,"Character Animation","Bring a recurring host to life."],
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
type Job = EditableExport & { topic:string; progress:string; error:string|null; created_at:string; caption_config?: {enabled?:boolean} | null };
const field = "w-full rounded-md border bg-background px-3 py-2";
export default function FormatStudio() {
  const [params,setParams] = useSearchParams();
  const selected = params.get("format");
  const format:Format = selected && Object.prototype.hasOwnProperty.call(formats,selected) ? selected as Format : "illustrated";
  const {user} = useAuth();
  return <section className="mx-auto w-full max-w-7xl space-y-6 p-3 sm:p-6">
    <h2 className="text-3xl font-semibold tracking-tight">Explainer Studio</h2>
    <fieldset><legend className="mb-3 font-medium">Video type</legend><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {Object.entries(formats).map(([id,[Icon,name,description]])=><button key={id} type="button" aria-pressed={id===format} onClick={()=>setParams({format:id})} className="rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary aria-pressed:border-primary aria-pressed:bg-primary/10">
        <Icon aria-hidden className="mb-2 size-5 text-primary"/><strong className="block text-sm">{name}</strong><span className="text-xs text-muted-foreground">{description}</span>
      </button>)}</div></fieldset>
    {format==="character" ? <CharacterFilm simple/> : user && <ExportForm key={user.id+format} owner={user.id} format={format}/>}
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
  const [editorId,setEditorId]=useState<string|null>(null);
  const [refreshKey,setRefreshKey]=useState(0);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [captions,setCaptions]=useState(defaultCaptions);
  const [hand,setHand]=useState<HandTone>("white");
  const [voice,setVoice]=useState(defaultVoice);
  const [sending,setSending]=useState(false);
  const [file,setFile]=useState("");
  const pending=useRef({signature:"",id:""});
  const table=supabase.from("explainer_exports");
  useEffect(()=>{
    let active=true;
    async function refresh(){
      const response=await supabase.from("explainer_exports").select("id,topic,seconds,state,progress,output_path,error,created_at,caption_config,scenes,edit_request,music_path,output_history").eq("owner_id",owner).eq("format",format).order("created_at",{ascending:false}).limit(25);
      if(active)setLoading(false);
      if(active && response.data)setJobs(response.data as Job[]);
      if(active && response.error)setError(response.error.message);
    }
    void refresh(); const timer=setInterval(refresh,5000);
    return ()=>{active=false;clearInterval(timer);};
  },[owner,format,refreshKey]);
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
      const input={...(pacing!=="adaptive"?{pacing}:{}),...(format==="whiteboard"?{drawing_hand:hand}:{}),voice,format,topic:title,prompt:prompt.trim(),music_config:{enabled:music},seconds,host:mode==="illustrated_host"?chosen:"none",
        presenter_mode:mode};
      const signature=JSON.stringify(input);
      const captionOptions=captions.enabled?{caption_config:{...captions}}:{};
      const requestSignature=JSON.stringify([signature,captionOptions]);
      if(requestSignature!==pending.current.signature)pending.current={signature:requestSignature,id:crypto.randomUUID()};
      const id=pending.current.id;
      const {error}=await table.insert({...input,...captionOptions,id});
      if(error && error.code!=="23505")throw error;
      pending.current={signature:"",id:""};setTopic("");setPrompt("");setIdeas([]);
      setJobs(old=>[{id,topic:input.topic,seconds,scenes:[],created_at:new Date().toISOString(),state:"queued",progress:"Queued",output_path:null,error:null},...old.filter(j=>j.id!==id)]);
    }catch(e){setError((e as Error).message);}finally{setSending(false);}
  }
  async function open(path:string,download:boolean){
    const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,download?{download:"explainer.mp4"}:undefined);
    if(error){setError(error.message);return;}
    if(download)location.assign(data.signedUrl);else setFile(data.signedUrl);
  }
  return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><div className="explainer-panel space-y-5">
    <VoiceSettings value={voice} onChange={setVoice}/>
    <CaptionSettings value={captions} onChange={setCaptions}/>
    {format==="whiteboard" && <HandSelect value={hand} onChange={setHand} voice={voice}/>}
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
    </div><section className="explainer-panel space-y-4"><h3 className="text-xl font-semibold">Your videos</h3>
    {file && <video src={file} controls className="aspect-video w-full rounded-xl bg-black"/>}
    {!jobs.length && <div role="status" className="grid min-h-44 place-content-center justify-items-center gap-3 rounded-xl bg-muted/40 text-sm text-muted-foreground"><Film/>{loading?"Loading videos…":"Your generated videos will appear here."}</div>}{jobs.map(job=><article key={job.id} className="space-y-2 rounded-xl border bg-background/50 p-4"><span className={`rounded-full px-2 py-1 text-xs ${job.error?"bg-destructive/15 text-destructive":job.state==="done"?"bg-primary/15 text-primary":"bg-muted"}`}>{job.state}</span> <time className="text-xs text-muted-foreground">{new Intl.RelativeTimeFormat(undefined,{numeric:"auto"}).format(Math.min(0,Math.round((Date.parse(job.created_at)-Date.now())/60000)),"minute")}</time><strong className="block">{job.topic}</strong><p>{job.error||job.progress}</p>{job.output_path && <><Button variant="outline" onClick={()=>open(job.output_path!,false)}>Play</Button> <Button onClick={()=>open(job.output_path!,true)}>Download MP4</Button>{job.caption_config?.enabled && <Button onClick={async()=>{const path=job.output_path!.replace(/final(?:-[0-9a-f-]{36})?\.mp4$/,"subtitles.srt");const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,{download:"subtitles.srt"});if(error)setError(error.message);else location.assign(data.signedUrl);}}>Download SRT</Button>} <Button variant="outline" aria-expanded={editorId===job.id} onClick={()=>setEditorId(editorId===job.id?null:job.id)}>{editorId===job.id?"Close editor":"Edit scenes & music"}</Button>{editorId===job.id&&<ExplainerEditPanel job={job} onChanged={()=>setRefreshKey(v=>v+1)}/>}</>}</article>)}</section>

  </div>;
}
