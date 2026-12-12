import { warmCharacterEngine } from "./characterLtx.ts";
import { admin, signed, reserveCost } from "./filmRuntime.ts";

export function startFilmWarmup(id:string, owner:string, imagePath:string) {
  EdgeRuntime.waitUntil((async()=>{
    try {
      const image = await signed("character-inputs",imagePath);
      await reserveCost(id,owner,"warmup");
      const warmup_id = await warmCharacterEngine(image);
      await admin.from("character_films").update({warmup_id}).eq("id",id);
    } catch (error) {
      console.warn("Film warm-up unavailable",id,String(error));
      await admin.from("character_films").update({warmup_id:null}).eq("id",id);
    }
  })());
}
