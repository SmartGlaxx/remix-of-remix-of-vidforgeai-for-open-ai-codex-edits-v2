import { handForVoice, handPreviewUrl, handTones, type HandModel, type HandTone } from "./drawingHand";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";

export function HandSelect({value,onChange,voice,gender}:{value:HandTone;onChange:(value:HandTone)=>void;voice?:string;gender?:HandModel}) {
  const model=handForVoice(voice,gender);
  const preview=(tone:HandTone)=><img src={handPreviewUrl(model,tone)} alt="" className="h-10 w-16 rounded-md bg-white object-cover"/>;
  return <div className="space-y-1">
    <label id="hand-label" className="block text-sm font-medium">Drawing hand skin tone</label>
    <Select value={value} onValueChange={tone=>onChange(tone as HandTone)}>
      <SelectTrigger aria-labelledby="hand-label" className="h-14 w-full rounded-xl">
        <span className="flex items-center gap-3">{preview(value)}<span>{handTones.find(tone=>tone.id===value)?.label}</span></span>
      </SelectTrigger>
      <SelectContent>{handTones.map(tone=><SelectItem key={tone.id} value={tone.id}>
        <span className="flex items-center gap-3">{preview(tone.id)}<span>{tone.label}</span></span>
      </SelectItem>)}</SelectContent>
    </Select>
    <span className="block text-xs text-muted-foreground">{model==="male"?"Male":"Female"} hand follows the selected narrator voice.</span>
  </div>;
}
