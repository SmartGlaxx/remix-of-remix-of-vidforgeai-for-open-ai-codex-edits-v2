import { useState } from "react";

export const pyaiVoices = [
  { id: "stock_ava_en_us", label: "Ava · American female" },
  { id: "stock_dorit_en_us", label: "Dorit · American female" },
];
export const kokoroVoices = [
  { id: "af_heart", label: "Heart · warm American female" },
  { id: "af_bella", label: "Bella · clear American female" },
  { id: "am_adam", label: "Adam · American male" },
  { id: "bf_emma", label: "Emma · British female" },
  { id: "bm_george", label: "George · British male" },
];
export const narratorVoices = [...pyaiVoices, ...kokoroVoices];
export const defaultVoice = pyaiVoices[0].id;
export type VoiceProvider = "pyai" | "kokoro";
export const voiceProvider = (voice: string): VoiceProvider => voice.startsWith("stock_") ? "pyai" : "kokoro";

const field = "mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground focus:ring-2 focus:ring-primary";
export function VoiceSettings({value,onChange,disabled=false}:{value:string;onChange:(voice:string)=>void;disabled?:boolean}){
  const [provider,setProvider]=useState<VoiceProvider>(voiceProvider(value));
  const list = provider==="pyai" ? pyaiVoices : kokoroVoices;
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
  </div>;
}
