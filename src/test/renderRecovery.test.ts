import { expect, it, vi } from "vitest";
import { renderValidatedClip } from "../../explainer-worker/renderRetry.mjs";
import { rateLimitDelay } from "../../supabase/functions/_shared/filmRateLimit";

it("honors the reported 4300ms cooldown rather than immediately polling again", () => {
  expect(rateLimitDelay("Rate limit exceeded for trace 01a24495c99d7e7087c0f610654daab9. Retry after 4300ms.")).toBe(4550);
});
it("does not classify uncertain submissions or ordinary failures as retryable throttling", () => {
  expect(rateLimitDelay("Submission uncertain; no automatic duplicate request.")).toBeUndefined();
  expect(rateLimitDelay("Could not save animation status.")).toBeUndefined();
  expect(rateLimitDelay(null)).toBeUndefined();
});
it("re-records once if a clip has no video stream", async () => {
  const render = vi.fn(async () => {});
  const validate = vi.fn().mockRejectedValueOnce(new Error("Stream map '0:v:0' matches no streams.")).mockResolvedValueOnce(undefined);
  await renderValidatedClip(render, validate);
  expect(render).toHaveBeenCalledTimes(2);
  expect(validate).toHaveBeenCalledTimes(2);
});
it("stops after two failed recordings and retains the exact final error", async () => {
  const error = new Error("Stream map '0:v:0' matches no streams.");
  const render = vi.fn(async () => {});
  await expect(renderValidatedClip(render, async () => { throw error; })).rejects.toBe(error);
  expect(render).toHaveBeenCalledTimes(2);
});
it("does not re-record a valid clip", async () => {
  const render = vi.fn(async () => {});
  await renderValidatedClip(render, async () => {});
  expect(render).toHaveBeenCalledTimes(1);
});