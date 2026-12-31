import { afterEach, expect, it, vi } from "vitest";
import { renderFilm } from "./renderFilm";
import { boardStrokes, drawBoard } from "./sceneStyles";
import { loadDrawingHand } from "./drawingHand";
import { drawBoardTransition } from "./boardRenderer";
import { whiteboardTransitionIds, whiteboardTransitions } from "./whiteboardTransitions.mjs";

vi.mock("./sceneStyles", () => ({ boardStrokes: vi.fn(() => []), drawBoard: vi.fn(), drawComic: vi.fn() }));
vi.mock("./boardRenderer", async importOriginal => ({
  ...await importOriginal<typeof import("./boardRenderer")>(),
  drawBoardTransition: vi.fn(),
  finishedBoard: vi.fn(() => document.createElement("canvas")),
  markerFoley: vi.fn(),
}));
vi.mock("./drawingHand", () => ({ handForVoice: () => "female", loadDrawingHand: vi.fn(async () => ({width:1448,height:1086})) }));
vi.mock("./whiteboardAudio", () => ({ whiteboardAudio: async () => new Blob(["voice"]) }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.mocked(boardStrokes).mockReturnValue([]); });

it.each([
  { effect: "cut", seconds: 0, offset: 0 },
  { effect: "board_pan", seconds: .65, offset: 7 / 30 },
  { effect: "board_erase", seconds: 1.1, offset: 7 / 30 },
])("plays natural narration and starts it after the $effect transition", async ({effect, seconds, offset}) => {
  let time = 0;
  let stopTime = -1;
  const sources: { playbackRate: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  const durations = [2, 3];
  const requestFrame = vi.fn();
  class AudioContextMock {
    get currentTime() { return time; }
    resume = async () => {};
    close = async () => {};
    decodeAudioData = async () => ({ duration: durations.shift() });
    createMediaStreamDestination = () => ({ stream: { getAudioTracks: () => [{}] } });
    createBufferSource() {
      const source = { playbackRate: { value: 1 }, connect: vi.fn(), start: vi.fn() };
      sources.push(source);
      return source;
    }
  }
  class RecorderMock {
    static isTypeSupported() { return true; }
    mimeType = "video/mp4";
    state = "inactive";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() { this.state = "recording"; }
    stop() {
      stopTime = time;
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["recorded"]) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("AudioContext", AudioContextMock);
  vi.stubGlobal("MediaRecorder", RecorderMock);
  vi.stubGlobal("Image", class { decode = async () => {}; });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    queueMicrotask(() => { time += 1; callback(time); });
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
    configurable: true,
    value: function(this: HTMLCanvasElement) {
      expect(this.isConnected).toBe(true);
      return { addTrack: vi.fn(), getVideoTracks: () => [{requestFrame,readyState:"live"}], getTracks: () => [{ stop: vi.fn() }] };
    },
  });
  const signal = new AbortController().signal;
  Object.defineProperty(signal, "throwIfAborted", { value: () => {} });
  const scene = { line: "Narration", prompt: "Drawing", label: "Scene", image: "image", audio: "audio" };
  const subtitles = vi.fn();
  const timing = vi.fn();
  const second = {...scene, edit:{effect, seconds}, previousPlate:{image:"prior"}};
  const result = await renderFilm([scene, second], vi.fn(), signal, "whiteboard", 60,
    {enabled:true,burnIn:false} as Parameters<typeof renderFilm>[5], subtitles, timing);
  expect(sources.map(source => source.playbackRate.value)).toEqual([1, 1]);
  expect(sources.map(source => source.start.mock.calls[0][0])).toEqual([0, 2.2 + offset]);
  expect(timing).toHaveBeenCalledWith([2, 3], [
    expect.objectContaining({duration:2.2, audioOffset:0, narrationSeconds:2}),
    expect.objectContaining({duration:expect.closeTo(3.2 + offset, 4), audioOffset:offset, narrationSeconds:3}),
  ]);
  expect(subtitles.mock.calls[0][0]).toContain("00:00:00,000 --> 00:00:02,000");
  const stamp = (time: number) => new Date(Math.round(time * 1000)).toISOString().slice(11, 23).replace(".", ",");
  expect(subtitles.mock.calls[0][0]).toContain(stamp(2.2 + offset) + " --> " + stamp(5.2 + offset));
  expect(stopTime).toBe(Math.ceil(5.4 + offset));
  expect(result.size).toBeGreaterThan(0);
  expect(requestFrame).toHaveBeenCalledTimes(stopTime + 1);
  expect(document.querySelector("canvas")).toBeNull();
});

