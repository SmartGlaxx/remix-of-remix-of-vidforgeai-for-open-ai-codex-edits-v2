import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownedVideoPath, signSpeedJob, sourceSubtitles, speedCopyPath, verifySpeedJob } from "../../supabase/functions/_shared/videoExportSpeed";

beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(() => vi.unstubAllGlobals());

describe("speed export storage and receipts", () => {
  const source = { kind: "explainer" as const, id: "saved-id" };

  it("accepts only the finished media convention for that owner and format", () => {
    expect(ownedVideoPath("owner/saved-id/final-62abc.mp4", "owner", source)).toBe(true);
    expect(ownedVideoPath("owner/film-saved-id-final.mp4", "owner", { ...source, kind: "character" })).toBe(true);
    expect(ownedVideoPath("other/saved-id/final.mp4", "owner", source)).toBe(false);
    expect(ownedVideoPath("owner/saved-id/../other/final.mp4", "owner", source)).toBe(false);
    expect(sourceSubtitles("owner/saved-id/final-62abc.mp4")).toBe("owner/saved-id/subtitles.srt");
  });

  it("uses a separate immutable copy key per source revision and speed", async () => {
    const revision = "owner/saved-id/final.mp4";
    const path = await speedCopyPath("owner", source, revision, 1.4);
    expect(path).toMatch(/^owner\/saved-id\/speed-[\da-f]{32}-140\.mp4$/);
    expect(await speedCopyPath("owner", source, revision, 1.4)).toBe(path);
    expect(await speedCopyPath("owner", source, revision, 0.75)).not.toBe(path);
    expect(await speedCopyPath("owner", source, revision.replace("final.mp4", "edited.mp4"), 1.4)).not.toBe(path);
  });

  it("binds a provider job receipt to the owner, copy key and server signing key", async () => {
    const receipt = await signSpeedJob("local-test-secret", "owner", "speed-copy", "provider-job");
    expect(await verifySpeedJob("local-test-secret", "owner", "speed-copy", receipt)).toBe("provider-job");
    expect(await verifySpeedJob("local-test-secret", "other", "speed-copy", receipt)).toBeNull();
    expect(await verifySpeedJob("local-test-secret", "owner", "other-copy", receipt)).toBeNull();
    expect(await verifySpeedJob("local-test-secret", "owner", "speed-copy", receipt.replace("provider-job", "another-job"))).toBeNull();
  });
});
