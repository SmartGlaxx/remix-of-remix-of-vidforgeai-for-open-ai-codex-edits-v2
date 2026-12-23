import { useDeferredValue, useId, useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkPlus, Lightbulb, Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { listSavedTitles, saveTitle } from "./titleIdeas";

export const savedTitlesKey = ["title-ideas"];

/** The searchable list inside the picker. Mounted only while open, so closed fields make no requests. */
function SavedTitleList({ current, onPick }: { current: string; onPick: (title: string) => void }) {
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search);
  const client = useQueryClient();
  const { data, error, isPending } = useQuery({ queryKey: [...savedTitlesKey, query, 20], queryFn: () => listSavedTitles(20, query), placeholderData: keepPreviousData });
  const save = useMutation({ mutationFn: saveTitle, onSuccess: () => client.invalidateQueries({ queryKey: savedTitlesKey }) });
  const typed = current.replace(/\s+/g, " ").trim();
  return <div className="grid gap-2">
    <Input autoFocus type="search" aria-label="Search saved titles" placeholder="Search saved titles…" value={search} onChange={e => setSearch(e.target.value)} />
    {isPending && <p className="px-1 text-xs text-muted-foreground">Loading saved titles…</p>}
    {error && <p role="alert" className="px-1 text-xs text-destructive">{(error as Error).message}</p>}
    {data && !data.titles.length && <p className="px-1 py-2 text-xs text-muted-foreground">{query.trim() ? "No saved titles match your search." : "You have no saved titles yet."}</p>}
    {!!data?.titles.length && <ul aria-label="Saved titles to choose from" className="max-h-56 overflow-y-auto">
      {data.titles.map(item => <li key={item.id}><button type="button" className="flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none" onClick={() => onPick(item.title)}>
        {item.favorite ? <Star aria-hidden className="mt-0.5 size-3.5 shrink-0 fill-primary text-primary" /> : <Bookmark aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />}
        <span className="min-w-0"><span className="block">{item.title}</span>{item.niche && <span className="block truncate text-xs text-muted-foreground">{item.niche}</span>}</span>
      </button></li>)}
    </ul>}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs">
      <Link to="/dashboard/social-readiness" className="inline-flex items-center gap-1 text-primary hover:underline"><Lightbulb aria-hidden className="size-3.5" />Brainstorm more titles</Link>
      {typed && <button type="button" disabled={save.isPending || save.isSuccess} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground disabled:opacity-60" onClick={() => save.mutate({ title: typed })}>
        <BookmarkPlus aria-hidden className="size-3.5" />{save.isSuccess ? "Saved" : "Save current title"}</button>}
    </div>
    {save.error && <p role="alert" className="text-xs text-destructive">{(save.error as Error).message}</p>}
  </div>;
}

/** A title input that can also be filled from the titles saved in Social Readiness Lab. */
export default function TitleField({ label, value, onChange, maxLength = 150, placeholder, disabled, required, className = "ws-field" }: {
  label: string; value: string; onChange: (title: string) => void; maxLength?: number; placeholder?: string; disabled?: boolean; required?: boolean; className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return <div className={className}>
    <label htmlFor={id}>{label}</label>
    <div className="relative">
      <Input id={id} className="pr-11" value={value} maxLength={maxLength} placeholder={placeholder} disabled={disabled} required={required} onChange={e => onChange(e.target.value)} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild><button type="button" disabled={disabled} aria-label="Choose from saved titles" title="Choose from saved titles"
          className="absolute inset-y-1 right-1 grid w-9 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"><Bookmark aria-hidden className="size-4" /></button></PopoverTrigger>
        <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-3">
          <SavedTitleList current={value} onPick={title => { onChange(title.slice(0, maxLength)); setOpen(false); }} />
        </PopoverContent>
      </Popover>
    </div>
  </div>;
}
