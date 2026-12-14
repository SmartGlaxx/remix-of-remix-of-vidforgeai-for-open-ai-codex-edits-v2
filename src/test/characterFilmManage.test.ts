import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { spatialReviewVersion } from '../../supabase/functions/_shared/spatialReview';
const source=readFileSync('supabase/functions/character-film/manage.ts','utf8').replace(/^import .*;\n/gm,'');
const code=ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS});
function harness(states:string[], takes:{animation_id?:string}[]=[]){
 const writes:any[]=[];const removed:any[]=[];
 const film:any={id:'film',owner_id:'owner',image_path:'owner/reusable.png',preparation:{phase:'ready',authorized:false},chapters:[]};
 const shots=states.map((state,index)=>({id:`s${index}`,index,state,request_id:`original-${index}`,video_path:`owner/saved-${index}.mp4`}));
 const admin={from:(table:string)=>({update:(values:any)=>{writes.push({table,values});const q:any={eq:()=>q,then:(resolve:any)=>resolve({error:null})};return q;},delete:()=>{writes.push({table,delete:true});const q:any={eq:()=>q,then:(resolve:any)=>resolve({error:null})};return q;},select:()=>{const q:any={eq:()=>q,then:(resolve:any)=>resolve({data:takes,error:null})};return q;}}),storage:{from:(bucket:string)=>({remove:async(paths:string[])=>{removed.push({bucket,paths});return {error:null};}})}};
 const exports:any={};new Function('exports','admin','loadFilm','retiredReviewPhase','spatialReviewVersion',code)(exports,admin,async()=>({film,shots}),()=>false,spatialReviewVersion);
 return {film,shots,writes,removed,...exports};
}
it('Retry preserves every ready clip and original request ID',async()=>{const h=harness(['ready','save_failed']);expect(await h.retryFilm('film','owner','lease',false)).toBe(true);expect(h.writes.filter((w:any)=>w.table==='character_film_shots')).toEqual([{table:'character_film_shots',values:{state:'saving',error:null}}]);expect(h.shots[0]).toMatchObject({request_id:'original-0',video_path:'owner/saved-0.mp4',state:'ready'});});
it('a possible new generation charge requires confirmation before any changes',async()=>{const h=harness(['ready','failed']);expect(await h.retryFilm('film','owner','lease',false)).toBe(false);expect(h.writes).toHaveLength(0);expect(await h.retryFilm('film','owner','lease',true)).toBe(true);expect(h.writes[0].values.state).toBe('pending');expect(h.writes[0].values.request_id).not.toBe('original-1');});
it('Delete removes the film and its output without deleting reusable reference or narration uploads',async()=>{const h=harness(['ready']);h.film.final_video_path='owner/film-film-final.mp4';h.film.narration=[{path:'owner/reusable.wav'}];await h.deleteFilm(h.film,h.shots,'lease');expect(h.writes).toContainEqual({table:'character_films',delete:true});expect(h.removed.flatMap((r:any)=>r.paths)).toContain('owner/film-film-final.mp4');expect(h.removed.flatMap((r:any)=>r.paths)).not.toContain('owner/reusable.png');expect(h.removed.flatMap((r:any)=>r.paths)).not.toContain('owner/reusable.wav');});
it('retries saving a completed voiced scene while reusing its LTX clip and narration',async()=>{
 const h=harness(['ready']);h.shots[0].direction={scene_audio:{path:'owner/narration-film-scene-s0.wav',seconds:5},scene_render:{key:'scene-original-0',indices:[0],state:'save_failed',output_url:'https://saved.test/completed.mp4'}};
 expect(await h.retryFilm('film','owner','lease',false)).toBe(true);
 const update=h.writes.find((w:any)=>w.table==='character_film_shots');
 expect(update.values.direction.scene_render).toMatchObject({state:'pending',output_url:'https://saved.test/completed.mp4'});
 expect(update.values).not.toHaveProperty('request_id');
 expect(update.values.direction.scene_audio.path).toBe('owner/narration-film-scene-s0.wav');
});
it('deletes owned completed scenes and their audio segments with the film',async()=>{
 const h=harness(['ready']);h.shots[0].direction={scene_audio:{path:'owner/narration-film-scene-s0.wav',seconds:5},scene_render:{key:'scene-original-0',indices:[0],state:'ready',video_path:'owner/film-film-scene-original-0.mp4'}};
 await h.deleteFilm(h.film,h.shots,'lease');
 expect(h.removed.flatMap((r:any)=>r.paths)).toContain('owner/film-film-scene-original-0.mp4');
 expect(h.removed.flatMap((r:any)=>r.paths)).toContain('owner/narration-film-scene-s0.wav');
});
it("deletes edited-film history, owned music, and retake outputs with the film",async()=>{
 const h=harness(['ready'],[{animation_id:'retake-job'}]);
 h.film.output_history=['owner/film-film-final-old.mp4'];
 h.film.music_path='owner/film/music-6f5f2c42-1cf4-45f5-a991-f76b83f1431b.mp3';
 await h.deleteFilm(h.film,h.shots,'lease');
 const paths=h.removed.flatMap((r:any)=>r.paths);
 expect(paths).toContain('owner/film-film-final-old.mp4');
 expect(paths).toContain('owner/film/music-6f5f2c42-1cf4-45f5-a991-f76b83f1431b.mp3');
 expect(paths).toContain('owner/character-retake-job.mp4');
});
it("clears an interrupted ending task on explicit Retry while keeping the saved plan and allowance",async()=>{
 const h=harness(["pending"]);
 const budget={image_calls:2,max_image_calls:5};
 const located_ending={target:"owner/boards/s0-chain.png",region:null};
 h.film.preparation={phase:"frames",task:"ending frame s0",located_ending,budget};
 expect(await h.retryFilm("film","owner","lease",false)).toBe(false);
 expect(h.writes).toHaveLength(0);
 expect(await h.retryFilm("film","owner","lease",true)).toBe(true);
 expect(h.writes).toHaveLength(1);
 expect(h.writes[0].values).toMatchObject({state:"preparing",preparation:{phase:"frames",task:null,located_ending,budget}});
});
it("versions only the rejected spatial image after explicit approval and keeps previous assets",async()=>{
 const h=harness(["pending","pending"]);
 const key="owner/boards/s0-spatial-end.png";
 h.shots[0].board_end_path=key;
 h.film.preparation={schedule:"quality",spatial_version:1,spatial_review_version:spatialReviewVersion,phase:"frames",task:"spatial review",
  budget:{max_image_calls:7,max_check_calls:7},spatial_boards:{[key]:"sha"},spatial_rejections:{[key]:"Restore mug"}};
 expect(await h.retryFilm("film","owner","lease",false)).toBe(false);
 expect(h.writes).toHaveLength(0);
 expect(await h.retryFilm("film","owner","lease",true)).toBe(true);
 const p=h.writes[0].values.preparation;
 expect(p.spatial_revisions[key].path).not.toBe(key);
 expect(p.spatial_boards[key]).toBe("sha");
 expect(p.budget.max_image_calls).toBe(8);
 expect(p.task).toBeNull();
 expect(h.removed).toHaveLength(0);
});
it("rechecks existing spatial frames under the new review policy before generating replacements", async () => {
 const h = harness(["pending"]);
 const board = "owner/boards/s0-spatial-start.png";
 h.film.preparation = {
   schedule: "quality", spatial_version: 1, phase: "frames", task: "spatial review",
   activeTasks: ["spatial review s0"], budget: { max_image_calls: 7, max_check_calls: 7 },
   spatial_boards: { [board]: "saved-sha" }, spatial_rejections: { [board]: "Turn pencil left" },
 };
 expect(await h.retryFilm("film", "owner", "lease", true)).toBe(true);
 const p = h.writes[0].values.preparation;
 expect(p.spatial_boards).toEqual({ [board]: "saved-sha" });
 expect(p.spatial_revisions).toBeUndefined();
 expect(p.spatial_rejections).toBeUndefined();
 expect(p.budget).toEqual({ max_image_calls: 7, max_check_calls: 8 });
});
