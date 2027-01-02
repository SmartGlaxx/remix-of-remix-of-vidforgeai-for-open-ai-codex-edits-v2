import { useRef, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { researchNotes, type ResearchNote, type ResearchResponse } from "../../../supabase/functions/_shared/briefResearch";

const date = (value: string) => new Date(value).toLocaleDateString();
const freshness = [["24h","Today"],["7d","Past 7 days"],["30d","Past 30 days"],["any","Any time"]];

type Props = { title: string; disabled: boolean; notes: ResearchNote[]; onChange: (notes: ResearchNote[]) => void };

export function BriefResearch({ title, disabled, notes, onChange }: Props) {
  const [open,setOpen] = useState(false);
  const [topic,setTopic] = useState("");
  const [question,setQuestion] = useState("");
  const [recency,setRecency] = useState("7d");
  const [filter,setFilter] = useState("");
  const [result,setResult] = useState<ResearchResponse>();
  const [rows,setRows] = useState<ResearchNote[]>([]);
  const [selected,setSelected] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  const pending = useRef(false);
  const initialized = useRef(false);
  const lastQuery = useRef<{topic:string;question:string;recency:string}>();
  const visible = rows.filter(row => [row.title,row.summary,row.source_domain].some(value =>
    value.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())));
  const chosen = rows.filter(row => selected.includes(row.url));
  const valid = !!topic.trim() && !busy && !disabled;
  const select = (url: string, checked: boolean) => setSelected(previous => checked ? [...new Set([...previous,url])] : previous.filter(value => value !== url));

  async function search(force: boolean) {
    if (!valid || pending.current) return;
    const query = force ? lastQuery.current : {topic:topic.trim(),question:question.trim(),recency};
    if (!query) return;
    pending.current = true;
    setBusy(true);setError("");setNotice("");
    try {
      const {data,error:failure} = await supabase.functions.invoke("social-intelligence", {
        body:{action:"web_research",...query,force_refresh:force},
      });
      if (failure || data?.error) {
        const details = await failure?.context?.json?.().catch(() => null);
        throw new Error(data?.error || details?.error || "Live research is temporarily unavailable.");
      }
      if (!Array.isArray(data?.results) || !Number.isFinite(Date.parse(data?.fetched_at))) throw new Error("Research returned an incomplete response.");
      const report = data as ResearchResponse;
      lastQuery.current = query;
      setResult(report);setRows(researchNotes(report.results.slice(0,10).map(row => ({...row,fetched_at:report.fetched_at}))));
      setSelected([]);setFilter("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Live research is temporarily unavailable.");
    } finally { pending.current = false;setBusy(false); }
  }

  function edit(url: string, patch: Partial<Pick<ResearchNote,"title"|"summary">>) {
    setRows(previous=>previous.map(item=>item.url===url?{...item,...patch}:item));
  }

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value);setNotice(label); }
    catch { setError("Clipboard unavailable. You can select and copy the source link."); }
  }

  function add(replace: boolean) {
    const next = replace ? chosen : [...chosen,...notes.filter(note => !selected.includes(note.url))];
    if (next.length > 10) { setError("Keep up to 10 notes. Remove older notes or replace them with your selection.");return; }
    onChange(next);setOpen(false);
  }

  return <Dialog open={open} onOpenChange={next => {
    if (next && !initialized.current) { setTopic(title.trim().slice(0,200));initialized.current = true; }
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button type="button" variant="outline" disabled={disabled}><Search className="mr-2 h-4 w-4" aria-hidden />Research</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader className="border-b border-border pb-3"><DialogTitle>Research</DialogTitle>
        <DialogDescription>Check sources before drafting. Live searches may incur a charge. Only notes you add are used.</DialogDescription>
      </DialogHeader>
      <form className="space-y-3" onSubmit={event => {event.preventDefault();void search(false);}}>
        <label className="block space-y-1 text-sm">Topic to search<Input required maxLength={200} value={topic} onChange={event=>setTopic(event.target.value)} /></label>
        <label className="block space-y-1 text-sm">What do you want to know?<Textarea rows={2} maxLength={500} value={question} onChange={event=>setQuestion(event.target.value)} /></label>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">Freshness<select className="rounded-md border border-input bg-background p-2" value={recency} onChange={event=>setRecency(event.target.value)}>
            {freshness.map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></label>
          <Button type="submit" disabled={!valid}>Search</Button>
          {result?.cached && <Button type="button" variant="outline" disabled={busy || disabled} onClick={()=>void search(true)}>Refresh</Button>}
        </div>
      </form>
      {busy && <p role="status">Checking sources…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {result && <section aria-label="Research results" className="space-y-3">
        <p className="text-sm">Date researched <time dateTime={result.fetched_at}>{date(result.fetched_at)}</time>{result.cached && <span className="ml-2 rounded border px-2 py-0.5 text-xs">Cached</span>}</p>
        <p className="break-words text-sm text-muted-foreground">{result.query_used}</p>
        {result.conflicts_or_gaps && <p className="text-sm text-muted-foreground">{result.conflicts_or_gaps}</p>}
        {!rows.length ? <p>No source-backed results. Try a different question or freshness range.</p> : <>
          <Input aria-label="Source search filter" placeholder="Filter sources by keyword or domain" value={filter} onChange={event=>setFilter(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={!visible.length} onClick={()=>setSelected(previous=>[...new Set([...previous,...visible.map(row=>row.url)])])}>Select all visible</Button>
            <Button type="button" size="sm" variant="ghost" disabled={!chosen.length} onClick={()=>setSelected([])}>Clear</Button>
            <Button type="button" size="sm" variant="outline" disabled={!chosen.length} onClick={()=>void copy(chosen.map(row=>`${row.title}\n${row.url}\nResearched ${date(row.fetched_at)}`).join("\n\n"),"Citations copied.")}>Copy citations</Button>
          </div>
          {!visible.length && <p className="text-sm text-muted-foreground">No sources match this filter.</p>}
          <div className="max-h-[42dvh] space-y-2 overflow-y-auto">
            {visible.map(row => <article key={row.url} className="space-y-2 rounded-lg border border-border p-3 text-sm">
              <div className="flex items-start gap-2">
                <Checkbox aria-label={`Select ${row.title}`} checked={selected.includes(row.url)} onCheckedChange={checked=>select(row.url,checked===true)} />
                {selected.includes(row.url)
                  ? <Input aria-label="Selected source title" maxLength={200} value={row.title} onChange={event=>edit(row.url,{title:event.target.value})} />
                  : <span className="font-medium">{row.title}</span>}
              </div>
              {selected.includes(row.url) ? <Textarea aria-label={`Summary for ${row.title}`} maxLength={800} value={row.summary} onChange={event=>{
                edit(row.url,{summary:event.target.value});
              }} /> : <p>{row.summary}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <a href={row.url} target="_blank" rel="noopener noreferrer" className="max-w-full truncate text-primary underline" title={row.url}>{row.url}</a>
                <span className="rounded border border-border px-2 py-0.5">{row.source_domain}</span>
                <span className="rounded bg-muted px-2 py-0.5 capitalize">{row.evidence_type}</span>
                {row.published_date && <span className="text-muted-foreground">{row.published_date}</span>}
                <Button type="button" size="sm" variant="ghost" onClick={()=>void copy(row.url,"Link copied.")}>Copy link</Button>
              </div>
            </article>)}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {notes.length>0 && <Button type="button" variant="outline" disabled={disabled || !chosen.length || chosen.some(row=>!row.title.trim() || !row.summary.trim())} onClick={()=>add(true)}>Replace research notes</Button>}
            <Button type="button" disabled={disabled || !chosen.length || chosen.some(row=>!row.title.trim() || !row.summary.trim())} onClick={()=>add(false)}>Add selected to brief</Button>
          </div>
        </>}
      </section>}
    </DialogContent>
  </Dialog>;
}

export function BriefResearchNotes({ notes, disabled, onChange }: Omit<Props,"title">) {
  if (!notes.length) return null;
  const oldest = notes.reduce((first,note)=>note.fetched_at<first ? note.fetched_at : first,notes[0].fetched_at);
  const stale = Date.now()-Date.parse(oldest)>7*86_400_000;
  return <details className="space-y-2 rounded-md border border-border p-3 text-sm">
    <summary className="cursor-pointer font-medium">Research notes ({notes.length}) · checked {date(oldest)}</summary>
    {stale && <p className="text-muted-foreground">Some notes were checked more than 7 days ago. Open Research to check for updates.</p>}
    {notes.map(note=><article key={note.url} className="space-y-2 border-t border-border pt-2">
      <a className="text-primary underline" href={note.url} target="_blank" rel="noopener noreferrer">{note.title}</a>
      <p className="text-xs text-muted-foreground">{note.source_domain}{note.published_date ? " · "+note.published_date : ""} · Checked {date(note.fetched_at)}</p>
      <Textarea disabled={disabled} aria-label={`Saved summary for ${note.title}`} maxLength={800} value={note.summary}
        onChange={event=>onChange(notes.map(item=>item.url===note.url?{...item,summary:event.target.value}:item))} />
      <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={()=>onChange(notes.filter(item=>item.url!==note.url))}>Remove note</Button>
    </article>)}
  </details>;
}
