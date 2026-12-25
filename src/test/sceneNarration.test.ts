import { expect, it, vi } from "vitest";
import { recordedSeconds, sliceNarrationWav } from "../../supabase/functions/_shared/narratedCuts";
import { completeFilmScenes } from "../../supabase/functions/_shared/filmSceneAssembly";
import type { FilmServices, Shot } from "../../supabase/functions/_shared/filmEngine";
import { ltxInput } from "../../supabase/functions/_shared/prunaContract";

it("splits adjacent narrator segments without dropped or repeated audio samples", () => {
  const bytes = new ArrayBuffer(44 + 48000 * 2 * 3);
  const data = new DataView(bytes);
  const text = (offset:number, value:string) => new Uint8Array(bytes).set(new TextEncoder().encode(value),offset);
  text(0,"RIFF"); data.setUint32(4, bytes.byteLength-8, true);
  text(8,"WAVEfmt "); data.setUint32(16,16,true); data.setUint16(20,1,true);
  data.setUint16(22,1,true); data.setUint32(24,48000,true); data.setUint32(28,96000,true);
  data.setUint16(32,2,true); data.setUint16(34,16,true); text(36,"data"); data.setUint32(40,bytes.byteLength-44,true);
  for(let sample=0;sample<48000*3;sample++) data.setInt16(44+sample*2,sample%16000,true);
  const parts = [[0,0.7],[0.7,1.6],[1.6,3]].map(([start,end]) => sliceNarrationWav(bytes,start,end));
  const joined = new Uint8Array(bytes.byteLength-44);
  let offset=0;
  for(const part of parts) { joined.set(part.subarray(44),offset); offset += part.length-44; }
  expect(joined).toEqual(new Uint8Array(bytes,44));
  expect(parts.map(part => recordedSeconds(part.buffer))).toEqual([0.7,0.9,1.4]);
  expect(() => sliceNarrationWav(bytes,3,4)).toThrow("no saved narration samples");
});

it("disables audio on the primary, backup and explicit BF16 LTX requests", () => {
  for (const model of ["ltx-2.5-nvfp4","ltx-2.3","ltx-2.5"]) {
    expect(ltxInput(5,"https://saved.test/start.png","Move once","https://saved.test/end.png",model,false))
      .toMatchObject({model_id:model,audio_enabled:false});
  }
  expect(ltxInput(5,"https://saved.test/start.png","Move once").audio_enabled).toBe(true);
});

it("keeps an uncertain scene render paused without resubmitting its saved visuals", async () => {
  const shot = {id:"scene", index:0, state:"ready", video_path:"owner/original.mp4", direction:{
    scene_audio:{path:"owner/voice.wav",seconds:5}, scene_render:{key:"scene-request",indices:[0],state:"checking"},
  }} as Shot;
  const film = vi.fn(), stitch = vi.fn();
  const services = {film,stitch} as unknown as FilmServices;
  expect(await completeFilmScenes(services,[shot])).toBe(false);
  expect(stitch).not.toHaveBeenCalled();
  expect(film).toHaveBeenCalledWith(expect.objectContaining({state:"attention"}));
  expect(shot.video_path).toBe("owner/original.mp4");
});
