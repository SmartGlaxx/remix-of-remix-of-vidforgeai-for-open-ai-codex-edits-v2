import { expect,it } from "vitest";
import {VIDEO_MODELS,ltxInput,providerInput} from "../../../supabase/functions/character-animation/contract";
it("defaults to NVFP4 and preserves both boards across backup",()=>{
 expect(Object.keys(VIDEO_MODELS)).toEqual(["ltx"]);
 const primary=providerInput("ltx",8,"start","wave","end");
 expect(primary).toMatchObject({model_id:"ltx-2.5-nvfp4",first_frame_url:"start",last_frame_url:"end"});
 expect(ltxInput(8,"start","wave","end")).toEqual(primary);
 expect(providerInput("ltx-2.3",8,"start","wave","end")).toEqual({...primary,model_id:"ltx-2.3"});
 expect(providerInput("ltx",8,"start","wave").last_frame_url).toBe("start");
});
