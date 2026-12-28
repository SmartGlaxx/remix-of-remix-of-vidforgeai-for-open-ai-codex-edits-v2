import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { finishHookCheck, hookWindows, reviewFinishedHooks } from "./hookCheck.mjs";

const runCommand = promisify(execFile);

export function joinedHookWindows(plan, words, clipWords, filmSeconds) {
  const points = hookWindows(plan,[{wordTimings:words}],[filmSeconds],filmSeconds);
  let nextWord = 0;
  const sceneStarts = clipWords.map((count,i)=>{
    const start = i === 0 ? 0 : words[nextWord]?.start ?? Infinity;
    nextWord += count;
    return start;
  });
  return points.map(point=>{
    const focusTime = point.role === "payoff" ? Math.min(point.end,point.start+2) : point.start;
    const scene = sceneStarts.reduce((previous,second,i)=>second<=focusTime ? i : previous,0);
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
  const {url} = await request("joined_hook_poll");
  if (!url) return;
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
        return await reviewFinishedHooks({
          plan:job.hook,points:joinedHookWindows(job.hook,job.words,job.clip_words,seconds),
          source,dir,prefix:`${job.owner_id}/${job.id}`,
          upload:async (path,bytes)=>{
            const {url:target} = await request("joined_hook_upload",{path});
            const uploaded = await send(target,{method:"PUT",headers:{"Content-Type":"image/jpeg","x-upsert":"true"},body:bytes,signal:AbortSignal.timeout(15000)});
            if (!uploaded.ok) throw new Error("The joined hook still failed to upload.");
          },
          review:async points=>(await request("joined_hook_review",{points})).reviews,
        });
      } finally {
        await rm(dir,{recursive:true,force:true});
      }
    },
  });
}
