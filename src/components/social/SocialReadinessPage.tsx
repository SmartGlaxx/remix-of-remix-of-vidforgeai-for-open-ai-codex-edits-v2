import { useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, Clapperboard, Copy, FlaskConical, Lock, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import FeatureGate from "@/components/common/FeatureGate";
import { supabase } from "@/integrations/supabase/client";
import { titleKey, type BrainstormResult, type CompetitorSnapshot, type ResearchRecency } from "../../../supabase/functions/_shared/socialIntelligence";
import { listSavedTitles, removeTitle, removeTitles, saveTitle, setFavorite, setFavorites } from "./titleIdeas";
import { BrainstormActionGuide, BrainstormResearchResults, CompetitorTable } from "./ResearchResults";
import { AuthContext } from "@/contexts/authState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import MonetizationCheck from "./MonetizationCheck";
import { createVideoFromTitle, preferredPlatform, savePreferredPlatform } from "./monetizationPreference";
import { platformId, type MonetizationPlatform } from "../../../supabase/functions/_shared/monetizationPlatforms";
import TitleField, { savedTitlesKey as savedKey } from "./TitleField";

type OpenLab = (title: string, niche?: string) => void;

type TitleReview = {
  viral_score: number;
  curiosity_gap: { rating: number; explanation: string };
  emotional_valence: number;
  mobile_character_safe: boolean;
  power_words: string[];
  alternative_titles: { style: string; title: string }[];
};

async function research<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("social-intelligence", { body });
  if (!error && !data?.error) return data;
  const detail = await error?.context?.json?.().catch(() => null);
  throw new Error(detail?.error || data?.error || error?.message || "Research could not be completed.");
}

