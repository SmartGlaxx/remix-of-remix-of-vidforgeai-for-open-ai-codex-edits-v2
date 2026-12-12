import { useEffect, useState } from "react";
import { narrationEmotions, normalizeNarrationEmotion, type NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { supabase } from "@/integrations/supabase/client";

export type PyaiVoice = {id:string;name:string;gender:"male"|"female";accent:string;emotions?:NarrationEmotion[]};
export const pyaiVoices = [
  { id: "stock_ava_en_us", label: "Ava · American female", gender:"female" },
  { id: "stock_dorit_en_us", label: "Dorit · American female", gender:"female" },
  { id: "stock_aria_en", label: "Aria · English female · expressive", gender:"female" },
] as const;
export const narratorVoices = pyaiVoices;
export const defaultVoice: string = pyaiVoices[0].id;
export const stockVoice = (voice?: string) => voice?.startsWith("stock_") ? voice : defaultVoice;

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
  value:string;onChange:(voice:string)=>void;disabled?:boolean;onCatalog?:(voices:PyaiVoice[])=>void;
  emotion?:NarrationEmotion;onEmotionChange?:(emotion:NarrationEmotion)=>void;pyaiOnly?:boolean;
}){
  value=stockVoice(value);
  const [catalog,setCatalog]=useState<PyaiVoice[]>([]);
  const [catalogError,setCatalogError]=useState("");
  useEffect(()=>{
    let active=true;
    void supabase.functions.invoke("generate-speech",{body:{action:"list_voices"}}).then(({data,error})=>{
      if(!active)return;
      if(error || data?.error || !Array.isArray(data?.voices)) {setCatalogError("More PyAI voices are temporarily unavailable.");return;}
      const voices = data.voices.filter((v:PyaiVoice)=>v.id?.startsWith("stock_"));
      setCatalog(voices);onCatalog?.(voices);
    }).catch(()=>{if(active)setCatalogError("More PyAI voices are temporarily unavailable.");});
    return ()=>{active=false;};
  },[]);
  const catalogList = catalog.map(voice => ({
    id: voice.id, label: `${voice.name} · ${voice.accent} ${voice.gender}${voice.emotions?.some(item => item !== "neutral") ? " · expressive" : ""}`,
  }));
  const list = catalogList.length ? catalogList : pyaiVoices;
  return <div className="space-y-4">
    <p className="text-xs text-muted-foreground">PyAI narration</p>
    <label className="block space-y-2 text-sm font-medium">Narrator voice
      <select className={field} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>
        {!list.some(voice => voice.id === value) && <option value={value}>{pyaiVoices.find(voice => voice.id === value)?.label ?? value}</option>}
        {list.map(voice=><option key={voice.id} value={voice.id}>{voice.label}</option>)}
      </select>
    </label>
    {emotion && onEmotionChange && <div className="space-y-1">
      <EmotionSelect label="Default vocal delivery" value={emotion} onChange={onEmotionChange} disabled={disabled} />
      {catalog.find(voice => voice.id === value)?.emotions?.includes(emotion) === false && emotion !== "neutral"
          ? <p className="text-xs text-muted-foreground">This voice may use its neutral delivery for the selected emotion.</p> : null}
    </div>}
    {catalogError && <p role="status" className="text-xs text-muted-foreground">{catalogError}</p>}
  </div>;
}
