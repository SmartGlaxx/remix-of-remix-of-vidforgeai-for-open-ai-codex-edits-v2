import { expect,it } from "vitest";
import {VIDEO_MODELS,providerInput} from "../../../supabase/functions/character-animation/contract";
it("offers LTX only and preserves both boards across backup",()=>{
 expect(Object.keys(VIDEO_MODELS)).toEqual(["ltx"]);
 const primary=providerInput("ltx",8,"start","wave","end");
 expect(primary.last_frame_url).toBe("end");
 expect(providerInput("ltx-2.3",8,"start","wave","end")).toEqual({...primary,model_id:"ltx-2.3"});
 expect(providerInput("ltx",8,"start","wave").last_frame_url).toBe("start");
});
