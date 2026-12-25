import { describe, expect, it, vi } from "vitest";
import { prepareSceneAssets, speechRequest } from "../../explainer-worker/sceneAssets.mjs";
import { retrySave, reuseStoredClip } from "../../explainer-worker/durableSave.mjs";

type Scene = { line: string; boardRange?: { source: number; from: number; to: number }; image?: string; endImage?: string; job_id?: string; audio?: string; saved?: boolean; technical?: object };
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

describe("explainer worker asset preparation", () => {
  it("overlaps voice and image requests across scenes, up to four at once", async () => {
    const job = setup(Array.from({ length: 6 }, (_, i) => ({ line: String(i) })));
    let active = 0, peak = 0;
    async function pending() {
      expect(job.marker()).toBeTruthy();
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 2));
      active--;
    }
    job.image.mockImplementation(async () => { await pending(); return { image_url: "image" }; });
    job.speech.mockImplementation(async () => { await pending(); return { audio_url: "audio" }; });
    await prepareSceneAssets(job);
    expect(peak).toBe(4);
    expect(job.operations[0]).toBe("Image 1, Voice 1, Image 2, Voice 2");
    expect(job.save).toHaveBeenCalledTimes(12);
    expect(job.marker()).toBeNull();
    expect(job.stored().every(s => s.image && s.audio)).toBe(true);
  });

  it("drains successful siblings and leaves an ambiguous paid request guarded", async () => {
    const job = setup([{ line: "one" }, { line: "two" }, { line: "later" }]);
    job.image.mockRejectedValueOnce(new Error("lost provider response"));
    await expect(prepareSceneAssets(job)).rejects.toThrow("lost provider response");
    expect(job.marker()).toBe("Image 1");
    expect(job.stored()).toEqual([
      { line: "one", audio: "one-voice" },
      { line: "two", image: "two-start", audio: "two-voice" },
      { line: "later" },
    ]);
    expect(job.operations).toHaveLength(1);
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
    const job = setup(Array.from({ length: 6 }, (_, i) => ({ line: String(i) })));
    let made = 0;
    job.image.mockImplementation(async (s: Scene) => {
      if (++made > 3) throw new Error("worker stopped");
      return { image_url: s.line + "-start" };
    });
    await expect(prepareSceneAssets(job)).rejects.toThrow("worker stopped");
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

  it("saves a shared picture to every scene drawn on it as soon as it is made", async () => {
    const range = (from: number) => ({ source: 0, from, to: from + .5 });
    const job = setup([{ line: "a", boardRange: range(0) }, { line: "b", boardRange: range(.5) }] as Scene[]);
    job.speech.mockImplementation(async (s: Scene) => {
      if (s.line === "b") throw new Error("worker stopped");
      return { audio_url: "voice" };
    });
    await expect(prepareSceneAssets(job)).rejects.toThrow("worker stopped");
    expect(job.image).toHaveBeenCalledOnce();
    expect(job.stored().map(s => s.image)).toEqual(["a-start", "a-start"]);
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
