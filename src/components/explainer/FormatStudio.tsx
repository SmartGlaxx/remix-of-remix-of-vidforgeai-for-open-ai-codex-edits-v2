import AdaptiveVideo from "@/components/common/VideoViewport";
import { stages } from "@/components/dashboard/workflow";
import WatermarkSettings from "@/components/common/WatermarkSettings";
import { usePlanTier } from "@/components/common/FeatureGate";
import { canAccessFeature } from "@/lib/tierEntitlements";
import { defaultWatermark, resolveWatermark, type WatermarkConfig } from "@/types/watermark";
import { ViralTitleDrawer } from "@/components/social/SocialReadinessPage";
import TitleField from "@/components/social/TitleField";
import type { NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import type { TablesInsert } from "@/integrations/supabase/types";
import { HandSelect } from "./HandSelect";
import { handTones, type HandTone } from "./drawingHand";
import { VoiceSettings, defaultVoice } from "./VoiceSettings";
import { CaptionSettings } from "./CaptionSettings";
import { defaultCaptions } from "./captions";
import { DataLookPicker } from "./DataLookPicker";
import { dataLookId, type DataLook } from "../../../supabase/functions/_shared/dataLooks";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchProject, updateProject, type ProjectSlot, type StoryProject } from "@/components/projects/storyProjects";
import { saveStatusLabel, useProjectAutosave, type SaveStatus } from "@/components/projects/useProjectAutosave";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Film, ArrowRight, BookOpen, Images, Clapperboard, Download, LoaderCircle } from "lucide-react";
import { CardHead, Pill, Kv, EmptyState, pad2, clock } from "@/components/dashboard/WorkspaceUI";
import { formats } from "./explainerTypes";
import CharacterFilm from "./CharacterFilm";
import StoryFramesPage from "@/components/dashboard/StoryFramesPage";
import { ManuscriptLine } from "./ManuscriptTagBar";
import { countSpokenWords } from "../../../supabase/functions/_shared/narrationPerformance";
import { isPlannedScene, planContext, plannedSceneCount } from "../../../explainer-worker/planContext.mjs";
import ExplainerEditPanel, { type EditableExport } from "./ExplainerEditPanel";
import ProductionProgress from "./ProductionProgress";
import { exportProductionProgress } from "./productionProgress";
import { timeAgo } from "@/lib/relativeTime";


