export const PRESET = { duration: 10, resolution: "720p", fps: 24, draft: true, save_audio: true, prompt_upsampling: false, disable_safety_filter: false } as const;
export const ESTIMATED_COST = 0.08;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export function imageError(type: string, size: number) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return "Choose a JPG, PNG, or WebP illustration.";
  if (size <= 0 || size > MAX_IMAGE_BYTES) return "Choose an image smaller than 10 MB.";
  return "";
}
export function ownsImage(owner: string, path: string) {
  return path.startsWith(owner + "/") && !path.includes("..") && /^[\w/-]+\.(png|jpe?g|webp)$/i.test(path);
}
export function shouldSubmit(existing: unknown) { return !existing; }
export function providerState(status: string) {
  return status === "succeeded" ? "saving" : status === "processing" ? "generating" : status === "starting" ? "queued" : "failed";
}
export function canSave(job: {state: string; prediction_id: string | null; output_url: string | null}) {
  return job.state !== "ready" && Boolean(job.prediction_id && job.output_url);
}
export const VIDEO_MODELS = {
  ltx: { label: "LTX-2.5", endpoint: "runpod:brzqdegz3rq3gg", estimate: 0.08 },
} as const;
export type VideoModel = keyof typeof VIDEO_MODELS;
export const LTX_ENDPOINT = "brzqdegz3rq3gg";
export const LTX_PRIMARY_MODEL = "ltx-2.5-nvfp4";
/** LTX-2.5 on the owner's RunPod endpoint needs both frames; the illustration anchors start and end. */
export const BACKUP_ENDPOINT = "7kiw6ag212y7mh";
export function ltxInput(duration: number, image: string, prompt: string, endImage?:string, model: string = LTX_PRIMARY_MODEL, audioEnabled=true) {
  return { prompt, duration_seconds: duration, resolution: "720p", aspect_ratio: "16:9", first_frame_url: image, last_frame_url: endImage ?? image, model_id: model, audio_enabled: audioEnabled };
}
export const isRunpodJob = (predictionId: string | null) => Boolean(predictionId?.startsWith("runpod:"));
export function runpodState(status: string) {
  return status === "COMPLETED" ? "saving" : status === "IN_PROGRESS" ? "generating" : status === "IN_QUEUE" ? "queued" : "failed";
}
export function providerInput(model: VideoModel | "ltx-2.3", duration:number, image:string, prompt:string, endImage?:string) {
  return ltxInput(duration,image,prompt,endImage,model==="ltx-2.3"?"ltx-2.3":LTX_PRIMARY_MODEL);
}
