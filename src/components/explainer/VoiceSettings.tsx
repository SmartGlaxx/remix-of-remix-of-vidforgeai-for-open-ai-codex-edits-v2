import { useEffect, useState } from "react";
import { narrationEmotions, normalizeNarrationEmotion, type NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { supabase } from "@/integrations/supabase/client";
import { NarratorPicker } from "./NarratorPicker";
import { VoiceAudition } from "./VoiceAudition";

import { defaultVoice, narrationVoice, elevenVoicePattern } from "../../../supabase/functions/_shared/narrationVoice";

export { defaultVoice, narrationVoice };
export type NarratorVoice = { id: string; name: string; gender?: "male" | "female"; accent: string; previewUrl?: string };
const defaultOption: NarratorVoice = { id: defaultVoice, name: "Default ElevenLabs voice", accent: "" };

export function useNarratorCatalog() {
  const [catalog, setCatalog] = useState<NarratorVoice[]>([]);
  const [defaultPreview, setDefaultPreview] = useState<string>();
  const [catalogError, setCatalogError] = useState("");
  useEffect(() => {
    let active = true;
    void supabase.functions.invoke("generate-speech", { body: { action: "list_voices" } }).then(({ data, error }) => {
      if (!active) return;
      if (error || data?.error || !Array.isArray(data?.voices)) {
        setCatalogError(data?.error ?? "The ElevenLabs voice catalog is temporarily unavailable.");
        return;
      }
      if (typeof data.defaultPreviewUrl === "string" && data.defaultPreviewUrl.startsWith("https://")) setDefaultPreview(data.defaultPreviewUrl);
      setCatalog(data.voices.filter((voice: NarratorVoice) => voice.id !== defaultVoice && elevenVoicePattern.test(voice.id)));
    }).catch(() => {
      if (active) setCatalogError("The ElevenLabs voice catalog is temporarily unavailable.");
    });
    return () => { active = false; };
  }, []);
  return { catalog, catalogError, defaultPreview };
}

export const narratorVoices = [defaultOption];

const field = "mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground focus:ring-2 focus:ring-primary";
export function EmotionSelect({ value, onChange, label = "Emotion", disabled = false }: {
  value: NarrationEmotion; onChange: (emotion: NarrationEmotion) => void; label?: string; disabled?: boolean;
}) {
  return <label className="block text-sm font-medium">{label}
    <select className={field} value={value} disabled={disabled} onChange={e => onChange(normalizeNarrationEmotion(e.target.value))}>
      {narrationEmotions.map(emotion => <option key={emotion} value={emotion}>{emotion[0].toUpperCase() + emotion.slice(1)}</option>)}
    </select>
  </label>;
}

export function VoiceSettings({value,onChange,disabled=false,onCatalog,emotion,onEmotionChange,}:{
  value:string;onChange:(voice:string)=>void;disabled?:boolean;onCatalog?:(voices:NarratorVoice[])=>void;
  emotion?:NarrationEmotion;onEmotionChange?:(emotion:NarrationEmotion)=>void;
}){
  value=narrationVoice(value);
  const { catalog, catalogError, defaultPreview } = useNarratorCatalog();
  useEffect(() => { if (catalog.length) onCatalog?.(catalog); }, [catalog]);
  const list = [{ ...defaultOption, previewUrl: defaultPreview }, ...catalog];
  return <div className="space-y-4">
    <p className="text-xs text-muted-foreground">ElevenLabs narration</p>
    <NarratorPicker voices={list} value={value} onChange={onChange} disabled={disabled} />
    {emotion && onEmotionChange && <EmotionSelect label="Mood" value={emotion} onChange={onEmotionChange} disabled={disabled} />}
    <VoiceAudition voice={value} voiceName={list.find(voice => voice.id === value)?.name ?? "Saved ElevenLabs voice"} previewUrl={list.find(voice => voice.id === value)?.previewUrl} emotion={emotion} disabled={disabled} />
    {catalogError && <p role="status" className="text-xs text-muted-foreground">{catalogError}</p>}
  </div>;
}
