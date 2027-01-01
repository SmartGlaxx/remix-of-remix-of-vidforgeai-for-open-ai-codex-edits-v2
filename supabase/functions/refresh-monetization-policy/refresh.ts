import { monetizationPolicySources, type PolicyCard } from "../_shared/monetizationGuide.ts";
import { platformRules, type MonetizationPlatform } from "../_shared/monetizationPlatforms.ts";

type Document = { url: string; text: string };
type CardDraft = { title: string; detail: string; sourceIndex: number; evidence: string };
export type SavedPolicy = { source_hash: string; confirmed_at: string; disqualifiers: PolicyCard[]; steps: PolicyCard[] };
type Dependencies = {
  fetchDocument: (url: string) => Promise<Document>;
  summarize: (input: { platform: string; sources: Document[] }) => Promise<unknown>;
  now?: () => Date;
};

const cleanup = (text: string) => text.replace(/\s+/gu, " ").trim();

function readableText(html: string) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  const main = clean.match(/<(main|article)\b[^>]*>([\s\S]*?)<\/\1\s*>/i)?.[2] ?? clean;
  return cleanup(main.replace(/<(nav|footer|header)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|quot|apos|nbsp|lt|gt|#\d+|#x[\da-f]+);/gi, entity => {
      const mapped: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&nbsp;": " ", "&lt;": "<", "&gt;": ">" };
      if (entity[1] !== "#") return mapped[entity.toLowerCase()] ?? entity;
      const code = Number(entity.slice(2, -1).replace(/^x/i, "0x"));
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    }));
}

export async function fetchOfficialDocument(source: string, fetcher = fetch): Promise<Document> {
  let url = new URL(source);
  const expectedOrigin = url.origin;
  const metaHelpOrigins = ["https://help.instagram.com", "https://www.facebook.com", "https://facebook.com",
    "https://business-auth.facebook.com", "https://business.facebook.com", "https://srt.facebook.com"];
  const allowedOrigins = metaHelpOrigins.includes(expectedOrigin) ? metaHelpOrigins : [expectedOrigin];
  const signal = AbortSignal.timeout(12_000);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!allowedOrigins.includes(url.origin) || url.username || url.password) throw new Error("Policy source redirected outside its official origin.");
    const response = await fetcher(url, { redirect: "manual", signal, headers: { "Accept-Language": "en-US,en;q=0.9" } });
    if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
      url = new URL(response.headers.get("location")!, url);
      await response.body?.cancel();
      continue;
    }
    if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("text/html")) {
      await response.body?.cancel();
      throw new Error("Official policy source unavailable.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = "", bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4 * 1024 * 1024) {
        await reader.cancel();
        throw new Error("Policy source too large.");
      }
      html += decoder.decode(value, { stream: true });
    }
    html += decoder.decode();
    const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
    const text = readableText(html);
    if (/^\/(?:login|checkpoint)(?:[/.]|$)/i.test(url.pathname) || text.length < 600 || text.length > 110_000 || /page not found|access denied|just a moment|log in|sign in|verify you are human|loading/i.test(title))
      throw new Error("Official policy source did not return a usable document.");
    return { url: source, text };
  }
  throw new Error("Too many redirects from official policy source.");
}

function validCards(value: unknown, documents: Document[]): PolicyCard[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 10) throw new Error("Incomplete policy guide.");
  const titles = new Set<string>();
  return value.map((item: Partial<CardDraft> | null) => {
    if (!item || typeof item.title !== "string" || typeof item.detail !== "string" || typeof item.evidence !== "string" ||
        typeof item.sourceIndex !== "number" || !Number.isInteger(item.sourceIndex))
      throw new Error("Invalid policy card.");
    const title = cleanup(item.title), detail = cleanup(item.detail), evidence = cleanup(item.evidence);
    const source = documents[item.sourceIndex];
    const key = title.toLowerCase();
    if (title.length < 3 || title.length > 100 || detail.length < 10 || detail.length > 550 ||
        evidence.length < 28 || evidence.length > 300 || !source?.text.includes(evidence) || titles.has(key))
      throw new Error("Policy card was not traceable to an official source.");
    titles.add(key);
    // Evidence is used for validation and is not published.
    return { title, detail, source: source.url };
  });
}

export async function refreshMonetizationGuide(platform: MonetizationPlatform, previous: SavedPolicy | null, deps: Dependencies): Promise<SavedPolicy> {
  const confirmed_at = (deps.now?.() ?? new Date()).toISOString();
  const documents = await Promise.all(monetizationPolicySources(platform).map(async url => {
    const document = await deps.fetchDocument(url);
    return { url, text: cleanup(document.text) };
  }));
  const input = JSON.stringify(documents);
  if (input.length > 360_000) throw new Error("Policy source set too large.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  const source_hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  if (previous?.source_hash === source_hash) return { ...previous, confirmed_at };

  const raw = await deps.summarize({ platform: platformRules[platform].name, sources: documents }) as { disqualifiers?: unknown; steps?: unknown } | null;
  const disqualifiers = validCards(raw?.disqualifiers, documents);
  const steps = validCards(raw?.steps, documents);
  return { source_hash, confirmed_at, disqualifiers, steps };
}
