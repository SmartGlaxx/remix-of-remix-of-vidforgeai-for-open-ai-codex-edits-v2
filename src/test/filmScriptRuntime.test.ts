import { expect,it,vi } from "vitest";
import { runtimeScriptUpdate } from "../../supabase/functions/_shared/filmScriptRuntime";
import { prepareFilm,type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import { frameChainBudget } from "../../supabase/functions/_shared/characterFrameChain";
import type { Film,Shot } from "../../supabase/functions/_shared/filmEngine";
const film=():Film=>({id:"film",owner_id:"owner",state:"preparing",seconds:60,script:"Brief",image_path:"owner/ref.png",audio_mode:"native",
 narration:[],chapters:[],cap_cents:200,reserved_cents:5,preparation:{phase:"script",chapter:0,authorized:false,schedule:"quality",camera_mode:"automatic",parallel_shots:true,budget:frameChainBudget(60,true)}});
it("keeps the original runtime and placeholders when the writer fits",()=>{
 const f=film();const result=runtimeScriptUpdate(f,[],{script:"The full story.",adjustedSeconds:60});
 expect(result.directions).toBeUndefined();expect(result.values.preparation?.phase).toBe("scene");expect(f.seconds).toBe(60);
});
it("rescales all chapters and budgets while preserving the spend cap",()=>{
 const f=film();const result=runtimeScriptUpdate(f,[],{script:"The full story.",adjustedSeconds:115});
 expect(result.values.seconds).toBe(115);
 expect(result.directions?.reduce((sum,s)=>sum+s.duration,0)).toBe(115);
 expect(result.values.chapters).toHaveLength(4);
 expect(result.values.chapters?.flatMap(c=>c.indices)).toEqual(result.directions?.map(s=>s.index));
 expect(result.values.preparation).toMatchObject({phase:"scene",requested_seconds:60,auto_adjusted_seconds:115});
 expect(result.values.preparation?.budget.max_video_clips).toBeGreaterThan(f.preparation!.budget.max_video_clips);
 expect(result.values.cap_cents).toBeUndefined();expect(f.cap_cents).toBe(200);
});
it("commits a longer script and timeline in one call before scene inspection",async()=>{
 const f=film(),commitScript=vi.fn(async(values:Partial<Film>)=>{Object.assign(f,values);});
 const services={load:async()=>({film:f,shots:[]}),film:async(v:Partial<Film>)=>{Object.assign(f,v);},
 script:async()=>({script:"The full story.",adjustedSeconds:115}),commitScript,observe:vi.fn()} as unknown as PreparationServices;
 await prepareFilm(services);expect(commitScript).toHaveBeenCalledOnce();expect(f.preparation?.task).toBeNull();expect(f.seconds).toBe(115);
 expect(services.observe).not.toHaveBeenCalled();
});
it("refuses to resize existing media or accept an invalid duration",()=>{
 const f=film();
 expect(()=>runtimeScriptUpdate(f,[{state:"ready",video_path:"saved.mp4"} as Shot],{script:"Story",adjustedSeconds:70})).toThrow(/Started media/);
 expect(()=>runtimeScriptUpdate(f,[],{script:"Story",adjustedSeconds:1805})).toThrow(/invalid runtime/);
 expect(()=>runtimeScriptUpdate(f,[],{script:"Story",adjustedSeconds:55})).toThrow(/invalid runtime/);
});
