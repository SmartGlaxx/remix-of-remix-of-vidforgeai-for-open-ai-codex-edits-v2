import type { CaptionConfig } from "./captions";
export function CaptionSettings({value,onChange}:{value:CaptionConfig;onChange:(c:CaptionConfig)=>void}){
  const update=(patch:Partial<CaptionConfig>)=>onChange({...value,...patch});
  return <section className="rounded-xl border border-border bg-muted/20 p-4"><h3 className="text-sm font-semibold">Captions</h3><div className="grid gap-3 p-3">
    <label><input type="checkbox" checked={value.enabled} onChange={e=>update({enabled:e.target.checked})}/> Enable captions</label>
    {value.enabled && <><label><input type="checkbox" checked={value.burnIn} onChange={e=>update({burnIn:e.target.checked})}/> Burn captions into video</label>
    {value.burnIn && <>
      <label><input type="checkbox" checked={value.highlight ?? false} onChange={e=>update({highlight:e.target.checked})}/> Highlight spoken word</label>
      <label>Size <select className="ml-2 rounded-lg border border-border bg-background px-3 py-2" value={value.fontSize} onChange={e=>update({fontSize:Number(e.target.value) as CaptionConfig["fontSize"]})}>{[28,36,46].map(n=><option key={n}>{n}</option>)}</select></label>
      {([["fontFamily",["sans","serif","display"]],["style",["pill","shadow","plain"]],["placement",["bottom","center"]]] as const).map(([key,options])=><label key={key}>{key==="fontFamily"?"Font":key} <select className="ml-2 rounded-lg border border-border bg-background px-3 py-2" value={value[key]} onChange={e=>update({[key]:e.target.value})}>{options.map(o=><option key={o}>{o}</option>)}</select></label>)}
    </>}</>}
    {value.enabled && <p className="text-xs text-muted-foreground">Applies to new exports. Word timing follows narration pace.</p>}
  </div></section>;
}
