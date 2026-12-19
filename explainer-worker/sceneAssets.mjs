export function sceneVoice(job,scene) {
  return [scene.direction?.voice,job.voice].find(v=>typeof v==="string" && /^eleven_[A-Za-z0-9_-]{1,100}$/.test(v)) ?? "eleven_default";
}

export function speechRequest(job,part,scene=part) {
  if(part.job_id) throw Error("Saved speech request is paused. Confirm its status before replacing it with ElevenLabs.");
  return {...(job.format === "whiteboard" ? {word_timing:true} : {}),text:part.line,voice:sceneVoice(job,scene),emotion:scene.direction?.emotion ?? job.voice_emotion ?? undefined};
}

// One durable operation field protects a bounded batch of billable submissions.
// Save each receipt and its remaining ambiguous requests together, in completion order.
async function runBatch(tasks, scenes, save, operation) {
  const pending = new Set(tasks.filter(task => task.billable).map(task => task.label));
  const marker = () => pending.size ? [...pending].join(", ") : null;
  let checkpoint = Promise.resolve();

  async function dispatch() {
    const results = await Promise.allSettled(tasks.map(async task => {
      const patch = await task.request();
      checkpoint = checkpoint.then(async () => {
        Object.assign(task.scene, patch);
        pending.delete(task.label);
        await save({ scenes, operation: marker() });
      });
      await checkpoint;
    }));
    const failed = results.find(result => result.status === "rejected");
    if (failed) throw failed.reason;
  }

  if (pending.size) await operation(marker(), dispatch);
  else await dispatch();
}

export async function prepareSceneAssets({ scenes, lockArtwork = false, data = false, comic, image, speech, save, operation, wait }) {
  const tasks = [];
  function imageTask(scene, number, secondPanel) {
    return {
      scene, billable: true, label: (secondPanel ? "Panel " : "Image ") + number,
      async request() {
        const { image_url } = await image(scene, secondPanel);
        if (!image_url) throw new Error("Missing illustration for scene " + number);
        return secondPanel ? { endImage: image_url } : { image: image_url };
      },
    };
  }
  function speechTask(scene, number, parent) {
    return {
      scene, billable: !scene.job_id, label: "Voice " + number,
      async request() {
        const result = parent ? await speech(scene, parent) : await speech(scene);
        if (result.audio_url) return {
          audio: result.audio_url,
          ...(Array.isArray(result.wordTimings) ? { wordTimings:result.wordTimings } : {}),
          ...(typeof result.srt === "string" ? { srt:result.srt } : {}),
        };
        if (!result.job_id) throw new Error("Missing narration for scene " + number);
        return { job_id: result.job_id, endpoint_id: result.endpoint_id ?? scene.endpoint_id };
      },
    };
  }
  // Keep separate receipts for narration on either side of a visual cue. The
  // decoder measures the prefix duration, so no word-rate estimate is needed.
  function voices(scene, number) {
    if (scene.direction?.sound==="silence" || scene.audio || scene.saved) return [];
    const phrase = scene.dataBeat?.cue_phrase;
    const split = data && phrase ? scene.line.indexOf(phrase) : -1;
    if (split > 0 && scene.line.slice(0,split).trim() && !scene.job_id) {
      scene.voiceParts ??= [
        {line:scene.line.slice(0,split).trim()},
        {line:scene.line.slice(split).trim()},
      ];
    }
    if (!scene.voiceParts) return [speechTask(scene, number)];
    return scene.voiceParts.flatMap((part,i) =>
      part.audio ? [] : [speechTask(part, number + "." + (i+1), scene)]);
  }
  const first = scenes[0];
  if (lockArtwork && first && !first.saved && !first.image && !first.image_url) {
    await runBatch([imageTask(first, 1, false)], scenes, save, operation);
  }
  for (const [index, scene] of scenes.entries()) {
    if (scene.saved) continue;
    const number = index + 1;
    scene.image ??= scene.image_url;
    const shared = scene.boardRange ?? scene.cameraRange;
    if ((!shared || shared.source===index) && !scene.image && !scene.technical && !(data && scene.chart?.series?.length)) tasks.push(imageTask(scene, number, false));
    tasks.push(...voices(scene, number));
    if (comic && !scene.endImage) tasks.push(imageTask(scene, number, true));
  }
  async function run(tasks) {
    const concurrency = 4;
    for (let i = 0; i < tasks.length; i += concurrency) {
      await runBatch(tasks.slice(i, i + concurrency), scenes, save, operation);
    }
  }
  await run(tasks);
  for (const [i,scene] of scenes.entries()) {
    const shared = scene.boardRange ?? scene.cameraRange;
    if (!scene.saved && !scene.image && shared && shared.source<i) {
      scene.image = scenes[shared.source].image;
      if(!scene.image)throw new Error("Missing shared scene illustration");
      await save({scenes,operation:null});
    }
  }
  for (;;) {
    const polls = scenes.flatMap((scene, i) => voices(scene, i + 1));
    if (!polls.length) {
      // The renderer consumes each part. audio remains the first URL for
      // compatibility with asset checks on resumed jobs.
      const completed = scenes.filter(scene => !scene.audio && scene.voiceParts?.every(part=>part.audio));
      for (const scene of completed) scene.audio = scene.voiceParts[0].audio;
      if (completed.length) await save({scenes, operation:null});
      return;
    }
    await wait(3000);
    await run(polls);
  }
}
