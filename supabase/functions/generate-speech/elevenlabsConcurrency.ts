export const ELEVENLABS_MAX_CONCURRENCY = 2;
export const ELEVENLABS_RATE_LIMIT_DELAYS = [2_000, 5_000, 12_000] as const;

export class ElevenLabsConcurrencyError extends Error {}

type Coordination = {
  claim(token: string): Promise<number | null>;
  release(slot: number, token: string): Promise<void>;
  wait?(milliseconds: number): Promise<void>;
  now?(): number;
  maxWaitMs?: number;
  pollMs?: number;
  retryDelays?: readonly number[];
  token?: string;
};

const sleep = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds));

function retryAfterMs(response: Response) {
  const value = response.headers.get("Retry-After");
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(15_000, Math.max(0, seconds * 1000));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.min(15_000, Math.max(0, date - Date.now())) : 0;
}

async function claimSlot(coordination: Coordination, token: string) {
  const wait = coordination.wait ?? sleep;
  const now = coordination.now ?? Date.now;
  const started = now();
  const maxWaitMs = coordination.maxWaitMs ?? 120_000;
  const pollMs = coordination.pollMs ?? 250;
  while (now() - started <= maxWaitMs) {
    const slot = await coordination.claim(token);
    if (slot !== null) return slot;
    await wait(pollMs);
  }
  throw new ElevenLabsConcurrencyError("ElevenLabs narration is still busy. Saved work is retained; please retry shortly.");
}

// Coordinates every function instance through the database. Only an explicit 429
// is safe to repeat: connection and other provider failures may be uncertain.
export async function guardedElevenLabsSpeech(request: () => Promise<Response>, coordination: Coordination) {
  const token = coordination.token ?? crypto.randomUUID();
  const wait = coordination.wait ?? sleep;
  const delays = coordination.retryDelays ?? ELEVENLABS_RATE_LIMIT_DELAYS;
  for (let attempt = 0; ; attempt++) {
    const slot = await claimSlot(coordination, token);
    let retryDelay: number | undefined;
    try {
      const response = await request();
      if (response.status !== 429 || attempt >= delays.length) return response;
      retryDelay = Math.max(delays[attempt], retryAfterMs(response));
      await response.body?.cancel();
    } finally {
      // An expired database lease is the fallback if this release cannot complete.
      try { await coordination.release(slot, token); } catch { /* lease expiry releases it */ }
    }
    await wait(retryDelay!);
  }
}
