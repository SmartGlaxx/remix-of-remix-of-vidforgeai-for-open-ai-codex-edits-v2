import { evidenceTypes, researchSource } from "../../supabase/functions/_shared/briefResearch";
import { expect, it } from "vitest";
import { benchmarkVideos, cleanTitleIdeas, likeRatio, mobileTitleSafe, scoreTitle } from "../../supabase/functions/_shared/socialIntelligence";

it("uses a mobile target of 60 characters and weighs title curiosity and emotion", () => {
  expect(mobileTitleSafe("x".repeat(60))).toBe(true);
  expect(mobileTitleSafe("x".repeat(61))).toBe(false);
  expect(mobileTitleSafe("🎬".repeat(60))).toBe(true);
  expect(scoreTitle("A useful title with 25 letters", 100, 100)).toBe(100);
  expect(scoreTitle("A useful title with 25 letters", 60, 40)).toBe(63);
  expect(scoreTitle("x".repeat(61), 100, 100)).toBe(87);
});

it("computes like rates, keeps unavailable likes blank, and benchmarks relative to the same result set", () => {
  expect(likeRatio(15, 300)).toBe(5);
  expect(likeRatio(0, 300)).toBe(0);
  expect(likeRatio(null, 300)).toBeNull();
  expect(likeRatio(5, 0)).toBeNull();
  const videos = [100, 100, 100, 900].map(view_count => ({
    title: "Video", channel: "Channel", view_count, like_count: 30, published_at: "2025-01-01",
  }));
  expect(benchmarkVideos(videos).map(video => video.viral_outlier)).toEqual([false, false, false, true]);
  expect(benchmarkVideos([])).toEqual([]);
});

it("keeps only new, usable brainstormed titles and never repeats a saved one", () => {
  const ideas = cleanTitleIdeas([
    { title: '  "Why Solar Is Cheaper Than You Think" ', style: "Curiosity", angle: " Challenges a belief. " },
    { title: "why solar is  cheaper than you think", style: "Contrarian" },
    { title: "My Saved Title", style: "How-To" },
    { title: "3. Five Solar Myths", style: "Listicle" },
    { title: "x".repeat(101) }, { title: "" }, null, 7,
    "A plain string title", { title: "One too many" },
  ], 3, ["my saved  TITLE"]);
  expect(ideas).toEqual([
    { title: "Why Solar Is Cheaper Than You Think", style: "Curiosity", angle: "Challenges a belief." },
    { title: "Five Solar Myths", style: null, angle: "" },
    { title: "A plain string title", style: null, angle: "" },
  ]);
  expect(cleanTitleIdeas({ not: "a list" }, 5)).toEqual([]);
});

it("derives age, daily views and ratios without inventing missing public counts", async () => {
  const { ageDays, viewsPerDay, engagementRatio, viewsToSubsRatio, smallChannelBreakout, parseIsoDuration, publishedAfter } =
    await import("../../supabase/functions/_shared/socialIntelligence");
  const now = Date.parse("2026-12-26T12:00:00Z");
  expect(ageDays("2026-12-26T00:00:00Z",now)).toBe(0.5);
  expect(ageDays("invalid",now)).toBeNull();
  expect(viewsPerDay(300,0.5)).toBe(300);
  expect(viewsPerDay(300,3)).toBe(100);
  expect(engagementRatio(20,5,500)).toBe(5);
  expect(engagementRatio(20,null,500)).toBeNull();
  expect(viewsToSubsRatio(2000,500)).toBe(4);
  expect(viewsToSubsRatio(2000,0)).toBeNull();
  expect(smallChannelBreakout(500,4)).toBe(true);
  expect(smallChannelBreakout(500,1.99)).toBe(false);
  expect(smallChannelBreakout(100_000,4)).toBe(false);
  expect(parseIsoDuration("PT1H4M9S")).toBe(3849);
  expect(parseIsoDuration("P1DT1M")).toBe(86460);
  expect(parseIsoDuration("PT0S")).toBe(0);
  expect(parseIsoDuration("PT")).toBeNull();
  expect(parseIsoDuration("junk")).toBeNull();
  expect(publishedAfter("24h",now)).toBe("2026-12-25T12:00:00.000Z");
});

it("summarizes sample medians, winning styles and newest breakout", async () => {
  const { summarizeCompetitors } = await import("../../supabase/functions/_shared/socialIntelligence");
  const now = Date.parse("2026-12-26T12:00:00Z");
  const videos = benchmarkVideos([100,200,300,2200].map((view_count,i)=>({
    id:"video-"+i, title:i===3 ? "How to budget" : "My budget", channel:"Channel",
    published_at:`2026-12-${21+i}T12:00:00Z`, view_count, like_count:20,
    duration_seconds:[40,120,null,800][i], channel_subscriber_count:i===3 ? 400 : null,
  })),now);
  expect(summarizeCompetitors(videos)).toMatchObject({
    median_views:250,median_duration:120,top_style:"How-To",outlier_count:1,breakout_count:1,
    newest_winner:{id:"video-3"},recency:{last_24h:0,last_7d:4,last_30d:4},
  });
});

