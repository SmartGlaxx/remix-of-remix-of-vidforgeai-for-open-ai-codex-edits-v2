import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { hookTokens, reviewHookPoint } from "./hookIntelligence.ts";

const runCommand = promisify(execFile);

export const hookReviewBatchSize = 4;

function timeline(scenes, durations) {
  let offset = 0;
  return scenes.map((scene, index) => {
    const start = offset;
    offset += durations[index];
    const audioOffset = scene.board_timing?.audioOffset ?? scene.passage_timing?.audioOffset ?? scene.data_timing?.audioOffset ?? 0;
    const source = scene.wordTimings ?? [];
    const words = source.filter(word=>Number.isFinite(word.start) && Number.isFinite(word.end))
      .map(word=>({ word:word.word, start:start+audioOffset+word.start, end:start+audioOffset+word.end }));
    return { index, start, end:offset, chapter:scene.chapterIndex ?? 0, words };
  });
}

function anchorAt(words, anchor, start, end) {
  const phrase = hookTokens(anchor);
  if (!phrase.length) return undefined;
  const tokens = words.filter(word=>word.start>=start && word.end<=end)
    .flatMap(word=>hookTokens(word.word ?? "").map(token=>({ ...word, token })));
  const at = tokens.findIndex((_,i)=>phrase.every((token,j)=>tokens[i+j]?.token===token));
  return at===-1 ? undefined : { start:tokens[at].start, end:tokens[at+phrase.length-1].end };
}

export function hookWindows(plan, scenes, durations, filmSeconds) {
  const clips = timeline(scenes,durations);
  const words = clips.flatMap(clip=>clip.words);
  const points = [];
  const add = (role, start, end, planned, timingIssue) => {
    const from = Math.max(0, Math.min(start, filmSeconds - .01));
    const to = Math.min(filmSeconds, Math.max(from + .01,end));
    const heard = words.filter(word=>word.end>from && word.start<to).map(word=>word.word).join(" ");
    points.push({ role, start:from, end:to, scene:(clips.find(clip=>clip.end>from)?.index ?? 0), planned,
      spoken:heard, stillPaths:[], ...(timingIssue ? {timingIssue} : {}) });
  };
  const opening = plan.selected;
  const line = anchorAt(words,opening.openingNarration,0,filmSeconds);
  const openingIssue = opening.openingNarration && (!line || line.end > 5)
    ? line ? "The opening line finished after five seconds." : "Saved word timing could not verify the spoken opening."
    : undefined;
  add("opening",0,5,opening.firstFrame + ". " + opening.timedVisualBeats.map(beat=>beat.visual).join("; "),openingIssue);
  add("bridge",5,15,plan.retention?.bridge ?? opening.transition, filmSeconds<=5 ? "The export ends before the bridge." : undefined);
  const chapters = [...new Set(clips.map(clip=>clip.chapter))];
  if (chapters.length > 1) {
    for (const [i, chapter] of chapters.slice(1).entries()) {
      const boundary = clips.find(clip=>clip.chapter===chapter).start;
      add("handoff",boundary-2,boundary+2,plan.retention?.chapterHooks[i] ?? "The ending points forward into the next chapter.");
    }
    for (const loop of plan.retention?.openLoops ?? []) {
      const section = clips.filter(clip=>clip.chapter===loop.chapterIndex);
      const start = section[0]?.start ?? 0, end = section.at(-1)?.end ?? filmSeconds;
      const closing = anchorAt(words,loop.spokenAnchor,start,end);
      add("loop",closing ? closing.start-2 : Math.max(start,end-6),closing ? closing.end+2 : end,
        `${loop.setup} — ${loop.resolution}`,closing ? undefined : "The planned resolution phrase was not found in this chapter's timing.");
    }
  }
  const payoff = anchorAt(words,opening.payoffAnchor,Math.min(5, filmSeconds),filmSeconds);
  const lastSpeech = words.at(-1)?.end ?? filmSeconds;
  add("payoff",payoff ? payoff.start-2 : Math.max(0,lastSpeech-8),payoff ? payoff.end+3 : lastSpeech,
    opening.promisedPayoff, !words.length ? "Saved word timing could not verify the payoff." : undefined);
  return points;
}

export function hookStillTimes(point) {
  const count = point.role === "opening" ? 6 : 2;
  return Array.from({ length:count },(_,i)=>point.start+(point.end-point.start)*i/count);
}

export async function reviewFinishedHooks({ plan, scenes, durations, filmSeconds, source, dir, prefix, upload, review, points = hookWindows(plan, scenes, durations, filmSeconds) }) {
  const grades = [];
  for (let from=0;from<points.length;from+=hookReviewBatchSize) {
    const batch = points.slice(from,from+hookReviewBatchSize);
    for (const [i,point] of batch.entries()) {
      const times = hookStillTimes(point);
      for (const [j,timestamp] of times.entries()) {
        const name = `hook-${from+i}-${j}.jpg`;
        const local = join(dir,name);
        await runCommand("ffmpeg",["-v","error","-y","-ss",String(timestamp),"-i",source,"-frames:v","1","-vf","scale=480:-2","-q:v","5",local],{timeout:10_000});
        const path = `${prefix}/${name}`;
        await upload(path,await readFile(local));
        point.stillPaths.push(path);
      }
    }
    const rated = await review(batch,from / hookReviewBatchSize);
    if (!Array.isArray(rated) || rated.length !== batch.length) throw new Error("Incomplete hook video review.");
    for (const [i,point] of batch.entries()) grades.push(reviewHookPoint(point,rated[i].ratings,rated[i].checks));
  }
  const weak = grades.filter(point=>point.status==="weak").length;
  return { status:weak ? "weak" : "passed", openingScore:plan.selected.score, points:grades,
    summary:weak ? `${weak} of ${grades.length} hook points could use a revision.` : `All ${grades.length} hook points passed.` };
}

export async function finishHookCheck({ plan, record, run, onError = () => {} }) {
  if (!plan) return;
  try {
    await record(await run());
  } catch (error) {
    onError(error);
    await record({status:"unavailable",openingScore:plan.selected.score,points:[],summary:"The hook check could not finish. Your video is ready."}).catch(()=>{});
  }
}
