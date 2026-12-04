export function flattenSectionText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(flattenSectionText).filter(Boolean).join(" ");
  if (!value || typeof value !== "object") return "";
  const fields = value as Record<string, unknown>;
  for (const key of ["text", "content", "lines", "dialogue", "line", "spoken"]) {
    const spoken = flattenSectionText(fields[key]);
    if (spoken) return spoken;
  }
  return "";
}

export function checkedScript(text: string): string {
  if (!text.trim() || text.includes("[object Object]"))
    throw new Error("The script contains missing spoken text. Restore or regenerate the script before planning scenes.");
  return text.trim();
}

export function assembleScript(sections: unknown): string {
  if (!Array.isArray(sections)) throw new Error("The writer returned no script sections.");
  return checkedScript(sections.map(section => checkedScript(flattenSectionText(section))).join(" "));
}