function TitleTester({ initialTitle = "", initialTopic = "", autoRun = false, platform }: { initialTitle?: string; initialTopic?: string; autoRun?: boolean; platform?: MonetizationPlatform }) {
  const [title, setTitle] = useState(initialTitle);
  const [topic, setTopic] = useState(initialTopic);
  const [review, setReview] = useState<TitleReview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  async function analyze(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !title.trim()) return;
    setBusy(true); setError(""); setCopied(""); setReview(undefined);
    try { setReview(await research<TitleReview>({ action: "analyze_title", title: title.trim(), topic: topic.trim(), ...(platform ? {platform} : {}) })); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  // Opened from a chosen title: score it straight away, once.
  const started = useRef(false);
  useEffect(() => {
    if (!autoRun || started.current) return;
    started.current = true;
    void analyze();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the title the lab was opened with
  }, []);
  return <div className="space-y-4">
    <form onSubmit={analyze} className="space-y-3">
      <TitleField label="Video title" className="grid gap-1 text-sm" value={title} maxLength={250} onChange={next => { setTitle(next); setReview(undefined); }} disabled={busy} required />
      <label className="block space-y-1 text-sm">Topic or hook (optional)<Input value={topic} maxLength={4500} onChange={e => { setTopic(e.target.value); setReview(undefined); }} disabled={busy} /></label>
      <Button disabled={busy || !title.trim()}>{busy ? "Analyzing…" : review ? "Analyze again" : "Analyze title"}</Button>
    </form>
    {review && <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="grid size-20 shrink-0 place-items-center rounded-full p-1" style={{ background: `conic-gradient(hsl(var(--primary)) ${review.viral_score}%, hsl(var(--muted)) 0)` }}>
          <div className="grid size-full place-items-center rounded-full bg-background font-semibold" aria-label={`Title score ${review.viral_score} out of 100`}>{review.viral_score}</div>
        </div>
        <div className="text-sm"><p className="font-semibold">Title potential</p><p className="text-muted-foreground">Curiosity {review.curiosity_gap.rating}/100 · Emotional appeal {review.emotional_valence}/100</p>
          <p className="text-muted-foreground">{review.mobile_character_safe ? "Within the 60-character mobile target" : "Over 60 characters. The end may be cut off on mobile."}</p></div>
      </div>
      <p className="text-sm">{review.curiosity_gap.explanation}</p>
      {!!review.power_words.length && <div className="flex flex-wrap gap-2 text-sm" aria-label="Power words">{review.power_words.map((word, index) => <mark key={index} className="rounded bg-primary/15 px-2 text-foreground">{word}</mark>)}</div>}
      <ul className="divide-y">{review.alternative_titles.map(alternative => <li key={alternative.style} className="flex items-center justify-between gap-2 py-2">
        <div><p className="text-xs text-muted-foreground">{alternative.style}</p><p className="text-sm">{alternative.title}</p></div>
        <Button type="button" size="sm" variant="outline" aria-label={`Copy ${alternative.style} title`} onClick={async () => {
          try { await navigator.clipboard.writeText(alternative.title); setCopied(alternative.style); }
          catch { setError("Clipboard access is unavailable. Select the title to copy it."); }
        }}>{copied === alternative.style ? "Copied" : "Copy"}</Button>
      </li>)}</ul>
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

function Benchmarks({ initialKeyword = "", autoRun = false }: { initialKeyword?: string; autoRun?: boolean }) {
  const [keyword, setKeyword] = useState(initialKeyword.slice(0, 120));
  const [results, setResults] = useState<CompetitorSnapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function search(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !keyword.trim()) return;
    setBusy(true); setError(""); setResults(undefined);
    try { setResults(await research({ action: "competitor_intel", keyword: keyword.trim() })); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  const started = useRef(false);
  useEffect(() => {
    if (!autoRun || started.current) return;
    started.current = true;
    void search();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the niche the lab was opened with
  }, []);
  return <div className="space-y-3">
    <form onSubmit={search} className="flex items-end gap-2">
      <label className="min-w-0 flex-1 space-y-1 text-sm">Keyword or topic<Input value={keyword} maxLength={120} onChange={e => setKeyword(e.target.value)} disabled={busy} required /></label>
      <Button disabled={busy || !keyword.trim()}>{busy ? "Searching…" : "Search"}</Button>
    </form>
    {results && <CompetitorTable results={results} />}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

type Idea = BrainstormResult["ideas"][number];
const SAVED_PAGE = 30;

/** Saving, starring and deleting all refresh the saved list. */
function useSavedTitleActions() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: savedKey });
  return {
    save: useMutation({ mutationFn: saveTitle, onSuccess: refresh }),
    star: useMutation({ mutationFn: (input: { id: string; favorite: boolean }) => setFavorite(input.id, input.favorite), onSuccess: refresh }),
    remove: useMutation({ mutationFn: removeTitle, onSuccess: refresh }),
    removeMany: useMutation({ mutationFn: removeTitles, onSuccess: refresh }),
    starMany: useMutation({ mutationFn: ({ ids, favorite }: { ids: string[]; favorite: boolean }) => setFavorites(ids, favorite), onSuccess: refresh }),
  };
}

function TitleBrainstorm({ onTest, platform }: { onTest: OpenLab; platform?: MonetizationPlatform }) {
  const [niche, setNiche] = useState("");
  const [audience, setAudience] = useState("");
  const [recency,setRecency] = useState<ResearchRecency>("30d");
  const [batch,setBatch] = useState<{key:string; result:BrainstormResult}>();
  const queryKey = JSON.stringify([niche.trim(),audience.trim(),recency,platform]);
  const current = batch?.key === queryKey ? batch.result : undefined;
  const ideas = current?.ideas ?? [];
  const [saved, setSaved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { save } = useSavedTitleActions();
  async function generate(event?: FormEvent, refresh = false) {
    event?.preventDefault();
    if (busy || !niche.trim()) return;
    setBusy(true); setError("");
    try {
      // Titles already on screen are sent back so "More ideas" never repeats them.
      const result = await research<BrainstormResult>({
        action:"brainstorm_titles", ...(platform ? {platform} : {}), niche:niche.trim(), audience:audience.trim(), count:10,
        avoid:ideas.map(idea=>idea.title), ...(recency === "30d" ? {} : {recency}), ...(refresh ? {force_refresh:true} : {}),
      });
      const shown = new Set(ideas.map(idea=>titleKey(idea.title)));
      const fresh = result.ideas.filter(idea=>{
        const key = titleKey(idea.title);
        if (shown.has(key)) return false;
        shown.add(key);
        return true;
      });
      setBatch({key:queryKey,result:{...result,ideas:[...fresh,...ideas].slice(0,200)}});
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  async function keep(idea: Idea) {
    setError("");
    try { await save.mutateAsync({ title: idea.title, niche: niche.trim(), style: idea.style }); setSaved(current => [...current, titleKey(idea.title)]); }
    catch (error) { setError((error as Error).message); }
  }
  return <div className="space-y-4">
    <form onSubmit={generate} className="space-y-3">
      <label className="block space-y-1 text-sm">Niche or video idea<Input value={niche} maxLength={300} placeholder="e.g. Personal finance for new graduates" onChange={e => setNiche(e.target.value)} disabled={busy} required /></label>
      <label className="block space-y-1 text-sm">Audience (optional)<Input value={audience} maxLength={200} placeholder="e.g. First-time investors in Nigeria" onChange={e => setAudience(e.target.value)} disabled={busy} /></label>
      <label className="grid gap-1 text-sm sm:max-w-60">Competitor recency<select className="h-10 rounded-md border border-input bg-background px-3" value={recency} disabled={busy} onChange={event=>setRecency(event.target.value as ResearchRecency)}>
        <option value="24h">Last 24h</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="any">All time</option>
      </select></label>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || !niche.trim()}>{busy ? "Brainstorming…" : ideas.length ? "More ideas" : "Brainstorm titles"}</Button>
        {!!ideas.length && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { setBatch(undefined); setSaved([]); }}>Clear ideas</Button>}
        {current?.trend_research && <Button type="button" size="sm" variant="outline" disabled={busy}
          title="Research can refresh once every 30 minutes per search." onClick={()=>void generate(undefined,true)}>Refresh research</Button>}
      </div>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className={current?.action_guide ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]" : undefined}>
    {!!ideas.length && <ul className="min-w-0 divide-y" aria-label="Title ideas">{ideas.map(idea => {
      const kept = saved.includes(titleKey(idea.title));
      return <li key={idea.title} className="title-row">
        <div className="min-w-0"><p className="text-sm font-medium">{idea.title}</p>
          <p className="text-xs text-muted-foreground">{[idea.style, idea.mobile_character_safe ? null : "Over 60 characters", idea.angle].filter(Boolean).join(" · ")}</p>
          {idea.target_format && <p className="text-xs text-muted-foreground">Format: {idea.target_format}</p>}
          {idea.backed_by && <p className="mt-1 text-sm">Why this title: {idea.backed_by}</p>}
          {idea.hook_suggestion && <p className="text-sm">Opening hook: {idea.hook_suggestion}</p>}
        </div>
        <div className="title-row-actions">
          <Button type="button" size="sm" variant="outline" aria-label={`Test “${idea.title}”`} onClick={() => onTest(idea.title, niche.trim())}><FlaskConical className="size-4" />Test</Button>
          <Button type="button" size="sm" variant={kept ? "secondary" : "outline"} disabled={kept || save.isPending} aria-label={`${kept ? "Saved" : "Save"} “${idea.title}”`} onClick={() => keep(idea)}>
            {kept ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}{kept ? "Saved" : "Save"}</Button>
          <Button asChild size="sm" variant="ghost"><Link to={createVideoFromTitle(idea.title, platform)} aria-label={`Make a video titled “${idea.title}”`}><Clapperboard className="size-4" />Make video</Link></Button>
        </div>
      </li>;
    })}</ul>}
    {current && <BrainstormActionGuide result={current} />}
    </div>
    {current && <BrainstormResearchResults result={current} />}
  </div>;
}

function SavedTitles({ onTest, platform }: { onTest: OpenLab; platform?: MonetizationPlatform }) {
  const [params, setParams] = useSearchParams();
  const search = params.get("titles") ?? "";
  const [limit, setLimit] = useState(SAVED_PAGE);
  const [own, setOwn] = useState("");
  const [note, setNote] = useState("");
  const [selection, setSelection] = useState(() => new Set<string>());
  const selectAll = useRef<HTMLButtonElement>(null);
  const { save, star, remove, removeMany, starMany } = useSavedTitleActions();
  const { data, error, isPending } = useQuery({
    queryKey: [...savedKey, search, limit],
    queryFn: () => listSavedTitles(limit, search),
    placeholderData: (previous, query) => query?.queryKey.at(-2) === search ? previous : undefined,
  });
  const rows = data?.titles;
  const selected = rows?.filter(row => selection.has(row.id)) ?? [];
  const ids = selected.map(row => row.id);
  const bulkBusy = removeMany.isPending || starMany.isPending;
  const busy = bulkBusy || star.isPending || remove.isPending;
  const failure = error ?? save.error ?? star.error ?? remove.error ?? removeMany.error ?? starMany.error;
  const countLabel = `${ids.length} ${ids.length === 1 ? "title" : "titles"}`;

  useEffect(() => {
    if (!rows) return;
    setSelection(current => {
      const visible = new Set(rows.filter(row => current.has(row.id)).map(row => row.id));
      return visible.size === current.size ? current : visible;
    });
  }, [rows]);

  function select(next: string[]) {
    setSelection(new Set(next));
  }

  async function copy(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote(message);
    } catch {
      setNote("Clipboard access is unavailable.");
    }
  }

  async function updateSelected(action: "delete" | "star" | "unstar") {
    if (!ids.length || busy) return;
    setNote("");
    removeMany.reset();
    starMany.reset();
    try {
      if (action === "delete") {
        await removeMany.mutateAsync(ids);
        select([]);
      } else {
        await starMany.mutateAsync({ ids, favorite: action === "star" });
      }
      setNote(`${countLabel} ${action === "delete" ? "deleted" : action === "star" ? "starred" : "unstarred"}.`);
    } catch {
      // The mutation error is shown in the shared alert.
    }
  }
  async function add(event: FormEvent) {
    event.preventDefault();
    if (!own.trim() || save.isPending) return;
    const result = await save.mutateAsync({ title: own }).catch(() => null);
    if (!result) return;
    setNote(result.alreadySaved ? "That title is already saved." : "Title saved."); setOwn("");
  }
  return <div className="space-y-3">
    <form onSubmit={add} className="flex items-end gap-2">
      <label className="min-w-0 flex-1 space-y-1 text-sm">Add your own title<Input value={own} maxLength={150} onChange={e => { setOwn(e.target.value); setNote(""); }} /></label>
      <Button variant="outline" disabled={!own.trim() || save.isPending}>Save</Button>
    </form>
    <label className="block space-y-1 text-sm">Search saved titles<Input type="search" value={search} onChange={e => {
      const value = e.target.value;
      setLimit(SAVED_PAGE);
      setParams(previous => { const next = new URLSearchParams(previous); if (value) next.set("titles", value); else next.delete("titles"); return next; }, { replace: true });
    }} /></label>
    {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
    {failure && <p role="alert" className="text-sm text-destructive">{failure.message}</p>}
    {isPending && <p className="text-sm text-muted-foreground">Loading saved titles…</p>}
    {data && !data.titles.length && <p className="text-sm text-muted-foreground">{search ? "No saved titles match your search." : "Nothing saved yet. Brainstorm some ideas and save the ones you like."}</p>}
    {!!rows?.length && <div className="space-y-2">
      <label className="flex w-fit items-center gap-2 text-sm">
        <Checkbox ref={selectAll} checked={ids.length === rows.length ? true : ids.length ? "indeterminate" : false}
          disabled={busy} onCheckedChange={checked => select(checked ? rows.map(row => row.id) : [])} />
        Select all visible
      </label>
      {!!ids.length && <div role="group" aria-label="Selected title actions" className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2">
        <span className="text-sm font-medium">{ids.length} selected</span>
        <AlertDialog>
          <AlertDialogTrigger asChild><Button type="button" size="sm" variant="outline" disabled={busy}>Delete selected</Button></AlertDialogTrigger>
          <AlertDialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg"
            onCloseAutoFocus={event => { event.preventDefault(); selectAll.current?.focus(); }}>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {countLabel}?</AlertDialogTitle>
              <AlertDialogDescription>This permanently removes the selected titles from your saved list.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => void updateSelected("delete")}>Delete {countLabel}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button type="button" size="sm" variant="outline" disabled={busy || selected.every(row => row.favorite)} onClick={() => void updateSelected("star")}>Star selected</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || selected.every(row => !row.favorite)} onClick={() => void updateSelected("unstar")}>Unstar selected</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void copy(selected.map(row => row.title).join("\n"), `${countLabel} copied.`)}>Copy selected</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => select([])}>Clear</Button>
      </div>}
    </div>}
    {!!rows?.length && <ul className="divide-y" aria-label="Saved titles">{rows.map(item => <li key={item.id} className="title-row">
      <div className="flex items-start gap-2">
        <Checkbox className="mt-0.5" aria-label={`Select “${item.title}”`} checked={selection.has(item.id)} disabled={busy}
          onCheckedChange={checked => select(checked ? [...ids, item.id] : ids.filter(id => id !== item.id))} />
        <div className="min-w-0"><p className="break-words text-sm font-medium">{item.title}</p>
        <p className="text-xs text-muted-foreground">{[item.style, item.niche, new Date(item.created_at).toLocaleDateString()].filter(Boolean).join(" · ")}</p></div></div>
      <div className="title-row-actions">
        <Button type="button" size="sm" variant="outline" aria-label={`Test “${item.title}”`} onClick={() => onTest(item.title, item.niche)}><FlaskConical className="size-4" />Test</Button>
        <Button asChild size="sm" variant="ghost"><Link to={createVideoFromTitle(item.title, platform)} aria-label={`Make a video titled “${item.title}”`}><Clapperboard className="size-4" />Make video</Link></Button>
        <Button type="button" size="sm" variant="ghost" aria-pressed={item.favorite} disabled={bulkBusy} aria-label={`${item.favorite ? "Unstar" : "Star"} “${item.title}”`} onClick={() => star.mutate({ id: item.id, favorite: !item.favorite })}>
          <Star className={`size-4 ${item.favorite ? "fill-primary text-primary" : ""}`} /></Button>
        <Button type="button" size="sm" variant="ghost" aria-label={`Copy “${item.title}”`} onClick={() => void copy(item.title, "Title copied.")}><Copy className="size-4" /></Button>
        <Button type="button" size="sm" variant="ghost" aria-label={`Delete “${item.title}”`} disabled={remove.isPending || bulkBusy} onClick={() => remove.mutate(item.id)}><Trash2 className="size-4" /></Button>
      </div>
    </li>)}</ul>}
    {data && data.total > data.titles.length && <Button type="button" variant="outline" size="sm" onClick={() => setLimit(limit + SAVED_PAGE)}>Show more ({data.total - data.titles.length} more)</Button>}
  </div>;
}

