import type { HandTone } from "./drawingHand";

export function HandSelect({value,onChange}:{value:HandTone;onChange:(value:HandTone)=>void}) {
  return <label className="block">Drawing hand
    <select className="mt-1 block w-full rounded-md border bg-background px-3 py-2" value={value}
      onChange={event=>onChange(event.target.value as HandTone)}>
      <option value="white">White</option><option value="brown">Brown</option><option value="black">Black</option>
    </select>
  </label>;
}
