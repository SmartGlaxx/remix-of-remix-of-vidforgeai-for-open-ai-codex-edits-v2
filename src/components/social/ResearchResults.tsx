import { useEffect, useId, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Rectangle, Scatter, ScatterChart, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import {
  median, type BrainstormResult, type CompetitorSnapshot, type RankedVideo,
} from "../../../supabase/functions/_shared/socialIntelligence";

const columns = {
  title:"Video", channel:"Channel name", channel_subscriber_count:"Subscribers", published_at:"Published", age_days:"Age",
  view_count:"Views", views_per_day:"Views/Day", like_count:"Likes", comment_count:"Comments",
  like_ratio:"Like %", engagement_ratio:"Engagement %", views_to_subs_ratio:"Views / Subscribers",
  duration_seconds:"Duration", viral_outlier:"Viral outlier", small_channel_breakout:"Small-channel breakout",
  tags:"Tags", category_id:"Category",
} as const;
type Column = keyof typeof columns;
const sortColumns = Object.keys(columns) as Column[];
const allColumns = sortColumns.filter(key => key !== "channel_subscriber_count");
const textColumns: Column[] = ["title", "channel", "tags", "category_id"];
const initialDescending = (key: Column) => !textColumns.includes(key);
const defaultColumns: Column[] = ["title", "channel", "view_count", "views_per_day", "age_days", "duration_seconds", "engagement_ratio", "views_to_subs_ratio"];
const sortText = new Intl.Collator(undefined,{sensitivity:"base",numeric:true});
const metrics = new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const subscribers = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat(undefined,{notation:"compact",maximumFractionDigits:1});
const valueText = (value?: number | null) => value == null ? "—" : metrics.format(value);
const percents = (value?: number | null) => value == null ? "—" : value.toFixed(2)+"%";
const duration = (value?: number | null) => value == null ? "—" : value >= 60
  ? Math.floor(value/60)+"m "+Math.round(value%60)+"s" : Math.round(value)+"s";
const watchLink = (id: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
const publishedDate = (date?: string | null) => date && Number.isFinite(Date.parse(date)) ? date.slice(0, 10) : "—";
const selectClass = "h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-sm";
const outlier = (video: RankedVideo) => video.viral_outlier || video.small_channel_breakout;
function freshness(date?: string, cached?: boolean) {
  if (!date) return "";
  const minutes = Math.max(0,Math.floor((Date.now()-Date.parse(date))/60000));
  if (!Number.isFinite(minutes)) return "";
  const age = minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes/60)}h ago`;
  return ` · updated ${age}${cached ? " · cached" : ""}`;
}

type TableData = Pick<CompetitorSnapshot,"source"|"videos"> & Partial<Omit<CompetitorSnapshot,"source"|"videos">>;

function ChannelName({ video, live }: { video: RankedVideo; live: boolean }) {
  return live && video.channel_id
    ? <a className="break-words underline" href={`https://www.youtube.com/channel/${encodeURIComponent(video.channel_id)}`} target="_blank" rel="noreferrer">{video.channel}</a>
    : video.channel;
}

function subscriberText(count?: number | null) {
  return count == null ? "—" : subscribers.format(count);
}