export function ViralTitleDrawer({ title, topic, platform }: { title: string; topic?: string; platform?: MonetizationPlatform }) {
  return <FeatureGate feature="social_viral_analyzer">
    <Sheet>
      <SheetTrigger asChild><Button type="button" variant="outline" size="sm">Viral Title Check</Button></SheetTrigger>
      <SheetContent className="overflow-y-auto">
        <SheetHeader className="mb-5"><SheetTitle>Viral Title Check</SheetTitle><SheetDescription>Review your hook and compare five title variations.</SheetDescription></SheetHeader>
        <TitleTester initialTitle={title} initialTopic={topic} platform={platform} />
      </SheetContent>
    </Sheet>
  </FeatureGate>;
}

/** Shown in place of a check the account's plan does not include, so the lab never looks broken. */
function Locked({ children }: { children: ReactNode }) {
  return <p className="ws-note flex items-start gap-2"><Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" /><span>{children}</span></p>;
}

/** Tests one chosen title: its hook score, then how videos in its niche are performing. */
function TitleLab({ lab, onClose, platform }: { platform?: MonetizationPlatform; lab: { title: string; niche: string; run: number } | null; onClose: () => void }) {
  const { save } = useSavedTitleActions();
  return <Sheet open={!!lab} onOpenChange={open => { if (!open) onClose(); }}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-4xl">
      {lab && <div key={lab.run} className="space-y-6">
        <SheetHeader><p className="ws-mono text-xs text-primary">TITLE LAB</p><SheetTitle className="text-left">{lab.title}</SheetTitle>
          <SheetDescription className="text-left">{lab.niche ? `Tested for the niche “${lab.niche}”.` : "Tested on its own. Add a niche in Title Brainstorm to compare it with a specific audience."}</SheetDescription></SheetHeader>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm"><Link to={createVideoFromTitle(lab.title, platform)}><Clapperboard className="size-4" />Make a video with this title</Link></Button>
          <Button type="button" size="sm" variant="outline" disabled={save.isPending || save.isSuccess} onClick={() => save.mutate({ title: lab.title, niche: lab.niche })}>
            {save.isSuccess ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}{save.isSuccess ? "Saved" : "Save title"}</Button>
        </div>
        <section className="space-y-3" aria-labelledby="lab-score"><h4 id="lab-score" className="text-sm font-semibold">1 · Hook and viral potential</h4>
          <FeatureGate feature="social_viral_analyzer" fallback={<Locked>Title scoring is included from the Starter plan. Your title is still saved and ready to use.</Locked>}>
            <TitleTester initialTitle={lab.title} initialTopic={lab.niche} autoRun platform={platform} />
          </FeatureGate></section>
        <section className="space-y-3" aria-labelledby="lab-niche"><h4 id="lab-niche" className="text-sm font-semibold">2 · What is working in this niche</h4>
          <p className="text-xs text-muted-foreground">Recent videos on the same subject, with views, likes and outliers, so you can see what your title competes with.</p>
          <FeatureGate feature="social_competitor_intel" fallback={<Locked>Niche and competitor comparison is included from the Pro plan.</Locked>}>
            <Benchmarks initialKeyword={lab.niche || lab.title} autoRun />
          </FeatureGate></section>
      </div>}
    </SheetContent>
  </Sheet>;
}