it("reuses live snapshots for More ideas and drops unsupported links and non-Pro rows", async () => {
  const { readFileSync } = await import("node:fs");
  const { default: ts } = await import("typescript");
  const { z } = await import("zod");
  const { vi } = await import("vitest");
  const social = await import("../../supabase/functions/_shared/socialIntelligence");
  const content = readFileSync("supabase/functions/social-intelligence/research.ts","utf8").replace(/^import\s[^;]+;\n/gm,"");
  const code = ts.transpile(content.replace(/\bexport /g,""),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None});
  const now = new Date();
  const publishedAt = new Date(+now-3_600_000).toISOString();
  const trusted = "https://news.test/confirmed";
  const story = {topic:"A new regional salary report",why_now:"The report came out today.",freshness_label:"Today",source_url:trusted};
  const rows = new Map<string,{payload:unknown;fetched_at:string}>();
  const db = {
    rpc:vi.fn(async (_function: string, p: {p_kind:string;p_query:string;p_recency:string})=>
      ({data:rows.get([p.p_kind,p.p_query,p.p_recency].join("|")) ?? {claimed:true},error:null})),
    from:()=>({update:(patch:{payload:unknown;fetched_at:string;expires_at:string})=>({
      match:async (key:{kind:string;normalized_query:string;recency:string})=>{
        if (patch.payload) rows.set([key.kind,key.normalized_query,key.recency].join("|"),patch);
        return {error:null};
      },
    })}),
  };
  const requests: Array<Record<string,unknown>> = [];
  const idea = {title:"A Salary Checklist",style:"How-To",angle:"Shows the first step.",backed_by:"Use the figures in a practical checklist.",
    target_format:"Explainer",hook_suggestion:"Put two sample payslips side by side.",trend_index:0,competitor_index:0};
  const guide = {summary:"The current sample favors short explanations.",content_gaps:["Add a local example."],
    posting_cadence:"Test the next relevant release.",next_steps:["Pick a title.","Write the opening hook.","Draft the script.","Publish and compare."]};
  const response = (value:unknown, search:unknown[] = [])=>Response.json({status:"completed",output:[...search,
    {type:"message",content:[{type:"output_text",text:JSON.stringify(value)}]}]});
  let youtubeEnabled = true;
  let quotaExhausted = false;
  const fetcher = vi.fn(async (url: string|URL, options?: RequestInit)=>{
    const path = new URL(url);
    if (path.pathname.endsWith("/search")) {
      if (quotaExhausted) return Response.json({error:{errors:[{reason:"quotaExceeded"}]}},{status:403});
      expect(path.searchParams.get("maxResults")).toBe("50");
      expect(path.searchParams.get("publishedAfter")).toBeTruthy();
      return Response.json({items:[{id:{videoId:"video1"}}]});
    }
    if (path.pathname.endsWith("/videos")) return Response.json({items:[{id:"video1",
      snippet:{title:"How to read a payslip",channelTitle:"Public channel",channelId:"channel1",publishedAt},
      statistics:{viewCount:"5000",likeCount:"100",commentCount:"20"},contentDetails:{duration:"PT4M"}}]});
    if (path.pathname.endsWith("/channels")) return Response.json({items:[{id:"channel1",statistics:{subscriberCount:"800"}}]});
    const body = JSON.parse(String(options?.body));
    requests.push(body);
    if (body.tools) return response({live_trends:[story,{...story,topic:"Invented",source_url:"https://news.test/invented"}]},[
      {type:"web_search_call",action:{sources:[{url:trusted,title:"Regional report"}]}},
    ]);
    return response({ideas:[idea,{...idea,title:"Read Your Payslip in Five Steps"}],action_guide:guide});
  });
  const dependencies = {...social,evidenceTypes,researchSource,z,Deno:{env:{get:(key:string)=>key==="YOUTUBE_API_KEY" && youtubeEnabled ? "test-youtube" : undefined}},fetch:fetcher,AbortSignal:{timeout:()=>undefined}};
  const exports = new Function(...Object.keys(dependencies),code+"\nreturn {brainstormResearch,competitorSnapshot};")(...Object.values(dependencies));
  const first = await exports.brainstormResearch(db,"test-key","  Salaries ","graduates",1,[],"24h",false);
  expect(first.competitors).toMatchObject({source:"youtube",cached:false,summary:{median_duration:240,breakout_count:1}});
  expect(first.competitors).not.toHaveProperty("videos");
  expect(first.live_trends).toEqual([{...story,source_title:"Regional report"}]);
  expect(first.ideas[0].backed_by).toContain("How to read a payslip");
  const second = await exports.brainstormResearch(db,"test-key","salaries","graduates",1,["A Salary Checklist"],"24h",true);
  expect(second.ideas[0].title).toBe("Read Your Payslip in Five Steps");
  expect(second.competitors).toMatchObject({cached:true,videos:[{views_to_subs_ratio:6.25,engagement_ratio:2.4}]});
  expect(second.trend_research.cached).toBe(true);
  expect(fetcher.mock.calls.filter(([url])=>new URL(url).host==="www.googleapis.com")).toHaveLength(3);
  expect(requests.filter(request=>request.tools)).toHaveLength(1);
  expect(JSON.parse(String(requests[0].input[1].content)).today_utc).toBe(now.toISOString().slice(0,10));
  // The provider refuses web search with JSON mode, and free-form JSON drifted from the guide's shape.
  expect(requests.map(request=>(request.text as {format:{type:string}}).format.type)).toEqual(["json_schema","json_schema","json_schema"]);
  expect(requests.every(request=>(request.text as {format:{strict:boolean}}).format.strict && request.input[0].role==="developer")).toBe(true);
  expect(requests.filter(request=>!request.tools)).toHaveLength(2);
  quotaExhausted = true;
  const quotaDemo = await exports.competitorSnapshot(db,"A third niche","24h");
  expect(quotaDemo).toMatchObject({source:"demo",reason:"YouTube’s quota is temporarily exhausted."});
  expect((await exports.competitorSnapshot(db,"A third niche","24h")).cached).toBe(true);
  youtubeEnabled = false;
  const demo = await exports.competitorSnapshot(db,"Different niche","24h");
  expect(demo).toMatchObject({source:"demo",cached:false});
});
