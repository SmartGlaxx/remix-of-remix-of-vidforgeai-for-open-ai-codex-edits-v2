export const defaultWhiteboardTextDensity = .3;
export const maxWhiteboardHeadingLength = 200;

export const boardLetteringPositions = [
  "top-left", "top-right", "left-margin", "right-margin",
  "bottom-left", "bottom-right", "angled", "center-band",
];

export function whiteboardHeadingText(scene) {
  const explicit = scene.typography?.text;
  const text = String(explicit ?? scene.label ?? "").trim().replace(/\s+/g, " ");
  if (!text || text.length > (explicit == null ? 80 : maxWhiteboardHeadingLength) || !/[\p{L}\p{N}]/u.test(text)) return "";
  if (explicit == null && (/^(?:scene|shot|beat|slide|part|chapter)(?:\s+\d+)?(?:\s*[:.–-])?$/i.test(text)
    || /^(?:introduction|opening|closing|overview|summary|conclusion|untitled)$/i.test(text))) return "";
  return text;
}

function hash(value) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return result >>> 0;
}

export function planWhiteboardHeadings(scenes, seed, options) {
  const pages = new Map();
  const headings = scenes.map(() => []);
  if (!options?.lettering || options.lettering === "none") return headings;
  scenes.forEach((scene, index) => {
    const page = scene.boardRange?.source ?? index;
    if (!pages.has(page)) pages.set(page, []);
    pages.get(page).push(index);
  });
  const density = Number.isFinite(options.textDensity) ? Math.max(.2, Math.min(.4, options.textDensity)) : defaultWhiteboardTextDensity;
  const budget = pages.size ? Math.max(1, Math.round(pages.size * density)) : 0;
  const ranked = [...pages].flatMap(([page, members]) => members.flatMap(index => {
    const scene = scenes[index], text = whiteboardHeadingText(scene);
    if (!text) return [];
    const words = text.split(" ").length;
    const key = hash(`${seed}|heading|${index}`);
    const score = (scene.typography?.text == null ? 0 : 4) + (words >= 2 && words <= 7 ? 4 : 0)
      + (text.length <= 40 ? 2 : 0) + key / 2 ** 32 * 2;
    return [{ page, members, index, text, key, score }];
  })).sort((a, b) => b.score - a.score || a.index - b.index);

  const usedPages = new Set(), usedText = new Set(), selected = [];
  for (const candidate of ranked) {
    if (selected.length >= budget) break;
    const text = candidate.text.toLowerCase();
    if (usedPages.has(candidate.page) || usedText.has(text)) continue;
    usedPages.add(candidate.page);
    usedText.add(text);
    selected.push(candidate);
  }

  const phase = hash(`${seed}|style`) % 120;
  let lastPosition;
  for (const [i, {members,index,text,key}] of selected.sort((a,b) => a.index - b.index).entries()) {
    const scene = scenes[index];
    const positions = boardLetteringPositions.filter(position => position !== lastPosition &&
      (position !== "center-band" || members.length === 1 && (scene.boardCues?.length ?? 0) <= 1));
    lastPosition = positions[key % positions.length];
    const variant = i + phase;
    const layer = scene.boardLetteringLayer === "front" || scene.boardLetteringLayer === "behind"
      ? scene.boardLetteringLayer : variant % 2 ? "front" : "behind";
    const heading = {text, from:scene.boardRange?.from ?? 0, to:scene.boardRange?.to ?? 1,
      position:lastPosition, layer, variant};
    for (const member of members) headings[member].push(heading);
  }
  return headings;
}