export default function SocialReadinessPage() {
  const user = useContext(AuthContext)?.user?.id;
  const [setting, setSetting] = useState<{ user: string; platform?: MonetizationPlatform }>();
  const platform = setting?.user === user && setting ? setting.platform : preferredPlatform(user);
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "monetization" ? "monetization" : "titles";
  const chooseTab = (value: string) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (value === "monetization") next.set("tab", value); else next.delete("tab");
    return next;
  }, { replace: true });
  const [lab, setLab] = useState<{ title: string; niche: string; run: number } | null>(null);
  const runs = useRef(0);
  // A brainstormed or saved title opens in the lab, which tests it against its niche.
  const openLab: OpenLab = (title, niche = "") => setLab({ title, niche, run: ++runs.current });
  return <section className="space-y-5">
    <div className="workspace-page-head social-heading"><div><p className="text-xs font-semibold uppercase tracking-widest text-primary">Optional publishing tools</p><h2>Social Readiness Lab</h2><p>Brainstorm and keep title ideas, test one against its niche, then start a video from it. These checks are optional and never hold up your video.</p></div><span className="rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">Access depends on your plan</span></div>
    <Tabs value={tab} onValueChange={chooseTab}>
      <TabsList className="max-w-full"><TabsTrigger value="titles">Titles &amp; Research</TabsTrigger><TabsTrigger value="monetization">Monetization Check</TabsTrigger></TabsList>
      <TabsContent value="titles" forceMount className="data-[state=inactive]:hidden">
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <section className="workspace-card min-w-0 space-y-3 xl:col-span-2"><h3 className="font-semibold">Title Brainstorm</h3><p className="text-sm text-muted-foreground">Available on every plan. Describe your niche and get a batch of title ideas. Test one, save it, or start a video from it.</p><TitleBrainstorm onTest={openLab} platform={platform} /></section>
      <section className="workspace-card space-y-3"><h3 className="font-semibold">Saved titles</h3><SavedTitles onTest={openLab} platform={platform} /></section>
      <section id="title-tester" className="workspace-card space-y-3"><h3 className="font-semibold">Title &amp; Hook Tester</h3><FeatureGate feature="social_viral_analyzer"><TitleTester key={platform ?? "no-platform"} platform={platform} /></FeatureGate></section>
      <section className="workspace-card min-w-0 space-y-3 xl:col-span-2"><h3 className="font-semibold">Video Benchmarking</h3><FeatureGate feature="social_competitor_intel"><Benchmarks /></FeatureGate></section>
    </div>
      </TabsContent>
      <TabsContent value="monetization">
        <MonetizationCheck key={user ?? "guest"} owner={user} defaultPlatform={platformId(params.get("platform"))} preference={platform} onPreference={value => {
          if (user) { savePreferredPlatform(user, value); setSetting({ user, platform: value }); }
        }} />
      </TabsContent>
    </Tabs>
    {/* Each tested title gets fresh save state, rather than inheriting the previous title's success. */}
    <TitleLab key={lab?.run ?? "closed"} lab={lab} platform={platform} onClose={() => setLab(null)} />
  </section>;
}
