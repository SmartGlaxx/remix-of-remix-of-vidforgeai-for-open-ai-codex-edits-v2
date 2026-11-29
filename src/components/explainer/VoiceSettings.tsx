export const narratorVoices = [
  { id: "af_heart", label: "Heart · warm American female" },
  { id: "af_bella", label: "Bella · clear American female" },
  { id: "am_adam", label: "Adam · American male" },
  { id: "bf_emma", label: "Emma · British female" },
  { id: "bm_george", label: "George · British male" },
];
export function VoiceSettings({value,onChange,disabled=false}:{value:string;onChange:(voice:string)=>void;disabled?:boolean}){
  return <label className="block space-y-2 text-sm font-medium">Narrator voice
    <select className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground focus:ring-2 focus:ring-primary" value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>
      {narratorVoices.map(voice=><option key={voice.id} value={voice.id}>{voice.label}</option>)}
    </select>
  </label>;
}
