import { useEffect, useRef } from "react";
import { handForVoice, handTones, loadDrawingHand, type HandModel, type HandTone } from "./drawingHand";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";

function HandPreview({model,tone}:{model:HandModel;tone:HandTone}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current;
    let active=true;
    if(canvas)canvas.width=54;
    void loadDrawingHand(model,tone).then(hand=>{
      if(active)canvas?.getContext("2d")?.drawImage(hand,0,0,54,40);
    }).catch(()=>{ /* The tone label stays visible if the preview cannot load. */ });
    return ()=>{active=false;};
  },[model,tone]);
  return <canvas ref={ref} aria-hidden width={54} height={40} className="h-5 w-[27px] shrink-0"/>;
}

export function HandSelect({value,onChange,voice,gender}:{value:HandTone;onChange:(value:HandTone)=>void;voice?:string;gender?:HandModel}) {
  const model=handForVoice(voice,gender);
  return <div className="space-y-1">
    <label id="hand-label" className="block text-sm font-medium">Drawing hand skin tone</label>
    <Select value={value} onValueChange={tone=>onChange(tone as HandTone)}>
      <SelectTrigger aria-labelledby="hand-label" className="w-full rounded-xl">
        <div className="flex w-full items-center justify-between gap-2 pr-2">
          <span>{handTones.find(tone=>tone.id===value)?.label}</span><HandPreview model={model} tone={value}/>
        </div>
      </SelectTrigger>
      <SelectContent>{handTones.map(tone=><SelectItem key={tone.id} value={tone.id} className="[&>span:last-child]:w-full">
        <span className="flex w-full items-center justify-between gap-2 pr-2"><span>{tone.label}</span><HandPreview model={model} tone={tone.id}/></span>
      </SelectItem>)}</SelectContent>
    </Select>
    <span className="block text-xs text-muted-foreground">{model==="male"?"Male":"Female"} hand follows the selected narrator voice.</span>
  </div>;
}