function sortValue(video: RankedVideo, key: Column) {
  const value = video[key];
  if (value == null) return null;
  if (key === "published_at") {
    const timestamp = Date.parse(video.published_at);
    return Number.isFinite(timestamp) ? timestamp : null;
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return Number(value);
  const text = Array.isArray(value) ? value.map(tag=>tag.trim()).filter(Boolean).join(", ") : value.trim();
  return text || null;
}

function CellValue({video,column,live,badgesInTitle = false}:{video:RankedVideo;column:Column;live:boolean;badgesInTitle?:boolean}) {
  if (column === "title") return <div className="flex max-w-72 items-start gap-2">
    {live && video.thumbnail_url && <img src={video.thumbnail_url} alt="" loading="lazy" width={64} height={36} className="aspect-video w-16 shrink-0 rounded object-cover" />}
    <div className="min-w-0 space-y-1">
      <div className="break-words">{live && video.id ? <a className="underline" href={watchLink(video.id)} target="_blank" rel="noreferrer">{video.title}</a> : video.title}</div>
      {badgesInTitle && outlier(video) && <div className="flex flex-wrap gap-1">
        {video.viral_outlier && <Badge variant="secondary">Viral</Badge>}
        {video.small_channel_breakout && <Badge variant="secondary">Breakout</Badge>}
      </div>}
    </div>
  </div>;
  if (column === "channel") return <><ChannelName video={video} live={live} /> / {subscriberText(video.channel_subscriber_count)}</>;
  if (column === "published_at") return publishedDate(video.published_at);
  if (column === "tags") return video.tags?.join(", ") || "—";
  if (column === "category_id") return video.category_id ?? "—";
  if (column === "duration_seconds") return duration(video.duration_seconds);
  if (column === "like_ratio" || column === "engagement_ratio") return percents(video[column]);
  if (column === "viral_outlier" || column === "small_channel_breakout")
    return video[column] ? <Badge variant="secondary">{columns[column]}</Badge> : "—";
  if (column === "age_days") return video.age_days == null ? "—" : valueText(video.age_days)+"d";
  if (column === "views_to_subs_ratio") return video[column] == null ? "—" : valueText(video[column])+"×";
  return valueText(video[column]);
}

export function CompetitorTable({results, showSource = true}:{results: TableData; showSource?: boolean}) {
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState("all");
  const [sort,setSort] = useState<{key: Column; desc:boolean}>({key:"view_count",desc:true});
  const [page,setPage] = useState(1);
  const [pageSize,setPageSize] = useState(10);
  const [showAll,setShowAll] = useState(false);
  const [scrollState,setScrollState] = useState({left:false,right:false});
  const scroller = useRef<HTMLDivElement>(null);
  const tableId = useId();
  const term = query.trim().toLowerCase();
  const rows = results.videos
    .filter(video =>
      (filter === "all" || (filter === "outliers" ? outlier(video) : video.age_days != null && video.age_days <= 7)) &&
      (!term || [video.title,video.channel,...(video.tags ?? [])].some(text => text?.toLowerCase().includes(term))))
    .map((video,index) => ({video,index,value:sortValue(video,sort.key)}))
    .sort((left,right) => {
      const {value:a} = left, {value:b} = right;
      if (a == null || b == null) return Number(a == null)-Number(b == null) || left.index-right.index;
      const compare = typeof a === "number" && typeof b === "number" ? a-b : sortText.compare(String(a),String(b));
      return (sort.desc ? -compare : compare) || left.index-right.index;
    });
  const pages = Math.max(1,Math.ceil(rows.length/pageSize));
  const currentPage = Math.min(page,pages);
  const start = (currentPage-1)*pageSize;
  const pageRows = rows.slice(start,start+pageSize);
  const visibleColumns = showAll ? allColumns : defaultColumns;
  useEffect(() => { setPage(1); }, [results.videos, query, filter, sort, pageSize]);
  useEffect(() => { setPage(current => Math.min(current,pages)); }, [pages]);

  // A column-view change starts at Video, rather than retaining an unrelated sideways offset.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = 0;
  }, [showAll]);
  // Show the sideways cue only when the visible columns really overflow their container.
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const update = () => {
      const left = node.scrollLeft > 1;
      const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
      setScrollState(current => current.left === left && current.right === right ? current : {left,right});
    };
    update();
    node.addEventListener("scroll",update);
    window.addEventListener("resize",update);
    return () => {
      node.removeEventListener("scroll",update);
      window.removeEventListener("resize",update);
    };
  }, [showAll, rows.length, currentPage, pageSize, sort, query, filter, results.videos]);
  return <div className="min-w-0 space-y-3">
    {showSource && <SourceStatus source={results}/>}
    {!results.videos.length ? <p className="text-sm text-muted-foreground">No videos found for this keyword.</p> : <>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Search competitors<Input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Title, channel or tag" /></label>
        <label className="grid gap-1 text-sm">Filter competitors<select value={filter} onChange={event=>setFilter(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3">
          <option value="all">All results</option><option value="outliers">Outliers and breakouts</option><option value="recent">Last 7 days</option>
        </select></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{showAll ? `All ${allColumns.length} columns shown.` : `Key columns shown: ${defaultColumns.length} of ${allColumns.length}. Likes, tags and more are available.`}</p>
        <Button type="button" size="sm" variant="outline" aria-pressed={showAll} aria-controls={tableId} onClick={()=>setShowAll(current=>!current)}>
          {showAll ? "Show key columns" : "Show all columns"}
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 gap-1 text-xs">Sort by
          <select className={selectClass} value={sort.key} onChange={event => {
            const key = event.target.value as Column;
            setSort({key,desc:initialDescending(key)});
          }}>
            {sortColumns.map(key => <option key={key} value={key}>{columns[key]}</option>)}
          </select>
        </label>
        <Button type="button" size="sm" variant="outline" aria-label={`Sort direction: ${sort.desc ? "descending" : "ascending"}`}
          onClick={() => setSort(current => ({...current,desc:!current.desc}))}>{sort.desc ? "Descending ↓" : "Ascending ↑"}</Button>
        <label className="grid gap-1 text-xs">Rows per page
          <select className={selectClass} value={pageSize} onChange={event => setPageSize(Number(event.target.value))}>
            <option value={10}>10</option><option value={20}>20</option>
          </select>
        </label>
      </div>
      <div className="relative">
        <div ref={scroller} role="region" aria-label="Competitor data table" tabIndex={0} className="max-w-full overflow-x-auto rounded-md border focus-visible:outline-ring">
          <table id={tableId} className="w-full text-left text-sm">
            <caption className="sr-only">Video benchmarks. Viral outliers have at least three times the sample average views. Small-channel breakouts have fewer than 100,000 subscribers and at least twice as many views as subscribers.</caption>
            <thead><tr>{visibleColumns.map(key => {
              const sortKey = key === "channel" ? "channel_subscriber_count" : key;
              const active = sort.key === sortKey;
              return <th key={key} scope="col" className={`whitespace-nowrap bg-muted p-2 ${key === "title" ? "sticky left-0 z-20 min-w-56 border-r" : ""}`}
                aria-sort={active ? sort.desc ? "descending" : "ascending" : "none"}>
                <Button type="button" variant="ghost" size="sm" className="h-auto px-1 py-1 text-xs font-semibold"
                  onClick={() => setSort({key:sortKey,desc:active ? !sort.desc : initialDescending(sortKey)})}>
                  {key === "channel" ? "Channel / Subscribers" : columns[key]}{active && <span aria-hidden>{sort.desc ? " ↓" : " ↑"}</span>}
                </Button>
              </th>;
            })}</tr></thead>
            <tbody>{pageRows.map(({video})=><tr key={video.id ?? video.title} className="border-t">
              {visibleColumns.map(column=><td key={column} className={column==="title" ? "sticky left-0 z-10 min-w-56 max-w-72 border-r bg-background p-2 align-top" : column==="channel" ? "min-w-28 max-w-40 whitespace-normal break-words p-2 align-top" : column==="tags" ? "min-w-48 max-w-72 whitespace-normal break-words p-2 align-top" : "whitespace-nowrap p-2 align-top"}><CellValue video={video} column={column} live={results.source==="youtube"} badgesInTitle={!showAll} /></td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {scrollState.right && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 rounded-r-md bg-gradient-to-l from-background to-transparent" />}
      </div>
      {scrollState.right && <p className="text-xs text-muted-foreground">More table columns are off to the right <span aria-hidden>→</span></p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm text-muted-foreground">{rows.length ? `Showing ${start+1}–${start+pageRows.length} of ${rows.length}` : "Showing 0 of 0"}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={currentPage===1} onClick={() => setPage(currentPage-1)}>Previous</Button>
          <Button type="button" variant="outline" size="sm" disabled={currentPage===pages} onClick={() => setPage(currentPage+1)}>Next</Button>
        </div>
      </div>
      {!rows.length && <p className="text-sm text-muted-foreground">No matches for these filters.</p>}
    </>}
  </div>;
}

function SourceStatus({source}:{source:Pick<CompetitorSnapshot,"source"> & Partial<CompetitorSnapshot>}) {
  return <p role="status" className="text-sm text-muted-foreground">
    {source.source==="demo" ? `Demo YouTube data. ${source.reason ?? "Connect a YouTube API key for real video metrics."}` : `Live YouTube data${freshness(source.fetched_at,source.cached)}`}
  </p>;
}

const chartConfig = {
  view_count:{label:"Views",color:"hsl(var(--primary))"},
  views_per_day:{label:"Views/Day",color:"hsl(var(--primary))"},
  age_days:{label:"Age in days"},
  median_views:{label:"Median views",color:"hsl(var(--primary))"},
};
const primary = "hsl(var(--primary))", highlighted = "hsl(var(--destructive))";
const shortLabel = (title: string) => title.length > 18 ? title.slice(0,16)+"…" : title;
const detailMetrics: Column[] = [
  "view_count", "views_per_day", "like_count", "comment_count", "like_ratio", "engagement_ratio",
  "views_to_subs_ratio", "duration_seconds", "published_at", "age_days",
];

function ChannelDetails({video, live}:{video: RankedVideo; live: boolean}) {
  return <>
    <DialogHeader className="text-left">
      <DialogTitle>Channel details</DialogTitle>
      <DialogDescription>Video performance and channel metrics</DialogDescription>
    </DialogHeader>
    {live && video.thumbnail_url && <img src={video.thumbnail_url} alt="" className="aspect-video w-full rounded-md object-cover" />}
    <div className="min-w-0 space-y-1 break-words">
      <p className="font-semibold">{live && video.id
        ? <a className="underline" href={watchLink(video.id)} target="_blank" rel="noreferrer">{video.title}</a> : video.title}</p>
      <p className="text-sm"><ChannelName video={video} live={live} /> · Subscribers {subscriberText(video.channel_subscriber_count)}</p>
      <div className="flex flex-wrap gap-1">
        {video.viral_outlier && <Badge variant="secondary">Viral outlier</Badge>}
        {video.small_channel_breakout && <Badge variant="secondary">Small-channel breakout</Badge>}
      </div>
    </div>
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
      {detailMetrics.map(column => <div key={column} className="min-w-0"><dt className="text-muted-foreground">{columns[column]}</dt>
        <dd className="font-medium"><CellValue video={video} column={column} live={live} /></dd></div>)}
      {video.category_id && <div><dt className="text-muted-foreground">Category</dt><dd>{video.category_id}</dd></div>}
      {!!video.tags?.length && <div className="col-span-full min-w-0 break-words"><dt className="text-muted-foreground">Tags</dt><dd>{video.tags.join(", ")}</dd></div>}
    </dl>
  </>;
}

type CompetitorBar = { x: number; y: number; width: number; height: number; payload: RankedVideo };
export function CompetitorCharts({videos, live = false}:{videos:RankedVideo[]; live?: boolean}) {
  const [metric,setMetric] = useState<"view_count"|"views_per_day">("view_count");
  const [selected,setSelected] = useState<RankedVideo | null>(null);
  const trigger = useRef<SVGGElement | null>(null);
  function open(video: RankedVideo, bar: SVGGElement) {
    trigger.current = bar;
    setSelected(video);
  }
  const top = [...videos].filter(video=>video[metric]!=null).sort((a,b)=>(b[metric]??0)-(a[metric]??0)).slice(0,7);
  const durations = [
    {name:"Under 3 min", min:0, max:180}, {name:"3–10 min",min:180,max:600}, {name:"10 min and up",min:600,max:Infinity},
  ].map(bucket=>({name:bucket.name,median_views:median(videos.filter(v=>v.duration_seconds != null && v.duration_seconds>=bucket.min && v.duration_seconds<bucket.max).map(v=>v.view_count))}));
  return <div className="grid min-w-0 gap-3 lg:grid-cols-2">
    <figure className="min-w-0 space-y-2 rounded-md border p-3 lg:col-span-2" aria-label="Top competitors chart">
      <figcaption className="text-sm font-semibold">Top competitors</figcaption>
      <div role="group" aria-label="Competitor ranking" className="flex flex-wrap gap-1">
        <Button size="sm" type="button" variant="outline" aria-pressed={metric==="view_count"} onClick={()=>setMetric("view_count")}>Total Views</Button>
        <Button size="sm" type="button" variant="outline" aria-pressed={metric==="views_per_day"} onClick={()=>setMetric("views_per_day")}>Views per Day</Button>
      </div>
      <p className="text-xs text-muted-foreground">Click a bar for channel details. Highlighted bars mark a viral outlier or small-channel breakout.</p>
      <ChartContainer config={chartConfig} className="h-60 w-full">
        <BarChart accessibilityLayer data={top} margin={{left:0,right:12}}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="title" tickFormatter={shortLabel} minTickGap={18} /><YAxis tickFormatter={compact.format} width={46} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey={metric} fill={primary} isAnimationActive={false} minPointSize={3}
            shape={({x,y,width,height,payload}: CompetitorBar) =>
              <g role="button" tabIndex={0} aria-label={`Channel details for ${payload.title}`} aria-haspopup="dialog"
                className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                onClick={event => open(payload,event.currentTarget)}
                onKeyDown={event => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  open(payload,event.currentTarget);
                }}>
                <Rectangle x={x} y={y} width={width} height={height} fill={outlier(payload) ? highlighted : primary} />
              </g>
            } />
        </BarChart>
      </ChartContainer>
      <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw_-_2rem)] overflow-y-auto rounded-lg" onCloseAutoFocus={event => {
          event.preventDefault();
          trigger.current?.focus();
        }}>
          {selected && <ChannelDetails video={selected} live={live} />}
        </DialogContent>
      </Dialog>
    </figure>
    <figure className="min-w-0 space-y-2 rounded-md border p-3" aria-label="Recency versus performance chart">
      <figcaption className="text-sm font-semibold">Recency vs. performance</figcaption>
      <p className="text-xs text-muted-foreground">Age in days on the horizontal axis, views on the vertical axis.</p>
      <ChartContainer config={chartConfig} className="h-52 w-full">
        <ScatterChart margin={{left:0,right:12}}><CartesianGrid stroke="hsl(var(--border))" />
          <XAxis type="number" dataKey="age_days" name="Age in days" tickFormatter={valueText} />
          <YAxis type="number" dataKey="view_count" name="Views" tickFormatter={compact.format} width={46}/>
          <ChartTooltip content={<ChartTooltipContent />} /><Scatter data={videos.filter(v=>v.age_days!=null)} fill={primary} isAnimationActive={false}/>
        </ScatterChart>
      </ChartContainer>
    </figure>
    <figure className="min-w-0 space-y-2 rounded-md border p-3" aria-label="Duration and performance chart">
      <figcaption className="text-sm font-semibold">Duration sweet spot</figcaption>
      <p className="text-xs text-muted-foreground">Median views by video length. Empty buckets have no data.</p>
      <ChartContainer config={chartConfig} className="h-52 w-full">
        <BarChart accessibilityLayer data={durations} margin={{left:0,right:12}}><CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="name" minTickGap={10} /><YAxis tickFormatter={compact.format} width={46} />
          <ChartTooltip content={<ChartTooltipContent />} /><Bar dataKey="median_views" fill={primary} isAnimationActive={false}/>
        </BarChart>
      </ChartContainer>
    </figure>
  </div>;
}

export function BrainstormActionGuide({result}:{result:BrainstormResult}) {
  const {action_guide:guide, competitors} = result;
  if (!guide) return null;
  const summary = competitors?.summary;
  const winner = summary?.newest_winner;
  return <section aria-label="What to do next" className="space-y-3 rounded-md border bg-muted/30 p-3 text-sm">
      <h4 className="font-semibold">What to Do Next</h4><p>{guide.summary}</p>
      {summary && competitors?.source==="youtube" && <div>
        <h5 className="font-medium">Market snapshot</h5>
        <p>{summary.sample_size} sampled videos · Median {valueText(summary.median_views)} views · Median length {duration(summary.median_duration)} · {summary.outlier_count} viral outliers · {summary.breakout_count} small-channel breakouts</p>
        <p className="text-muted-foreground">{summary.recency.last_24h} published in 24h · {summary.recency.last_7d} in 7 days · {summary.recency.last_30d} in 30 days</p>
        {winner && <p>Newest standout: {winner.id ? <a className="underline" href={watchLink(winner.id)} target="_blank" rel="noreferrer">{winner.title}</a> : winner.title}</p>}
      </div>}
      <div><h5 className="font-medium">Content gaps</h5><ul className="list-disc pl-5">{guide.content_gaps.map(gap=><li key={gap}>{gap}</li>)}</ul></div>
      <div><h5 className="font-medium">Recommended specs</h5>
        <dl className="grid gap-1"><div><dt className="inline font-medium">Title length </dt><dd className="inline">{guide.recommended_specs.title_length}</dd></div>
          <div><dt className="inline font-medium">Title style </dt><dd className="inline">{guide.recommended_specs.title_style}</dd></div>
          <div><dt className="inline font-medium">Video length </dt><dd className="inline">{guide.recommended_specs.video_duration}</dd></div>
          <div><dt className="inline font-medium">Posting cadence </dt><dd className="inline">{guide.recommended_specs.posting_cadence}</dd></div>
        </dl>
      </div>
      <ol className="list-decimal space-y-1 pl-5">{guide.next_steps.map((step,index)=><li key={index}>{step}</li>)}</ol>
  </section>;
}

export function BrainstormResearchResults({result}:{result:BrainstormResult}) {
  const {competitors, live_trends:trends, trend_research:trendResearch} = result;
  return <div className="min-w-0 space-y-4">
    {competitors && <SourceStatus source={competitors} />}
    {trendResearch && <section className="space-y-2" aria-label="Live trends today">
      <h4 className="font-semibold">Live Trends Today</h4>
      <p className="text-xs text-muted-foreground">{trendResearch.available ? `Web research${freshness(trendResearch.fetched_at,trendResearch.cached)}` : "Live web research is temporarily unavailable."}</p>
      {trendResearch.available && !trends?.length && <p className="text-sm text-muted-foreground">No sourced recent developments surfaced for this niche.</p>}
      <div className="grid gap-2 sm:grid-cols-2">{trends?.map(trend=><article key={trend.source_url} className="min-w-0 space-y-1 rounded-md border bg-card p-3 text-sm">
        <Badge variant="outline">{trend.freshness_label}</Badge><h5 className="font-medium">{trend.topic}</h5><p>{trend.why_now}</p>
        <a className="break-words text-primary underline" href={trend.source_url} target="_blank" rel="noreferrer">{trend.source_title}</a>
      </article>)}</div>
    </section>}
    {competitors?.videos && <section className="min-w-0 space-y-3" aria-label="YouTube competitors">
      <h4 className="font-semibold">YouTube competitors</h4>
      {!!competitors.videos.length && <CompetitorCharts videos={competitors.videos} live={competitors.source==="youtube"} />}
      <CompetitorTable results={{...competitors,videos:competitors.videos}} showSource={false}/>
    </section>}
  </div>;
}
