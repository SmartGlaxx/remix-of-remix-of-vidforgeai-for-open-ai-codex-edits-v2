export const CHARACTER_CLIP_SECONDS = 10;
export const CHARACTER_CLIP_FPS = 24;
export const CHARACTER_VIDEO_ENDPOINT_ENV = "RUNPOD_LTXV13B_ENDPOINT_ID";

export function characterVideoInput(imageUrl: string, prompt: string, requestId: string, duration: number) {
  // Older callers may still send a 5-second duration. Only supported whole units reach the engine.
  const seconds = duration === 15 || duration === 20 ? duration : CHARACTER_CLIP_SECONDS;
  if (new URL(imageUrl).protocol !== "https:") throw new Error("The opening image needs an HTTPS URL.");
  // This engine conditions on one opening image. It has no ending-frame or audio input.
  return {
    prompt, image_url: imageUrl, duration_seconds: seconds, seed: Number.parseInt(requestId.slice(0, 8), 16),
    fps: CHARACTER_CLIP_FPS, image_strength: 1.0, cpu_offload: true,
  };
}

type ProviderOutput = { url?: string; video_url?: string; status?: string; error?: string };
type RunpodResult = { status: string; error?: string; output?: ProviderOutput & { output?: ProviderOutput } };

export function characterVideoResult(data: RunpodResult) {
  const result = data.output?.output ?? data.output;
  // The worker can return an error object inside a RunPod COMPLETED result.
  const error = result?.error ?? data.output?.error ?? data.error;
  const url = result?.url ?? result?.video_url; // Already-submitted legacy jobs use video_url.
  if (error || result?.status === "error" || ["FAILED", "CANCELLED", "TIMED_OUT"].includes(data.status))
    return { error: error ?? data.status };
  if (data.status === "COMPLETED")
    return url ? { url } : { error: "Animation finished but returned no video." };
  return {};
}
