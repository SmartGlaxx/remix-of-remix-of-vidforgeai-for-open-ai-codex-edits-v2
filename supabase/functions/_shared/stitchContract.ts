import type { AnimationVideoType } from "./animationVideoTypes.ts";
import type { AssemblyClip } from "./filmEngine.ts";
import type { RenderWatermark } from "./watermark.ts";
export const STITCH_ENDPOINT = "j1w8fwnmokl1nf";
export const STITCH_ROUTE = "capscify/stitch-final";
export type StitchParams = {animation_type?:AnimationVideoType;narrated_cuts?:boolean;video_clips:AssemblyClip[];soundtrack_url?:string;voiceover_url?:string;resolution?:string;watermark?:RenderWatermark};
export function stitchEnvelope(params:StitchParams) {
  return {input:{route:STITCH_ROUTE,params:{...params,preserve_clip_audio:true,resolution:params.resolution??"1280x720",music_volume:0.35,ducking:true}}};
}