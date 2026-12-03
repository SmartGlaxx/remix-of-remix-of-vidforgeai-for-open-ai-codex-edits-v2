import {expect,it,vi} from "vitest";
import {prepareMusic} from "../../explainer-worker/music.mjs";
function runtime(){
 const save=vi.fn(async()=>{});
 const invoke=vi.fn(async()=>({job_id:"job-1",audio_url:"https://audio.test/music.wav"}));
 return {save,invoke,wait:vi.fn(),operation:async(_label,fn)=>fn()};
}
it("generates once and reuses the stored music",async()=>{
 const job={music_config:{enabled:true},seconds:600};const api=runtime();
 await prepareMusic(job,api);await prepareMusic(job,api);
 expect(api.invoke).toHaveBeenCalledTimes(1);
 expect(api.invoke).toHaveBeenCalledWith("generate-music",expect.objectContaining({duration:47}));
});
it("does not submit disabled or uncertain previous requests",async()=>{
 const api=runtime();
 await prepareMusic({music_config:{enabled:false}},api);
 await prepareMusic({music_config:{enabled:true},music_attempted:true},api);
 expect(api.invoke).not.toHaveBeenCalled();
});
it("records provider failure as a note without rejecting the export",async()=>{
 const api=runtime();api.invoke.mockRejectedValue(new Error("Provider unavailable"));
 await expect(prepareMusic({music_config:{enabled:true},seconds:30},api)).resolves.toBeUndefined();
 expect(api.save).toHaveBeenLastCalledWith({operation:null,music_note:"Provider unavailable"});
});
