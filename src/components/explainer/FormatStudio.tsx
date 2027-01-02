import { Textarea } from "@/components/ui/textarea";
import NarrationLengthMode, { type NarrationMode } from "./NarrationLengthMode";
import { BriefResearch, BriefResearchNotes } from "./BriefResearch";
import { researchNotes as parseResearchNotes, type ResearchNote } from "../../../supabase/functions/_shared/briefResearch";
import { MonetizationReminder } from "@/components/social/MonetizationCheck";
import { preferredPlatform } from "@/components/social/monetizationPreference";
import { platformId } from "../../../supabase/functions/_shared/monetizationPlatforms";
import { toast } from "sonner";
import HookQualityReport from "./HookQualityReport";
import HookCheck from "./HookCheck";
import { candidateFromSpec, chooseHookStyle, reviewAuthoredHook } from "../../../supabase/functions/_shared/hookPlanning";
import { checkWrittenPayoff, openingDirection, type HookSpec, type HookStrategy } from "../../../supabase/functions/_shared/hookIntelligence";
import VideoDurationPicker, { durationLabel, useVideoDuration } from "./VideoDurationPicker";
import { draftExplainer, type ExplainerDraft } from "../../../supabase/functions/_shared/explainerDraft";
import { narrationFromScenes, narrationMaxCharacters, savedNarrationSceneCount, sentences, type StoryDraft } from "../../../supabase/functions/_shared/explainerPlan";
import { StoryOutlineEditor } from "./StoryOutlineEditor";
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
import { WhiteboardStylePicker } from "./WhiteboardStylePicker";
import { defaultWhiteboardStyle, getWhiteboardStyle, whiteboardFonts } from "./whiteboardStyles.mjs";
import { whiteboardTransitionIds, whiteboardTransitionMode, whiteboardTransitions } from "./whiteboardTransitions.mjs";
import { maxWhiteboardHeadingLength, whiteboardHeadingText } from "./whiteboardLettering.mjs";
import { whiteboardCameraOptions, whiteboardLetteringOptions, whiteboardOptions } from "./whiteboardMotion";
import { handTones, type HandTone } from "./drawingHand";
import { VoiceSettings, defaultVoice } from "./VoiceSettings";
import { CaptionSettings } from "./CaptionSettings";
import { defaultCaptions } from "./captions";
import { DataLookPicker } from "./DataLookPicker";
import { dataLookId, type DataLook } from "../../../supabase/functions/_shared/dataLooks";
import { useCallback, useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { createVersion, fetchProject, updateProject, type ProjectSlot, type StoryProject } from "@/components/projects/storyProjects";
import { saveStatusLabel, useProjectAutosave, type SaveCheckpoint, type SaveStatus } from "@/components/projects/useProjectAutosave";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Film, ArrowRight, BookOpen, Images, Clapperboard, LoaderCircle, PencilLine } from "lucide-react";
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
import { ProjectThumbnail } from "@/components/projects/ProjectThumbnail";
import { projectArtwork } from "@/components/projects/projectArt";
import { exportPreview, useProjectThumbnails } from "@/components/projects/projectThumbnail";
import ProjectVideoDetails from "./ProjectVideoDetails";
import { VIDEO_COLUMNS, draftFingerprint, formFromVideo, planSignature as signPlan, retrySummary, savedWhiteboardDraftOptions, sameDraft, samePlanSignature, videoStateLabel, type VideoRecord } from "./projectVideo";


type Format = keyof typeof formats;
type Job = EditableExport & VideoRecord;
type CleanDraft = { form: Record<string, any>; captions: typeof defaultCaptions };
type VideoLink = { ids:string[]; signature:string; baseline?: CleanDraft };
const draftValues = ({form,captions}:CleanDraft) => ({
  ...form, alternates:undefined, monetizationPlatform:undefined, researchNotes:undefined,
  whiteboardStyle: getWhiteboardStyle(form.whiteboardStyle).id === defaultWhiteboardStyle ? undefined : form.whiteboardStyle,
  whiteboardOptions: savedWhiteboardDraftOptions(form.whiteboardOptions),
  whiteboardTransition: whiteboardTransitionMode(form.whiteboardTransition) === "auto" ? undefined : form.whiteboardTransition,
  manuscript:form.manuscript?{scenes:form.manuscript.scenes,musicBrief:form.manuscript.musicBrief,story:form.manuscript.story ? {...form.manuscript.story,fullScopeNarration:undefined,fullScopeRemainder:undefined} : undefined}:null,captions,
});
type Decision = { go?:string; generate?:boolean };
type ManuscriptScene = {
  line: string;
  label: string;
  prompt: string;
  endPrompt?: string;
  transitionText?: string;
  direction?: { sound?: string };
  typography?: { text: string };
  boardLetteringLayer?: "front" | "behind";
  boardContinue?: boolean;
  chapterIndex?: number;
  passageIndex?: number;
  narrationLead?: string;
  production?: TablesInsert<"explainer_exports">["scenes"];
};
type Manuscript = ExplainerDraft<ManuscriptScene> & { signature: string };
const field = "w-full rounded-md border bg-background px-3 py-2";
const pacingOptions = {adaptive:"Automatic",very_fast:"Very fast",fast:"Fast",balanced:"Balanced",relaxed:"Relaxed",cinematic:"Cinematic"};
const finishedVideoHint = "Finish generating a video to unlock this step.";

function studioReadiness(input: {
  hasBrief: boolean; durationError?: string; hasManuscript: boolean; hasNarration: boolean; current: boolean; valid: boolean;
  visualsReady: boolean; sending: boolean; drafting: boolean; loadingProjectVideo: boolean;
  hasLinkedVideo: boolean; hasVideo: boolean; changed: boolean; hasOutput: boolean;
}) {
  const busy = input.drafting ? "Wait for drafting to finish or stop it." : input.sending ? "Wait for the current request to finish." : undefined;
  const brief = input.durationError ?? (input.hasBrief ? undefined : "Enter a title or prompt first.");
  const stale = input.hasManuscript && !input.current ? "Review or redraft your manuscript after changing the brief or settings." : undefined;
  const script = brief ?? stale ?? (input.hasManuscript && !input.valid
    ? input.hasNarration ? "Approve the narration and finish scene planning in Script." : "Finish drafting your manuscript in Script."
    : undefined);
  const visuals = input.visualsReady ? undefined : "Choose your visual settings in Visuals.";
  const loading = input.loadingProjectVideo ? "Wait for the project’s video to load." : undefined;
  const delivery = busy ?? loading ?? (input.hasOutput ? undefined : finishedVideoHint);
  return {
    busy,
    draft: busy ?? brief,
    alternative: busy ?? brief ?? stale ?? (input.valid || input.hasNarration ? undefined : "Draft a manuscript or enter narration first."),
    regenerate: busy ?? loading ?? script,
    plan: busy ?? brief ?? stale ?? (!input.hasNarration ? "Enter narration before planning its scenes." : input.valid ? "Scene planning is complete." : undefined),
    generate: busy ?? loading ?? script ?? visuals ?? (input.hasVideo && !input.changed
      ? "Change the draft to generate a new version, or use the saved video below."
      : input.hasLinkedVideo && !input.hasVideo ? "The project’s saved video could not be loaded." : undefined),
    next: { visuals: busy ?? script, generate: busy ?? script ?? visuals, edit: delivery, export: delivery } as Record<string, string | undefined>,
  };
}

