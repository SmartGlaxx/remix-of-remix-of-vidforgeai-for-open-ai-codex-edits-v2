import { boardCueWindows, type BoardLetteringSweep, type BoardTimeline } from "./boardTimeline";
import { spokenTokens, type BoardCue, type NarrationWord } from "../../../supabase/functions/_shared/whiteboardCues";
import type { BoardLetteringArtwork } from "./boardLettering";
import type { BoardPoint } from "./boardGeometry";

type Window = { start: number; end: number };
type ArtworkSweep = Window & { region: BoardPoint[]; left: number; right: number; y: number };
export type WhiteboardSweepPlan = {
  from: number; to: number; sweeps: ArtworkSweep[];
  revealSeconds: number; lineCount: number; compressed: boolean; alignmentFallback: boolean;
};

type SweepOptions = {
  line: string; words?: NarrationWord[]; srt?: string; cues?: BoardCue[];
  range?: { from: number; to: number }; title?: BoardLetteringArtwork;
  start: number; end: number; duration: number;
};

// Partition the image at the authored focus points. Regions cover the full
// board without requiring pixel walkers or contour extraction.
function focusRegion(rect: BoardPoint[], target: BoardPoint, others: BoardPoint[]) {
  let polygon = rect;
  for (const peer of others) {
    if (peer === target) continue;
    const dx = peer.x-target.x, dy = peer.y-target.y;
    const offset = (peer.x**2+peer.y**2-target.x**2-target.y**2)/2;
    const side = ({x,y}:BoardPoint) => x*dx+y*dy-offset;
    polygon = polygon.flatMap((a, index) => {
      const b = polygon[(index+1)%polygon.length], da = side(a), db = side(b);
      const result = da <= 0 ? [a] : [];
      if ((da <= 0) !== (db <= 0)) {
        const u = da/(da-db);
        result.push({x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u});
      }
      return result;
    });
  }
  return polygon;
}

function schedule(windows: (Window | undefined)[], start: number, end: number, lengths: number[], gap = 0): BoardLetteringSweep[] {
  const step = (end-start)/windows.length;
  // Reserve a small, proportionally sized slot for later lines if a legacy
  // cue is missing or two words share the same alignment timestamp.
  const reserve = Math.min(step/3,.08);
  let previousEnd = start;
  return windows.map((window,i) => {
    const ceiling = end-(windows.length-i-1)*reserve;
    const earliest = Math.min(ceiling-reserve,previousEnd+(i ? gap : 0));
    const deadline = Math.min(ceiling,Math.max(earliest+reserve,window?.end ?? start+(i+1)*step));
    const begin = Math.min(deadline-reserve,Math.max(earliest,window ? window.start-.12 : start+i*step));
    const finish = Math.min(deadline,begin+lengths[i]);
    const liftStart = i ? Math.max(previousEnd,begin-gap) : begin;
    previousEnd = finish;
    return {liftStart,start:begin,end:finish};
  });
}

export function planWhiteboardSweeps({line,words,srt,cues = [],range,title,start,end,duration}: SweepOptions): BoardTimeline {
  const from = range?.from ?? 0, to = range?.to ?? 1;
  const available = Math.max(0,end-start);
  const tokens = spokenTokens(line);
  const estimate = tokens.map((word,i) => ({word,start:i*available/tokens.length,end:(i+1)*available/tokens.length}));
  const artCues = cues.length ? cues : [{phrase:tokens.slice(0,6).join(" "),subject:"Artwork",focus:[.5,.5]} satisfies BoardCue];
  let alignmentFallback = false;
  const align = (items:BoardCue[]) => {
    const spoken = boardCueWindows(items,words,srt);
    const estimated = boardCueWindows(items,estimate);
    return items.map((cue,i) => {
      const match = spoken[i];
      const window = match ?? estimated[i];
      if ((!words?.length || !match) && cue.phrase) alignmentFallback = true;
      return window ? {start:start+window.start,end:start+window.end} : undefined;
    });
  };
  const focus = artCues.map(({focus:[x,y]}) => ({x:from+(to-from)*Math.max(.001,Math.min(.999,x)),y}));
  if (new Set(focus.map(({x,y})=>`${x},${y}`)).size !== focus.length) {
    focus.forEach((point,i) => { point.x = from+(to-from)*(i+.5)/focus.length; });
  }
  const rect = [{x:from,y:0},{x:to,y:0},{x:to,y:1},{x:from,y:1}];
  const artworkWindows = align(artCues);
  const sweeps = available > 0 ? schedule(artworkWindows,start,end,artCues.map(()=>1.2)).map((window,i) => {
    const region = focusRegion(rect,focus[i],focus);
    return {...window,region,left:Math.min(...region.map(p=>p.x)),right:Math.max(...region.map(p=>p.x)),y:focus[i].y};
  }) : [];

  let lettering: BoardTimeline["lettering"];
  if (title && (title.heading.from < from || title.heading.from < to && !available)) lettering = {initial:true};
  else if (title && title.heading.from < to) {
    const lineCues = title.lines.map(row => ({phrase:row.text,subject:"Lettering",focus:[0,0]} satisfies BoardCue));
    const matches = align(lineCues);
    const lengths = title.lines.map(row => Math.min(1.2,.6+row.text.length*.015));
    const firstCue = artworkWindows.find(Boolean);
    const captionStart = Math.min(end-Math.min(available,.12),Math.max(start,(firstCue?.start ?? start)-.12));
    const fallbackStep = Math.min((end-captionStart)/title.lines.length,1.2);
    const windows = matches.map((match,i) => match ?? ({start:captionStart+i*fallbackStep,end:captionStart+(i+1)*fallbackStep}));
    lettering = {initial:false,sweeps:schedule(windows,start,end,lengths,Math.min(.045,available/(title.lines.length*8)))};
  }
  const active = [...sweeps,...(lettering?.sweeps ?? [])];
  const revealSeconds = active.length ? Math.max(...active.map(window=>window.end))-start : 0;
  return {
    initial:[], marks:[], duration, exit:to === 1, lettering,
    artworkSweeps:{from,to,sweeps,revealSeconds,lineCount:lettering?.sweeps?.length ?? 0,alignmentFallback,
      compressed:active.some(window=>window.end-window.start < .6)},
  };
}
