import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { hookTokens } from "./hookIntelligence.ts";
import { finishHookCheck, hookWindows, reviewFinishedHooks } from "./hookCheck.mjs";

const runCommand = promisify(execFile);

function hookChapterStarts(anchors, words, filmSeconds) {
  const starts = [{chapter:0,time:0}];
  const tokens = words.flatMap(word=>hookTokens(word.word).map(token=>({token,start:word.start})));
  let from = 1;
  for (const [i,anchor] of (anchors ?? []).entries()) {
    const phrase = hookTokens(anchor);
    if (!phrase.length) continue;
    const start = tokens.findIndex((token,index)=>index>=from && token.start>starts.at(-1).time &&
      token.start<filmSeconds && phrase.every((word,offset)=>tokens[index+offset]?.token===word));
    if (start !== -1) { starts.push({chapter:i+1,time:tokens[start].start}); from = start+phrase.length; }
  }
  return starts;
}

export function joinedHookWindows(plan, words, clipWords, filmSeconds, clipSeconds, clipChapters) {
  let nextWord = 0;
  let clipStart = 0;
  const hasClipTimeline = clipSeconds?.length && clipSeconds.every(seconds=>Number.isFinite(seconds) && seconds>0);
  const total = hasClipTimeline ? clipSeconds.reduce((sum,seconds)=>sum+seconds,0) : filmSeconds;
  const starts = hasClipTimeline ? clipSeconds.map(seconds=>{
    const time = clipStart;
    clipStart += seconds*filmSeconds/total;
    return time;
  }) : clipWords.map((count,i)=>{
    const time = i === 0 ? 0 : words[nextWord]?.start ?? Infinity;
    nextWord += count;
    return time;
  });
  const plannedChapters = hookChapterStarts(plan.chapterAnchors,words,filmSeconds);
  const timeline = plannedChapters.length < 2 && hasClipTimeline && clipChapters?.length === starts.length
    ? starts.map((time,index)=>({chapter:clipChapters[index],time}))
    : plannedChapters;
  const durations = timeline.map(({time},i)=>(timeline[i+1]?.time ?? filmSeconds)-time);
  let wordIndex = 0;
  const scenes = timeline.map(({chapter,time},i)=>{
    const local = [];
    while (wordIndex<words.length && words[wordIndex].start<time+durations[i]) {
      const word = words[wordIndex++];
      local.push({...word,start:word.start-time,end:word.end-time});
    }
    return {chapterIndex:chapter,wordTimings:local};
  });
  return hookWindows(plan,scenes,durations,filmSeconds).map(point=>{
    const focus = ["payoff","handoff","loop"].includes(point.role) ? Math.min(point.end,point.start+2) : point.start;
    const scene = starts.reduce((previous,second,i)=>second<=focus ? i : previous,0);
    return {...point,scene};
  });
}

async function downloadFilm(url, local, send) {
  const maxBytes = 1024 ** 3;
  const response = await send(url,{redirect:"error",signal:AbortSignal.timeout(120000)});
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxBytes) {
    throw new Error("Could not read the joined MP4.");
  }
  let received = 0;
  const sizeLimit = new Transform({
    transform(chunk, _encoding, next) {
      received += chunk.length;
      if (received > maxBytes) next(new Error("The joined film is too large to review."));
      else next(null,chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body),sizeLimit,createWriteStream(local));
}

export async function workJoinedHook(job, token, bridge, send = fetch) {
  const request = (action, body = {}) => bridge({action,id:job.id,token,...body},AbortSignal.timeout(35000));
  const {url,clipSeconds,clipChapters,canTranscribe} = await request("joined_hook_poll");
  if (!url) return;
  const upload = async (path,bytes,type) => {
    const {url:target} = await request("joined_hook_upload",{path});
    const uploaded = await send(target,{method:"PUT",headers:{"Content-Type":type,"x-upsert":"true"},body:bytes,signal:AbortSignal.timeout(15000)});
    if (!uploaded.ok) throw new Error("The hook media failed to upload.");
  };
  await finishHookCheck({
    plan:job.hook,
    record:report=>request("joined_hook_report",{report}),
    onError:error=>console.warn("Joined film hook check unavailable",job.id,error instanceof Error ? error.name : "Error"),
    run:async ()=>{
      const dir = await mkdtemp(join(tmpdir(),"joined-hook-"));
      try {
        const source = join(dir,"film.mp4");
        await downloadFilm(url,source,send);
        const {stdout} = await runCommand("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",source],{timeout:10000});
        const seconds = Number(stdout);
        if (!(seconds>0) || !Number.isFinite(seconds)) throw new Error("The joined MP4 has no usable duration.");
        let words = job.words;
        if (!words.length && canTranscribe) {
          try {
            const {stdout:audioStream} = await runCommand("ffprobe",["-v","error","-select_streams","a:0","-show_entries","stream=index","-of","csv=p=0",source],{timeout:10000});
            if (audioStream.trim()) {
              const localAudio = join(dir,"hook-audio.mp3");
              const audioPath = `${job.owner_id}/${job.id}/hook-audio.mp3`;
              await runCommand("ffmpeg",["-v","error","-y","-i",source,"-map","0:a:0","-vn","-ac","1","-ar","16000","-b:a","24k",localAudio],{timeout:45000});
              await upload(audioPath,await readFile(localAudio),"audio/mpeg");
              const transcript = await bridge({action:"joined_hook_transcript",id:job.id,token,path:audioPath},AbortSignal.timeout(125000));
              words = transcript.words ?? [];
            }
          } catch { /* Visual grading still works when speech could not be verified. */ }
        }
        return await reviewFinishedHooks({
          plan:job.hook,points:joinedHookWindows(job.hook,words,job.clip_words,seconds,clipSeconds,clipChapters),
          source,dir,prefix:`${job.owner_id}/${job.id}`,
          upload:(path,bytes)=>upload(path,bytes,"image/jpeg"),
          review:async (points,batch)=>(await request("joined_hook_review",{points,batch})).reviews,
        });
      } finally {
        await rm(dir,{recursive:true,force:true});
      }
    },
  });
}
