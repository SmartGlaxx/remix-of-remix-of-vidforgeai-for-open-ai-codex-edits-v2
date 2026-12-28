import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { HookReport, HookRole } from "../../../supabase/functions/_shared/hookIntelligence";

const names: Record<HookRole, string> = {opening:"Opening",bridge:"Bridge",handoff:"Chapter handoff",loop:"Open loop",payoff:"Payoff"};
const stamp = (seconds:number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2,"0")}`;

export default function HookCheck({ report, planned, onScene }: { report?: HookReport | null; planned?: boolean; onScene?: (index:number)=>void }) {
  const [urls,setUrls] = useState<Record<string,string>>({});
  useEffect(()=>{
    const paths = [...new Set(report?.points.flatMap(point=>point.stillPaths.filter(path=>!path.startsWith("data:image/jpeg;base64,"))) ?? [])];
    if (!paths.length) return;
    let active = true;
    void supabase.storage.from("film-media").createSignedUrls(paths,3600).then(({data})=>{
      if (active && data) setUrls(Object.fromEntries(data.flatMap(item=>item.path && item.signedUrl ? [[item.path,item.signedUrl]] : [])));
    }).catch(()=>{});
    return ()=>{active=false;};
  },[report]);
  return <section aria-label="Hook Check" className="space-y-3 rounded-xl border border-border p-4">
    <h3 className="font-semibold">Hook Check</h3>
    {!report ? <p className="text-sm text-muted-foreground">{planned ? "Checking the finished video…" : "No hook report"}</p>
      : <><p className="text-sm">{report.summary}</p>
        {report.points.length>0 && <ol className="space-y-3">
          {report.points.map((point,i)=><li key={i} className="space-y-2 rounded-lg border border-border p-3">
            <h4 className="text-sm font-medium">{names[point.role]} · {stamp(point.start)}–{stamp(point.end)} · {point.status==="passed"?"Pass":"Weak"} ({point.score}/100)</h4>
            {point.role==="opening" && <p className="text-xs text-muted-foreground">Planned opening score {report.openingScore}/100</p>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{point.stillPaths.map((path,j)=>(urls[path] || path.startsWith("data:image/jpeg;base64,")) && <img key={path} className="aspect-video w-full rounded object-cover" loading="lazy" src={urls[path] ?? path} alt={`${names[point.role]} still ${j+1}`}/>)}</div>
            <p className="text-sm">{point.spoken || "No timed words in this window."}</p>
            {!!point.reasons.length && <ul className="list-disc pl-5 text-xs text-muted-foreground">{point.reasons.map((reason,i)=><li key={i}>{reason}</li>)}</ul>}
            {onScene && <Button type="button" size="sm" variant="outline" onClick={()=>onScene(point.scene)}>Regenerate this scene</Button>}
          </li>)}
        </ol>}
      </>}
  </section>;
}
