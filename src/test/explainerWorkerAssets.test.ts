import { describe, expect, it, vi } from "vitest";
import { prepareSceneAssets } from "../../explainer-worker/sceneAssets.mjs";

type Scene = { line: string; image?: string; endImage?: string; job_id?: string; audio?: string; saved?: boolean; technical?: object };
function setup(scenes: Scene[]) {
  let stored = structuredClone(scenes), marker: string | null = null;
  const operations: string[] = [];
  const save = vi.fn(async (patch: { scenes: Scene[]; operation: string | null }) => {
    stored = structuredClone(patch.scenes);
    marker = patch.operation;
  });
  return {
    scenes, comic: false, save,
    operation: async (label: string, fn: () => Promise<void>) => {
      marker = label;
      operations.push(label);
      await fn();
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
