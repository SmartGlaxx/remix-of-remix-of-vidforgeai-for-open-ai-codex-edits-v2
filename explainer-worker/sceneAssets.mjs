import { assignNarrationPassage, narrationPassages, restoreNarrationPassages } from "./narrationPassages.mjs";

export function sceneVoice(job,scene) {
  return [scene.direction?.voice,job.voice].find(v=>typeof v==="string" && /^eleven_[A-Za-z0-9_-]{1,100}$/.test(v)) ?? "eleven_default";
}

export function speechRequest(job,part,scene=part,continuous=false) {
  if(part.job_id) throw Error("Saved speech request is paused. Confirm its status before replacing it with ElevenLabs.");
  return {...((continuous || ["whiteboard","data"].includes(job.format)) ? {word_timing:true} : {}),text:part.line,voice:sceneVoice(job,scene),emotion:scene.direction?.emotion ?? job.voice_emotion ?? undefined};
}

export function retakeNarrationScene(scene, edit) {
  const { audio_start, audio_end, passage_audio, ...original } = scene;
  return {
    ...original,
    line: edit.line ?? scene.line,
    direction: { ...scene.direction, emotion: edit.emotion },
  };
}

const sharedRange = scene => scene.boardRange ?? scene.cameraRange;

export function assetConcurrency(value) {
  const count = String(value ?? "").trim() ? Number(value) : NaN;
  return Number.isFinite(count) ? Math.max(1, Math.min(8, Math.trunc(count))) : 4;
}