type Format = keyof typeof formats;
type Job = EditableExport & { topic:string; progress:string; error:string|null; operation?:string|null; created_at:string; caption_config?: {enabled?:boolean} | null };
type ManuscriptScene = {
  line: string;
  label: string;
  prompt: string;
  direction?: { sound?: string };
  production?: TablesInsert<"explainer_exports">["scenes"];
};
type Manuscript = { signature: string; scenes: ManuscriptScene[]; musicBrief?: string };
const field = "w-full rounded-md border bg-background px-3 py-2";
export default function FormatStudio() {
  const [params] = useSearchParams();
  const projectId = params.get("project");
  return projectId ? <ProjectStudio key={projectId} id={projectId}/> : <Studio/>;
}
type Draft = Pick<StoryProject,"state"|"caption_config"|"progress">;
/** An explainer project: its type is chosen inside it, and every change is saved back to it. */
function ProjectStudio({id}:{id:string}) {
  const query = useQuery({queryKey:["story-project",id],queryFn:()=>fetchProject(id),gcTime:0,refetchOnWindowFocus:false,retry:false});
  const [type,setType]=useState<string|null>(null);
  const [typeError,setTypeError]=useState("");
  const [draft,setDraft]=useState<Draft|null>(null);
  const status=useProjectAutosave(id,draft);
  const loaded=query.data;
  const save=useCallback<ProjectSlot["save"]>((slice,value,extra)=>setDraft(current=>{
    const base=current ?? (loaded ? {state:loaded.state,caption_config:loaded.caption_config,progress:loaded.progress} : null);
    return base && {...base,...extra as Partial<Draft>,state:{...base.state,[slice]:value}};
  }),[loaded]);
  if(query.isPending)return <p role="status" className="p-6 text-sm text-muted-foreground">Opening your project…</p>;
  if(!loaded || loaded.category!=="explainer")return <section className="space-y-3 p-6"><p role="alert">{query.isError?"This project could not be opened. Check your connection and try again.":"This explainer project could not be found."}</p><Button asChild variant="outline"><Link to="/dashboard/projects">Back to Projects</Link></Button></section>;
  async function choose(next:string){
    const previous=type;setTypeError("");setType(next);
    try{await updateProject(id,{project_type:next});}catch{setType(previous);setTypeError("The type could not be saved. Check your connection and try again.");}
  }
  const current=draft ?? loaded;
  return <Studio project={{id,title:loaded.title,type:type ?? loaded.project_type,slot:{id,state:current.state,caption_config:current.caption_config,save}}} onType={choose} typeError={typeError} status={status}/>;
}
function Studio({project,onType,typeError,status}:{project?:{id:string;title:string;type:string|null;slot:ProjectSlot};onType?:(id:string)=>void;typeError?:string;status?:SaveStatus}) {
  const [params,setParams] = useSearchParams();
  const selected = project ? project.type : params.get("format");
  const known = !!selected && Object.prototype.hasOwnProperty.call(formats,selected);
  const format:Format = known ? selected as Format : "character";
  const pick = (id:string) => project ? onType?.(id) : setParams(previous => { const next = new URLSearchParams(previous); next.set("format", id); return next; });
  const [SelectedIcon, selectedName] = formats[format];
  const {user} = useAuth();
  const stage = stages.find(item => item.id === params.get("stage")) || stages[0];
  // A project reopens on the step it was left on, and remembers each step that is visited.
  const stageParam = params.get("stage");
  const savedStage = project?.slot.state?.stage;
  const saveSlice = project?.slot.save;
  useEffect(()=>{
    if(!saveSlice)return;
    if(!stageParam){
      if(savedStage!=="script"&&stages.some(item=>item.id===savedStage))setParams(previous=>{const next=new URLSearchParams(previous);next.set("stage",savedStage);return next;},{replace:true});
      return;
    }
    if(stageParam!==savedStage&&stages.some(item=>item.id===stageParam))saveSlice("stage",stageParam);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the step and its saved value decide this
  },[saveSlice,stageParam,savedStage]);
  const canvas = useRef<HTMLElement>(null);
  const animated = format === "character" || format === "stick-figure";
  const stageGuidance = animated ? {
    script: "Write or expand your narration, then choose the audio and visual style.",
    visuals: "Review the picture plan and draw or revise the frames. Start with Plan the pictures if you have no plan yet.",
    generate: "Animate the prepared frames. Only ready frames can become clips.",
    edit: "Review the clips and join them into a film. Change individual pictures without restarting unrelated clips.",
    export: "Play the finished film and use its download control. Captions are available when narration is present.",
  } : {
    script: "Enter your brief, choose a voice and draft an editable manuscript.",
    visuals: "Choose the visual look, presenter and pacing before generation.",
    generate: "Generate your reviewed manuscript and follow its progress in the generation queue.",
    edit: "Open a completed video’s edit controls to adjust scenes and narration.",
    export: "Preview or download completed videos, and set branding and resolution for your next generation.",
  };
  const upcoming = stages[stages.indexOf(stage)+1];
  const stageLink = (id:string) => {const next=new URLSearchParams(params);next.set("stage",id);return `?${next}`;};
  const heading = project ? <div className="space-y-1"><Link to="/dashboard/projects" className="text-sm text-muted-foreground hover:text-foreground">‹ Projects</Link><h2 className="text-3xl font-semibold tracking-tight">{project.title}</h2><p className="text-xs text-muted-foreground" role="status">Explainer project · {saveStatusLabel[status ?? "idle"]}</p>{typeError && <p role="alert" className="text-sm text-destructive">{typeError}</p>}</div>
    : <><h2 className="text-3xl font-semibold tracking-tight">Explainer Studio</h2><p className="rounded-xl border border-border bg-muted/30 p-3 text-sm text-muted-foreground">Work here is not kept after you leave. <Link to="/dashboard/projects" className="font-medium text-primary underline">Start a project</Link> to save it and continue later.</p></>;
  if(project && !known)return <section ref={canvas} className="mx-auto w-full max-w-7xl space-y-6 p-3 sm:p-6">{heading}
    <div className="space-y-3"><h3 className="text-xl font-semibold">Choose the explainer type</h3><p className="text-sm text-muted-foreground">This decides which studio page the project opens. You can change it later.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(formats).map(([id,[Icon,name,description]])=><button key={id} type="button" onClick={()=>pick(id)} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-primary"/><span><strong className="block">{name}</strong><span className="block text-xs text-muted-foreground">{description}</span></span></button>)}</div></div>
  </section>;
  return <section className="explainer-workspace">
    <div className="explainer-project-head">{heading}<Pill tone="iris">{selectedName}</Pill></div>
    <div className="explainer-stage-head"><div><span className="ws-mono text-xs text-primary">{pad2(stages.indexOf(stage)+1)} / 05 · EXPLAINER</span><h2>{stage.label}</h2><p>{stageGuidance[stage.id]}</p></div>
    <div className="explainer-type-control">
      <label htmlFor="explainer-video-type" className="block font-medium">Video type</label>
      <Select value={format} onValueChange={pick}>
        <SelectTrigger id="explainer-video-type" className="bg-card text-left hover:border-primary/50">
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
    </div></div>
    {format === "character" || format === "stick-figure" ?
      <div className="space-y-8">
        <section>
          <StoryFramesPage key={format + (project?.id ?? "")} project={project?.slot} videoTitle={project?.title} stickMode={format === "stick-figure"} workspaceStage={stage.id} />
        </section>
        {format === "character" && <details hidden={stage.id !== "generate"} className="ws-panel p-4"><summary className="cursor-pointer font-medium">Classic Character Animation</summary><CharacterFilm simple /></details>}
        <footer className="explainer-stage-footer"><Link to={stageLink("script")} className="text-xs text-muted-foreground">Script and audio</Link>{upcoming&&<Button asChild variant="outline"><Link to={stageLink(upcoming.id)}>Continue to {upcoming.label}<ArrowRight size={14}/></Link></Button>}</footer>
      </div> : user && <ExportForm key={user.id+format} owner={user.id} format={format} project={project?.slot} projectTitle={project?.title} stage={stage.id}/>}
  </section>;
}
function ExportForm({owner,format,project,projectTitle,stage}:{owner:string;format:Exclude<Format,"character" | "stick-figure">;project?:ProjectSlot;projectTitle?:string;stage:string}) {
  const [params,setParams] = useSearchParams();
  const tier = usePlanTier();
  const savedSettings=project?.state?.form ?? {};
  const [mode,setMode]=useState<string>(format==="whiteboard"?"voice_only":savedSettings.mode==="voice_only"?"voice_only":"illustrated_host");
  const [hand,setHand]=useState<HandTone>(handTones.some(tone=>tone.id===savedSettings.hand)?savedSettings.hand:"white");
  const [voice,setVoice]=useState<string>(typeof savedSettings.voice==="string"&&savedSettings.voice?savedSettings.voice:defaultVoice);
  const [topic,setTopic]=useState<string>(project?.state?.form?.topic ?? (projectTitle && projectTitle !== "Untitled project" ? projectTitle : ""));
  const [prompt,setPrompt]=useState<string>(project?.state?.form?.prompt ?? "");
  const [ideas,setIdeas]=useState<string[]>([]);
  const [music,setMusic]=useState<boolean>(savedSettings.music!==false);
  const [pacing,setPacing]=useState<string>(project?.state?.form?.pacing ?? "adaptive");
  const [seconds,setSeconds]=useState<number>(project?.state?.form?.seconds ?? 60);
  const [host,setHost]=useState<string>(["auto","studio","finance","none"].includes(savedSettings.host)?savedSettings.host:"auto");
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
  const [captions,setCaptions]=useState({...defaultCaptions,...project?.caption_config});
  const [look,setLook]=useState<DataLook>(dataLookId(project?.state?.form?.look) ?? "mixed");
  const [manuscript,setManuscript]=useState<Manuscript | null>(project?.state?.form?.manuscript ?? null);
  const [emotion,setEmotion]=useState<NarrationEmotion>(project?.state?.form?.emotion ?? "neutral");
  const [watermark,setWatermark]=useState<WatermarkConfig>(project?.state?.form?.watermark ?? defaultWatermark);
  const [resolution,setResolution]=useState<"720p" | "4k">(project?.state?.form?.resolution === "4k" ? "4k" : "720p");
  const formSnapshot=JSON.stringify([topic,prompt,captions,look,manuscript,pacing,seconds,emotion,watermark,resolution,voice,mode,host,hand,music]);
  const savedForm=useRef(formSnapshot);
  useEffect(()=>{
    if(!project || formSnapshot===savedForm.current)return;
    savedForm.current=formSnapshot;
    project.save("form",{topic,prompt,manuscript,pacing,seconds,emotion,watermark,resolution,voice,mode,host,music,...(format==="whiteboard"?{hand}:{}),...(format==="data"?{look}:{})},{caption_config:captions,progress:topic.trim()||prompt.trim()?"Draft in progress":"Not started"});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshot covers every saved value
  },[formSnapshot]);
  const [sending,setSending]=useState(false);
  const [drafting,setDrafting]=useState(false);
  const [draftProgress,setDraftProgress]=useState("");
  const [draftedScenes,setDraftedScenes]=useState<ManuscriptScene[]>([]);
  const [draftElapsed,setDraftElapsed]=useState(0);
  const draftController=useRef<AbortController|null>(null);
  useEffect(()=>{
    if(!drafting)return;
    const started=Date.now();
    setDraftElapsed(0);
    const timer=window.setInterval(()=>setDraftElapsed(Math.floor((Date.now()-started)/1000)),1000);
    return ()=>window.clearInterval(timer);
  },[drafting]);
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
  const count = plannedSceneCount(format, seconds);
  const planSignature = (title: string) => JSON.stringify([title, prompt.trim(), format, seconds, pacing, emotion, format === "data" ? look : null]);
  const draftIsCurrent = manuscript?.signature === planSignature(topic.trim());
  const canResumeDraft = draftIsCurrent && !!manuscript?.scenes.length && manuscript.scenes.length < count;
  const manuscriptValid = manuscript?.scenes.length === count && manuscript.scenes.every(scene =>
    isPlannedScene(scene) && scene.line.length <= 1000 && (scene.direction?.sound === "silence" || countSpokenWords(scene.line) > 0));
  const words = manuscript?.scenes.reduce((total, scene) => total + (scene.direction?.sound === "silence" ? 0 : countSpokenWords(scene.line)), 0) ?? 0;
  const draftedWords = draftedScenes.reduce((total, scene) => total + (scene.direction?.sound === "silence" ? 0 : countSpokenWords(scene.line)), 0);
  const draftPercent = Math.min(100, Math.round((draftedScenes.length / count) * 100));

  async function suggestTitle(signal?: AbortSignal) {
    const { data, error } = await supabase.functions.invoke("explainer-ideas", { body: { prompt, format }, ...(signal ? { signal } : {}) });
    if (error || data?.error) throw new Error(data?.error || error?.message);
    setTopic(data.title);
    return data.title as string;
  }

  async function draftManuscript() {
    if (sending || !(topic.trim() || prompt.trim())) return;
    const controller = new AbortController();
    draftController.current = controller;
    setDrafting(true);
    setSending(true);
    setDraftProgress("Preparing manuscript…");
    const scenes: ManuscriptScene[] = canResumeDraft ? [...manuscript!.scenes] : [];
    let musicBrief = canResumeDraft ? manuscript?.musicBrief : undefined;
    setDraftedScenes([...scenes]);
    setDraftElapsed(0);
    setError("");
    try {
      const title = topic.trim() || await suggestTitle(controller.signal);
      while (!controller.signal.aborted && scenes.length < count) {
        const sceneCount = Math.min(6, count - scenes.length);
        setDraftProgress(`Writing scenes ${scenes.length + 1}–${scenes.length + sceneCount} of ${count}…`);
        const context = planContext(scenes, count, seconds);
        const { data, error } = await supabase.functions.invoke("generate-script", { body: {
          explainerBrief: [title, prompt.trim()].filter(Boolean).join("\n"), format, pacing, sceneCount,
          productionContext: context, defaultEmotion: emotion, ...(format === "data" ? { dataLook: look } : {}),
        }, signal: controller.signal });
        if (controller.signal.aborted) break;
        if (error || data?.error) {
          const details = await error?.context?.json?.().catch(() => null);
          throw new Error(data?.error || details?.error || error?.message || "The manuscript could not be drafted.");
        }
        if (!Array.isArray(data?.scenes) || data.scenes.length !== sceneCount || !data.scenes.every(isPlannedScene)) {
          throw new Error("The planner returned an incomplete manuscript.");
        }
        if (!context.production && data.production) data.scenes[0].production = data.production;
        musicBrief ??= data.music_brief;
        scenes.push(...data.scenes);
        setDraftedScenes([...scenes]);
        // Checkpoint every validated batch through the project's existing autosave.
        setManuscript({ signature: planSignature(title), scenes: [...scenes], musicBrief });
      }
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
    } finally {
      setDraftProgress(controller.signal.aborted ? (scenes.length ? "Drafting stopped. Your completed scenes are kept. Resume drafting to finish the manuscript." : "Drafting cancelled. Your existing manuscript is unchanged.") : "");
      setDrafting(false);
      setSending(false);
      if (draftController.current === controller) draftController.current = null;
    }
  }

  async function create(){
    if(sending||!(topic.trim()||prompt.trim()) || (manuscript && (!draftIsCurrent || !manuscriptValid)))return;
    if(!manuscript && topic.trim()&&!prompt.trim()){await suggest();setParams(previous=>{const next=new URLSearchParams(previous);next.set("stage","script");return next;});return;}
    setSending(true);setError("");
    try{
      const title = topic.trim() || await suggestTitle();
      const chosen=host==="auto" ? format==="whiteboard"?"none":/money|financ|budget|interest|debt/i.test(topic)?"finance":"studio" :host;
      const input={...(pacing!=="adaptive"?{pacing}:{}),...(format==="whiteboard"?{drawing_hand:hand}:{}),voice,...(emotion !== "neutral" ? {voice_emotion:emotion} : {}),...(format==="data"?{data_look:look}:{}),format,topic:title,prompt:prompt.trim(),music_config:{enabled:music},seconds,host:mode==="illustrated_host"?chosen:"none",
        presenter_mode:mode};
      const draftedInput = manuscript ? {
        scenes: manuscript.scenes.map(scene => ({ ...scene, line: scene.line.trim() })) as TablesInsert<"explainer_exports">["scenes"],
        ...(manuscript.musicBrief ? { music_brief: manuscript.musicBrief } : {}),
      } : {};
      const captionOptions=captions.enabled?{caption_config:{...captions}}:{};
      const brandingInput = {
        ...(tier !== "free" ? { watermark_config: { ...resolveWatermark(tier, watermark) } } : {}),
        ...(resolution === "4k" && canAccessFeature(tier, "export_4k") ? { export_resolution: "4k" } : {}),
      };
      const requestSignature=JSON.stringify([input,captionOptions,draftedInput,brandingInput]);
      if(requestSignature!==pending.current.signature)pending.current={signature:requestSignature,id:crypto.randomUUID()};
      const id=pending.current.id;
      // Keep application-owned narration fields compatible with generated types
      // that may not yet include the latest input-column migration.
      const submission:TablesInsert<"explainer_exports">={...input,...captionOptions,...draftedInput,...brandingInput,id};
      const {error}=await table.insert(submission);
      if(error && error.code!=="23505")throw error;
      pending.current={signature:"",id:""};setTopic("");setPrompt("");setIdeas([]);setManuscript(null);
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
  const reviewStage = ["generate", "edit", "export"].includes(stage);
  const next = stages[stages.findIndex(item => item.id === stage) + 1];
  const goTo = (id:string) => { const next = new URLSearchParams(params); next.set("stage", id); return `?${next}`; };
  return <div className="explainer-stage-content">
    <div hidden={stage!=="script"} className="stage-grid" data-layout="split">
      <div className="stage-column">
        <section className="workspace-card space-y-4">
          <CardHead step={1} title="Video brief" action={<Pill tone="iris">{formats[format][1]}</Pill>}>Name your video and describe what it should cover, or start from one of your saved titles.</CardHead>
          <div className="space-y-4 rounded-xl border border-border p-4">
            <TitleField label="Title" value={topic} maxLength={300} onChange={setTopic} placeholder="Give your video a title (optional)"/>
            <ViralTitleDrawer title={topic} topic={prompt}/>
            <label className="ws-field">Prompt<textarea className={field} rows={5} maxLength={4500} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Describe the story, audience, scenes, style and what viewers should learn…"/></label>
            <div className="flex flex-wrap items-end gap-3"><label className="ws-field flex-1">Length<select className={field} value={seconds} onChange={e=>setSeconds(Number(e.target.value))}>{[30,60,180,300,600,900,1800].map(s=><option key={s} value={s}>{s<60?"30 seconds":s/60+" min"}</option>)}</select></label><Button variant="outline" disabled={sending||!(topic.trim()||prompt.trim())} onClick={suggest}>Suggest ideas</Button></div>
          {ideas.map((idea,i)=><button key={i} type="button" className="explainer-idea" onClick={()=>{setPrompt(idea);setIdeas([]);}}>{idea}</button>)}
          </div>
        </section>
        <section className="workspace-card space-y-4">
          <CardHead step={2} title="Manuscript" action={drafting?<Button size="sm" variant="outline" onClick={()=>draftController.current?.abort()}>Stop drafting</Button>:<Button size="sm" disabled={sending||!(topic.trim()||prompt.trim())} onClick={draftManuscript}>{canResumeDraft?"Resume drafting":manuscript?"Redraft manuscript":"Draft Manuscript"}</Button>}>Every scene's spoken words, ready to edit before any picture is made.</CardHead>
          {(drafting||draftProgress)&&<div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4" data-testid="manuscript-draft-progress">
            {drafting?<>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <LoaderCircle aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-primary"/>
                  <div>
                    <p role="status" aria-live="polite" className="text-sm font-medium">{draftProgress}</p>
                    <p className="text-xs text-muted-foreground">{draftedScenes.length} of {count} scenes · {draftedWords} words written</p>
                  </div>
                </div>
                <span className="ws-mono text-xs text-muted-foreground" aria-label={`Elapsed time ${clock(draftElapsed)}`}>{clock(draftElapsed)}</span>
              </div>
              <Progress value={draftPercent} className="h-2" aria-label="Manuscript drafting progress" aria-valuenow={draftPercent} aria-valuetext={`${draftedScenes.length} of ${count} scenes drafted`}/>
              <p className="text-xs text-muted-foreground">{draftPercent}% complete · Word count updates as each batch finishes. {project?"Completed batches auto-save to this project.":"Start a project to auto-save completed batches."} You can stop at any time.</p>
            </>:<p role="status" className="text-sm">{draftProgress}</p>}
          </div>}
          {!!manuscript?.scenes.length && <nav aria-label="Scene outline" className="flex flex-wrap gap-2">{manuscript.scenes.map((scene,index)=><button key={index} type="button" className="stage-chip" onClick={()=>document.getElementById(`manuscript-scene-${index}`)?.scrollIntoView({block:"center"})}><span className="ws-mono text-primary">{pad2(index+1)}</span>{scene.label}</button>)}</nav>}
          {manuscript ? <section aria-label="Manuscript review" className="space-y-3"><p className="text-xs text-muted-foreground">{words} spoken words · ~{Math.round(words*60/135)}s of speech at 135 words/min</p>
            {canResumeDraft&&!drafting&&<p role="status" className="ws-note">{manuscript.scenes.length} of {count} scenes drafted. Resume drafting before generating your video.</p>}
            {!draftIsCurrent&&<p role="status" className="ws-note">The planning settings changed. Draft a new manuscript or restore the earlier settings.</p>}
            {manuscript.scenes.map((scene,index)=><div id={`manuscript-scene-${index}`} key={index} className="explainer-manuscript-scene"><h4><span className="ws-mono text-primary">{pad2(index+1)}</span> {scene.label}</h4>{scene.direction?.sound==="silence"?<p className="text-sm text-muted-foreground">Silent visual beat</p>:<ManuscriptLine label={`Scene ${index+1} narration`} line={scene.line} disabled={sending} onChange={line=>setManuscript(current=>current&&({...current,scenes:current.scenes.map((item,i)=>i===index?{...item,line}:item)}))}/>}</div>)}
          </section>:<EmptyState icon={<BookOpen size={24}/>} title="Your words, before the pictures">Describe your video above, then draft an editable scene-by-scene manuscript. Add performance cues before generating.</EmptyState>}
        </section>
      </div>
      <section className="workspace-card space-y-4">
        <fieldset className="space-y-3 rounded-xl border border-border p-4" disabled={sending}>
          <legend className="px-1 text-sm font-semibold">Audio</legend>
          <div className="space-y-3 rounded-lg bg-muted/40 p-3"><VoiceSettings value={voice} onChange={setVoice} onCatalog={setVoiceCatalog} emotion={emotion} onEmotionChange={setEmotion}/></div>
          <p className="text-xs text-muted-foreground">The narrator reads your manuscript. Add pauses, sighs and other cues on each scene.</p>
        </fieldset>
        <CaptionSettings value={captions} onChange={setCaptions}/>
      </section>
    </div>
    <div hidden={stage!=="visuals"} className="stage-grid">
      <section className="workspace-card space-y-4"><div className="ws-panel-head"><h3>Visual direction</h3><span className="ws-mono text-xs text-muted-foreground">LOOK &amp; PACING</span></div>
        {(format==="data"||format==="whiteboard")&&<div className="space-y-2 rounded-xl border border-border p-4">
        {format==="data"&&<DataLookPicker value={look} onChange={setLook}/>}
        {format==="whiteboard"&&<HandSelect value={hand} onChange={setHand} voice={voice} gender={voiceCatalog.find(item=>item.id===voice)?.gender}/>}
        </div>}
        <div className="grid gap-4 rounded-xl border border-border p-4 md:grid-cols-3">
        <label className="ws-field">Visual pacing<select className={field} value={pacing} onChange={e=>setPacing(e.target.value)}>{Object.entries({adaptive:"Automatic",very_fast:"Very fast",fast:"Fast",balanced:"Balanced",relaxed:"Relaxed",cinematic:"Cinematic"}).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <label className="ws-field">Presenter mode<select className={field} value={mode} onChange={e=>setMode(e.target.value)}><option value="voice_only">Voice only</option>{format!=="whiteboard"&&<option value="illustrated_host">Illustrated host</option>}</select></label>
        {mode==="illustrated_host"&&format!=="whiteboard"&&<label className="ws-field">Host preference<select aria-label="Host" className={field} value={host} onChange={e=>setHost(e.target.value)}><option value="auto">Recommend a host</option><option value="studio">Studio presenter</option><option value="finance">Finance storyteller</option><option value="none">No host</option></select></label>}
        </div>
      </section>
      <section className="workspace-card space-y-4"><div className="ws-panel-head"><h3>Scene visual guides</h3><span className="ws-mono text-xs text-muted-foreground">{manuscript?`${manuscript.scenes.length} SCENES`:"FROM YOUR MANUSCRIPT"}</span></div>
        <div className="space-y-3">{manuscript?manuscript.scenes.map((scene,index)=><article key={index} className="explainer-manuscript-scene"><h4>{pad2(index+1)} · {scene.label}</h4><p className="text-sm text-muted-foreground">{scene.prompt}</p></article>):<EmptyState icon={<Images size={24}/>} title="Plan the story first">Your scene directions appear here after you draft the manuscript in Script.</EmptyState>}</div>
      </section>
    </div>
    <div hidden={stage!=="generate"} className="stage-grid">
      <section className="workspace-card space-y-4">
        <CardHead step={3} title="Generation setup" action={<Pill tone="iris">{sending?"Working":"Ready when you are"}</Pill>}>Check the summary, then generate. Finished and running videos appear in the queue below.</CardHead>
        <div className="space-y-4 rounded-xl border border-border p-4">
      <div className="explainer-summary"><Kv label="Format">{formats[format][1]}</Kv><Kv label="Length">{seconds/60} min</Kv><Kv label="Manuscript">{manuscript?`${manuscript.scenes.length} scenes`:"Automatic planning"}</Kv></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={music} onChange={e=>setMusic(e.target.checked)}/>Generate background music</label>
      <Button disabled={sending||!(topic.trim()||prompt.trim())||!!manuscript&&(!draftIsCurrent||!manuscriptValid)} onClick={create}><Clapperboard size={15}/>{manuscript?"Generate Video with Manuscript":"Generate video"}</Button>
      <p className="text-xs text-muted-foreground">Generating uses credits. Review your script, visuals and delivery settings first.</p>
      {manuscript&&(!draftIsCurrent||!manuscriptValid)&&<p role="status" className="text-sm text-warning">Return to Script to review or redraft your manuscript before generating.</p>}
        </div>
      </section>
    </div>
    <div className="stage-grid" data-layout="split" hidden={!reviewStage}>
      <section className="workspace-card min-w-0 space-y-4"><div className="ws-panel-head"><h3>{stage==="generate"?"Generation queue":stage==="export"?"Delivery & export history":"Review & edit"}</h3><label className="text-xs text-muted-foreground">Per page <select aria-label="Videos per page" className="ml-1 rounded-md border bg-background p-2 text-foreground" value={pageSize} onChange={e=>{setPage(0);setPageSize(Number(e.target.value));}}>{[10,20,30,40,50].map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
    {!file && stage!=="generate" && <div className="explainer-monitor"><Film size={26}/><h4>{jobs.some(job=>job.output_path)?"Choose a video to preview":"Your video preview"}</h4><p>{jobs.some(job=>job.output_path)?"Use Play on a completed video below. Scene changes keep your current film available.":"Completed videos will appear here. Start in Script, choose your visuals, then generate."}</p></div>}
    {file && <AdaptiveVideo src={file} controls aria-label="Video preview" className="aspect-video w-full rounded-lg bg-black"/>}
    {!jobs.length && <div role="status" className="grid min-h-44 place-content-center justify-items-center gap-3 rounded-xl bg-muted/40 text-sm text-muted-foreground"><Film/>{loading?"Loading videos…":"Your generated videos will appear here."}</div>}
    <div className="max-h-[72vh] space-y-3 overflow-y-auto pr-1">{jobs.map(job=><article key={job.id} className="explainer-job space-y-2"><span className={`rounded-full px-2 py-1 text-xs ${job.error?"bg-destructive/15 text-destructive":job.state==="done"?"bg-primary/15 text-primary":"bg-muted"}`}>{job.state}</span> <time className="text-xs text-muted-foreground">{timeAgo(job.created_at)}</time><strong className="block">{job.topic}</strong><p>{job.error||job.progress}</p><ProductionProgress {...exportProductionProgress({...job,format},plannedSceneCount(format,job.seconds))} status={job.state==="attention"?"Paused — saved work is kept.":job.state==="queued"?"Waiting for a production worker":job.progress}/><div className="flex flex-wrap gap-2">{job.state==="attention" && <Button variant="outline" disabled={managing} onClick={()=>job.operation?setRetryCandidate(job):manage("retry",job)}>Retry</Button>}{job.output_path && <><Button variant="outline" onClick={()=>open(job.output_path!,false)}>Play</Button> <Button onClick={()=>open(job.output_path!,true)}>Download MP4</Button>{job.caption_config?.enabled && <Button onClick={async()=>{const path=job.output_path!.replace(/final(?:-[0-9a-f-]{36})?\.mp4$/,"subtitles.srt");const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,{download:"subtitles.srt"});if(error)setError(error.message);else location.assign(data.signedUrl);}}>Download SRT</Button>} <Button variant="outline" aria-expanded={editorId===job.id} onClick={()=>setEditorId(editorId===job.id?null:job.id)}>{editorId===job.id?"Close editor":"Edit scenes & music"}</Button></>}<Button variant="outline" disabled={managing} onClick={()=>setDeleteCandidate(job)}>Delete</Button></div>{editorId===job.id&&job.output_path&&<ExplainerEditPanel job={job} onChanged={()=>setRefreshKey(v=>v+1)}/>}</article>)}</div>
    <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground"><span>{total} videos · Page {page+1} of {Math.max(1,Math.ceil(total/pageSize))}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</Button><Button variant="outline" size="sm" disabled={(page+1)*pageSize>=total} onClick={()=>setPage(page+1)}>Next</Button></div></div>
      </section>
      <aside className="stage-column">
        <section className="workspace-card space-y-4" hidden={stage!=="export"}><div className="ws-panel-head"><h3>Delivery settings</h3><span className="ws-mono text-xs text-muted-foreground">NEXT VIDEO</span></div>
          <div><WatermarkSettings config={watermark} onChange={setWatermark} resolution={resolution} onResolution={setResolution} disabled={sending}/><p className="mt-3 text-xs text-muted-foreground">These settings apply to the next generation. Download completed videos from the delivery history.</p></div></section>
        <section className="workspace-card space-y-3"><div className="ws-panel-head"><h3>Video details</h3></div>
          <div><Kv label="Type">{formats[format][1]}</Kv><Kv label="Title">{topic||"Untitled video"}</Kv><Kv label="Completed">{jobs.filter(job=>job.output_path).length} on this page</Kv></div></section>
      </aside>
    </div>
    {error&&<p role="alert" className="ws-note text-destructive">{error}</p>}
    <footer className="explainer-stage-footer"><span className="text-xs text-muted-foreground">Your settings stay in place when you switch steps.</span>{next&&<Button asChild variant="outline"><Link to={goTo(next.id)}>Continue to {next.label}<ArrowRight size={14}/></Link></Button>}</footer>
    <AlertDialog open={!!deleteCandidate} onOpenChange={open=>!open&&setDeleteCandidate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this video?</AlertDialogTitle><AlertDialogDescription>This removes the video, its saved scenes and previous takes. A running export will stop. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep video</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={managing} onClick={e=>{e.preventDefault();if(deleteCandidate)void manage("delete",deleteCandidate);}}>Delete video</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!retryCandidate} onOpenChange={open=>!open&&setRetryCandidate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Retry this video?</AlertDialogTitle><AlertDialogDescription>The previous provider call may already have been charged, but its result was not saved. Retrying can incur another charge. Saved scenes and clips will be reused.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={managing} onClick={e=>{e.preventDefault();if(retryCandidate)void manage("retry",retryCandidate,true);}}>Retry anyway</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
