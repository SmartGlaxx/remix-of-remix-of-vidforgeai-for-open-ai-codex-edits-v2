import sans from "./letteringFonts/sans-regular.woff2";
import sansBold from "./letteringFonts/sans-bold.woff2";
import marker from "./letteringFonts/marker-regular.woff2";
import markerBold from "./letteringFonts/marker-bold.woff2";
import serif from "./letteringFonts/serif-regular.woff2";
import serifBold from "./letteringFonts/serif-bold.woff2";
import condensed from "./letteringFonts/condensed-regular.woff2";
import condensedBold from "./letteringFonts/condensed-bold.woff2";
import mono from "./letteringFonts/mono-regular.woff2";

const faces = {
  sans: [sans, sansBold],
  marker: [marker, markerBold],
  serif: [serif, serifBold],
  condensed: [condensed, condensedBold],
  mono: [mono],
};

const pending = new Map<string, Promise<void>>();

export function letteringFontStack(id: string) {
  return `"Board ${id}", ${id === "mono" ? "monospace" : id === "serif" ? "serif" : "sans-serif"}`;
}

export function loadWhiteboardFont(id: string) {
  const sources = faces[id as keyof typeof faces];
  if (!sources || typeof FontFace === "undefined" || !document.fonts) return Promise.resolve();
  const existing = pending.get(id);
  if (existing) return existing;
  const loading = Promise.allSettled(sources.map(async (source, index) => {
    const face = new FontFace(`Board ${id}`, `url("${source}") format("woff2")`, { weight: index ? "700" : "400" });
    await face.load();
    document.fonts.add(face);
  })).then(() => undefined);
  pending.set(id, loading);
  return loading;
}