export async function prepareSceneAssets({
  scenes, lockArtwork = false, data = false, comic, image, speech, saveScene, operation, wait,
  continuousNarration = false, voiceKey, imageConcurrency, speechConcurrency,
}) {
  // Both queues share one operation marker. Serialize intent and result writes
  // so neither lane can clear work still outstanding in the other.
  const pending = new Set();
  const marker = exclude => [...pending].filter(label => label !== exclude).join(", ") || null;
  let stopped = false, firstError, checkpoint = Promise.resolve();

  function stop(error) {
    if (!stopped) firstError = error;
    stopped = true;
  }

  function serialize(fn) {
    const current = checkpoint.then(fn);
    // An unsuccessful checkpoint stops new dispatch. Already-started
    // requests can still save their results if this worker holds the lease.
    checkpoint = current.catch(stop);
    return current;
  }

  const saveCheckpoint = (index, patch) => serialize(() => saveScene(index, patch));

  async function runTask(task) {
    let request;
    function dispatch() {
      request = task.request();
      // Record the first rejection even if this slot is still releasing the
      // intent lock, and attach the handler before another slot can dispatch.
      void request.catch(stop);
    }

    if (task.billable) {
      await serialize(async () => {
        if (stopped) return;
        pending.add(task.label);
        try {
          await operation(marker(), async () => {
            if (!stopped) dispatch();
          });
        } finally {
          if (!request) pending.delete(task.label);
        }
        if (!request) {
          // A sibling failed during the intent write. This request never left
          // the worker, so clear just its reserved label from durable state.
          await saveScene(task.index, {}, { operation: marker() });
        }
      });
    } else if (!stopped) {
      dispatch();
    }
    if (!request) return;

    const patch = await request;
    await serialize(async () => {
      // Persist the proposed parts first so a failed save cannot leak an
      // uncheckpointed update through a sibling's whole voiceParts patch.
      const saved = task.part ? { voiceParts: scenes[task.index].voiceParts.map(part =>
        part === task.scene ? { ...part, ...patch } : part) } : patch;
      await saveScene(task.index, saved, { operation: marker(task.label) });
      Object.assign(task.scene, patch);
      pending.delete(task.label);
      if (patch.image) {
        for (const [i, scene] of scenes.entries()) {
          if (i > task.index && sharedRange(scene)?.source === task.index && !scene.saved && !scene.image) {
            await saveScene(i, { image: patch.image });
            scene.image = patch.image;
          }
        }
      }
    });
    if (patch.passageRecording) await assignNarrationPassage(patch.passageRecording, scenes, saveCheckpoint);
  }

  async function runPool(tasks, concurrency) {
    let next = 0;
    async function runSlot() {
      while (!stopped && next < tasks.length) {
        try {
          await runTask(tasks[next++]);
        } catch (error) {
          stop(error);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, runSlot));
  }

  function imageTask(scene, number, secondPanel) {
    return {
      scene, index: number - 1, billable: true, label: (secondPanel ? "Panel " : "Image ") + number,
      async request() {
        const { image_url } = await image(scene, secondPanel);
        if (!image_url) throw new Error("Missing illustration for scene " + number);
        return secondPanel ? { endImage: image_url } : { image: image_url };
      },
    };
  }
  function speechTask(scene, number, parent) {
    return {
      scene, index: parseInt(number, 10) - 1, part: !!parent, billable: !scene.job_id, label: "Voice " + number,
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
  // New narration returns word timing in one recording. Resume older split
  // receipts in place so an existing paid prefix is never synthesized again.
  function voices(scene, number) {
    if (scene.direction?.sound==="silence" || scene.audio || scene.saved) return [];
    if (!scene.voiceParts?.length) return [speechTask(scene, number)];
    return scene.voiceParts.flatMap((part,i) =>
      part.audio ? [] : [speechTask(part, number + "." + (i+1), scene)]);
  }
  function passageTask(group) {
    const index = group.indices[0], scene = scenes[index];
    return {
      scene, index, billable: true, label: "Passage " + (index + 1),
      async request() {
        const { audio_url, wordTimings } = await speech({ line: group.text }, scene, true);
        if (!audio_url) throw new Error("No audio was returned for the narration passage.");
        return { passageRecording: {
          indices: group.indices, lines: group.lines, audio: audio_url,
          wordTimings: Array.isArray(wordTimings) ? wordTimings : [],
        } };
      },
    };
  }

  async function runImages() {
    const first = scenes[0];
    if (lockArtwork && first && !first.saved && !first.image) {
      await runPool([imageTask(first, 1, false)], 1);
    }
    if (stopped) return;
    const imageTasks = [];
    for (const [index, scene] of scenes.entries()) {
      if (scene.saved) continue;
      const range = sharedRange(scene);
      if ((!range || range.source === index) && !scene.image && !scene.technical && !(data && scene.chart?.series?.length)) {
        imageTasks.push(imageTask(scene, index + 1, false));
      }
      if (comic && !scene.endImage) imageTasks.push(imageTask(scene, index + 1, true));
    }
    await runPool(imageTasks, assetConcurrency(imageConcurrency));
    if (stopped) return;
    // Propagate an image from an earlier attempt that already saved its source.
    for (const [i, scene] of scenes.entries()) {
      const source = sharedRange(scene)?.source;
      if (stopped) return;
      if (!scene.saved && !scene.image && source < i) {
        const image = scenes[source].image;
        if (!image) throw new Error("Missing shared scene illustration");
        await saveCheckpoint(i, { image });
        scene.image = image;
      }
    }
  }

  async function runSpeech() {
    if (continuousNarration) await restoreNarrationPassages(scenes, saveCheckpoint);
    if (stopped) return;
    const groups = continuousNarration ? narrationPassages(scenes, voiceKey) : [];
    const covered = new Set(groups.flatMap(group => group.indices));
    const speechTasks = [
      ...groups.map(passageTask),
      ...scenes.flatMap((scene, i) => covered.has(i) ? [] : voices(scene, i + 1)),
    ];
    const concurrency = assetConcurrency(speechConcurrency);
    await runPool(speechTasks, concurrency);
    while (!stopped) {
      const polls = scenes.flatMap((scene, i) => voices(scene, i + 1));
      if (!polls.length) {
        // The renderer consumes each part. audio remains the first URL for
        // compatibility with asset checks on resumed jobs.
        for (const [i, scene] of scenes.entries()) {
          if (stopped) return;
          if (scene.audio || !scene.voiceParts?.length || !scene.voiceParts.every(part => part.audio)) continue;
          await saveCheckpoint(i, { audio: scene.voiceParts[0].audio });
          scene.audio = scene.voiceParts[0].audio;
        }
        return;
      }
      await wait(3000);
      await runPool(polls, concurrency);
    }
  }

  for (const scene of scenes) {
    if (!scene.saved) scene.image ??= scene.image_url;
  }
  await Promise.allSettled([runImages().catch(stop), runSpeech().catch(stop)]);
  if (stopped) throw firstError;
}
