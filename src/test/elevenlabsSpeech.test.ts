import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countSpokenWords } from "../../supabase/functions/_shared/narrationPerformance";
import { elevenLabsText, elevenLabsError, elevenLabsTimeoutMs, requestElevenLabsSpeech, wavFromPcm } from "../../supabase/functions/generate-speech/elevenlabs";
import { ELEVENLABS_MAX_CONCURRENCY, guardedElevenLabsSpeech } from "../../supabase/functions/generate-speech/elevenlabsConcurrency";

describe("ElevenLabs performance narration", () => {
  beforeEach(() => vi.stubGlobal("AbortSignal", { timeout: () => new AbortController().signal }));
  afterEach(() => vi.unstubAllGlobals());
  const text = '[sighs] I didn’t know. <break time="0.8s" /> [deep breath] Now I do.';

  it("counts spoken words without directions or pause durations", () => {
    expect(countSpokenWords(text)).toBe(6);
  });

  it("sends expressive settings and retains SSML breaks on Multilingual v2", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("audio"));
    await requestElevenLabsSpeech("mock", text, "Voice123", "eleven_multilingual_v2", false, send);
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("https://api.elevenlabs.io/v1/text-to-speech/Voice123?output_format=mp3_44100_128");
    const payload = JSON.parse(String(init?.body));
    expect(payload.voice_settings).toEqual({ stability: 0.35, similarity_boost: 0.75, style: 0.45, use_speaker_boost: true });
    expect(payload.text).toContain('<break time="0.8s" />');
    expect(payload.text).not.toContain("[sighs]");
  });

  it("keeps v3 audio tags and converts SSML breaks to audio cues", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("audio"));
    await requestElevenLabsSpeech("mock", text, "Voice123", "eleven_v3", true, send);
    const [url, init] = send.mock.calls[0];
    expect(url).toContain("pcm_44100");
    const payload = JSON.parse(String(init?.body));
    expect(payload.text).toContain("[sighs]");
    expect(payload.text).toContain("[pause]");
    expect(payload.text).not.toContain("<break");
    expect(payload.voice_settings.stability).toBe(0.5);
  });

  it("sends v4 audio tags and v4-compatible stability settings", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("audio"));
    const timeout = vi.fn(() => new AbortController().signal);
    vi.stubGlobal("AbortSignal", { timeout });
    await requestElevenLabsSpeech("mock", text, "Voice123", "eleven_v4", true, send);
    const payload = JSON.parse(String(send.mock.calls[0][1]?.body));
    expect(payload.model_id).toBe("eleven_v4");
    expect(payload.voice_settings).toEqual({stability:.5});
    expect(payload.text).toContain("[sighs]");
    expect(elevenLabsTimeoutMs).toBe(135_000);
    expect(timeout).toHaveBeenCalledWith(135_000);
  });

  it("passes manuscript cues through for v3 and turns legacy pauses into SSML", () => {
    const text = "Hello [sigh] [cough] [pause: 1s] again.";
    expect(elevenLabsText(text, "eleven_v3")).toBe(text);
    for (const model of ["eleven_multilingual_v2", "eleven_turbo_v2_5"]) {
      expect(elevenLabsText(text, model)).toBe('Hello <break time="1s" /> again.');
    }
  });

  it("returns provider-specific messages without retrying a rejected synthesis", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }));
    const response = await requestElevenLabsSpeech("mock", text, "Voice123", "eleven_v3", false, send);
    expect(elevenLabsError(response.status)).toContain("ELEVENLABS_API_KEY");
    expect(elevenLabsError(429)).toContain("rate");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("wraps 44.1 kHz mono PCM in a WAV container", () => {
    const audio = new Uint8Array([1, 2, 3, 4]);
    const wav = wavFromPcm(audio);
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe("RIFF");
    expect(new DataView(wav.buffer).getUint32(24, true)).toBe(44100);
    expect(wav.slice(44)).toEqual(audio);
  });
});

describe("ElevenLabs distributed concurrency guard", () => {
  function slots() {
    const leases = new Map<number, string>();
    return {
      leases,
      claim: async (token: string) => {
        const slot = [0, 1].find(candidate => !leases.has(candidate));
        if (slot === undefined) return null;
        leases.set(slot, token);
        return slot;
      },
      release: async (slot: number, token: string) => {
        if (leases.get(slot) === token) leases.delete(slot);
      },
    };
  }

  it("limits six simultaneous scene narrations to two provider requests across independent callers", async () => {
    const coordination = slots();
    let active = 0;
    let peak = 0;
    const request = vi.fn(async () => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active--;
      return new Response("audio");
    });
    await Promise.all(Array.from({ length: 6 }, () => guardedElevenLabsSpeech(request, {
      ...coordination, pollMs: 1, wait: milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
    })));
    expect(ELEVENLABS_MAX_CONCURRENCY).toBe(2);
    expect(peak).toBe(2);
    expect(request).toHaveBeenCalledTimes(6);
    expect(coordination.leases.size).toBe(0);
  });

  it("releases the slot and retries only explicit 429 responses with bounded backoff", async () => {
    const coordination = slots();
    const request = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response("audio"));
    const delays: number[] = [];
    const response = await guardedElevenLabsSpeech(request, {
      ...coordination, wait: async milliseconds => { delays.push(milliseconds); },
    });
    expect(response.status).toBe(200);
    expect(request).toHaveBeenCalledTimes(2);
    expect(delays).toEqual([2000]);
    expect(coordination.leases.size).toBe(0);
  });

  it("stops after the initial attempt plus three rate-limit retries", async () => {
    const coordination = slots();
    const request = vi.fn(async () => new Response(null, { status: 429 }));
    const delays: number[] = [];
    const response = await guardedElevenLabsSpeech(request, {
      ...coordination, wait: async milliseconds => { delays.push(milliseconds); },
    });
    expect(response.status).toBe(429);
    expect(request).toHaveBeenCalledTimes(4);
    expect(delays).toEqual([2000, 5000, 12000]);
    expect(coordination.leases.size).toBe(0);
  });

  it.each([401, 500])("does not retry non-rate-limit provider failure %i", async status => {
    const coordination = slots();
    const request = vi.fn(async () => new Response(null, { status }));
    expect((await guardedElevenLabsSpeech(request, coordination)).status).toBe(status);
    expect(request).toHaveBeenCalledOnce();
    expect(coordination.leases.size).toBe(0);
  });

  it("never retries an uncertain network failure and still releases its slot", async () => {
    const coordination = slots();
    const request = vi.fn(async () => { throw new Error("connection dropped"); });
    await expect(guardedElevenLabsSpeech(request, coordination)).rejects.toThrow("connection dropped");
    expect(request).toHaveBeenCalledOnce();
    expect(coordination.leases.size).toBe(0);
  });
});
