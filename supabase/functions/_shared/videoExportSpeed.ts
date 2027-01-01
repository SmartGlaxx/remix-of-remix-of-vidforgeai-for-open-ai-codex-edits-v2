export const videoExportSpeeds = ["0.65", "0.70", "0.75", "0.80", "0.85", "0.90", "0.95", "1.0", "1.10", "1.20", "1.25", "1.30", "1.40", "1.5"];
export type SpeedExportSource = { kind: "explainer" | "character" | "director"; id: string };
export const speedExportRoute = "capscify/export-speed";

export function ownedVideoPath(path: unknown, owner: string, source: SpeedExportSource): path is string {
  const prefix = source.kind === "character" ? `${owner}/film-${source.id}-` : `${owner}/${source.id}/`;
  return typeof path === "string" && path.startsWith(prefix) && /^[\w.-]+\.mp4$/i.test(path.slice(prefix.length));
}

export function sourceSubtitles(path: string) {
  return path.replace(/[^/]+$/, "subtitles.srt");
}

export async function speedCopyPath(owner: string, source: SpeedExportSource, revision: string, rate: number) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${source.kind}:${revision}`));
  const hash = [...new Uint8Array(digest)].slice(0, 16).map(byte => byte.toString(16).padStart(2, "0")).join("");
  return `${owner}/${source.id}/speed-${hash}-${Math.round(rate * 100)}.mp4`;
}

const encode = (value: string) => new TextEncoder().encode(value);
async function signingKey(secret: string) {
  return crypto.subtle.importKey("raw", encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSpeedJob(secret: string, owner: string, path: string, job: string) {
  const deadline = Date.now() + 24 * 60 * 60 * 1000;
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encode(JSON.stringify([owner, path, job, deadline])));
  return `${job}.${deadline}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`;
}

export async function verifySpeedJob(secret: string, owner: string, path: string, receipt: string) {
  const [job, deadline, signature, extra] = receipt.split(".");
  if (extra !== undefined || !/^[\w-]{1,200}$/.test(job) || !/^\d{13}$/.test(deadline ?? "") ||
      Number(deadline) < Date.now() || !/^[A-Za-z0-9+/]{43}=$/.test(signature ?? "")) return null;
  const valid = await crypto.subtle.verify("HMAC", await signingKey(secret),
    Uint8Array.from(atob(signature), c => c.charCodeAt(0)), encode(JSON.stringify([owner, path, job, Number(deadline)])));
  return valid ? job : null;
}
