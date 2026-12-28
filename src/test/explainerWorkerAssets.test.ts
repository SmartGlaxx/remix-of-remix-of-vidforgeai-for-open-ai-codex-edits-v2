import { describe, expect, it, vi } from "vitest";
import { assetConcurrency, prepareSceneAssets, speechRequest } from "../../explainer-worker/sceneAssets.mjs";
import { retrySave, reuseStoredClip } from "../../explainer-worker/durableSave.mjs";

type SharedRange = { source: number; from: number; to: number };
type Scene = { line: string; chapterIndex?: number; boardRange?: SharedRange; cameraRange?: SharedRange; image?: string; endImage?: string; job_id?: string; audio?: string; saved?: boolean; technical?: object };
function setup(scenes: Scene[]) {
  let stored = structuredClone(scenes), marker: string | null = null;
  const operations: string[] = [];
  // The store only ever receives one scene's finished item, like the real save step.
  const save = vi.fn(async (index: number, patch: Partial<Scene>, extra?: { operation?: string | null }) => {
    stored[index] = { ...stored[index], ...structuredClone(patch) };
    if (extra && "operation" in extra) marker = extra.operation ?? null;
  });
  return {
    scenes, comic: false, save, saveScene: save,
    operation: async <T,>(label: string, fn: () => Promise<T>) => {
      marker = label;
      operations.push(label);
      return await fn();
    },
    operations, stored: () => stored, marker: () => marker,
    image: vi.fn(async (s: Scene, second: boolean) => ({ image_url: s.line + (second ? "-end" : "-start") })),
    speech: vi.fn(async (s: Scene) => ({ audio_url: s.line + "-voice" })),
    wait: vi.fn(async () => {}),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
const sceneList = (length: number) => Array.from({ length }, (_, i) => ({ line: String(i + 1) }));

describe("explainer worker asset preparation", () => {
  it("defaults to four image and four voice slots with durable intent before every call", async () => {
    const job = setup(sceneList(6));
    const hold = deferred<void>();
    job.image.mockImplementation(async scene => {
      expect(job.marker()?.split(", ")).toContain("Image " + scene.line);
      await hold.promise;
      return { image_url: "image" };
    });
    job.speech.mockImplementation(async scene => {
      expect(job.marker()?.split(", ")).toContain("Voice " + scene.line);
      await hold.promise;
      return { audio_url: "audio" };
    });
    const running = prepareSceneAssets(job);
    await vi.waitFor(() => {
      expect(job.image).toHaveBeenCalledTimes(4);
      expect(job.speech).toHaveBeenCalledTimes(4);
    });
    expect(job.marker()?.split(", ")).toHaveLength(8);
    hold.resolve();
    await running;
    expect(job.save).toHaveBeenCalledTimes(12);
    expect(job.marker()).toBeNull();
    expect(job.stored().every(scene => scene.image && scene.audio)).toBe(true);
  });

  it.each([
    [undefined, 4], ["", 4], ["invalid", 4], ["6", 6], [8, 8], [200, 8], [0, 1], [2.9, 2],
  ])("normalizes asset concurrency %s to %s", (value, expected) => {
    expect(assetConcurrency(value)).toBe(expected);
  });

  it.each(["image", "speech"] as const)("refills the %s queue after the fast slot checkpoints while slot one waits", async lane => {
    const job = setup(sceneList(3));
    const first = deferred<void>(), second = deferred<void>(), checkpoint = deferred<void>();
    const isImage = lane === "image";
    const make = async (scene: Scene) => {
      if (scene.line === "1") await first.promise;
      if (scene.line === "2") await second.promise;
      if (scene.line === "3") {
        expect(job.stored()[1][isImage ? "image" : "audio"]).toBeTruthy();
        expect(job.stored()[0][isImage ? "image" : "audio"]).toBeUndefined();
      }
      return scene.line;
    };
    if (isImage) job.image.mockImplementation(async scene => ({ image_url: await make(scene) }));
    else job.speech.mockImplementation(async scene => ({ audio_url: await make(scene) }));
    const running = prepareSceneAssets({ ...job, imageConcurrency: 2, speechConcurrency: 2,
      saveScene: async (index, patch, extra) => {
        if (index === 1 && (isImage ? patch.image : patch.audio)) await checkpoint.promise;
        await job.save(index, patch, extra);
      },
    });
    await vi.waitFor(() => expect(job[lane]).toHaveBeenCalledTimes(2));
    second.resolve();
    await vi.waitFor(() => expect(job.marker()).toContain(isImage ? "Image 2" : "Voice 2"));
    checkpoint.resolve();
    await vi.waitFor(() => expect(job[lane]).toHaveBeenCalledTimes(3));
    first.resolve();
    await running;
  });

  it.each(["image", "speech"] as const)("finishes the other queue while a %s request is stalled", async slow => {
    const job = setup(sceneList(3));
    const gate = deferred<void>();
    const fast = slow === "image" ? "speech" : "image";
    if (slow === "image") job.image.mockImplementation(async scene => {
      await gate.promise;
      return { image_url: scene.line };
    });
    else job.speech.mockImplementation(async scene => {
      await gate.promise;
      return { audio_url: scene.line };
    });
    const running = prepareSceneAssets({ ...job, imageConcurrency: 1, speechConcurrency: 1 });
    await vi.waitFor(() => expect(job[fast]).toHaveBeenCalledTimes(3));
    expect(job[slow]).toHaveBeenCalledTimes(1);
    gate.resolve();
    await running;
  });

  it("drains successful requests across both queues after the first failure and leaves the uncertain label recorded", async () => {
    const job = setup(sceneList(3));
    const lost = deferred<{ image_url: string }>();
    const valid = deferred<{ image_url: string }>();
    const voice = deferred<{ audio_url: string }>();
    job.image.mockReturnValueOnce(lost.promise).mockReturnValueOnce(valid.promise);
    job.speech.mockReturnValueOnce(voice.promise);
    const running = prepareSceneAssets({ ...job, imageConcurrency: 2, speechConcurrency: 1 });
    const failure = expect(running).rejects.toThrow("lost provider response");
    await vi.waitFor(() => {
      expect(job.image).toHaveBeenCalledTimes(2);
      expect(job.speech).toHaveBeenCalledTimes(1);
    });
    lost.reject(new Error("lost provider response"));
    valid.resolve({ image_url: "kept" });
    voice.resolve({ audio_url: "kept voice" });
    await failure;
    expect(job.marker()).toBe("Image 1");
    expect(job.image).toHaveBeenCalledTimes(2);
    expect(job.speech).toHaveBeenCalledTimes(1);
    expect(job.stored()).toEqual([
      { line: "1", audio: "kept voice" },
      { line: "2", image: "kept" },
      { line: "3" },
    ]);
  });

  it("keeps the pending label on a failed checkpoint and saves another confirmed result", async () => {
    const job = setup(sceneList(3).map(scene => ({ ...scene, audio: "saved" })));
    const first = deferred<{ image_url: string }>();
    const second = deferred<{ image_url: string }>();
    job.image.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const running = prepareSceneAssets({ ...job, imageConcurrency: 2, saveScene: async (index, patch, extra) => {
      if (index === 0) throw Object.assign(new Error("Could not save progress"), { status: 503 });
      await job.save(index, patch, extra);
    } });
    const failure = expect(running).rejects.toThrow("Could not save progress");
    await vi.waitFor(() => expect(job.image).toHaveBeenCalledTimes(2));
    first.resolve({ image_url: "uncheckpointed" });
    second.resolve({ image_url: "checkpointed" });
    await failure;
    expect(job.stored().map(scene => scene.image)).toEqual([undefined, "checkpointed", undefined]);
    expect(job.marker()).toBe("Image 1");
    expect(job.image).toHaveBeenCalledTimes(2);
  });

  it("drains in-flight results after a lease handoff without clearing labels or starting another request", async () => {
    const job = setup(sceneList(3).map(scene => ({ ...scene, audio: "saved" })));
    const gate = deferred<{ image_url: string }>();
    job.image.mockReturnValue(gate.promise);
    const saveScene = vi.fn(async () => { throw Object.assign(new Error("Lost export lease"), { status: 409 }); });
    const running = prepareSceneAssets({ ...job, imageConcurrency: 2, saveScene });
    const failure = expect(running).rejects.toThrow("Lost export lease");
    await vi.waitFor(() => expect(job.image).toHaveBeenCalledTimes(2));
    gate.resolve({ image_url: "upstream result" });
    await failure;
    expect(job.image).toHaveBeenCalledTimes(2);
    expect(saveScene).toHaveBeenCalledTimes(2);
    expect(job.marker()).toBe("Image 1, Image 2");
  });

  it("drops a reserved label if another task fails while its intent is being saved", async () => {
    const job = setup(sceneList(2).map(scene => ({ ...scene, audio: "saved" })));
    const request = deferred<{ image_url: string }>(), intent = deferred<void>();
    job.image.mockReturnValueOnce(request.promise);
    const running = prepareSceneAssets({ ...job, operation: (label, fn) => job.operation(label, async () => {
      if (label.includes("Image 2")) await intent.promise;
      return fn();
    }) });
    const failure = expect(running).rejects.toThrow("provider disconnected");
    await vi.waitFor(() => expect(job.marker()).toBe("Image 1, Image 2"));
    request.reject(new Error("provider disconnected"));
    // Let the provider rejection reach the pool before the pending write returns.
    await new Promise(resolve => setTimeout(resolve, 0));
    intent.resolve();
    await failure;
    expect(job.image).toHaveBeenCalledOnce();
    expect(job.marker()).toBe("Image 1");
  });

  it("checkpoints a new narration ID before polling and resumes it after interruption", async () => {
    const job = setup([{ line: "one", image: "saved" }]);
    const submit = vi.fn(async () => ({ job_id: "voice-123", endpoint_id: "kokoro" }));
    await expect(prepareSceneAssets({
      ...job, speech: submit,
      wait: async () => { throw new Error("worker stopped"); },
    })).rejects.toThrow("worker stopped");
    expect(job.marker()).toBeNull();
    expect(job.stored()[0]).toMatchObject({ job_id: "voice-123", endpoint_id: "kokoro" });

    const resumed = setup(job.stored());
    await prepareSceneAssets(resumed);
    expect(resumed.operations).toEqual([]);
    expect(resumed.speech).toHaveBeenCalledWith(expect.objectContaining({ job_id: "voice-123" }));
    expect(resumed.image).not.toHaveBeenCalled();
  });

  it("resumes comic panels and narration by saved job ID without repeating completed assets", async () => {
    const job = setup([
      { line: "cached clip", saved: true },
      { line: "comic", image: "saved image", job_id: "pending" },
      { line: "finished", image: "first", endImage: "second", audio: "voice" },
    ]);
    await prepareSceneAssets({ ...job, comic: true });
    expect(job.image).toHaveBeenCalledTimes(1);
    expect(job.image).toHaveBeenCalledWith(expect.objectContaining({ line: "comic" }), true);
    expect(job.speech).toHaveBeenCalledTimes(1);
    expect(job.speech).toHaveBeenCalledWith(expect.objectContaining({ job_id: "pending" }));
    expect(job.operations).toEqual(["Panel 2"]);
    const restarted = setup(job.stored());
    await prepareSceneAssets({ ...restarted, comic: true });
    expect(restarted.image).not.toHaveBeenCalled();
    expect(restarted.speech).not.toHaveBeenCalled();
  });

  it("renders a specified technical diagram without buying an illustration", async () => {
    const job = setup([{ line: "The shaft turns.", technical: { title: "Turbine", parts: [], links: [] } }]);
    await prepareSceneAssets(job);
    expect(job.image).not.toHaveBeenCalled();
    expect(job.speech).toHaveBeenCalledOnce();
    expect(job.stored()[0].audio).toBe("The shaft turns.-voice");
  });
});

it("reuses the saved prefix while polling the remaining phrase of a split narration",async()=>{
  const scene={line:"The principal earned ten. Interest earned one.", image:"saved", direction:{emotion:"surprised"},
    dataBeat:{cue_phrase:"Interest earned one."},voiceParts:[
      {line:"The principal earned ten.",audio:"first.wav"},
      {line:"Interest earned one.",job_id:"existing"}]};
  const job=setup([scene]);
  await prepareSceneAssets({...job,data:true});
  expect(job.operations).toEqual([]);
  expect(job.speech).toHaveBeenCalledTimes(1);
  expect(job.speech).toHaveBeenCalledWith(expect.objectContaining({job_id:"existing"}), expect.objectContaining({direction:{emotion:"surprised"}}));
  expect(job.stored()[0]).toMatchObject({audio:"first.wav",voiceParts:[
    {audio:"first.wav"},{audio:"Interest earned one.-voice"}]});
});

it("starts narration during the anchor request and waits for the anchor checkpoint before later images", async () => {
  const job = setup([{line:"First."}, {line:"Second."}]);
  const anchor = deferred<{ image_url: string }>(), checkpoint = deferred<void>();
  job.image.mockReturnValueOnce(anchor.promise);
  const running = prepareSceneAssets({ ...job, lockArtwork:true, comic:true, saveScene:async (i, patch, extra) => {
    if (i === 0 && patch.image) await checkpoint.promise;
    await job.save(i, patch, extra);
  } });
  await vi.waitFor(() => expect(job.stored().map(scene => scene.audio)).toEqual(["First.-voice", "Second.-voice"]));
  expect(job.image).toHaveBeenCalledOnce();
  anchor.resolve({ image_url:"anchor" });
  await vi.waitFor(() => expect(job.marker()).toBe("Image 1"));
  expect(job.image).toHaveBeenCalledOnce();
  checkpoint.resolve();
  await running;
  expect(job.image).toHaveBeenCalledTimes(4);
});

it("refills legacy narration polling slots without renewing billable intent", async () => {
  const job = setup(sceneList(3).map(scene => ({ ...scene, image:"saved", job_id:`poll-${scene.line}` })));
  const gate = deferred<{ audio_url: string }>();
  job.speech.mockReturnValueOnce(gate.promise);
  const running = prepareSceneAssets({ ...job, speechConcurrency:2 });
  await vi.waitFor(() => expect(job.stored()[2].audio).toBe("3-voice"));
  expect(job.stored()[0].audio).toBeUndefined();
  expect(job.operations).toEqual([]);
  gate.resolve({ audio_url:"1-voice" });
  await running;
});

it("checkpoints the visual reference before sending panel two or a later scene",async()=>{
  const job=setup([{line:"one"},{line:"two"}]);
  job.image.mockImplementation(async (scene,second)=>{
    if(second || scene.line!=="one") expect(job.stored()[0].image).toBe("anchor");
    return {image_url: "anchor"};
  });
  await prepareSceneAssets({...job,lockArtwork:true,comic:true});
  expect(job.operations[0]).toBe("Image 1");
  expect(job.image).toHaveBeenCalledTimes(4);
  const resumed=setup(job.stored());
  await prepareSceneAssets({...resumed,lockArtwork:true,comic:true});
  expect(resumed.image).not.toHaveBeenCalled();
});

describe("finished work is saved immediately and never lost", () => {
  it("saves each picture and narration track into its own scene, never the whole list", async () => {
    const job = setup(Array.from({ length: 3 }, (_, i) => ({ line: String(i) })));
    await prepareSceneAssets(job);
    expect(job.save).toHaveBeenCalledTimes(6);
    for (const [index, patch] of job.save.mock.calls) {
      expect(index).toBeGreaterThanOrEqual(0);
      expect(patch).not.toHaveProperty("scenes");
      expect(Object.keys(patch)).toHaveLength(1);
    }
  });

  it("keeps every finished item after a crash and makes only the missing ones on restart", async () => {
    const job = setup(sceneList(6));
    const interrupted = deferred<{ image_url: string }>();
    job.image.mockImplementation(async scene => +scene.line > 3 ? interrupted.promise : { image_url: scene.line + "-start" });
    const running = prepareSceneAssets(job);
    const failure = expect(running).rejects.toThrow("worker stopped");
    await vi.waitFor(() => {
      expect(job.stored().filter(scene => scene.image)).toHaveLength(3);
      expect(job.stored().filter(scene => scene.audio).length).toBeGreaterThanOrEqual(3);
    });
    interrupted.reject(new Error("worker stopped"));
    await failure;
    const kept = job.stored();
    const pictures = kept.filter(s => s.image).length, tracks = kept.filter(s => s.audio).length;
    expect(pictures).toBe(3);
    expect(tracks).toBeGreaterThanOrEqual(3);

    const restarted = setup(structuredClone(kept));
    await prepareSceneAssets(restarted);
    expect(restarted.image).toHaveBeenCalledTimes(6 - pictures);
    expect(restarted.speech).toHaveBeenCalledTimes(6 - tracks);
    kept.forEach((scene, i) => {
      if (scene.image) expect(restarted.stored()[i].image).toBe(scene.image);
      if (scene.audio) expect(restarted.stored()[i].audio).toBe(scene.audio);
    });
    expect(restarted.stored().every(s => s.image && s.audio)).toBe(true);
  });

  it.each(["boardRange", "cameraRange"] as const)("saves a shared picture to every %s dependent while narration is still running", async key => {
    const range = (from: number) => ({ source: 0, from, to: from + .5 });
    const job = setup([{ line: "a", [key]: range(0) }, { line: "b", [key]: range(.5) }]);
    const voice = deferred<{ audio_url: string }>();
    job.speech.mockReturnValue(voice.promise);
    const running = prepareSceneAssets(job);
    await vi.waitFor(() => expect(job.stored().map(scene => scene.image)).toEqual(["a-start", "a-start"]));
    expect(job.image).toHaveBeenCalledOnce();
    expect(job.stored().every(scene => !scene.audio)).toBe(true);
    voice.resolve({ audio_url: "voice" });
    await running;
  });

  it("repeats a save through a blip but never after the lease is lost", async () => {
    const wait = vi.fn(async () => {});
    const flaky = vi.fn().mockRejectedValueOnce(new Error("fetch failed")).mockRejectedValueOnce(Object.assign(new Error("Could not save progress"), { status: 503 })).mockResolvedValue({ ok: true });
    await expect(retrySave(flaky, { wait })).resolves.toEqual({ ok: true });
    expect(flaky).toHaveBeenCalledTimes(3);
    const lost = vi.fn().mockRejectedValue(Object.assign(new Error("Lost export lease"), { status: 409 }));
    await expect(retrySave(lost, { wait })).rejects.toThrow("Lost export lease");
    expect(lost).toHaveBeenCalledOnce();
  });

  it("reuses a clip already in storage and renders again only when it is missing or unreadable", async () => {
    const keep = vi.fn(async () => {});
    expect(await reuseStoredClip("clip", { download: async () => ({ data: "bytes" }), keep, check: () => {} })).toBe(true);
    expect(keep).toHaveBeenCalledWith("bytes");
    expect(await reuseStoredClip("clip", { download: async () => ({ error: new Error("Download HTTP 404") }), keep, check: () => {} })).toBe(false);
    expect(await reuseStoredClip("clip", { download: async () => ({ data: "bytes" }), keep, check: () => { throw new Error("broken clip"); } })).toBe(false);
  });
});

it("records one timestamped passage and apportions each scene at real word boundaries", async () => {
  const source = [
    { line: "Early networks.", image: "a", chapterIndex: 0 },
    { line: "Later connections.", image: "b", chapterIndex: 0, narrationLead: "\n\n" },
    { line: "A saved recording.", image: "c", audio: "existing" },
    { line: "A legacy recording.", image: "d", voiceParts: [{ line: "A legacy recording.", audio: "legacy" }] },
  ];
  const job = setup(source);
  const words = [
    { word: "Early", start: .1, end: .4 }, { word: "networks.", start: .5, end: .9 },
    { word: "Later", start: 1.3, end: 1.6 }, { word: "connections.", start: 1.7, end: 2.2 },
  ];
  const speech = vi.fn(async (part, scene, continuous) => {
    expect(speechRequest({ format: "illustrated", voice: "eleven_default" }, part, scene, continuous)).toMatchObject({ word_timing: true });
    return { audio_url: "passage", wordTimings: words };
  });
  await prepareSceneAssets({ ...job, speech, continuousNarration: true, voiceKey: () => "one" });
  expect(speech).toHaveBeenCalledExactlyOnceWith({ line: "Early networks.\n\nLater connections." }, job.scenes[0], true);
  expect(job.save.mock.calls[0]).toMatchObject([0, { passageRecording: { audio:"passage",wordTimings:words } }, { operation:null }]);
  expect(job.stored()[0]).toMatchObject({ audio:"passage", audio_start:0, audio_end:1.1 });
  expect(job.stored()[1]).toMatchObject({ audio:"passage", audio_start:1.1, audio_end:null });
  expect((job.stored()[1] as any).wordTimings[0].start).toBeCloseTo(.2);
  expect(job.stored().slice(2).map(scene => scene.audio)).toEqual(["existing","legacy"]);
});

it("continues a saved passage after interruption without a paid resubmission", async () => {
  const job = setup([{line:"First.",image:"x"},{line:"Second.",image:"y"}]);
  const speech = vi.fn(async () => ({audio_url:"paid",wordTimings:[
    {word:"First.",start:.1,end:.8}, {word:"Second.",start:1,end:1.8},
  ]}));
  await expect(prepareSceneAssets({ ...job, speech, continuousNarration:true, voiceKey:()=>"v",
    saveScene:async (i, patch, extra) => {
      if (patch.audio) throw new Error("Worker interrupted");
      await job.saveScene(i, patch, extra);
    },
  })).rejects.toThrow("Worker interrupted");
  expect(job.marker()).toBeNull();
  const resumed = setup(job.stored());
  await prepareSceneAssets({ ...resumed, continuousNarration:true, voiceKey:()=>"v" });
  expect(speech).toHaveBeenCalledOnce();
  expect(resumed.speech).not.toHaveBeenCalled();
  expect(resumed.stored().map(scene => scene.audio)).toEqual(["paid","paid"]);
});

it("runs passage recordings in the bounded narration lane while images finish independently", async () => {
  const job = setup([{line:"First.",chapterIndex:0}, {line:"Second.",chapterIndex:1}, {line:"Third.",chapterIndex:2}]);
  const gate = deferred<{ audio_url: string; wordTimings: { word: string; start: number; end: number }[] }>();
  const speech = vi.fn(async (part: Scene) => ({audio_url:part.line,wordTimings:[{word:part.line,start:0,end:1}]}))
    .mockReturnValueOnce(gate.promise);
  const running = prepareSceneAssets({ ...job, speech, continuousNarration:true, voiceKey:()=>"v", speechConcurrency: 1 });
  await vi.waitFor(() => expect(job.stored().every(scene => scene.image)).toBe(true));
  expect(speech).toHaveBeenCalledOnce();
  expect(job.marker()).toBe("Passage 1");
  gate.resolve({audio_url:"First.",wordTimings:[{ word:"First.",start:0,end:1 }]});
  await running;
  expect(speech).toHaveBeenCalledTimes(3);
  expect(job.stored().every(scene => scene.audio)).toBe(true);
  expect(job.marker()).toBeNull();
});
