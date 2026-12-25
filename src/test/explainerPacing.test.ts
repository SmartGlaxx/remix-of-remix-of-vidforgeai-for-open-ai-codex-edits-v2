import {describe,expect,it} from "vitest";
import {arrangeScenes,boardDescription,previousPlate} from "../components/explainer/sceneEditing.mjs";
import {prepareSceneAssets} from "../../explainer-worker/sceneAssets.mjs";
import {pacingBrief} from "../../supabase/functions/_shared/explainerPacing";

const beat=(boundary:string,after:string,location="studio")=>({
  label:after, prompt:after, line:after, direction:{subject:"water",location,boundary,after},
});

describe("narrated edits",()=>{
  it("draws a board spanning narration beats once and keeps its clip receipts on resume",async()=>{
    const scenes=[beat("new_scene","ice"),beat("same_shot","liquid"),beat("same_shot","steam")];
    arrangeScenes(scenes,"whiteboard");
    expect(boardDescription(scenes,0)).toMatch(/1\. ice; 2\. liquid; 3\. steam/);
    let calls=0;
    const args={scenes,saveScene:async()=>{},operation:async (_:string,fn:()=>Promise<void>)=>fn(),
      image:async()=>({image_url:"plate-"+ ++calls}),speech:async()=>({audio_url:"voice"}),wait:async()=>{}};
    await prepareSceneAssets(args);
    await prepareSceneAssets(args);
    expect(calls).toBe(1);
    expect(scenes).toMatchObject([
      {image:"plate-1",boardRange:{source:0,from:0,to:1/3}},
      {image:"plate-1",boardRange:{source:0,from:1/3,to:2/3}},
      {image:"plate-1",boardRange:{source:0,from:2/3,to:1}}
    ]);
  });
  it("carries a camera move over clips and chooses an effect only for a timed story change",()=>{
    const scenes=[{...beat("new_scene","open"),image:"opening"}, {...beat("same_shot","look"),image:"opening"},
      beat("time_passage","winter","field"),beat("camera_cut","detail","field")];
    arrangeScenes(scenes,"illustrated");
    expect(scenes).toMatchObject([{edit:{shot:1}},{edit:{shot:1,effect:"none"},cameraRange:{from:.5,to:1}},
      {edit:{scene:2,effect:"dissolve",seconds:.5}},{edit:{scene:2,shot:2,effect:"cut",seconds:0}}]);
    expect(previousPlate(scenes,2)?.image).toBe("opening");
    expect(previousPlate(scenes,3)).toBeUndefined();
  });
  it("uses different default rhythms for typography and diagrams and honors the pacing setting",()=>{
    expect(pacingBrief("kinetic","adaptive")).toContain("2–4");
    expect(pacingBrief("scientific","adaptive")).toContain("5–20");
    expect(pacingBrief("whiteboard","relaxed")).toContain("8–12");
  });
});
