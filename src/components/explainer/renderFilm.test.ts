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
}));
vi.mock("./drawingHand", () => ({ handForVoice: () => "female", loadDrawingHand: vi.fn(async () => ({width:1448,height:1086})) }));
vi.mock("./whiteboardAudio", () => ({ whiteboardAudio: async () => new Blob(["voice"]) }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.mocked(boardStrokes).mockReturnValue([]); });

it.each([
  { effect: "cut", seconds: 0, offset: 0 },
  { effect: "board_pan", seconds: .65, offset: 20 / 30 },
  { effect: "board_erase", seconds: 1.1, offset: 33 / 30 },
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
  expect(sources.map(source => source.start.mock.calls[0][0])).toEqual([0, 2.4 + offset]);
  expect(timing).toHaveBeenCalledWith([2, 3], [
    {duration:2.4, audioOffset:0, narrationSeconds:2},
    {duration:expect.closeTo(3.4 + offset, 4), audioOffset:offset, narrationSeconds:3},
  ]);
  expect(subtitles.mock.calls[0][0]).toContain("00:00:00,000 --> 00:00:02,000");
  const stamp = (time: number) => new Date(Math.round(time * 1000)).toISOString().slice(11, 23).replace(".", ",");
  expect(subtitles.mock.calls[0][0]).toContain(stamp(2.4 + offset) + " --> " + stamp(5.4 + offset));
  expect(stopTime).toBe(Math.ceil(5.8 + offset));
  expect(result.size).toBeGreaterThan(0);
  expect(requestFrame).toHaveBeenCalledTimes(stopTime + 1);
  expect(document.querySelector("canvas")).toBeNull();
});

it.each([
  { timelineSeconds: 3, legacyDrawingHold: false, runtime: 3 },
  { timelineSeconds: undefined, legacyDrawingHold: false, runtime: 3 },
  { timelineSeconds: undefined, legacyDrawingHold: true, runtime: 4 },
])("uses the Whiteboard timeline of $runtime seconds and plays narration once", async ({ timelineSeconds, legacyDrawingHold, runtime }) => {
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
  const activeFrames = whiteboardTransitions[effect].frames;
  const frames = vi.fn(async () => {});
  const timing = vi.fn();
  const scene = { line: "Narration", prompt: "Drawing", label: "Scene", image: "image", audio: "audio",
    edit: { effect, seconds: activeFrames / 30 }, previousPlate: { image: "prior" } };
  const signal = new AbortController().signal;
  Object.defineProperty(signal, "throwIfAborted", { value: () => {} });
  await renderFilm([scene], vi.fn(), signal, "whiteboard", 60, undefined, undefined, timing, frames);
  const total = activeFrames + 21;
  expect(timing).toHaveBeenCalledWith([.271], [{ audioOffset: activeFrames / 30, narrationSeconds: .271, duration: total / 30 }]);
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
  expect(drawBoard).toHaveBeenCalledWith(expect.anything(),expect.anything(),[],expect.any(Number),undefined,expect.objectContaining({traceOnly:true}));
});

it("uses one artwork sample and the same 3-second narration timing with or without a handless heading", async () => {
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => ({ duration: 3 }); });
  vi.stubGlobal("Image", class { naturalWidth=1280; naturalHeight=720; decode = async () => {}; });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function(this:HTMLCanvasElement) {
    return { canvas:this,fillRect:vi.fn(),drawImage:vi.fn(),fillText:vi.fn(),strokeText:vi.fn(),
      save:vi.fn(),restore:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),closePath:vi.fn(),stroke:vi.fn(),
      measureText:(text:string)=>({width:text.length*15}),getImageData:()=>({data:new Uint8ClampedArray(48*27*4).fill(255)}) };
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,frame");
  const signal=new AbortController().signal;
  Object.defineProperty(signal,"throwIfAborted",{value:()=>{}});
  const scene={line:"Narration",prompt:"Artwork",label:"Scene 1",image:"image",audio:"audio",
    typography:{text:"A small seed changes the whole garden every season"}};
  const withText=vi.fn(), withoutText=vi.fn(), frames=vi.fn(async()=>{});
  await renderFilm([{...scene,whiteboardOptions:{showHand:false,lettering:"marker"}}],vi.fn(),signal,"whiteboard",60,undefined,undefined,withText,frames);
  expect(boardStrokes).toHaveBeenCalledOnce();
  expect(loadDrawingHand).not.toHaveBeenCalled();
  const rendered = vi.mocked(drawBoard).mock.calls[0][5];
  expect(rendered?.lettering?.bitmap).toBeInstanceOf(HTMLCanvasElement);
  const lineCount = rendered?.lettering?.lines.length ?? 0;
  expect(lineCount).toBeGreaterThan(1);
  expect(rendered?.timeline.lettering?.sweeps).toHaveLength(lineCount);
  expect(vi.mocked(drawBoard).mock.calls[0][4]).toBeUndefined();
  await renderFilm([{...scene,whiteboardOptions:{showHand:false}}],vi.fn(),signal,"whiteboard",60,undefined,undefined,withoutText,vi.fn(async()=>{}));
  expect(withoutText.mock.calls).toEqual(withText.mock.calls);
  expect(frames).toHaveBeenCalledTimes(102);
});
