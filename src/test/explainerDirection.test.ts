import {describe,expect,it,vi} from "vitest";
import {directingBrief,paceBeats,resolveTreatment,treatments,type BeatDirection} from "../../supabase/functions/_shared/explainerDirection";
import {planContext} from "../../explainer-worker/planContext.mjs";
import {prepareSceneAssets} from "../../explainer-worker/sceneAssets.mjs";
import {revealOrder} from "../components/explainer/directedScene";

const beat:BeatDirection={purpose:"Show the lost key",subject:"keeper",location:"pier",before:"closed",after:"open",treatment:"inspect",focus:[0.4,.5],destination:[.7,.8],seconds:8,sound:"silence"};

describe("Explainer production decisions",()=>{
  it("compiles the chosen medium's executable vocabulary",()=>{
    for(const [format,ops] of Object.entries(treatments)){
      const key=format as keyof typeof treatments;
      const plan=directingBrief(key);
      for(const op of ops)expect(plan).toContain(op);
      expect(ops).toContain(resolveTreatment(key,{...beat,treatment:"unknown"},[]));
    }
  });
  it("uses the same scene state and voice after a worker restart",()=>{
    const first={...beat,speaker:"keeper",voice:"bf_emma",seconds:60};
    const scenes=[{production:{arc:"Find the key"},direction:first},...Array.from({length:6},()=>({direction:{...beat,seconds:60,after:"key recovered"}}))];
    const context=planContext(JSON.parse(JSON.stringify(scenes)),120,1200);
    expect(context.production.arc).toBe("Find the key");
    expect(context.states["pier / keeper"]).toBe("key recovered");
    expect(context.voices.keeper).toBe("bf_emma");
    expect(context.recent.length).toBe(5);
  });
  it("keeps motivated reprises and repairs an unmotivated camera repeat",()=>{
    expect(resolveTreatment("illustrated",beat,[beat])).not.toBe("inspect");
    expect(resolveTreatment("illustrated",{...beat,reprise:"Check whether the lock moved"},[beat])).toBe("inspect");
  });
  it("paces the chapter proportionally and preserves silent action without TTS",async()=>{
    const beats=[{...beat,seconds:4},{...beat,seconds:8}];
    paceBeats(beats,30);
    expect(beats.map(b=>b.seconds)).toEqual([10,20]);
    const speech=vi.fn();
    await prepareSceneAssets({scenes:[{direction:beat,image:"cached"}],speech,saveScene:vi.fn(),operation:vi.fn(),wait:vi.fn()});
    expect(speech).not.toHaveBeenCalled();
  });
  it("reveals ink around the specified origin without modifying saved strokes",()=>{
    const strokes=[{points:[300],color:"red"},{points:[1],color:"black"}];
    expect(revealOrder(strokes,{...beat,treatment:"trace_outward",focus:[0,0]})[0]).toBe(strokes[1]);
    expect(strokes[0].points[0]).toBe(300);
  });
});

import {inspectExport} from "../../explainer-worker/exportQuality.mjs";
it("rejects a truncated or audio-less delivery before upload",()=>{
  const picture={codec_type:"video",codec_name:"h264",width:1280,height:720,duration:"30"};
  const probe=(streams:object[])=>({format:{duration:"30"},streams});
  expect(()=>inspectExport(probe([picture]))).toThrow(/audio/);
  expect(()=>inspectExport(probe([picture,{codec_type:"audio",duration:8}]))).toThrow(/duration/);
  expect(inspectExport(probe([picture,{codec_type:"audio",duration:30}]))).toBe(30);
});