it.each([
  { timelineSeconds: 3, legacyDrawingHold: false, runtime: 3 },
  { timelineSeconds: undefined, legacyDrawingHold: false, runtime: 3 },
  { timelineSeconds: undefined, legacyDrawingHold: true, runtime: 4 },
])("preserves the playback length for a legacy scene ($legacyDrawingHold)", async ({ timelineSeconds, legacyDrawingHold, runtime }) => {
  vi.mocked(boardStrokes).mockReturnValue([{ points: [0, 1], color: "black" }]);
  let time = 0;
  let stopTime = -1;
  let narrationTiming: number[] = [];
  const sources: { playbackRate: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  class AudioContextMock {
    get currentTime() { return time; }
    resume = async () => {};
    close = async () => {};
    decodeAudioData = async () => ({ duration: 2 });
    createMediaStreamDestination = () => ({ stream: { getAudioTracks: () => [{}] } });
    createBufferSource() {
      const source = { playbackRate: { value: 1 }, connect: vi.fn(), start: vi.fn() };
      sources.push(source);
      return source;
    }
  }
  class RecorderMock {
    static isTypeSupported() { return true; }
    mimeType = "video/mp4";
    state = "inactive";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() { this.state = "recording"; }
    stop() {
      stopTime = time;
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["recorded"]) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("AudioContext", AudioContextMock);
  vi.stubGlobal("MediaRecorder", RecorderMock);
  vi.stubGlobal("Image", class { decode = async () => {}; });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    queueMicrotask(() => { time += 1; callback(time); });
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
    configurable: true,
    value: () => ({ addTrack: vi.fn(), getVideoTracks: () => [{ requestFrame: vi.fn(), readyState: "live" }], getTracks: () => [{ stop: vi.fn() }] }),
  });
  const signal = new AbortController().signal;
  Object.defineProperty(signal, "throwIfAborted", { value: () => {} });
  const scene = { timelineSeconds, legacyDrawingHold, line: "Saved narration", prompt: "Saved drawing", label: "Scene", image: "image", audio: "audio" };

  const result = await renderFilm([scene], vi.fn(), signal, "whiteboard", 60, undefined, undefined, durations => { narrationTiming = durations; });

  expect(sources.map(source => source.playbackRate.value)).toEqual([1]);
  expect(sources[0].start).toHaveBeenCalledWith(0);
  expect(stopTime).toBe(runtime);
  expect(narrationTiming).toEqual([2]);
  expect(result.size).toBeGreaterThan(0);
});


it.each(whiteboardTransitionIds)("renders the exact frames for %s without overdrawing the new board under the transition", async effect => {
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => ({ duration: .271 }); });
  vi.stubGlobal("Image", class { decode = async () => {}; });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,frame");
  const authoredFrames = whiteboardTransitions[effect].frames;
  const activeFrames = Math.min(7,authoredFrames);
  const frames = vi.fn(async () => {});
  const timing = vi.fn();
  const scene = { line: "Narration", prompt: "Drawing", label: "Scene", image: "image", audio: "audio",
    edit: { effect, seconds: authoredFrames / 30 }, previousPlate: { image: "prior" } };
  const signal = new AbortController().signal;
  Object.defineProperty(signal, "throwIfAborted", { value: () => {} });
  await renderFilm([scene], vi.fn(), signal, "whiteboard", 60, undefined, undefined, timing, frames);
  const total = activeFrames + 15;
  expect(timing).toHaveBeenCalledWith([.271], [expect.objectContaining({ audioOffset: activeFrames / 30, narrationSeconds: .271, duration: total / 30 })]);
  expect(frames).toHaveBeenCalledTimes(total);
  expect(drawBoardTransition).toHaveBeenCalledTimes(activeFrames);
  expect(drawBoard).toHaveBeenCalledTimes(total - activeFrames);
  if (activeFrames) {
    expect(vi.mocked(drawBoardTransition).mock.invocationCallOrder.at(-1)!)
      .toBeLessThan(vi.mocked(drawBoard).mock.invocationCallOrder[0]);
  }
});

it("skips loading and drawing the hand for a strict handless export", async () => {
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => ({ duration: 1 }); });
  vi.stubGlobal("Image", class { decode = async () => {}; });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,frame");
  const scene = { line: "Narration", prompt: "Drawing", label: "Scene", image: "image", audio: "audio", whiteboardOptions: {showHand:false} };
  const signal = new AbortController().signal;
  Object.defineProperty(signal, "throwIfAborted", { value: () => {} });
  await renderFilm([scene], vi.fn(), signal, "whiteboard", 60, undefined, undefined, undefined, vi.fn(async () => {}));
  expect(loadDrawingHand).not.toHaveBeenCalled();
  expect(drawBoard).toHaveBeenCalledWith(expect.anything(),expect.anything(),[],expect.any(Number),undefined,
    expect.objectContaining({traceOnly:true,timeline:expect.objectContaining({marks:[]})}));
});

