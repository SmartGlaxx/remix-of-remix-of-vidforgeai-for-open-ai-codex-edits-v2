import { handForVoice, type HandTone } from "./drawingHand";

export function HandSelect({value,onChange,voice}:{value:HandTone;onChange:(value:HandTone)=>void;voice?:string}) {
  return <label className="block">Drawing hand skin tone
    <select className="mt-1 block w-full rounded-md border bg-background px-3 py-2" value={value}
      onChange={event=>onChange(event.target.value as HandTone)}>
      <option value="white">White</option><option value="brown">Brown</option><option value="black">Black</option>
    </select>
    <span className="mt-1 block text-xs text-muted-foreground">{handForVoice(voice)==="male"?"Male":"Female"} hand follows the selected narrator voice.</span>
  </label>;
}
