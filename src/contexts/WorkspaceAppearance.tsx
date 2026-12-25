import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
export const workspaceAccents = [
  { id: "iris", name: "Iris", color: "#c3b1ff", description: "Genvast Director lavender" },
  { id: "mint", name: "Mint", color: "#2fe6a7", description: "Coastal green" },
  { id: "magenta", name: "Magenta", color: "#ff4da6", description: "Vivid pink" },
  { id: "lime", name: "Lime", color: "#b8e62e", description: "Electric chartreuse" },
  { id: "amber", name: "Amber", color: "#ffb020", description: "Warm gold" },
  { id: "cyan", name: "Cyan", color: "#2ec5e6", description: "Ocean blue" },
];
export const workspaceFonts = [
  { id: "default", name: "Instrument Sans + Inter", description: "Default workspace pairing" },
  { id: "plus-jakarta-sans", name: "Plus Jakarta Sans", description: "Modern geometric UI" },
  { id: "space-grotesk", name: "Space Grotesk", description: "Sharp and technical" },
  { id: "dm-sans", name: "DM Sans", description: "Clean and readable" },
  { id: "manrope", name: "Manrope", description: "Balanced and approachable" },
  { id: "sora", name: "Sora", description: "Crisp and futuristic" },
] as const;
type FontFamily = typeof workspaceFonts[number]["id"];
const fontStorageKey = "genvast-director-font-family";
const defaultFont = workspaceFonts[0].id;
const Context = createContext({
  accent: "iris", setAccent: (_value: string) => {},
  fontFamily: defaultFont as FontFamily, setFontFamily: (_value: FontFamily) => {},
});

export function WorkspaceAppearanceProvider({ children }: { children: ReactNode }) {
  const [accent, setAccent] = useState(() => { try { return localStorage.getItem("genvast-director-accent") || "iris"; } catch { return "iris"; } });
  const [fontFamily, setFontFamily] = useState<FontFamily>(() => {
    try {
      const saved = localStorage.getItem(fontStorageKey);
      return workspaceFonts.find(item => item.id === saved)?.id ?? defaultFont;
    } catch { return defaultFont; }
  });
  useEffect(() => { try { localStorage.setItem("genvast-director-accent", accent); } catch { /* Browser storage may be unavailable. */ } }, [accent]);
  useEffect(() => {
    try { localStorage.setItem(fontStorageKey, fontFamily); } catch { /* Browser storage may be unavailable. */ }
    const root = document.documentElement;
    root.dataset.fontFamily = fontFamily;
    return () => { delete root.dataset.fontFamily; };
  }, [fontFamily]);
  return <Context.Provider value={{ accent, setAccent, fontFamily, setFontFamily }}>{children}</Context.Provider>;
}
export const useWorkspaceAppearance = () => useContext(Context);
export function WorkspaceThemeDots() {
  const { accent, setAccent } = useWorkspaceAppearance();
  return <div className="workspace-theme-dots" aria-label="Workspace accent">{workspaceAccents.map((item) => <button key={item.id} type="button" aria-label={`${item.name} theme`} title={`${item.name} theme`} aria-pressed={accent === item.id} style={{ background: item.color }} onClick={() => setAccent(item.id)} />)}</div>;
}