function GuidedButton({ reason, children, ...props }: ComponentProps<typeof Button> & { reason?: string }) {
  const hint = useId();
  return <span className="inline-flex flex-col items-start gap-1">
    <Button {...props} disabled={!!reason} aria-describedby={reason ? hint : undefined}>{children}</Button>
    {reason && <span id={hint} className="text-xs text-muted-foreground">{reason}</span>}
  </span>;
}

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
  const latest=useRef<Draft|null>(null);
  const persist=useRef<SaveCheckpoint>();
  const status=useProjectAutosave(id,draft,900,persist);
  const loaded=query.data;
  const update=useCallback((slice: string,value: unknown,extra?: Parameters<ProjectSlot["save"]>[2])=>{
    const base=latest.current ?? (loaded ? {state:loaded.state,caption_config:loaded.caption_config,progress:loaded.progress} : null);
    if (!base) return;
    latest.current={...base,...extra as Partial<Draft>,state:{...base.state,[slice]:value}};
    setDraft(latest.current);
    return latest.current;
  },[loaded]);
  const save: ProjectSlot["save"] = (slice,value,extra) => { update(slice,value,extra); };
  const checkpoint: NonNullable<ProjectSlot["checkpoint"]> = async (slice,value,extra) => {
    const next=update(slice,value,extra);
    if (next) await persist.current?.(next);
  };
  if(query.isPending)return <p role="status" className="p-6 text-sm text-muted-foreground">Opening your project…</p>;
  if(!loaded || loaded.category!=="explainer")return <section className="space-y-3 p-6"><p role="alert">{query.isError?"This project could not be opened. Check your connection and try again.":"This explainer project could not be found."}</p><Button asChild variant="outline"><Link to="/dashboard/projects">Back to Projects</Link></Button></section>;
  async function choose(next:string){
    const previous=type;setTypeError("");setType(next);
    try{await updateProject(id,{project_type:next});}catch{setType(previous);setTypeError("The type could not be saved. Check your connection and try again.");}
  }
  const current=draft ?? loaded;
  return <Studio project={{id,title:loaded.title,type:type ?? loaded.project_type,slot:{id,state:current.state,caption_config:current.caption_config,save,checkpoint}}} onType={choose} typeError={typeError} status={status}/>;
}
function Studio({project,onType,typeError,status}:{project?:{id:string;title:string;type:string|null;slot:ProjectSlot};onType?:(id:string)=>void;typeError?:string;status?:SaveStatus}) {
  const [params,setParams] = useSearchParams();
  const [sending,setSending] = useState(false);
  const selected = project ? project.type : params.get("format");
  const known = !!selected && Object.prototype.hasOwnProperty.call(formats,selected);
  const format:Format = known ? selected as Format : "character";
  const pick = (id:string) => project ? onType?.(id) : setParams(previous => { const next = new URLSearchParams(previous); next.set("format", id); return next; });
  const [SelectedIcon, selectedName] = formats[format];
  const {user} = useAuth();
  const stage = stages.find(item => item.id === params.get("stage")) || stages[0];
  const canvas = useRef<HTMLElement>(null);
  const animated = format === "character" || format === "stick-figure";
  const stageGuidance = animated ? {
    script: "Write or expand your narration, then choose the audio and visual style.",
    visuals: "Review the picture plan and draw or revise the frames. Start with Plan the pictures if you have no plan yet.",
    generate: "Animate between the prepared opening and ending pictures for each clip.",
    edit: "Review the clips and join them into a film. Change individual pictures without restarting unrelated clips.",
    export: "Play the finished film and use its download control. Captions are available when narration is present.",
  } : {
    script: "Enter your brief, choose a voice and draft an editable manuscript.",
    visuals: "Choose the visual look, presenter and pacing before generation.",
    generate: "Check what will be made, generate it, and follow or resume this project’s video.",
    edit: "Replace scenes, retake narration and add music to this project’s finished video.",
    export: "Play and download this project’s finished video, and set branding and resolution for its next version.",
  };
  const upcoming = stages[stages.indexOf(stage)+1];
  const stageLink = (id:string) => {const next=new URLSearchParams(params);next.set("stage",id);return `?${next}`;};
  const heading = project ? <div className="space-y-1"><Link to="/dashboard/projects" className="text-sm text-muted-foreground hover:text-foreground">‹ Projects</Link><h2 className="text-3xl font-semibold tracking-tight">{project.title}</h2><p className="text-xs text-muted-foreground" role="status">Explainer project · {saveStatusLabel[status ?? "idle"]}</p>{typeError && <p role="alert" className="text-sm text-destructive">{typeError}</p>}</div>
    : <><h2 className="text-3xl font-semibold tracking-tight">Explainer Studio</h2><p className="rounded-xl border border-border bg-muted/30 p-3 text-sm text-muted-foreground">Work here is not kept after you leave. <Link to="/dashboard/projects" className="font-medium text-primary underline">Start a project</Link> to save it and continue later.</p></>;
  if(project && !known)return <section ref={canvas} className="mx-auto w-full max-w-7xl space-y-6 p-3 sm:p-6">{heading}
    <div className="space-y-3"><h3 className="text-xl font-semibold">Choose the explainer type</h3><p className="text-sm text-muted-foreground">Each project makes one type of video, so pick the one this video should be.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(formats).map(([id,[Icon,name,description]])=><button key={id} type="button" onClick={()=>pick(id)} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-primary"/><span><strong className="block">{name}</strong><span className="block text-xs text-muted-foreground">{description}</span></span></button>)}</div></div>
  </section>;
  return <section className="explainer-workspace">
    <div className="explainer-project-head">{heading}<Pill tone="iris">{selectedName}</Pill></div>
    <div className="explainer-stage-head"><div><span className="ws-mono text-xs text-primary">{pad2(stages.indexOf(stage)+1)} / 05 · EXPLAINER</span><h2>{stage.label}</h2><p>{stageGuidance[stage.id]}</p></div>
    {!project && <div className="explainer-type-control">
      <label htmlFor="explainer-video-type" className="block font-medium">Video type</label>
      <Select value={format} onValueChange={pick} disabled={sending}>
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
    </div>}</div>
    {format === "character" || format === "stick-figure" ?
      <div className="space-y-8">
        <section>
          <StoryFramesPage key={format + (project?.id ?? "")} project={project?.slot} videoTitle={project?.title}
            stickMode={format === "stick-figure"} workspaceStage={stage.id} renderStageFooter={progress => {
              if (!upcoming) return null;
              const reason = progress.busy ? "Wait for the current action to finish." : {
                script: progress.narration ? undefined : "Write or paste narration first.",
                visuals: progress.pictures ? undefined : "Plan and draw the pictures first.",
                generate: progress.clips ? undefined : "Animate your clips to start editing.",
                edit: progress.film ? undefined : "Join your clips into a film first.",
              }[stage.id];
              return <footer className="explainer-stage-footer">
                <Link to={stageLink("script")} className="text-xs text-muted-foreground">Script and audio</Link>
                {reason
                  ? <GuidedButton variant="outline" reason={reason}>Continue to {upcoming.label}<ArrowRight size={14}/></GuidedButton>
                  : <Button asChild variant="outline"><Link to={stageLink(upcoming.id)}>Continue to {upcoming.label}<ArrowRight size={14}/></Link></Button>}
              </footer>;
            }} />
        </section>
        {format === "character" && <details hidden={stage.id !== "generate"} className="ws-panel p-4"><summary className="cursor-pointer font-medium">Classic Character Animation</summary><CharacterFilm simple initialPlatform={platformId(project?.slot.state?.story?.monetizationPlatform ?? project?.slot.state?.form?.monetizationPlatform)} /></details>}
      </div> : user && <ExportForm key={user.id+format} owner={user.id} format={format} project={project?.slot} projectTitle={project?.title} stage={stage.id} sending={sending} setSending={setSending}/>}
  </section>;
}
function ExportForm({owner,format,project,projectTitle,stage,sending,setSending}:{
  owner:string; format:Exclude<Format,"character" | "stick-figure">; project?:ProjectSlot; projectTitle?:string;
  stage:string; sending:boolean; setSending:(busy:boolean)=>void;
}) {
  const [params,setParams] = useSearchParams();
  const tier = usePlanTier();
  const savedSettings=project?.state?.form ?? {};
  const [mode,setMode]=useState<string>(format==="whiteboard"?"voice_only":savedSettings.mode==="voice_only"?"voice_only":"illustrated_host");
  const [hand,setHand]=useState<HandTone>(handTones.some(tone=>tone.id===savedSettings.hand)?savedSettings.hand:"white");
  const [whiteboardStyle,setWhiteboardStyle]=useState(getWhiteboardStyle(savedSettings.whiteboardStyle).id);
  const [whiteboardTransition,setWhiteboardTransition]=useState(whiteboardTransitionMode(savedSettings.whiteboardTransition));
  const [board,setBoard]=useState(whiteboardOptions(savedSettings.whiteboardOptions));
  const [uploadingBoardClip,setUploadingBoardClip]=useState(false);
  const [voice,setVoice]=useState<string>(typeof savedSettings.voice==="string"&&savedSettings.voice?savedSettings.voice:defaultVoice);
  const [platform,setPlatform]=useState(() => platformId(project?.state?.form?.monetizationPlatform) ?? (!project ? preferredPlatform(owner) : undefined));
  const [narrationMode,setNarrationMode]=useState<NarrationMode>(savedSettings.narrationMode==="full_scope" ? "full_scope" : "time_bound");
  const [topic,setTopic]=useState<string>(project?.state?.form?.topic ?? (projectTitle && projectTitle !== "Untitled project" ? projectTitle : ""));
  const [researchNotes,setResearchNotes]=useState<ResearchNote[]>(()=>parseResearchNotes(project?.state?.form?.researchNotes));
  const [prompt,setPrompt]=useState<string>(project?.state?.form?.prompt ?? "");
  const [ideas,setIdeas]=useState<string[]>([]);
  const [music,setMusic]=useState<boolean>(savedSettings.music!==false);
  const [pacing,setPacing]=useState<string>(project?.state?.form?.pacing ?? "adaptive");
  const duration = useVideoDuration(project?.state?.form?.seconds ?? 60, 30);
  const { seconds, setSeconds } = duration;
  const [host,setHost]=useState<string>(["auto","studio","finance","none"].includes(savedSettings.host)?savedSettings.host:"auto");
  const [jobs,setJobs]=useState<Job[]>([]);
  const [page,setPage]=useState(0);
  const [pageSize,setPageSize]=useState(10);
  const [total,setTotal]=useState(0);
  const [deleteCandidate,setDeleteCandidate]=useState<Job|null>(null);
  const [retryCandidate,setRetryCandidate]=useState<Job|null>(null);
  const [managing,setManaging]=useState(false);
  const [voiceCatalog,setVoiceCatalog]=useState<{id:string;name?:string;gender?:"male"|"female"}[]>([]);
  const [editorId,setEditorId]=useState<string|null>(null);
  const [hookScene,setHookScene]=useState<number>();
  const [refreshKey,setRefreshKey]=useState(0);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [captions,setCaptions]=useState({...defaultCaptions,...project?.caption_config});
  const [look,setLook]=useState<DataLook>(dataLookId(project?.state?.form?.look) ?? "mixed");
  const [manuscript,setManuscript]=useState<Manuscript | null>(project?.state?.form?.manuscript ?? null);
  const [alternates,setAlternates]=useState<Manuscript[]>(Array.isArray(savedSettings.alternates)?savedSettings.alternates:[]);
  const savedLink=project?.state?.video;
  const [link,setLink]=useState<VideoLink>({ids:Array.isArray(savedLink?.ids)?savedLink.ids.filter((id:unknown)=>typeof id==="string"):[],signature:typeof savedLink?.signature==="string"?savedLink.signature:"",...(savedLink?.baseline?.form?{baseline:savedLink.baseline}:{})});
  const [decision,setDecision]=useState<Decision|null>(null);
  const [deciding,setDeciding]=useState(false);
  const [detailsId,setDetailsId]=useState<string|null>(null);
  const [loadCandidate,setLoadCandidate]=useState<Job|null>(null);
  const [notice,setNotice]=useState("");
  const [film,setFilm]=useState("");
  const [emotion,setEmotion]=useState<NarrationEmotion>(project?.state?.form?.emotion ?? "neutral");
  const [watermark,setWatermark]=useState<WatermarkConfig>(project?.state?.form?.watermark ?? defaultWatermark);
  const [resolution,setResolution]=useState<"720p" | "4k">(project?.state?.form?.resolution === "4k" ? "4k" : "720p");
  // A project holds one video: the newest it made. Its state names what the library shows for the project.
  const video=project?jobs[0]:undefined;
  const hookCheckFor = (item:Job) => !item.hook_report?.outputPath || item.hook_report.outputPath === item.output_path ? item.hook_report : null;
  const progressLabel=video?(video.state==="done"&&video.output_path?"Video finished":video.state==="attention"?"Video paused":"Video in production"):topic.trim()||prompt.trim()?"Draft in progress":"Not started";
  const formValue={topic,prompt,...(narrationMode==="full_scope" ? {narrationMode} : {}),...(researchNotes.length ? { researchNotes } : {}),monetizationPlatform:platform ?? null,manuscript,alternates,pacing,seconds,emotion,watermark,resolution,voice,mode,host,music,...(format==="whiteboard"?{hand,whiteboardStyle,whiteboardTransition,whiteboardOptions:board}:{}),...(format==="data"?{look}:{})};
  const formSnapshot=JSON.stringify([topic,prompt,narrationMode,researchNotes,platform,captions,look,manuscript,pacing,seconds,emotion,watermark,resolution,voice,mode,host,hand,music,alternates,whiteboardStyle,whiteboardTransition,board]);
  // What the video is made from. A project asks before a changed draft replaces the video it already has.
  const draftBoardOptions = format==="whiteboard" ? savedWhiteboardDraftOptions(board) : undefined;
  const fingerprint=draftFingerprint([...(manuscript?.story?.hookPlan ? [manuscript.story.hookPlan.selected] : []),topic.trim(),prompt.trim(),seconds,...(narrationMode==="full_scope" ? [narrationMode] : []),pacing,emotion,format==="data"?look:null,voice,mode,host,format==="whiteboard"?hand:null,music,captions,watermark,resolution,manuscript?.scenes.map(scene=>[scene.line,scene.prompt,scene.label,...(format==="whiteboard" && (scene.typography || scene.boardContinue !== undefined) ? [scene.typography,scene.boardContinue] : []),...(format==="whiteboard" && scene.boardLetteringLayer ? [scene.boardLetteringLayer] : [])])??null,
    ...(format==="whiteboard" && (whiteboardStyle!==defaultWhiteboardStyle || whiteboardTransition!=="auto")
      ? [whiteboardStyle,whiteboardTransition] : []),
    ...(draftBoardOptions ? [draftBoardOptions] : [])]);
  // Judged from the saved link, not the loaded row, so a change made in the first moments still asks.
  const cleanDraft:CleanDraft={form:formValue,captions};
  const changed=!!project&&link.ids.length>0&&!!link.signature&&(link.baseline?!sameDraft(draftValues(cleanDraft),draftValues(link.baseline)):fingerprint!==link.signature);
  useEffect(()=>{
    // A video opened in the editor, just submitted or adopted from before projects becomes the baseline for later changes.
    if(link.ids.length&&(!link.signature||!link.baseline&&link.signature===fingerprint))setLink(current=>({...current,signature:current.signature||fingerprint,baseline:current.baseline??structuredClone(cleanDraft)}));
  },[link,fingerprint]);
  const linkSnapshot=JSON.stringify(link);
  const savedLinkSnapshot=useRef(linkSnapshot+progressLabel);
  useEffect(()=>{
    if(!project||loading||linkSnapshot+progressLabel===savedLinkSnapshot.current)return;
    const linkChanged=!savedLinkSnapshot.current.startsWith(linkSnapshot);
    const first=savedLinkSnapshot.current===linkSnapshot+(topic.trim()||prompt.trim()?"Draft in progress":"Not started");
    savedLinkSnapshot.current=linkSnapshot+progressLabel;
    // Opening a project only reads its video; the state is written when something really changed.
    if(linkChanged||!first)project.save("video",link,{progress:progressLabel});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshots cover every saved value
  },[linkSnapshot,progressLabel,loading]);
  const savedForm=useRef(formSnapshot);
  useEffect(()=>{
    if(!project || formSnapshot===savedForm.current)return;
    savedForm.current=formSnapshot;
    project.save("form",formValue,{caption_config:captions,progress:progressLabel});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshot covers every saved value
  },[formSnapshot]);
  const [drafting,setDrafting]=useState(false);
  const [planningScenes,setPlanningScenes]=useState(false);
  const [draftProgress,setDraftProgress]=useState("");
  const [draftedScenes,setDraftedScenes]=useState<ManuscriptScene[]>([]);
  const [draftElapsed,setDraftElapsed]=useState(0);
  const draftController=useRef<AbortController|null>(null);
  useEffect(() => () => draftController.current?.abort(), []);
  useEffect(()=>{
    if(!drafting)return;
    const started=Date.now();
    setDraftElapsed(0);
    const timer=window.setInterval(()=>setDraftElapsed(Math.floor((Date.now()-started)/1000)),1000);
    return ()=>window.clearInterval(timer);
  },[drafting]);
  const [file,setFile]=useState<{ url: string; job: Job }>();
  const pending=useRef({signature:"",id:""});
  const table=supabase.from("explainer_exports");
  useEffect(()=>{
    let active=true;
    async function refresh(){
      // Inside a project only its own video is read; other videos of the same type belong to other projects.
      if(project&&!link.ids.length){if(active){setJobs([]);setLoading(false);}return;}
      const rows=supabase.from("explainer_exports").select(VIDEO_COLUMNS,{count:"exact"}).eq("owner_id",owner);
      const response=await (project?rows.in("id",link.ids).order("created_at",{ascending:false}).range(0,link.ids.length-1):rows.eq("format",format).order("created_at",{ascending:false}).range(page*pageSize,(page+1)*pageSize-1));
      if(active)setLoading(false);
      if(active && response.data)setJobs(response.data as unknown as Job[]);
      if(active && !project && response.count!==null && response.count!==undefined){
        setTotal(response.count);
        if(page>0 && page*pageSize>=response.count)setPage(Math.max(0,Math.ceil(response.count/pageSize)-1));
      }
      if(active && response.error)setError(response.error.message);
    }
    void refresh(); const timer=setInterval(refresh,5000);
    return ()=>{active=false;clearInterval(timer);};
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the project's video list is identified by its ids
  },[owner,format,refreshKey,page,pageSize,link.ids.join()]);
  const filmPath = video?.output_path;
  useEffect(()=>{
    let live=true;
    setFilm("");
    if(!filmPath)return;
    void supabase.storage.from("film-media").createSignedUrl(filmPath,3600).then(({data})=>{if(live&&data?.signedUrl)setFilm(data.signedUrl);});
    return()=>{live=false;};
  },[filmPath]);
  async function suggest(){
    if (readiness.draft) return;
    setSending(true);setError("");
    try{
      const {data,error}=await supabase.functions.invoke("explainer-ideas",{body:{title:topic,prompt,format}});
      if(error||data?.error)throw new Error(data?.error||error?.message);
      if(!topic.trim())setTopic(data.title);
      setIdeas(data.ideas);
    }catch(e){setError((e as Error).message);}finally{setSending(false);}
  }
  const plannedCount = plannedSceneCount(format, seconds);
  const story = manuscript?.story;
  const fullNarration = story?.narration;
  const hookPlan = story?.hookPlan;
  const hook = hookPlan?.selected;
  const warningShown = useRef(new Set<string>());
  const openingText = manuscript?.scenes[0]?.line ?? fullNarration ?? story?.chapters?.[0]?.text ?? "";
  const openingLine = sentences(openingText)[0]?.trim() ?? "";
  const firstGuide = manuscript?.scenes[0]?.prompt;
  const hookNeedsReview = !!hook && (hookPlan.needsAuthoredReview || (hook.openingNarration && !!openingText && !openingText.trimStart().startsWith(hook.openingNarration))
    || (!!firstGuide && !!hookPlan.reviewedGuide && firstGuide !== hookPlan.reviewedGuide));
  useEffect(()=>{
    if (hook?.status !== "weak" || hook.strategySource !== "auto" || hook.attempts < 6) return;
    const key = JSON.stringify([hook.openingNarration,hook.firstFrame]);
    if (warningShown.current.has(key)) return;
    warningShown.current.add(key);
    toast.warning("This opening failed the hook check after 5 tries and is likely weak.");
  },[hook]);
  const planSignature = (title: string) => signPlan({ title, prompt, format, seconds, pacing, emotion, look, narrationMode });
  const draftIsCurrent = samePlanSignature(manuscript?.signature,planSignature(topic.trim()));
  const count = savedNarrationSceneCount(draftIsCurrent ? story?.sceneCount : undefined, plannedCount) ?? plannedCount;
  const chaptersReady = !!story?.outline && story.chapters.length === story.outline.chapters.length;
  const narrationReady = fullNarration !== undefined ? countSpokenWords(fullNarration) > 0 : chaptersReady;
  const canResumeDraft = draftIsCurrent && !!manuscript && manuscript.scenes.length < count &&
    (fullNarration === undefined ? !!(story || manuscript.scenes.length) : narrationReady);
  const resumeProse = canResumeDraft && fullNarration === undefined && !chaptersReady;
  const manuscriptValid = manuscript?.scenes.length === count && manuscript.scenes.every(scene =>
    isPlannedScene(scene) && scene.line.length <= 1000 && (scene.direction?.sound === "silence" || countSpokenWords(scene.line) > 0));
  const readiness = studioReadiness({
    hasBrief: !!(topic.trim() || prompt.trim()), durationError: duration.error, hasManuscript: !!manuscript,
    hasNarration: narrationReady, current: draftIsCurrent, valid: manuscriptValid,
    visualsReady: !uploadingBoardClip && (format!=="whiteboard" || !board.motionClip || board.motionClip.beat <= count) && Object.prototype.hasOwnProperty.call(pacingOptions, pacing) && (mode === "voice_only" || (format !== "whiteboard" && mode === "illustrated_host")),
    sending, drafting, loadingProjectVideo: !!project && loading, hasLinkedVideo: !!project && !!link.ids.length,
    hasVideo: !!video, changed, hasOutput: project ? !!video?.output_path : jobs.some(job => !!job.output_path),
  });
  const managingReason = readiness.busy ?? (managing ? "Wait for the current video action to finish." : undefined);
  const chapterReads = story?.chapters?.map((chapter, i) => {
    const cuts = manuscriptValid ? manuscript.scenes.filter(scene=>scene.chapterIndex === i) : [];
    return cuts.length ? narrationFromScenes(cuts) : chapter.text;
  });
  const words = fullNarration !== undefined ? countSpokenWords(fullNarration)
    : chapterReads?.length ? countSpokenWords(chapterReads.join("\n\n"))
    : manuscript?.scenes.reduce((total, scene) => total + (scene.direction?.sound === "silence" ? 0 : countSpokenWords(scene.line)), 0) ?? 0;
  const draftedWords = story ? words
    : draftedScenes.reduce((total, scene) => total + (scene.direction?.sound === "silence" ? 0 : countSpokenWords(scene.line)), 0);
  const draftPercent = story?.outline
    ? Math.round(50 * story.chapters.length / story.outline.chapters.length + 50 * draftedScenes.length / count)
    : Math.min(100, Math.round((draftedScenes.length / count) * 100));

  function editSceneLine(index: number, line: string) {
    setManuscript(current => {
      if (!current) return current;
      const scenes = current.scenes.map((item, i) => i === index ? { ...item, line } : item);
      const existingHook = current.story?.hookPlan;
      const editOpening = index === 0 && sentences(line)[0]?.trim() !== sentences(current.scenes[0].line)[0]?.trim();
      const hookPlan = existingHook && editOpening ? {...existingHook,needsAuthoredReview:true} : existingHook;
      const {outline:_outline,chapters:_chapters,...narrationMetadata} = current.story ?? {};
      const editedStory: StoryDraft | undefined = current.story?.narration !== undefined
        ? { ...narrationMetadata, narration:narrationFromScenes(scenes), hookPlan }
        : current.story && { ...current.story, hookPlan };
      return { ...current, scenes, story: editedStory };
    });
  }

  function titleFromPrompt() {
    const firstLine = prompt.trim().split(/\r?\n/, 1)[0];
    return firstLine.split(/\s+/).slice(0, 12).join(" ").slice(0, 100).trim();
  }

  async function suggestTitle() {
    const { data, error } = await supabase.functions.invoke("explainer-ideas", { body: { prompt, format } });
    if (error || data?.error) throw new Error(data?.error || error?.message);
    setTopic(data.title);
    return data.title as string;
  }

  async function draftManuscript(options: { fresh?: boolean; keep?: Manuscript; map?: boolean; recut?: boolean; regenerate?: boolean } = {}) {
    if (options.regenerate ? readiness.regenerate : options.map ? readiness.plan : options.keep ? readiness.alternative : readiness.draft) return false;
    const recutSource = options.recut ? story?.fullScopeNarration : undefined;
    const resume = !recutSource && (!!options.map || (resumeProse && !options.fresh));
    let kept = false;
    const controller = new AbortController();
    draftController.current = controller;
    setDrafting(true);
    setPlanningScenes(!!options.map);
    setSending(true);
    setDraftProgress("Preparing manuscript…");
    const scenes: ManuscriptScene[] = resume && (!options.map || canResumeDraft) ? [...manuscript!.scenes] : [];
    let musicBrief = resume ? manuscript?.musicBrief : undefined;
    const legacyWarnings = new Set(resume ? manuscript?.warnings : undefined);
    let checkpointed = false;
    setDraftedScenes([...scenes]);
    setDraftElapsed(0);
    setError("");
    try {
      const title = topic.trim() || titleFromPrompt();
      const signature = planSignature(title);
      const brief = {
        explainerBrief: [topic.trim(), prompt.trim()].filter(Boolean).join("\n"), format, pacing, ...(researchNotes.length ? {researchNotes} : {}), ...(platform ? {monetizationPlatform: platform} : {}),
        defaultEmotion: emotion, ...(format === "data" ? { dataLook: look } : {}),
      };
      const invokePlanner = async (body: Record<string, unknown>) => {
        const { data, error } = await supabase.functions.invoke("generate-script", { body, signal: controller.signal });
        if (error || data?.error) {
          const details = await error?.context?.json?.().catch(() => null);
          throw new Error(data?.error || details?.error || error?.message || "The manuscript could not be drafted.");
        }
        return data;
      };
      let retained = alternates;
      const keepAndSave = async (value: ExplainerDraft<ManuscriptScene>) => {
        if (options.keep && !kept) {
          kept = true;
          const earlier = options.keep;
          retained = [...alternates, earlier].slice(-3);
          setAlternates(retained);
        }
        checkpointed = true;
        setDraftedScenes(value.scenes);
        const checkpoint = { ...value, signature };
        if (!topic.trim()) setTopic(title);
        setManuscript(checkpoint);
        if (value.story) await project?.checkpoint?.("form", {...formValue,topic:title,manuscript:checkpoint,alternates:retained},
          {caption_config:captions,progress:progressLabel});
      };
      if (options.regenerate && manuscript) {
        // Work on a separate plan until every batch succeeds. Use the exact edited
        // scene lines, which can differ from the original chapter text.
        const original = manuscript.scenes;
        const replacement: ManuscriptScene[] = [];
        while (replacement.length < original.length) {
          const start = replacement.length;
          const batch = original.slice(start, start + 6);
          setDraftProgress(`Regenerating visuals ${start + 1}–${start + batch.length} of ${original.length}…`);
          const result = await invokePlanner({
            ...brief, sceneCount: batch.length, visualLines: batch.map(scene => scene.line),
            productionContext: planContext(replacement, original.length, seconds),
            previousVisuals: batch.map(scene => scene.prompt.slice(0, 300)),
            ...(format === "whiteboard" ? { whiteboardConcepts: true } : {}),
            ...(!start && hook ? { openingHook: candidateFromSpec(hook) } : {}),
          });
          if (controller.signal.aborted) return false;
          if (!Array.isArray(result.scenes) || result.scenes.length !== batch.length || !result.scenes.every(isPlannedScene)) {
            throw new Error("The new visual plan was incomplete. Your previous guides are unchanged.");
          }
          batch.forEach(({line, chapterIndex, passageIndex, narrationLead, boardContinue, boardLetteringLayer, direction}, i) => {
            const next = result.scenes[i];
            replacement.push({...next, line, chapterIndex, passageIndex, narrationLead, boardContinue, boardLetteringLayer,
              direction: {...next.direction, sound:direction?.sound ?? next.direction?.sound,
                ...Object.fromEntries(Object.entries(direction ?? {}).filter(([key])=>["voice","speaker","emotion"].includes(key)))},
              ...(!start && !i && result.production ? {production:result.production} : {})});
          });
          setDraftedScenes([...replacement]);
        }
        await keepAndSave({...manuscript, scenes:replacement});
        toast.success("Visual guides regenerated. Your narration is unchanged.");
        return true;
      }
      // Previously started scene or chapter drafts can finish on their saved path.
      if (!resume || story) {
        const result = await draftExplainer({
          current: { scenes, musicBrief, story: recutSource ? { fullScopeNarration:recutSource,narrationMode:"full_scope",warnings:story?.warnings } : resume ? story : undefined }, seconds, count: plannedCount, brief,
          ...(narrationMode==="full_scope" ? {narrationMode} : {}),
          signal: controller.signal, narrationOnly: !options.map, request: invokePlanner, enableHooks:true,
          recentStrategies:[manuscript,...alternates].flatMap(item=>item?.story?.hookPlan ? [item.story.hookPlan.selected.strategy] : []).slice(-12),
          progress: setDraftProgress, checkpoint: keepAndSave, context: planContext, isScene: isPlannedScene,
        });
        return options.map ? result.scenes.length === (result.story?.sceneCount ?? count)
          : !!result.story?.narration || (!!result.story?.outline && result.story.chapters.length === result.story.outline.chapters.length);
      }
      while (!controller.signal.aborted && scenes.length < count) {
        const sceneCount = Math.min(6, count - scenes.length);
        setDraftProgress(`Writing scenes ${scenes.length + 1}–${scenes.length + sceneCount} of ${count}…`);
        const context = planContext(scenes, count, seconds);
        const { data, error } = await supabase.functions.invoke("generate-script", { body: {
          explainerBrief: [title, prompt.trim()].filter(Boolean).join("\n"), format, pacing, sceneCount, ...(researchNotes.length ? {researchNotes} : {}), ...(platform ? {monetizationPlatform: platform} : {}),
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
        if (Array.isArray(data.warnings)) {
          for (const warning of data.warnings) if (typeof warning === "string") legacyWarnings.add(warning);
        }
        scenes.push(...data.scenes);
        setDraftedScenes([...scenes]);
        await keepAndSave({ scenes: [...scenes], musicBrief, ...(legacyWarnings.size ? { warnings: [...legacyWarnings] } : {}) });
      }
      return !controller.signal.aborted && scenes.length === count;
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
      return false;
    } finally {
      setDraftProgress(controller.signal.aborted && options.regenerate ? "Regeneration stopped. Your previous guides are unchanged." : controller.signal.aborted ? (options.map
        ? "Scene planning stopped. Your narration and completed scene guides are saved."
        : (scenes.length || checkpointed) ? "Drafting stopped. Your completed work is kept. Resume drafting to finish the manuscript." : "Drafting cancelled. Your existing manuscript is unchanged.") : "");
      setDrafting(false);
      setSending(false);
      if (draftController.current === controller) draftController.current = null;
    }
  }

  const regenerateVisuals = manuscriptValid && manuscript && (
    <div className="space-y-1">
      <GuidedButton size="sm" variant="outline" reason={readiness.regenerate}
        onClick={()=>void draftManuscript({map:true,regenerate:true,keep:manuscript})}>
        Regenerate visuals
      </GuidedButton>
      <p className="ws-note">Replan the scene guides with the same narration. The previous plan stays in Alternative scripts. No video is rendered.</p>
    </div>
  );

  function applyHook(next: HookSpec, authored = false) {
    setManuscript(current=>{
      if (!current?.story?.hookPlan) return current;
      const prior = current.story.hookPlan.selected;
      const replace = (value: string) => {
        const text = value.trimStart();
        const preserved = !prior.openingNarration ? text : text.startsWith(prior.openingNarration)
          ? text.slice(prior.openingNarration.length) : text.slice((sentences(text)[0] ?? "").length);
        return [next.openingNarration,preserved.trimStart()].filter(Boolean).join(" ");
      };
      const guide = authored ? current.scenes[0]?.prompt : openingDirection(next,format).slice(0,2200);
      const scenes = authored ? current.scenes : current.scenes.map((scene,i)=>{
        if (i) return scene;
        const line = replace(scene.line);
        const sound = countSpokenWords(line) ? "speech" : "silence";
        return {...scene,line,prompt:guide ?? scene.prompt,
          direction:!line || scene.direction?.sound === "silence" ? {...scene.direction,sound} : scene.direction,
          endPrompt:next.timedVisualBeats.at(-1)?.visual || scene.endPrompt,
          transitionText:next.timedVisualBeats.map(beat=>beat.visual).join("; ").slice(0,500)};
      });
      const original = current.story;
      const changedStory: StoryDraft = authored ? original : original.outline ? {
        warnings:original.warnings, sceneCount:original.sceneCount, conceptEnds:original.conceptEnds,
        outline:{ ...original.outline, openingHook:candidateFromSpec(next) },
        chapters:original.chapters.map((chapter,i)=>i ? chapter : { ...chapter,text:replace(chapter.text) }),
      } : original.narration !== undefined ? { narration:replace(original.narration),warnings:original.warnings,sceneCount:scenes.length ? original.sceneCount : undefined,
        conceptEnds:scenes.length ? original.conceptEnds : undefined } : original;
      const selectedPlan = { ...original.hookPlan, selected:next, reviewedGuide:guide, needsAuthoredReview:false,
        sceneNeedsRegeneration:!!video?.scenes?.[0]?.image || !!video?.scenes?.[0]?.audio || original.hookPlan.sceneNeedsRegeneration };
      const written = changedStory.narration ?? changedStory.chapters?.at(-1)?.text;
      const hookPlan = written ? checkWrittenPayoff(selectedPlan,written.slice(-4000)) : selectedPlan;
      return {...current,scenes,story:{ ...changedStory,hookPlan }};
    });
  }

  async function hookRequest(body: Record<string,unknown>) {
    const {data,error} = await supabase.functions.invoke("generate-script",{body:{
      explainerBrief:[topic.trim(),prompt.trim()].filter(Boolean).join("\n"),format,seconds,...(researchNotes.length ? {researchNotes} : {}),...(platform ? {monetizationPlatform: platform} : {}),...body,
    }});
    if (error || data?.error) throw new Error(data?.error || error?.message || "The hook request could not finish.");
    return data;
  }

  async function changeHook(style: HookStrategy, rewrite = false) {
    if (!hookPlan || sending) return;
    const existing = !rewrite && hookPlan.candidates.find(candidate=>candidate.strategy===style);
    if (existing) { applyHook({ ...existing,strategySource:"user" }); return; }
    setSending(true);setError("");
    try { applyHook(await chooseHookStyle(style,hookRequest,hook,rewrite)); }
    catch(error) { setError((error as Error).message); }
    finally { setSending(false); }
  }

  async function gradeEditedOpening() {
    if (!hook || sending || !hookNeedsReview) return;
    setSending(true);setError("");
    try {
      const candidate = {...candidateFromSpec(hook),openingNarration:openingLine,
        firstFrame:(firstGuide || hook.firstFrame).slice(0,380)};
      applyHook(await reviewAuthoredHook(candidate,hookRequest,fullNarration ?? chapterReads?.join("\n") ?? narrationFromScenes(manuscript?.scenes ?? [])),true);
    } catch (error) { setError((error as Error).message); }
    finally { setSending(false); }
  }

  async function create(decided=false){
    if (readiness.generate) return;
    // A project keeps one video: a changed draft first asks what happens to the video it already has.
    if(project&&link.ids.length&&!decided){if(changed)setDecision({generate:true});return;}
    if(!manuscript && topic.trim()&&!prompt.trim()){await suggest();setParams(previous=>{const next=new URLSearchParams(previous);next.set("stage","script");return next;});return;}
    setSending(true);setError("");
    try{
      const title = topic.trim() || await suggestTitle();
      const chosen=host==="auto" ? format==="whiteboard"?"none":/money|financ|budget|interest|debt/i.test(topic)?"finance":"studio" :host;
      const input={...(pacing!=="adaptive"?{pacing}:{}),...(format==="whiteboard"?{drawing_hand:hand,whiteboard_style:whiteboardStyle,whiteboard_transition:whiteboardTransition,whiteboard_options:board}:{}),voice,...(emotion !== "neutral" ? {voice_emotion:emotion} : {}),...(format==="data"?{data_look:look}:{}),format,topic:title,prompt:prompt.trim(),music_config:{enabled:music},seconds,host:mode==="illustrated_host"?chosen:"none",
        presenter_mode:mode};
      let submittedStory = manuscript?.story;
      if (submittedStory?.hookPlan && hookNeedsReview) {
        const prior = submittedStory.hookPlan;
        const opening = {...candidateFromSpec(prior.selected), openingNarration:openingLine, firstFrame:(firstGuide || prior.selected.firstFrame).slice(0,380)};
        let selected: HookSpec;
        try {
          selected = await reviewAuthoredHook(opening,hookRequest,fullNarration ?? chapterReads?.join("\n") ?? narrationFromScenes(manuscript?.scenes ?? []));
        } catch {
          selected = {...prior.selected,...opening,status:"weak",strategySource:"user",userAuthored:true,failedChecks:["The edited opening could not be reviewed."]};
          toast.warning("The edited opening could not be reviewed. Your video will continue.");
        }
        submittedStory={...submittedStory,hookPlan:{...prior,selected,reviewedGuide:firstGuide,needsAuthoredReview:false,sceneNeedsRegeneration:true}};
        const reviewedStory = submittedStory;
        setManuscript(current=>current && {...current,story:reviewedStory});
      }
      if (narrationMode==="full_scope" && !manuscript?.scenes.length) submittedStory={...submittedStory,narrationMode};
      if (researchNotes.length && (submittedStory || !manuscript?.scenes.length)) submittedStory = { ...submittedStory, researchNotes };
      if (platform) submittedStory = { ...submittedStory, monetizationPlatform: platform };
      const draftedInput = {
        ...(manuscript ? { scenes: manuscript.scenes.map(scene => ({ ...scene, line: scene.line.trim() })) as TablesInsert<"explainer_exports">["scenes"] } : {}),
        ...(submittedStory ? { story_draft: submittedStory as unknown as TablesInsert<"explainer_exports">["scenes"] } : {}),
        ...(manuscript?.musicBrief ? { music_brief: manuscript.musicBrief } : {}),
      };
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
      pending.current={signature:"",id:""};setIdeas([]);
      // A project keeps its draft beside the video it made; the video joins this project and no other.
      if(project){setLoading(true);setLink({ids:[id],signature:""});}
      else{setTopic("");setPrompt("");setManuscript(null);}
      setPage(0);setRefreshKey(v=>v+1);
    }catch(e){setError((e as Error).message);}finally{setSending(false);}
  }
  async function open(job:Job,download:boolean){
    const path=job.output_path;
    if(!path)return;
    const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,download?{download:"explainer.mp4"}:undefined);
    if(error){setError(error.message);return;}
    if(download)location.assign(data.signedUrl);else setFile({ url: data.signedUrl, job });
  }
  async function manage(action:"retry"|"delete",job:Job,ackUncertain=false){
    if (managingReason || (action === "retry" && job.state !== "attention")) return;
    setManaging(true);setError("");
    try{
      const {data,error}=await supabase.functions.invoke("explainer-manage",{body:{action,export_id:job.id,...(ackUncertain?{ack_uncertain:true}:{})}});
      if(action==="retry"&&data?.requires_confirmation){setRetryCandidate(job);return;}
      if(error || data?.error){
        const details=error?.context && typeof error.context.json==="function" ? await error.context.json().catch(()=>null) : null;
        throw new Error(data?.error||details?.error||error?.message||"Video action failed.");
      }
      if(action==="delete"){setDeleteCandidate(null);setEditorId(null);setFile(undefined);setDetailsId(null);setLink(current=>({ids:current.ids.filter(id=>id!==job.id),signature:""}));}
      if(action==="retry")setRetryCandidate(null);
      setRefreshKey(v=>v+1);
    }catch(e){setError((e as Error).message);}finally{setManaging(false);}
  }
  const reviewStage = ["generate", "edit", "export"].includes(stage);
  const next = stages[stages.findIndex(item => item.id === stage) + 1];
  const goTo = (id:string) => { const next = new URLSearchParams(params); next.set("stage", id); return `?${next}`; };
  const visit = (id:string) => setParams(previous=>{const next=new URLSearchParams(previous);next.set("stage",id);return next;});
  const staleScript = !!manuscript && !draftIsCurrent;
  // Leaving a step with changes that outdate earlier progress asks first what should happen to that progress.
  const mustDecide = !!project && (changed || staleScript);
  const continueReason = next ? readiness.next[next.id] : undefined;
  const expectedScenes = (job:Job) => {
    const budget = plannedSceneCount(format,job.seconds);
    return savedNarrationSceneCount(job.story_draft?.sceneCount,budget) ?? budget;
  };
  const voiceName = (id?:string|null) => voiceCatalog.find(item=>item.id===id)?.name;
  const detailsVideo = jobs.find(job=>job.id===detailsId);

  async function uploadBoardClip(file: File) {
    if (file.type !== "video/mp4" || file.size < 1 || file.size > 30 * 1024 * 1024) {
      setError("Choose an MP4 clip under 30 MB.");
      return;
    }
    setUploadingBoardClip(true);setError("");
    try {
      const path = `${owner}/whiteboard-motion/${crypto.randomUUID()}.mp4`;
      const { error } = await supabase.storage.from("film-media").upload(path, file, { contentType: "video/mp4" });
      if (error) throw error;
      setBoard(current => ({ ...current, motionClip: { path, beat: current.motionClip?.beat ?? 1 } }));
    } catch (error) {
      setError(error instanceof Error ? error.message : "The motion clip could not be uploaded.");
    } finally {
      setUploadingBoardClip(false);
    }
  }
  function updateBoardBeat(index: number, patch: Partial<ManuscriptScene>) {
    setManuscript(current => current && ({ ...current, scenes: current.scenes.map((scene,i) => i === index ? {...scene,...patch} : scene) }));
  }
  function restoreDraft(saved:CleanDraft){
    const draft=saved.form;
    setPlatform(platformId(draft.monetizationPlatform));
    setNarrationMode(draft.narrationMode==="full_scope" ? "full_scope" : "time_bound");
    setTopic(draft.topic);setPrompt(draft.prompt);setSeconds(draft.seconds);setPacing(draft.pacing);setEmotion(draft.emotion);
    setVoice(draft.voice||defaultVoice);setMode(format==="whiteboard"?"voice_only":draft.mode);setHost(draft.host);setMusic(draft.music);
    setHand(handTones.some(tone=>tone.id===draft.hand)?draft.hand:"white");setLook(dataLookId(draft.look)??"mixed");
    setWhiteboardStyle(getWhiteboardStyle(draft.whiteboardStyle).id);
    setWhiteboardTransition(whiteboardTransitionMode(draft.whiteboardTransition));
    setBoard(whiteboardOptions(draft.whiteboardOptions));
    setResolution(draft.resolution==="4k"?"4k":"720p");setWatermark(draft.watermark??defaultWatermark);
    setCaptions({...defaultCaptions,...saved.captions});setManuscript(draft.manuscript??null);
  }
  function revertLastChange(){
    if(deciding)return;
    if(changed){
      if(link.baseline)restoreDraft(link.baseline);
      else if(video){
        const saved=formFromVideo(video,format);
        restoreDraft({form:{...saved.form,watermark:video.watermark_config??defaultWatermark},captions:{...defaultCaptions,...saved.captions}});
        setLink(current=>({ids:current.ids,signature:""}));
      }else return;
    }else if(manuscript){
      try{
        const [title,brief,,length,pace,feeling,chartLook,previousMode]=JSON.parse(manuscript.signature);
        setNarrationMode(previousMode==="full_scope" ? "full_scope" : "time_bound");
        setTopic(title);setPrompt(brief);setSeconds(length);setPacing(pace);setEmotion(feeling);
        if(format==="data")setLook(dataLookId(chartLook)??"mixed");
      }catch{setError("The previous settings could not be restored. Go back to review your draft.");return;}
    }
    setDecision(null);setError("");setNotice("Previous script and settings restored. Your saved progress is unchanged.");
  }

  async function resolveDecision(keep:boolean){
    const chosen=decision;
    if(!chosen||!project||deciding)return;
    setDeciding(true);setError("");setNotice("");
    try{
      const replaced=changed?video:undefined;
      if(keep){
        // The earlier version becomes its own project: the video with its saved script, or the manuscript with the brief it was drafted for.
        const [title,brief,,length,pace,feeling,chartLook,previousMode]=manuscript?JSON.parse(manuscript.signature) as [string,string,string,number,string,NarrationEmotion,DataLook|null,NarrationMode?]:[topic,prompt,format,seconds,pacing,emotion,look,narrationMode];
        const state=replaced
          ?{form:{...formValue,alternates:[],...formFromVideo(replaced,format).form},video:{ids:[replaced.id],signature:""}}
          :{form:{...formValue,alternates:[],topic:title,prompt:brief,seconds:length,pacing:pace,emotion:feeling,narrationMode:previousMode,...(format==="data"&&chartLook?{look:chartLook}:{})}};
        const copy=await createVersion({title:projectTitle||"Untitled project",project_type:format,state,caption_config:replaced?.caption_config??captions,progress:replaced?"Earlier version":"Earlier script"});
        setNotice(`Your previous version is kept as “${copy.title}” in Projects.`);
      }else if(replaced){
        const {data,error}=await supabase.functions.invoke("explainer-manage",{body:{action:"delete",export_id:replaced.id}});
        if(error||data?.error)throw new Error(data?.error||"The previous video could not be removed. Check your connection and try again.");
      }
      if(replaced){setLink({ids:[],signature:""});setJobs([]);setFilm("");}
      setDecision(null);
      if(staleScript){
        if(await draftManuscript({fresh:true}))visit("script");
        return;
      }
      if(chosen.generate)await create(true);
      else if(chosen.go)visit(chosen.go);
    }catch(e){setError((e as Error).message);}finally{setDeciding(false);}
  }
  function loadIntoEditor(job:Job){
    const saved=formFromVideo(job,format);
    const draft=saved.form;
    setPlatform(platformId(draft.monetizationPlatform));
    setNarrationMode(draft.narrationMode==="full_scope" ? "full_scope" : "time_bound");
    setTopic(draft.topic);setPrompt(draft.prompt);setSeconds(draft.seconds);setPacing(draft.pacing);setEmotion(draft.emotion as NarrationEmotion);
    if(draft.voice)setVoice(draft.voice);
    setMode(format==="whiteboard"?"voice_only":draft.mode);setHost(draft.host);setMusic(draft.music);
    if(draft.hand&&handTones.some(tone=>tone.id===draft.hand))setHand(draft.hand as HandTone);
    if(draft.look)setLook(dataLookId(draft.look)??"mixed");
    setWhiteboardStyle(getWhiteboardStyle(draft.whiteboardStyle).id);
    setWhiteboardTransition(whiteboardTransitionMode(draft.whiteboardTransition));
    setBoard(whiteboardOptions(draft.whiteboardOptions));
    setResolution(draft.resolution==="4k"?"4k":"720p");
    if(saved.captions)setCaptions({...defaultCaptions,...saved.captions});
    if(draft.manuscript)setManuscript(draft.manuscript as Manuscript);
    // What was loaded is what the video was made from, so it becomes the baseline for later changes.
    setWatermark((job.watermark_config??defaultWatermark) as WatermarkConfig);
    setLink(current=>({ids:current.ids,signature:""}));
    setLoadCandidate(null);setDetailsId(null);setNotice("");
    visit("script");
  }
  function openInEditor(job: Job) {
    if (readiness.busy) return;
    if (changed && (topic.trim() || prompt.trim() || manuscript)) setLoadCandidate(job);
    else loadIntoEditor(job);
  }
  const subtitles = async (job:Job) => {const path=job.output_path!.replace(/final(?:-[0-9a-f-]{36})?\.mp4$/,"subtitles.srt");const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,{download:"subtitles.srt"});if(error)setError(error.message);else location.assign(data.signedUrl);};
  const speedExport = (job: Job) => ({
    kind: "explainer" as const, id: job.id, downloadOriginal: () => void open(job, true),
    downloadSubtitles: job.caption_config?.enabled ? () => void subtitles(job) : undefined,
  });
  const thumbnails = useProjectThumbnails(owner, "export", [], jobs.map(exportPreview));
  const previewFallback = projectArtwork({ category: "explainer", project_type: format });
  const videoThumbnail = (job:Job, className = "aspect-video w-24 shrink-0 rounded-md") =>
    <ProjectThumbnail className={className} fallback={previewFallback} candidates={thumbnails[job.id]} />;
  const statusCard = (job:Job) => <article key={job.id} className="explainer-job space-y-2" aria-label={`Video: ${job.topic}`}>
    <div className="flex flex-wrap items-center gap-2"><Pill tone={job.state==="done"&&job.output_path?"ok":job.state==="attention"?"warn":"iris"}>{videoStateLabel(job)}</Pill><time className="text-xs text-muted-foreground">Started {timeAgo(job.created_at)}</time></div>
    <div className="flex min-w-0 items-center gap-3">{videoThumbnail(job)}<strong className="block truncate">{job.topic}</strong></div>
    {(job.error||job.progress)&&<p className="text-sm">{job.error||job.progress}</p>}
    {!(job.state==="done"&&job.output_path)&&<ProductionProgress {...exportProductionProgress({...job,format},expectedScenes(job))} status={job.state==="attention"?"Paused — saved work is kept.":job.state==="queued"?"Waiting for a production worker":job.progress}/>}
    {job.state==="attention"&&<p className="text-sm text-muted-foreground">{retrySummary({...job,format},expectedScenes(job))}</p>}
    <div className="flex flex-wrap gap-2">
      {job.state==="attention"&&<GuidedButton reason={managingReason} onClick={()=>job.operation?setRetryCandidate(job):manage("retry",job)}>Retry</GuidedButton>}
      <Button variant="outline" onClick={()=>setDetailsId(job.id)}>View details</Button>
      {job.output_path&&<><Button variant="outline" asChild><Link to={goTo("edit")}>Edit scenes &amp; music</Link></Button><Button variant="outline" onClick={()=>open(job,true)}>Download MP4</Button></>}
      <GuidedButton variant="outline" reason={managingReason} onClick={()=>setDeleteCandidate(job)}>Delete</GuidedButton>
    </div>
  </article>;
  const noVideo = (text:string) => <EmptyState icon={<Film size={24}/>} title={loading&&link.ids.length?"Loading this project’s video…":"No video yet"} action={!(loading&&link.ids.length)&&stage!=="generate"?<Button asChild variant="outline"><Link to={goTo("generate")}>Go to Generate</Link></Button>:undefined}>{loading&&link.ids.length?"":text}</EmptyState>;
  return <div className="explainer-stage-content">
    {/* A finished video is one click away on every step, since a project always opens on Script. */}
    {project&&video?.state==="done"&&video.output_path&&stage!=="export"&&<section className="workspace-card flex flex-wrap items-center gap-3" aria-label="Your finished video">
      {videoThumbnail(video)}<Pill tone="ok">Video finished</Pill><strong className="min-w-0 flex-1 truncate">{video.topic}</strong>
      <div className="flex flex-wrap gap-2"><Button onClick={()=>setDetailsId(video.id)}><Film size={15}/>Watch video</Button><Button variant="outline" onClick={()=>open(video,true)}>Download MP4</Button></div>
    </section>}
    <div hidden={stage!=="script"} className="stage-grid" data-layout="split">
      <div className="stage-column">
        <section className="workspace-card space-y-4">
          <CardHead step={1} title="Video brief" action={<Pill tone="iris">{formats[format][1]}</Pill>}>Name your video and describe what it should cover, or start from one of your saved titles.</CardHead>
          <div className="space-y-4 rounded-xl border border-border p-4">
            <TitleField disabled={!!readiness.busy} label="Title" value={topic} maxLength={300} onChange={setTopic} placeholder="Give your video a title (optional)"/>
            <fieldset disabled={!!readiness.busy}><ViralTitleDrawer title={topic} topic={prompt} platform={platform}/></fieldset>
            <MonetizationReminder value={platform} onChange={setPlatform} disabled={!!readiness.busy} />
            <label className="ws-field">Prompt<textarea disabled={!!readiness.busy} className={field} rows={5} maxLength={4500} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Describe the story, audience, scenes, style and what viewers should learn…"/></label>
            <div className="flex flex-wrap items-start gap-3">
              <NarrationLengthMode value={narrationMode} onChange={setNarrationMode} disabled={!!readiness.busy} />
              <div className="ws-field min-w-44 flex-1"><VideoDurationPicker label="Length" presets={[30,60,180,300,600,900,1800]} duration={duration} disabled={!!readiness.busy} selectClassName={field}/></div>
              <GuidedButton variant="outline" reason={readiness.draft} onClick={suggest}>Suggest ideas</GuidedButton>
              <BriefResearch title={topic} disabled={!!readiness.busy} notes={researchNotes} onChange={setResearchNotes} />
            </div>
          <BriefResearchNotes disabled={!!readiness.busy} notes={researchNotes} onChange={setResearchNotes} />
          {ideas.map((idea,i)=><button key={i} type="button" disabled={!!readiness.busy} className="explainer-idea disabled:opacity-50" onClick={()=>{setPrompt(idea);setIdeas([]);}}>{idea}</button>)}
          </div>
        </section>
        <section className="workspace-card space-y-4">
          <CardHead step={2} title="Manuscript" action={<span className="flex flex-wrap justify-end gap-2">
              {drafting && <Button size="sm" variant="outline" onClick={()=>draftController.current?.abort()}>{planningScenes ? "Stop scene planning" : "Stop drafting"}</Button>}
              <GuidedButton size="sm" variant="outline" reason={readiness.alternative} onClick={()=>manuscript && void draftManuscript({fresh:true,keep:manuscript})}>Draft an alternative</GuidedButton>
              <GuidedButton size="sm" reason={readiness.draft} onClick={()=>project && staleScript ? setDecision({}) : void draftManuscript()}>
                {resumeProse ? "Resume drafting" : manuscript ? "Redraft manuscript" : "Draft Manuscript"}
              </GuidedButton>
            </span>}>Review the full narration before planning the visuals.</CardHead>
          {(drafting||draftProgress)&&<div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4" data-testid="manuscript-draft-progress">
            {drafting?<>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <LoaderCircle aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-primary"/>
                  <div>
                    <p role="status" aria-live="polite" className="text-sm font-medium">{draftProgress}</p>
                    {(planningScenes || resumeProse) && <p className="text-xs text-muted-foreground">{draftedScenes.length} of {count} scenes · {draftedWords.toLocaleString()} words written</p>}
                  </div>
                </div>
                <span className="ws-mono text-xs text-muted-foreground" aria-label={`Elapsed time ${clock(draftElapsed)}`}>{clock(draftElapsed)}</span>
              </div>
              {(planningScenes || resumeProse) && <Progress value={draftPercent} className="h-2" aria-label="Manuscript drafting progress" aria-valuenow={draftPercent} aria-valuetext={`${draftedScenes.length} of ${count} scenes drafted`}/>}
            </>:<p role="status" className="text-sm">{draftProgress}</p>}
          </div>}
          {story?.outline&&<StoryOutlineEditor story={{ outline: story.outline, chapters: story.chapters }}
            disabled={sending || (!manuscriptValid && story.chapters.length > 0)}
            onChange={outline=>setManuscript(current=>current?.story?.outline ? {...current,story:{
              outline,chapters:current.story.chapters,warnings:current.story.warnings,hookPlan:current.story.hookPlan,
              conceptEnds:current.story.conceptEnds,sceneCount:current.story.sceneCount,
            }} : current)}/>}
          {manuscript && <HookQualityReport plan={hookPlan} busy={sending} onStyle={style=>void changeHook(style)}
            onRewrite={()=>hook && void changeHook(hook.strategy,true)} onEdit={()=> (document.getElementById("manuscript-scene-0")?.querySelector("textarea")
              ?? document.querySelector<HTMLTextAreaElement>("#hook-narration-editor textarea"))?.focus()}
            needsReview={hookNeedsReview} onReview={()=>void gradeEditedOpening()} hasAssets={!!video?.scenes?.[0]?.image || !!video?.scenes?.[0]?.audio}/>}
          {!!alternates.length&&<section aria-label="Alternative scripts" className="space-y-2 rounded-xl border border-border p-3"><h4 className="text-sm font-semibold">Alternative scripts you kept</h4><p className="text-xs text-muted-foreground">Switching keeps the script you are leaving as an alternative.</p>
            {alternates.map((alternate,index)=><div key={index} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate">Alternative {index+1} · {alternate.story?.narration !== undefined ? `${countSpokenWords(alternate.story.narration)} words` : `${alternate.scenes.length} scenes`}</span><span className="flex gap-2"><Button size="sm" variant="outline" disabled={sending} onClick={()=>{setAlternates(current=>manuscript?current.map((item,i)=>i===index?manuscript:item):current.filter((_,i)=>i!==index));setManuscript(alternate);}}>Use this script</Button><Button size="sm" variant="ghost" disabled={sending} onClick={()=>setAlternates(current=>current.filter((_,i)=>i!==index))}>Remove</Button></span></div>)}
          </section>}
          {!!manuscript?.scenes.length && <nav aria-label="Scene outline" className="flex flex-wrap gap-2">{manuscript.scenes.map((scene,index)=><button key={index} type="button" className="stage-chip" onClick={()=>document.getElementById(`manuscript-scene-${index}`)?.scrollIntoView({block:"center"})}><span className="ws-mono text-primary">{pad2(index+1)}</span>{scene.label}</button>)}</nav>}
          {manuscript ? <section aria-label="Manuscript review" className="space-y-3"><p className="text-xs text-muted-foreground">{words.toLocaleString()} spoken words · ~{Math.round(words*60/135)}s of speech at 135 words/min</p>
            {story?.fullScopeNarration !== undefined && <details className="space-y-2 rounded-md border border-border p-3">
              <summary className="cursor-pointer font-medium">Full-scope manuscript · {countSpokenWords(story.fullScopeNarration).toLocaleString()} words</summary>
              <p className="text-xs text-muted-foreground">The video uses the cut below. After editing the manuscript, make a new cut to use your changes.</p>
              <ManuscriptLine label="Full-scope manuscript" line={story.fullScopeNarration} maxLength={narrationMaxCharacters} rows={14} disabled={sending}
                onChange={fullScopeNarration=>setManuscript(current=>current?.story ? {...current,story:{...current.story,fullScopeNarration}} : current)} />
              {narrationMode==="full_scope" && !!countSpokenWords(story.fullScopeNarration) && <GuidedButton size="sm" variant="outline" reason={readiness.draft} onClick={()=>void draftManuscript({recut:true})}>Make a new video cut</GuidedButton>}
            </details>}
            {!!story?.fullScopeRemainder && <details className="space-y-2 rounded-md border border-border p-3">
              <summary className="cursor-pointer font-medium">Saved remainder · Part 2</summary>
              <Textarea aria-label="Saved remainder" value={story.fullScopeRemainder} rows={8} readOnly />
            </details>}
            {fullNarration !== undefined && <>
              <div id="hook-narration-editor"><ManuscriptLine label={story?.fullScopeNarration !== undefined ? "Video narration" : "Full narration"} wordCount={`${words.toLocaleString()} words`} line={fullNarration} maxLength={narrationMaxCharacters} rows={14} disabled={sending}
                onChange={narration=>setManuscript(current=>{
                  if (!current) return current;
                  const {outline:_outline,chapters:_chapters,...metadata}=current.story ?? {};
                  return {...current,story:{...metadata,narration,sceneCount:undefined,conceptEnds:undefined,hookPlan:current.story?.hookPlan && {
                  ...current.story.hookPlan,needsAuthoredReview:current.story.hookPlan.needsAuthoredReview ||
                    sentences(narration)[0]?.trim()!==sentences(current.story.narration ?? "")[0]?.trim(),
                }},scenes:[],musicBrief:undefined};
                })}/></div>
              {manuscriptValid && <p className="text-xs text-muted-foreground">Editing the video narration requires planning its scenes again.</p>}
            </>}
            {hookPlan && !manuscript.scenes.length && !!story?.chapters?.[0] && <div id="hook-narration-editor">
              <ManuscriptLine label="Opening narration" line={openingLine} disabled={sending} onChange={line=>setManuscript(current=>{
                if (!current?.story?.outline || !current.story.chapters.length || !current.story.hookPlan) return current;
                const {outline,chapters,warnings,hookPlan}=current.story;
                const first=chapters[0].text.trimStart();
                const text=[line,first.slice((sentences(first)[0] ?? "").length).trimStart()].filter(Boolean).join(" ");
                return {...current,story:{outline,warnings,chapters:[{...chapters[0],text},...chapters.slice(1)],hookPlan:{...hookPlan,needsAuthoredReview:true}}};
              })}/>
            </div>}
            {story?.chapters?.length > 0 && <h4 className="text-sm font-medium">Full narration <span className="ml-2 text-xs font-normal text-muted-foreground">{words.toLocaleString()} words</span></h4>}
            {(fullNarration !== undefined || chaptersReady) && !manuscriptValid && <GuidedButton size="sm" reason={readiness.plan} onClick={()=>void draftManuscript({map:true})}>
              {canResumeDraft && manuscript.scenes.length ? "Resume scene planning" : "Approve narration and plan scenes"}
            </GuidedButton>}
            {stage==="script" && regenerateVisuals}
            {resumeProse&&!drafting&&<p role="status" className="ws-note">{story?.outline ? `${story.chapters.length} of ${story.outline.chapters.length} chapters written · ` : ""}{manuscript.scenes.length} of {count} visual guides ready. Resume drafting before generating your video.</p>}
            {!draftIsCurrent&&<p role="status" className="ws-note">Your title, prompt, length, pacing or emotion changed since this manuscript was drafted. {project ? "Use Review changes to redraft or restore the earlier settings." : "Redraft the manuscript or restore the earlier settings."}</p>}
            {(manuscript.story?.warnings?.length || manuscript.warnings?.length) ? <ul className="space-y-1 text-xs text-muted-foreground">
              {(manuscript.story?.warnings ?? manuscript.warnings)?.map(warning=><li key={warning}>{warning}</li>)}
            </ul> : null}
            {chapterReads?.map((text,i)=><details key={i} className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer font-medium">{manuscript.story!.outline.chapters[i].title} · {countSpokenWords(text).toLocaleString()} words</summary>
              <p className="mt-2 whitespace-pre-wrap text-sm">{text}</p>
            </details>)}
            {manuscript.scenes.map((scene,index)=><div id={`manuscript-scene-${index}`} key={index} className="explainer-manuscript-scene">{story?.outline&&scene.chapterIndex!==undefined&&scene.chapterIndex!==manuscript.scenes[index-1]?.chapterIndex&&<h3 className="mb-2 text-sm font-semibold">{manuscript.story?.outline?.chapters[scene.chapterIndex]?.title}</h3>}<h4><span className="ws-mono text-primary">{pad2(index+1)}</span> {scene.label}</h4>{scene.direction?.sound==="silence"?<p className="text-sm text-muted-foreground">Silent visual beat</p>:<ManuscriptLine label={`Scene ${index+1} narration`} line={scene.line} disabled={sending || (!!story && manuscript.scenes.length !== count)} onChange={line=>editSceneLine(index,line)}/>}
              {index===0 && hookPlan && <label className="grid gap-1 text-sm">First scene guide
                <textarea className="rounded-md border border-input bg-background p-2" value={scene.prompt} rows={3} maxLength={2200} disabled={sending}
                  onChange={event=>{const guide=event.target.value;setManuscript(current=>current && ({...current,scenes:current.scenes.map((item,i)=>i?item:{...item,prompt:guide}),
                    story:current.story?.hookPlan ? {...current.story,hookPlan:{...current.story.hookPlan,reviewedGuide:current.story.hookPlan.reviewedGuide ?? scene.prompt,needsAuthoredReview:true}} : current.story}));}}/>
              </label>}</div>)}
          </section>:<EmptyState icon={<BookOpen size={24}/>} title="Your words, before the pictures">Describe your video above, then draft and edit the complete narration.</EmptyState>}
        </section>
      </div>
      <section className="workspace-card space-y-4">
        <fieldset className="space-y-3 rounded-xl border border-border p-4" disabled={sending}>
          <legend className="px-1 text-sm font-semibold">Audio</legend>
          <VoiceSettings value={voice} onChange={setVoice} onCatalog={setVoiceCatalog} emotion={emotion} onEmotionChange={setEmotion} disabled={sending} />
          <p className="text-xs text-muted-foreground">The narrator reads your manuscript. Add pauses, sighs and other cues on each scene.</p>
        </fieldset>
        <fieldset disabled={!!readiness.busy}><CaptionSettings value={captions} onChange={setCaptions}/></fieldset>
      </section>
    </div>
    <div hidden={stage!=="visuals"} className="stage-grid">
      <section className="workspace-card space-y-4"><div className="ws-panel-head"><h3>Visual direction</h3><span className="ws-mono text-xs text-muted-foreground">LOOK &amp; PACING</span></div>
        <fieldset disabled={!!readiness.busy} className="min-w-0 space-y-4">
        {(format==="data"||format==="whiteboard")&&<div className="space-y-2 rounded-xl border border-border p-4">
        {format==="data"&&<DataLookPicker value={look} onChange={setLook}/>}
        {format==="whiteboard"&&<>
          <fieldset className="grid gap-3" disabled={!!readiness.busy}>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={board.showHand} onChange={e=>setBoard({...board,showHand:e.target.checked})}/>Show drawing hand</label>
            {board.showHand&&<HandSelect value={hand} onChange={setHand} voice={voice} gender={voiceCatalog.find(item=>item.id===voice)?.gender}/>}
            <label className="ws-field">Board camera<select className={field} value={board.camera} onChange={e=>setBoard(whiteboardOptions({...board,camera:e.target.value}))}>
              {Object.entries(whiteboardCameraOptions).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select></label>
            <label className="ws-field">Board lettering<select className={field} value={board.lettering} onChange={e=>setBoard(whiteboardOptions({...board,lettering:e.target.value}))}>
              {Object.entries(whiteboardLetteringOptions).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select></label>
            {board.lettering!=="none"&&<div className="grid gap-3 sm:grid-cols-2">
              <label className="ws-field">Font family<select className={field} value={board.fontFamily} onChange={e=>setBoard(whiteboardOptions({...board,fontFamily:e.target.value}))}>
                {Object.entries(whiteboardFonts).map(([id,label])=><option key={id} value={id}>{String(label)}</option>)}
              </select></label>
              <label className="ws-field">Lettering frequency<select className={field} value={String(board.textDensity)} onChange={e=>setBoard(whiteboardOptions({...board,textDensity:Number(e.target.value)}))}>
                {[.2,.25,.3,.35,.4].map(density=><option key={density} value={String(density)}>{Math.round(density*100)}% of boards</option>)}
                {![.2,.25,.3,.35,.4].includes(board.textDensity)&&<option value={String(board.textDensity)}>{Math.round(board.textDensity*100)}% of boards</option>}
              </select></label>
            </div>}
            {board.lettering!=="none"&&<p className="text-xs text-muted-foreground">Short headings appear on selected boards. Lettering stays visible while the same board continues.</p>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={board.border} onChange={e=>setBoard({...board,border:e.target.checked})}/>Draw a border on every board</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={board.floatObjects} onChange={e=>setBoard({...board,floatObjects:e.target.checked})}/>Float and bounce selected objects onto the board</label>
            {!!manuscript?.scenes.length&&<details className="space-y-2"><summary className="cursor-pointer text-sm">Board text and continuation by scene</summary>
              <ol className="max-h-72 space-y-3 overflow-y-auto py-1">{manuscript.scenes.map((scene,index)=><li key={index} className="space-y-1">
                {board.lettering!=="none"&&<div className="grid gap-2 sm:grid-cols-2">
                  <label className="ws-field">Scene {index+1} lettering<input className={field} maxLength={maxWhiteboardHeadingLength}
                    placeholder={scene.typography?.text === "" ? "Skip lettering" : whiteboardHeadingText({label:scene.label}) || "Optional heading"} value={scene.typography?.text??""}
                    onChange={e=>updateBoardBeat(index,{typography:{text:e.target.value}})}/></label>
                  <label className="ws-field">Scene {index+1} lettering layer<select className={field} value={scene.boardLetteringLayer??"auto"}
                    onChange={e=>updateBoardBeat(index,{boardLetteringLayer:e.target.value==="front"||e.target.value==="behind"?e.target.value:undefined})}>
                    <option value="auto">Auto</option><option value="front">In front of artwork</option><option value="behind">Behind artwork</option>
                  </select></label>
                </div>}
                {index>0&&<label className="ws-field">Scene {index+1} board<select className={field} value={scene.boardContinue===undefined?"auto":scene.boardContinue?"continue":"new"}
                  onChange={e=>updateBoardBeat(index,{boardContinue:e.target.value==="auto"?undefined:e.target.value==="continue"})}>
                  <option value="auto">Use scene plan</option><option value="continue">Continue previous board</option><option value="new">Start a new board</option>
                </select></label>}
              </li>)}</ol>
              <p className="text-xs text-muted-foreground">A board can carry up to three narration scenes.</p>
            </details>}
            <label className="ws-field">Motion clip (optional)<input type="file" accept="video/mp4,.mp4" disabled={uploadingBoardClip}
              onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void uploadBoardClip(file);}}/></label>
            <p className="text-xs text-muted-foreground">Import an LTX MP4 up to 30 MB. It plays beside the drawing with the board’s narration and music.</p>
            {uploadingBoardClip&&<p role="status">Uploading motion clip…</p>}
            {board.motionClip&&<div className="flex flex-wrap items-end gap-2">
              <label className="ws-field">Play motion clip in scene<select className={field} value={board.motionClip.beat}
                onChange={e=>setBoard({...board,motionClip:{path:board.motionClip!.path,beat:Number(e.target.value)}})}>
                {Array.from({length:count},(_,index)=><option key={index} value={index+1}>{index+1}</option>)}
              </select></label>
              <Button type="button" variant="outline" disabled={uploadingBoardClip} onClick={()=>setBoard(whiteboardOptions({...board,motionClip:undefined}))}>Remove motion clip</Button>
            </div>}
            {board.motionClip&&board.motionClip.beat>count&&<p role="status" className="text-xs text-muted-foreground">Choose a scene in the current draft for the motion clip.</p>}
          </fieldset>
          <label className="ws-field">Scene transitions
            <select className={field} value={whiteboardTransition} disabled={!!readiness.busy} onChange={event=>setWhiteboardTransition(whiteboardTransitionMode(event.target.value))}>
              <option value="auto">Auto — varied mix</option>
              {whiteboardTransitionIds.map(id=>
                <option key={id} value={id}>{whiteboardTransitions[id].name}</option>)}
            </select>
          </label>
          <WhiteboardStylePicker value={whiteboardStyle} onChange={setWhiteboardStyle}/>
        </>}
        </div>}
        <div className="grid gap-4 rounded-xl border border-border p-4 md:grid-cols-3">
        <label className="ws-field">Visual pacing<select className={field} value={pacing} onChange={e=>setPacing(e.target.value)}>{Object.entries(pacingOptions).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <label className="ws-field">Presenter mode<select className={field} value={mode} onChange={e=>setMode(e.target.value)}><option value="voice_only">Voice only</option>{format!=="whiteboard"&&<option value="illustrated_host">Illustrated host</option>}</select></label>
        {mode==="illustrated_host"&&format!=="whiteboard"&&<label className="ws-field">Host preference<select aria-label="Host" className={field} value={host} onChange={e=>setHost(e.target.value)}><option value="auto">Recommend a host</option><option value="studio">Studio presenter</option><option value="finance">Finance storyteller</option><option value="none">No host</option></select></label>}
        </div>
        </fieldset>
      </section>
      <section className="workspace-card space-y-4"><div className="ws-panel-head"><h3>Scene visual guides</h3><span className="ws-mono text-xs text-muted-foreground">{manuscript?`${manuscript.scenes.length} SCENES`:"FROM YOUR MANUSCRIPT"}</span></div>
        {stage==="visuals" && regenerateVisuals}
        {stage==="visuals" && planningScenes && drafting && <div className="flex flex-wrap items-center gap-2">
          <span role="status">{draftProgress}</span>
          <Button size="sm" variant="outline" onClick={()=>draftController.current?.abort()}>Stop scene planning</Button>
        </div>}
        <div className="space-y-3">{manuscript?manuscript.scenes.map((scene,index)=><article key={index} className="explainer-manuscript-scene"><h4>{pad2(index+1)} · {scene.label}</h4><p className="text-sm text-muted-foreground">{scene.prompt}</p></article>):<EmptyState icon={<Images size={24}/>} title="Plan the story first">Your scene directions appear here after you draft the manuscript in Script.</EmptyState>}</div>
      </section>
    </div>
    <div hidden={stage!=="generate"} className="stage-grid">
      <section className="workspace-card space-y-4">
        <CardHead step={3} title="Generation setup" action={<Pill tone="iris">{readiness.busy?"Working":readiness.generate?"Waiting":"Ready to generate"}</Pill>}>Check the summary, then generate. This project’s video and its progress appear below.</CardHead>
        <div className="space-y-4 rounded-xl border border-border p-4">
      <div className="explainer-summary"><Kv label="Format">{formats[format][1]}</Kv><Kv label="Target length">{durationLabel(seconds)}</Kv><Kv label="Manuscript">{manuscript?`${manuscript.scenes.length} scenes`:"Automatic planning"}</Kv></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!!readiness.busy} checked={music} onChange={e=>setMusic(e.target.checked)}/>Generate background music</label>
      <GuidedButton reason={readiness.generate} onClick={()=>void create()}><Clapperboard size={15}/>{manuscript?"Generate Video with Manuscript":"Generate video"}</GuidedButton>
      <p className="text-xs text-muted-foreground">Generating uses credits. Review your script, visuals and delivery settings first.</p>
      {video&&changed&&<p role="status" className="text-sm text-muted-foreground">You changed the draft since this project’s video was made. Generating asks whether to keep that version separately.</p>}
        </div>
      </section>
      <section className="workspace-card space-y-4" aria-label="Draft summary"><div className="ws-panel-head"><h3>Draft summary</h3><span className="ws-mono text-xs text-muted-foreground">WHAT WILL BE MADE</span></div>
        <div className="space-y-2"><div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Manuscript</h4><Button asChild size="sm" variant="ghost"><Link to={goTo("script")}><PencilLine size={14}/>Edit in Script</Link></Button></div>
          {manuscript?.scenes.length?<details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm">{manuscript.scenes.length} of {count} scenes · {words.toLocaleString()} spoken words</summary><ol className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">{manuscript.scenes.map((scene,index)=><li key={index} className="text-sm"><strong><span className="ws-mono text-primary">{pad2(index+1)}</span> {scene.label}</strong><p className="text-muted-foreground">{scene.direction?.sound==="silence"?"Silent visual beat":scene.line}</p></li>)}</ol></details>
            :<div className="rounded-xl border border-dashed border-border p-4 text-sm"><p className="text-muted-foreground">{narrationReady ? "Narration is ready. Approve it in Script to plan the scenes." : "Draft a manuscript in Script to review it before generating."}</p><Button asChild className="mt-3" variant="outline"><Link to={goTo("script")}><BookOpen size={15}/>Go to Script</Link></Button></div>}</div>
        <div className="space-y-2"><div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Visual direction</h4><Button asChild size="sm" variant="ghost"><Link to={goTo("visuals")}><PencilLine size={14}/>Edit in Visuals</Link></Button></div>
          <div className="explainer-summary"><Kv label="Visual pacing">{({adaptive:"Automatic",very_fast:"Very fast",fast:"Fast",balanced:"Balanced",relaxed:"Relaxed",cinematic:"Cinematic"} as Record<string,string>)[pacing]}</Kv><Kv label="Presenter">{mode==="illustrated_host"?"Illustrated host":"Voice only"}</Kv>{format==="whiteboard"&&<><Kv label="Drawing hand">{board.showHand?(handTones.find(tone=>tone.id===hand)?.label??hand):"Hidden"}</Kv><Kv label="Board camera">{whiteboardCameraOptions[board.camera]}</Kv><Kv label="Lettering">{whiteboardLetteringOptions[board.lettering]}</Kv>{board.motionClip&&<Kv label="Motion clip">Scene {board.motionClip.beat}</Kv>}<Kv label="Image type">{getWhiteboardStyle(whiteboardStyle).name}</Kv><Kv label="Scene transitions">{whiteboardTransition==="auto"?"Auto — varied mix":whiteboardTransitions[whiteboardTransition].name}</Kv></>}{format==="data"&&<Kv label="Animation look">{look}</Kv>}<Kv label="Narrator">{voiceName(voice)??"Selected voice"} · {emotion}</Kv><Kv label="Captions">{captions.enabled?"On":"Off"}</Kv></div></div>
        <div className="space-y-2"><div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Scene visual guides</h4><Button asChild size="sm" variant="ghost"><Link to={goTo("visuals")}><PencilLine size={14}/>Edit in Visuals</Link></Button></div>
          {manuscript?.scenes.length?<details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm">{manuscript.scenes.length} picture descriptions</summary><ol className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">{manuscript.scenes.map((scene,index)=><li key={index} className="text-sm"><strong><span className="ws-mono text-primary">{pad2(index+1)}</span> {scene.label}</strong><p className="text-muted-foreground">{scene.prompt}</p></li>)}</ol></details>
            :<p className="text-sm text-muted-foreground">Scene guides come from the manuscript.</p>}</div>
      </section>
    </div>
    {project&&<div hidden={stage!=="generate"} className="stage-grid">
      <section className="workspace-card min-w-0 space-y-4" aria-label="This project’s video"><div className="ws-panel-head"><h3>This project’s video</h3><span className="ws-mono text-xs text-muted-foreground">{video?videoStateLabel(video).toUpperCase():"NOT STARTED"}</span></div>
        {jobs.length?jobs.map(statusCard):noVideo("Generate when your draft is ready. Progress, Retry and details for this project’s video appear here.")}
      </section>
    </div>}
    {project&&<div hidden={stage!=="edit"} className="stage-grid">
      <section className="workspace-card min-w-0 space-y-4">
        {stage==="edit" && video?.output_path && <HookCheck report={hookCheckFor(video)} planned={!!video.story_draft?.hookPlan} onScene={index=>setHookScene(index)}/>}
        {video?.output_path?<fieldset disabled={!!readiness.busy} className="min-w-0"><ExplainerEditPanel owner={owner} job={video} initialScene={hookScene} onChanged={()=>setRefreshKey(v=>v+1)}/></fieldset>
          :video?<><div className="ws-panel-head"><h3>Edit scenes &amp; music</h3></div><p className="text-sm text-muted-foreground">Scene and music editing opens here as soon as this project’s video is finished. {video.state==="attention"?"It is paused right now — retry it to continue from the saved scenes.":"It is still being made."}</p>{statusCard(video)}</>
          :<><div className="ws-panel-head"><h3>Edit scenes &amp; music</h3></div>{noVideo("Once this project’s video is generated, you can replace scenes, retake narration and add music here.")}</>}
      </section>
    </div>}
    {project&&<div hidden={stage!=="export"} className="stage-grid" data-layout="split">
      <section className="workspace-card min-w-0 space-y-4"><div className="ws-panel-head"><h3>Delivery</h3><span className="ws-mono text-xs text-muted-foreground">{video?videoStateLabel(video).toUpperCase():"NOT STARTED"}</span></div>
        {video?.output_path?<>
          {film?<AdaptiveVideo key={video.output_path} speedExport={speedExport(video)} src={film} poster={thumbnails[video.id]?.find(item=>item.kind==="image")?.url ?? previewFallback} controls aria-label="Finished video" className="aspect-video w-full rounded-lg bg-black"/>:<div className="explainer-monitor"><Film size={26}/><h4>Loading your video…</h4></div>}
          {stage==="export" && <HookCheck report={hookCheckFor(video)} planned={!!video.story_draft?.hookPlan}
            onScene={index=>{setHookScene(index);visit("edit");}}/>}
          <div className="flex flex-wrap gap-2">{!film&&<><Button onClick={()=>open(video,true)}>Download MP4</Button>{video.caption_config?.enabled&&<Button variant="outline" onClick={()=>void subtitles(video)}>Download SRT</Button>}</>}<Button variant="outline" onClick={()=>setDetailsId(video.id)}>View details</Button></div>
        </>:video?<><div className="explainer-monitor"><Film size={26}/><h4>{video.state==="attention"?"This video is paused":"This video is still being made"}</h4><p>The finished film appears here, ready to download.</p></div>{statusCard(video)}</>
          :noVideo("The finished film appears here, ready to download.")}
      </section>
      <aside className="stage-column">
        <section className="workspace-card space-y-4"><div className="ws-panel-head"><h3>Delivery settings</h3><span className="ws-mono text-xs text-muted-foreground">NEXT VERSION</span></div>
          <div><WatermarkSettings config={watermark} onChange={setWatermark} resolution={resolution} onResolution={setResolution} disabled={sending}/><p className="mt-3 text-xs text-muted-foreground">Branding and resolution are set when a video is generated, so changes here apply to the next version you generate.</p></div></section>
      </aside>
    </div>}
    {notice&&<p role="status" className="ws-note">{notice} <Link to="/dashboard/projects" className="font-medium text-primary underline">Open Projects</Link></p>}
    {!project&&<div className="stage-grid" data-layout="split" hidden={!reviewStage}>
      <section className="workspace-card min-w-0 space-y-4"><div className="ws-panel-head"><h3>{stage==="generate"?"Generation queue":stage==="export"?"Delivery & export history":"Review & edit"}</h3><label className="text-xs text-muted-foreground">Per page <select aria-label="Videos per page" className="ml-1 rounded-md border bg-background p-2 text-foreground" value={pageSize} onChange={e=>{setPage(0);setPageSize(Number(e.target.value));}}>{[10,20,30,40,50].map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
    {!file && stage!=="generate" && <div className="explainer-monitor"><Film size={26}/><h4>{jobs.some(job=>job.output_path)?"Choose a video to preview":"Your video preview"}</h4><p>{jobs.some(job=>job.output_path)?"Use Play on a completed video below. Scene changes keep your current film available.":"Completed videos will appear here. Start in Script, choose your visuals, then generate."}</p></div>}
    {file && <AdaptiveVideo key={file.job.output_path} speedExport={speedExport(file.job)} src={file.url} controls aria-label="Video preview" className="aspect-video w-full rounded-lg bg-black"/>}
    {!jobs.length && <div role="status" className="grid min-h-44 place-content-center justify-items-center gap-3 rounded-xl bg-muted/40 text-sm text-muted-foreground"><Film/>{loading?"Loading videos…":"Your generated videos will appear here."}</div>}
    <div className="max-h-[72vh] space-y-3 overflow-y-auto pr-1">{jobs.map(job=><article key={job.id} className="explainer-job space-y-2"><span className={`rounded-full px-2 py-1 text-xs ${job.error?"bg-destructive/15 text-destructive":job.state==="done"?"bg-primary/15 text-primary":"bg-muted"}`}>{job.state}</span> <time className="text-xs text-muted-foreground">{timeAgo(job.created_at)}</time><div className="flex min-w-0 items-center gap-3">{videoThumbnail(job)}<strong className="block truncate">{job.topic}</strong></div><p>{job.error||job.progress}</p><ProductionProgress {...exportProductionProgress({...job,format},plannedSceneCount(format,job.seconds))} status={job.state==="attention"?"Paused — saved work is kept.":job.state==="queued"?"Waiting for a production worker":job.progress}/><div className="flex flex-wrap gap-2">{job.state==="attention" && <GuidedButton variant="outline" reason={managingReason} onClick={()=>job.operation?setRetryCandidate(job):manage("retry",job)}>Retry</GuidedButton>}{job.output_path && <><Button variant="outline" onClick={()=>open(job,false)}>Play</Button> <Button onClick={()=>open(job,true)}>Download MP4</Button>{job.caption_config?.enabled && <Button onClick={async()=>{const path=job.output_path!.replace(/final(?:-[0-9a-f-]{36})?\.mp4$/,"subtitles.srt");const {data,error}=await supabase.storage.from("film-media").createSignedUrl(path,3600,{download:"subtitles.srt"});if(error)setError(error.message);else location.assign(data.signedUrl);}}>Download SRT</Button>} <Button variant="outline" aria-expanded={editorId===job.id} onClick={()=>setEditorId(editorId===job.id?null:job.id)}>{editorId===job.id?"Close editor":"Edit scenes & music"}</Button></>}<GuidedButton variant="outline" reason={managingReason} onClick={()=>setDeleteCandidate(job)}>Delete</GuidedButton></div>{job.output_path && <HookCheck report={hookCheckFor(job)} planned={!!job.story_draft?.hookPlan} onScene={index=>{setHookScene(index);setEditorId(job.id);}}/>}{editorId===job.id&&job.output_path&&<fieldset disabled={!!readiness.busy} className="min-w-0"><ExplainerEditPanel owner={owner} job={job} initialScene={hookScene} onChanged={()=>setRefreshKey(v=>v+1)}/></fieldset>}</article>)}</div>
    <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground"><span>{total} videos · Page {page+1} of {Math.max(1,Math.ceil(total/pageSize))}</span><div className="flex gap-2"><GuidedButton variant="outline" size="sm" reason={page===0?"You’re on the first page.":undefined} onClick={()=>setPage(page-1)}>Previous</GuidedButton><GuidedButton variant="outline" size="sm" reason={(page+1)*pageSize>=total?"You’re on the last page.":undefined} onClick={()=>setPage(page+1)}>Next</GuidedButton></div></div>
      </section>
      <aside className="stage-column">
        <section className="workspace-card space-y-4" hidden={stage!=="export"}><div className="ws-panel-head"><h3>Delivery settings</h3><span className="ws-mono text-xs text-muted-foreground">NEXT VIDEO</span></div>
          <div><WatermarkSettings config={watermark} onChange={setWatermark} resolution={resolution} onResolution={setResolution} disabled={sending}/><p className="mt-3 text-xs text-muted-foreground">These settings apply to the next generation. Download completed videos from the delivery history.</p></div></section>
        <section className="workspace-card space-y-3"><div className="ws-panel-head"><h3>Video details</h3></div>
          <div><Kv label="Type">{formats[format][1]}</Kv><Kv label="Title">{topic||"Untitled video"}</Kv><Kv label="Completed">{jobs.filter(job=>job.output_path).length} on this page</Kv></div></section>
      </aside>
    </div>}
    {error&&<p role="alert" className="ws-note text-destructive">{error}</p>}
    <footer className="explainer-stage-footer">
      {project && staleScript && !readiness.busy && <Button type="button" variant="ghost" onClick={()=>setDecision({})}>Review changes</Button>}
      {next && (continueReason
        ? <GuidedButton variant="outline" reason={continueReason}>Continue to {next.label}<ArrowRight size={14}/></GuidedButton>
        : <Button asChild variant="outline"><Link to={goTo(next.id)} onClick={event=>{
          if (mustDecide) { event.preventDefault(); setDecision({go:next.id}); }
        }}>Continue to {next.label}<ArrowRight size={14}/></Link></Button>)}
    </footer>
    {detailsVideo&&<ProjectVideoDetails video={detailsVideo} speedExport={speedExport(detailsVideo)} previews={thumbnails[detailsVideo.id]} format={format} formatName={formats[format][1]} expected={expectedScenes(detailsVideo)} voiceName={voiceName(detailsVideo.voice)} open onOpenChange={open=>!open&&setDetailsId(null)} onOpenInEditor={()=>openInEditor(detailsVideo)} busyReason={readiness.busy} managing={!!managingReason} onRetry={()=>detailsVideo.operation?setRetryCandidate(detailsVideo):void manage("retry",detailsVideo)}/>}
    <AlertDialog open={!!decision} onOpenChange={open=>!open&&!deciding&&setDecision(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{changed?"Keep the previous version?":"Your brief changed"}</AlertDialogTitle>
      <AlertDialogDescription>{changed
        ?`You changed this project after its video was made. Keep that video and its script as a separate project, or remove the previous progress and continue with your changes.${staleScript?" A new manuscript is then drafted for your changes.":""}`
        :"This manuscript was drafted for an earlier title, prompt or settings. Regenerating replaces it with a new manuscript for your changes. You can keep the earlier one as a separate project first."} Revert last change restores the previous script and settings without deleting or regenerating saved progress.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter className="gap-2 sm:flex-wrap"><AlertDialogCancel disabled={deciding}>Go back</AlertDialogCancel>
        <Button variant="outline" disabled={deciding||changed&&!video} onClick={()=>void resolveDecision(true)}>Keep previous version separate</Button>
        <Button variant={changed?"destructive":"default"} disabled={deciding||changed&&!video} onClick={()=>void resolveDecision(false)}>{deciding?"Working…":changed?"Remove previous progress":"Regenerate manuscript"}</Button>
        <Button variant="outline" disabled={deciding||changed&&!link.baseline&&!video} onClick={revertLastChange}>Revert last change</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!loadCandidate} onOpenChange={open=>!open&&setLoadCandidate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Replace your current draft?</AlertDialogTitle><AlertDialogDescription>Opening this video in the editor replaces the draft now in Script and Visuals with the video’s saved manuscript, scene guides and settings.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep my draft</AlertDialogCancel><AlertDialogAction onClick={()=>loadCandidate&&loadIntoEditor(loadCandidate)}>Replace draft</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!deleteCandidate} onOpenChange={open=>!open&&setDeleteCandidate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this video?</AlertDialogTitle><AlertDialogDescription>This removes the video, its saved scenes and previous takes. A running export will stop. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep video</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={managing} onClick={e=>{e.preventDefault();if(deleteCandidate)void manage("delete",deleteCandidate);}}>Delete video</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!retryCandidate} onOpenChange={open=>!open&&setRetryCandidate(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Retry this video?</AlertDialogTitle><AlertDialogDescription>The previous provider call may already have been charged, but its result was not saved. Retrying can incur another charge. {retryCandidate?retrySummary({...retryCandidate,format},expectedScenes(retryCandidate)):"Saved scenes and clips will be reused."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={managing} onClick={e=>{e.preventDefault();if(retryCandidate)void manage("retry",retryCandidate,true);}}>Retry anyway</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
