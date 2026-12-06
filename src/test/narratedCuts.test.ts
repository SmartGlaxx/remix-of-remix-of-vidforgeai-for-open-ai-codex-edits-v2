import { expect, it } from "vitest";
import { spokenBeats, narrationCue } from "../../supabase/functions/_shared/narratedCuts";

it("cuts near sentence endings while preserving every spoken word", () => {
  const script = "Daniel puts the jar down. The customer counts the coins slowly.";
  expect(spokenBeats(script, 2)).toEqual(["Daniel puts the jar down.", "The customer counts the coins slowly."]);
  expect(spokenBeats("a b c d e f g", 3).join(" ")).toBe("a b c d e f g");
});

it("takes a compact figure from the actual spoken line", () => {
  expect(narrationCue("The jar holds $110.")).toEqual({words:4, figure:"$110"});
  expect(narrationCue("The jar is empty.").figure).toBeUndefined();
});

import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import { recordedSeconds } from "../../supabase/functions/_shared/narratedCuts";
import { vi } from "vitest";

it("records the chapter before direction, then reuses it on the next tick", async () => {
  const film = { id:"f", owner_id:"u", state:"preparing", script:"At the counter. Back at the table.",
    preparation:{phase:"direction", chapter:0, narrated:true}, narration:[], chapters:[{}] };
  const narrate = vi.fn(async () => 8.5);
  const plan = vi.fn().mockRejectedValue(new Error("reached planner"));
  const services = {load:async()=>({film,shots:[{chapter:0,duration:10}]}),
    film:async (change:object)=>Object.assign(film,change), narrate, plan} as unknown as PreparationServices;
  await prepareFilm(services);
  expect(plan).not.toHaveBeenCalled();
  expect(film.narration).toEqual([{chapter:0,path:"u/narration-f-0.wav",seconds:8.5}]);
  await expect(prepareFilm(services)).rejects.toThrow("reached planner");
  expect(narrate).toHaveBeenCalledTimes(1);
});

it("uses the actual recording length including non-audio WAV chunks", () => {
  const wav = new ArrayBuffer(56 + 32000);
  const v = new DataView(wav);
  const text = (s:string, offset:number) => new Uint8Array(wav).set(new TextEncoder().encode(s), offset);
  text("RIFF",0); text("WAVEfmt ",8); v.setUint32(16,16,true); v.setUint32(28,32000,true);
  text("JUNK",36); v.setUint32(40,4,true); text("data",48); v.setUint32(52,32000,true);
  expect(recordedSeconds(wav)).toBe(1);
  expect(()=>recordedSeconds(new ArrayBuffer(8))).toThrow("WAV");
});