it("renders four separate lines without sampling the lettering as artwork", async () => {
  let duration = 10;
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => ({ duration }); });
  vi.stubGlobal("Image", class { naturalWidth=1280; naturalHeight=720; decode = async () => {}; });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function(this:HTMLCanvasElement) {
    return { canvas:this,fillRect:vi.fn(),drawImage:vi.fn(),fillText:vi.fn(),strokeText:vi.fn(),
      save:vi.fn(),restore:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),closePath:vi.fn(),stroke:vi.fn(),
      measureText:(text:string)=>({width:text.length*60}),getImageData:()=>({data:new Uint8ClampedArray(48*27*4).fill(255)}) };
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,frame");
  const signal=new AbortController().signal;
  Object.defineProperty(signal,"throwIfAborted",{value:()=>{}});
  const text = "Seed shoot petal green";
  const scene={line:text,prompt:"Artwork",label:"Scene 1",image:"image",audio:"audio",
    boardHeadings:[{text,from:0,to:1,position:"left-margin",layer:"front" as const,variant:0}],
    wordTimings:text.split(" ").map((word,i)=>({word,start:i*2+.2,end:i*2+1}))};
  const withText=vi.fn(), withoutText=vi.fn(), frames=vi.fn(async()=>{});
  await renderFilm([{...scene,whiteboardOptions:{showHand:false,lettering:"marker"}}],vi.fn(),signal,"whiteboard",60,undefined,undefined,withText,frames);
  expect(boardStrokes).toHaveBeenCalledOnce();
  expect(loadDrawingHand).not.toHaveBeenCalled();
  const rendered = vi.mocked(drawBoard).mock.calls[0][5];
  expect(rendered?.lettering?.bitmap).toBeInstanceOf(HTMLCanvasElement);
  const lineCount = rendered?.lettering?.lines.length ?? 0;
  expect(lineCount).toBe(4);
  expect(rendered?.timeline.lettering?.sweeps).toHaveLength(lineCount);
  expect(vi.mocked(drawBoard).mock.calls[0][4]).toBeUndefined();
  await renderFilm([{...scene,whiteboardOptions:{showHand:false}}],vi.fn(),signal,"whiteboard",60,undefined,undefined,withoutText,vi.fn(async()=>{}));
  expect(withoutText.mock.calls[0][1][0].duration).toBe(withText.mock.calls[0][1][0].duration);
  expect(withText.mock.calls[0][1][0].reveal).toEqual({
    narration_ms:10000,reveal_ms:9400,scene_ms:10200,line_count:4,compressed_reveal:false,alignment_fallback:false,
  });
  expect(rendered?.timeline.marks).toEqual([]);
  expect(frames).toHaveBeenCalledTimes(306);

  duration = .6;
  const strokes = Array.from({ length: 90 }, (_, i) => ({ points: [i * 2, i * 2 + 1], color: "black" }));
  vi.mocked(boardStrokes).mockReturnValueOnce(strokes);
  vi.mocked(drawBoard).mockClear();
  const short = vi.fn();
  await renderFilm([{ ...scene, whiteboardOptions: { showHand: false, lettering: "marker" } }],
    vi.fn(), signal, "whiteboard", 60, undefined, undefined, short, vi.fn(async () => {}));
  const timeline = vi.mocked(drawBoard).mock.calls[0][5]!.timeline;
  const sweeps = timeline.lettering!.sweeps!;
  expect(timeline.marks).toHaveLength(strokes.length);
  expect(timeline.marks.at(-1)!.end).toBe(sweeps[0].liftStart);
  expect(sweeps).toHaveLength(4);
  expect(sweeps.at(-1)!.end).toBeLessThanOrEqual(duration);
  expect(short.mock.calls[0][1][0].reveal).toMatchObject({
    narration_ms: 600, reveal_ms: 600, scene_ms: 800, line_count: 4, compressed_reveal: true,
  });
});


it.each([45, 900])("fits all %i detailed marks inside the recorded narration without adding frames", async (count) => {
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => ({ duration: 2 }); });
  vi.stubGlobal("Image", class { naturalWidth=1280; naturalHeight=720; decode = async () => {}; });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,frame");
  const strokes = Array.from({ length: count }, (_, component) => ({
    component, points: [component * 2, component * 2 + 1], color: "black",
  }));
  vi.mocked(boardStrokes).mockReturnValueOnce(strokes);
  const timing = vi.fn();
  const frames = vi.fn(async () => {});
  const signal = new AbortController().signal;
  Object.defineProperty(signal,"throwIfAborted",{value:()=>{}});
  await renderFilm([{
    line:"Narration",prompt:"Drawing",label:"Scene",image:"image",audio:"audio",whiteboardOptions:{showHand:false},
  }],vi.fn(),signal,"whiteboard",30,undefined,undefined,timing,frames);
  const board = vi.mocked(drawBoard).mock.calls[0][5]?.timeline;
  expect(board?.artworkSweeps).toBeUndefined();
  expect(board?.marks).toHaveLength(strokes.length);
  expect(board?.marks.at(-1)?.end).toBe(2);
  expect(frames).toHaveBeenCalledTimes(66);
  expect(timing.mock.calls[0][1][0].reveal).toMatchObject({
    narration_ms:2000,reveal_ms:2000,scene_ms:2200,compressed_reveal:true,
  });
});
