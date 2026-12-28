import { includesHookPhrase, reviewHookPoint, type HookPlan, type HookPoint, type HookRatings, type HookReport } from "../../../supabase/functions/_shared/hookIntelligence";

type Word = { word:string; start:number; end:number };
type Reviewer = (points:HookPoint[])=>Promise<{ratings:Partial<HookRatings>;checks:string[]}[]>;

function mediaEvent(video: HTMLVideoElement, type: string, start: ()=>void) {
  return new Promise<void>((resolve,reject)=>{
    const clear = () => { clearTimeout(timer);video.removeEventListener(type,ready);video.removeEventListener("error",fail); };
    const ready = () => { clear();resolve(); };
    const fail = () => { clear();reject(new Error("The finished film could not be sampled.")); };
    const timer = setTimeout(fail,8000);
    video.addEventListener(type,ready,{once:true});
    video.addEventListener("error",fail,{once:true});
    start();
  });
}

/** The studio stitcher produces a playable film URL before this optional check. */
export async function checkJoinedHooks(url:string, plan:HookPlan, words:Word[], review:Reviewer, sceneStarts: number[] = [0]): Promise<HookReport> {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  const canvas = document.createElement("canvas");
  canvas.width = 400;canvas.height = 226;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Video stills are unavailable.");
  try {
    await mediaEvent(video,"loadeddata",()=>{video.src=url;video.load();});
    if (!Number.isFinite(video.duration) || video.duration<=0) throw new Error("Video timing is unavailable.");
    const duration = video.duration, opening = plan.selected;
    const heardAt = (start:number,end:number)=>words.filter(word=>word.end>start && word.start<end).map(word=>word.word).join(" ");
    const points: HookPoint[] = [
      {role:"opening",start:0,end:Math.min(5,duration),scene:0,planned:opening.firstFrame + ". " + opening.timedVisualBeats.map(beat=>beat.visual).join("; "),
        spoken:heardAt(0,5),stillPaths:[],...(opening.openingNarration && !includesHookPhrase(words.filter(word=>word.end<=5).map(word=>word.word).join(" "),opening.openingNarration)
          ? {timingIssue:"The saved timing could not verify the opening line inside five seconds."} : {})},
      {role:"bridge",start:Math.min(5,duration-.01),end:Math.min(15,duration),scene:0,planned:opening.transition,spoken:heardAt(5,15),stillPaths:[]},
      {role:"payoff",start:Math.max(0,duration-8),end:duration,scene:0,planned:opening.promisedPayoff,spoken:heardAt(duration-8,duration),stillPaths:[]},
    ];
    for (const point of points) {
      point.scene = sceneStarts.reduce((matched,second,i)=>second<=point.start ? i : matched,0);
      const count = point.role==="opening" ? 6 : 2;
      for (let i=0;i<count;i++) {
        const time = point.start + (point.end-point.start)*i/count;
        if (Math.abs(video.currentTime-time)>.001) await mediaEvent(video,"seeked",()=>{video.currentTime=time;});
        ctx.drawImage(video,0,0,canvas.width,canvas.height);
        point.stillPaths.push(canvas.toDataURL("image/jpeg",.52));
      }
    }
    const ratings = await review(points);
    if (ratings.length!==points.length) throw new Error("The hook check was incomplete.");
    const graded = points.map((point,i)=>reviewHookPoint(point,ratings[i].ratings,ratings[i].checks));
    const weak = graded.filter(point=>point.status==="weak").length;
    return {status:weak?"weak":"passed",openingScore:opening.score,points:graded,
      summary:weak ? `${weak} hook points could use a revision.` : "The opening, bridge and payoff passed."};
  } finally {
    video.removeAttribute("src");video.load();
  }
}
