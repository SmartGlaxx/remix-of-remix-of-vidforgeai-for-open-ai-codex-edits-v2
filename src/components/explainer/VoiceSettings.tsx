import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type PyaiVoice = {id:string;name:string;gender:"male"|"female";accent:string};
export const pyaiVoices = [
  { id: "stock_ava_en_us", label: "Ava · American female", gender:"female" },
  { id: "stock_dorit_en_us", label: "Dorit · American female", gender:"female" },
] as const;
export const kokoroVoices = [
  { id: "af_heart", label: "Heart · warm American female" },
  { id: "af_bella", label: "Bella · clear American female" },
  { id: "am_adam", label: "Adam · American male" },
  { id: "bf_emma", label: "Emma · British female" },
  { id: "bm_george", label: "George · British male" },
];
export const narratorVoices = [...pyaiVoices, ...kokoroVoices];
export const defaultVoice: string = pyaiVoices[0].id;
export type VoiceProvider = "pyai" | "kokoro";
export const voiceProvider = (voice: string): VoiceProvider => voice.startsWith("stock_") ? "pyai" : "kokoro";

const field = "mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground focus:ring-2 focus:ring-primary";
export function VoiceSettings({value,onChange,disabled=false,onCatalog}:{value:string;onChange:(voice:string)=>void;disabled?:boolean;onCatalog?:(voices:PyaiVoice[])=>void}){
  const [provider,setProvider]=useState<VoiceProvider>(voiceProvider(value));
  const [catalog,setCatalog]=useState<PyaiVoice[]>([]);
  const [catalogError,setCatalogError]=useState("");
  useEffect(()=>{
    let active=true;
    void supabase.functions.invoke("generate-speech",{body:{action:"list_voices"}}).then(({data,error})=>{
      if(!active)return;
      if(error || data?.error || !Array.isArray(data?.voices)) {setCatalogError("More PyAI voices are temporarily unavailable.");return;}
      setCatalog(data.voices);onCatalog?.(data.voices);
    }).catch(()=>{if(active)setCatalogError("More PyAI voices are temporarily unavailable.");});
    return ()=>{active=false;};
  },[]);
  const list = provider==="pyai" ? catalog.length ? catalog.map(v=>({id:v.id,label:`${v.name} · ${v.accent} ${v.gender}`})) : pyaiVoices : kokoroVoices;
  return <div className="space-y-4">
    <label className="block space-y-2 text-sm font-medium">Voice engine
      <select className={field} value={provider} disabled={disabled} onChange={e=>{const next=e.target.value as VoiceProvider;setProvider(next);onChange((next==="pyai"?pyaiVoices:kokoroVoices)[0].id);}}>
        <option value="pyai">PyAI (default)</option>
        <option value="kokoro">Kokoro</option>
      </select>
    </label>
    <label className="block space-y-2 text-sm font-medium">Narrator voice
      <select className={field} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>
        {list.map(voice=><option key={voice.id} value={voice.id}>{voice.label}</option>)}
      </select>
    </label>
    {provider==="pyai" && catalogError && <p role="status" className="text-xs text-muted-foreground">{catalogError}</p>}
  </div>;
}
