import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthContext } from "@/contexts/authState";

const backend = vi.hoisted(() => ({ invoke: vi.fn(), insert: vi.fn(), update: vi.fn(), remove: vi.fn(), rows: [] as Record<string, unknown>[] }));
vi.mock("@/integrations/supabase/client", () => {
  const list = () => {
    const query: Record<string, unknown> = {};
    let search = "";
    for (const method of ["select", "order"]) query[method] = () => query;
    query.ilike = (_column: string, pattern: string) => { search = pattern.slice(1,-1).toLowerCase(); return query; };
    query.range = async (start: number, end: number) => {
      const matched = backend.rows.filter(row => String(row.title).toLowerCase().includes(search));
      return { data: matched.slice(start,end+1), error: null, count: matched.length };
    };
    return query;
  };
  return { supabase: { functions: { invoke: backend.invoke }, from: () => ({
    ...list(), insert: backend.insert,
    delete: () => ({
      in: (column: string, ids: string[]) => backend.remove(column,ids),
      eq: (column: string, id: string) => backend.remove(column,[id]),
    }),
    update: (patch: {favorite: boolean}) => ({ in: (column: string, ids: string[]) => backend.update(patch,column,ids) }),
  }) } };

});
import { removeTitles, setFavorites } from "@/components/social/titleIdeas";
import SocialReadinessPage from "@/components/social/SocialReadinessPage";

function show(plan: string, entry = "/dashboard/social-readiness") {
  const user = { id: "research-test-owner", app_metadata: { plan_tier: plan } } as never;
  return render(<AuthContext.Provider value={{ user, session: null, loading: false, isAdmin: false, planTier: plan as never, signOut: async () => {} }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[entry]}><SocialReadinessPage /></MemoryRouter>
    </QueryClientProvider>
  </AuthContext.Provider>);
}

beforeEach(() => {
  localStorage.removeItem("genvast:monetization-platform:research-test-owner");
  backend.rows = [];
  backend.invoke.mockReset().mockResolvedValue({ data: { ideas: [
    { title: "Why Your First Salary Disappears", style: "Curiosity", angle: "Names a familiar pain.", mobile_character_safe: true },
    { title: "5 Money Habits Before 25", style: "Numbered", angle: "", mobile_character_safe: true },
  ] }, error: null });
  backend.insert.mockReset().mockImplementation(async row => { backend.rows = [{ id: "1", favorite: false, created_at: "2026-01-01T00:00:00Z", ...row }]; return { error: null }; });
  backend.remove.mockReset().mockImplementation(async (_column, ids: string[]) => {
    backend.rows = backend.rows.filter(row => !ids.includes(String(row.id)));
    return { error: null };
  });
  backend.update.mockReset().mockImplementation(async (patch, _column, ids: string[]) => {
    backend.rows = backend.rows.map(row => ids.includes(String(row.id)) ? {...row,...patch} : row);
    return { error: null };
  });
});

it("brainstorms titles for a niche, stores a chosen one and hands it to the tester", async () => {
  show("starter");
  fireEvent.change(screen.getByLabelText("Niche or video idea"), { target: { value: "Money for graduates" } });
  fireEvent.click(screen.getByRole("button", { name: "Brainstorm titles" }));
  const ideas = await screen.findByRole("list", { name: "Title ideas" });
  expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "brainstorm_titles", niche: "Money for graduates", audience: "", count: 10, avoid: [] } });
  expect(within(ideas).getAllByRole("listitem")).toHaveLength(2);

  fireEvent.click(within(ideas).getByRole("button", { name: "Save “5 Money Habits Before 25”" }));
  await waitFor(() => expect(backend.insert).toHaveBeenCalledWith({ title: "5 Money Habits Before 25", niche: "Money for graduates", style: "Numbered" }));
  expect(await within(await screen.findByRole("list", { name: "Saved titles" })).findByText("5 Money Habits Before 25")).toBeInTheDocument();
  expect(within(ideas).getByRole("button", { name: "Saved “5 Money Habits Before 25”" })).toBeDisabled();

  // Testing an idea opens the lab, which scores the title for its niche without further input.
  backend.invoke.mockResolvedValueOnce({ data: { viral_score: 81, curiosity_gap: { rating: 70, explanation: "Leaves the reason open." }, emotional_valence: 60, mobile_character_safe: true, power_words: ["Disappears"], alternative_titles: [] }, error: null });
  fireEvent.click(within(ideas).getByRole("button", { name: "Test “Why Your First Salary Disappears”" }));
  const lab = await screen.findByRole("dialog");
  expect(within(lab).getByLabelText("Video title")).toHaveValue("Why Your First Salary Disappears");
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "analyze_title", title: "Why Your First Salary Disappears", topic: "Money for graduates" } }));
  expect(await within(lab).findByLabelText("Title score 81 out of 100")).toBeInTheDocument();
  // Niche comparison is a Pro check, so a Starter account sees why it is unavailable instead of a dead button.
  expect(within(lab).getByText(/Niche and competitor comparison is included from the Pro plan/)).toBeInTheDocument();
  expect(within(lab).getByRole("link", { name: /Make a video with this title/ })).toHaveAttribute("href", "/dashboard/create?title=Why%20Your%20First%20Salary%20Disappears");
  fireEvent.click(within(lab).getByRole("button", { name: "Close" }));

  // Asking again sends the titles already shown so they are not repeated.
  fireEvent.click(screen.getByRole("button", { name: "More ideas" }));
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledTimes(3));
  expect(backend.invoke.mock.calls[2][1].body.avoid).toEqual(["Why Your First Salary Disappears", "5 Money Habits Before 25"]);
});

it("allows free accounts to generate and save titles while title analysis remains gated", async () => {
  show("free");
  fireEvent.change(screen.getByLabelText("Niche or video idea"), { target: { value: "Money for graduates" } });
  fireEvent.click(screen.getByRole("button", { name: "Brainstorm titles" }));
  expect(await screen.findByRole("list", { name: "Title ideas" })).toBeInTheDocument();
  expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "brainstorm_titles", niche: "Money for graduates", audience: "", count: 10, avoid: [] } });
  expect(screen.queryByLabelText("Video title")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Add your own title"), { target: { value: "  My own   idea " } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(backend.insert).toHaveBeenCalledWith({ title: "My own idea", niche: "", style: null }));
  expect(backend.invoke).toHaveBeenCalledTimes(1);
});

it("runs both lab checks for a saved title on a Pro account, comparing against its saved niche", async () => {
  backend.rows = [{ id: "9", title: "5 Money Habits Before 25", niche: "Money for graduates", style: null, favorite: false, created_at: "2026-01-01T00:00:00Z" }];
  backend.invoke.mockImplementation(async (_name, { body }) => body.action === "competitor_intel"
    ? { data: { source: "demo", videos: [] }, error: null }
    : { data: { viral_score: 64, curiosity_gap: { rating: 50, explanation: "Clear promise." }, emotional_valence: 40, mobile_character_safe: true, power_words: [], alternative_titles: [] }, error: null });
  show("pro");
  const saved = await screen.findByRole("list", { name: "Saved titles" });
  fireEvent.click(within(saved).getByRole("button", { name: "Test “5 Money Habits Before 25”" }));
  const lab = await screen.findByRole("dialog");
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "competitor_intel", keyword: "Money for graduates" } }));
  expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "analyze_title", title: "5 Money Habits Before 25", topic: "Money for graduates" } });
  expect(await within(lab).findByText("No videos found for this keyword.")).toBeInTheDocument();
});

it("resets the Title Lab save button when a different title is opened", async () => {
  show("free");
  fireEvent.change(screen.getByLabelText("Niche or video idea"), { target: { value: "Money for graduates" } });
  fireEvent.click(screen.getByRole("button", { name: "Brainstorm titles" }));
  const ideas = await screen.findByRole("list", { name: "Title ideas" });

  fireEvent.click(within(ideas).getByRole("button", { name: "Test “Why Your First Salary Disappears”" }));
  const firstLab = await screen.findByRole("dialog");
  fireEvent.click(within(firstLab).getByRole("button", { name: "Save title" }));
  await waitFor(() => expect(backend.insert).toHaveBeenCalledWith({ title: "Why Your First Salary Disappears", niche: "Money for graduates", style: null }));
  expect(within(firstLab).getByRole("button", { name: "Saved" })).toBeDisabled();
  fireEvent.click(within(firstLab).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  fireEvent.click(within(ideas).getByRole("button", { name: "Test “5 Money Habits Before 25”" }));
  const secondLab = await screen.findByRole("dialog");
  const secondSave = within(secondLab).getByRole("button", { name: "Save title" });
  expect(secondSave).toBeEnabled();
  fireEvent.click(secondSave);
  await waitFor(() => expect(backend.insert).toHaveBeenLastCalledWith({ title: "5 Money Habits Before 25", niche: "Money for graduates", style: null }));
});

const researched = {
  ideas:[{title:"Use Your First Payslip",style:"How-To",angle:"Shows a real decision.",mobile_character_safe:true,
    backed_by:"New wage report and the payslip walkthrough.",hook_suggestion:"Circle one deduction.",target_format:"Explainer"}],
  live_trends:[{topic:"New wage report",why_now:"Fresh regional figures.",freshness_label:"Today",source_title:"Public report",source_url:"https://public.test/report"}],
  trend_research:{available:true,fetched_at:"2026-12-26T00:00:00Z",cached:false},
  action_guide:{summary:"Short walkthroughs lead this sample.", content_gaps:["Explain the first deduction."],
    recommended_specs:{title_length:"25–60 characters",title_style:"How-To",video_duration:"120–220 seconds",posting_cadence:"Test this week."},
    next_steps:["Choose a title.","Hook the viewer.","Write the script.","Publish and compare."]},
  competitors:{source:"youtube",fetched_at:"2026-12-26T00:00:00Z",cached:false,summary:{
    sample_size:2,median_duration:240,median_views:1500,top_style:"How-To",outlier_count:0,breakout_count:1,
    newest_winner:{id:"fast",title:"Fresh salary guide",published_at:"2026-12-26"},recency:{last_24h:1,last_7d:1,last_30d:1},
  },videos:[
    {id:"slow",title:"Older salary guide",channel:"Old Channel",channel_id:"old",published_at:"2026-12-01",age_days:25,
      view_count:2000,views_per_day:80,like_count:50,comment_count:9,like_ratio:2.5,engagement_ratio:2.95,
      duration_seconds:200,channel_subscriber_count:9000,viral_outlier:false,small_channel_breakout:false},
    {id:"fast",title:"Fresh salary guide",channel:"Fast Channel",channel_id:"new",published_at:"2026-12-26",age_days:0.5,
      view_count:1000,views_per_day:1000,like_count:56,comment_count:16,like_ratio:5.6,engagement_ratio:7.2,
      duration_seconds:280,channel_subscriber_count:300,viral_outlier:false,small_channel_breakout:true},
  ]},
};

it("shows cited live trends, charts, a sortable public table, and the action guide", async () => {
  vi.stubGlobal("ResizeObserver",class { observe() {} disconnect() {} });
  const bounds = vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockReturnValue({
    width:680,height:280,left:0,right:680,top:0,bottom:280,x:0,y:0,toJSON:()=>({}),
  });
  try {
    backend.invoke.mockResolvedValue({data:researched,error:null});
    show("pro");
    fireEvent.change(screen.getByLabelText("Niche or video idea"),{target:{value:"Paychecks"}});
    fireEvent.change(screen.getByLabelText("Competitor recency"),{target:{value:"24h"}});
    fireEvent.click(screen.getByRole("button",{name:"Brainstorm titles"}));
    const trends = await screen.findByRole("region",{name:"Live trends today"});
    expect(within(trends).getByRole("link",{name:"Public report"})).toHaveAttribute("href","https://public.test/report");
    const scroller = screen.getByRole("region",{name:"Competitor data table"});
    const table = within(scroller).getByRole("table");
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Older salary guide");
    const combined = within(table).getByRole("columnheader",{name:"Channel / Subscribers"});
    const combinedSort = within(combined).getByRole("button",{name:"Channel / Subscribers"});
    fireEvent.click(combinedSort);
    expect(combined).toHaveAttribute("aria-sort","descending");
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Old Channel / 9,000");
    fireEvent.click(combinedSort);
    expect(combined).toHaveAttribute("aria-sort","ascending");
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Fast Channel / 300");
    fireEvent.click(within(table).getByRole("button",{name:"Views/Day"}));
    const first = within(table).getAllByRole("row")[1];
    expect(first).toHaveTextContent("Fresh salary guide");
    expect(within(first).getByRole("link",{name:"Fresh salary guide"})).toHaveAttribute("href","https://www.youtube.com/watch?v=fast");
    expect(within(first).getByRole("link",{name:"Fast Channel"})).toHaveAttribute("href","https://www.youtube.com/channel/new");
    expect(within(first).getByText("Breakout")).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader",{name:"Comments"})).not.toBeInTheDocument();
    expect(within(table).queryByRole("columnheader",{name:"Subscribers"})).not.toBeInTheDocument();
    expect(within(table).getByRole("columnheader",{name:"Duration"})).toBeInTheDocument();
    const allColumnsButton = screen.getByRole("button",{name:"Show all columns"});
    expect(allColumnsButton).toHaveAttribute("aria-pressed","false");
    fireEvent.click(allColumnsButton);
    for (const name of ["Comments","Channel / Subscribers","Duration","Tags","Category"]) expect(within(table).getByRole("columnheader",{name})).toBeInTheDocument();
    Object.defineProperties(scroller,{clientWidth:{value:320,configurable:true},scrollWidth:{value:960,configurable:true}});
    fireEvent.scroll(scroller);
    expect(await screen.findByText(/More table columns are off to the right/)).toBeInTheDocument();
    scroller.scrollLeft = 200;
    fireEvent.click(screen.getByRole("button",{name:"Show key columns"}));
    expect(scroller.scrollLeft).toBe(0);
    expect(within(table).queryByRole("columnheader",{name:"Comments"})).not.toBeInTheDocument();
    expect(screen.getByRole("figure",{name:"Top competitors chart"}).querySelector("svg")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Views per Day"}));
    expect(screen.getByRole("button",{name:"Views per Day"})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByRole("figure",{name:"Duration and performance chart"})).toBeInTheDocument();
    const guide = screen.getByRole("region",{name:"What to do next"});
    for (const value of ["Explain the first deduction.","120–220 seconds","Publish and compare."])
      expect(within(guide).getByText(value,{exact:false})).toBeInTheDocument();
    expect(screen.getByText("Opening hook: Circle one deduction.")).toBeInTheDocument();
    expect(backend.invoke.mock.lastCall?.[1].body.recency).toBe("24h");
  } finally { bounds.mockRestore(); vi.unstubAllGlobals(); }
});

it("labels demo data on Free and keeps More ideas deduplicated", async () => {
  const {videos:_,...summary} = researched.competitors;
  const demo = {...researched,competitors:{...summary,source:"demo",reason:"YouTube’s quota is temporarily exhausted."}};
  backend.invoke.mockResolvedValue({data:demo,error:null});
  show("free");
  fireEvent.change(screen.getByLabelText("Niche or video idea"),{target:{value:"Paychecks"}});
  fireEvent.click(screen.getByRole("button",{name:"Brainstorm titles"}));
  expect(await screen.findByText(/Demo YouTube data. YouTube’s quota/)).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  backend.invoke.mockResolvedValueOnce({data:{...demo,ideas:[...demo.ideas,{...demo.ideas[0],title:"Five Paycheck Questions"}]},error:null});
  fireEvent.click(screen.getByRole("button",{name:"More ideas"}));
  const ideas = screen.getByRole("list",{name:"Title ideas"});
  await within(ideas).findByText("Five Paycheck Questions");
  expect(within(ideas).getAllByRole("listitem")).toHaveLength(2);
  expect(backend.invoke.mock.lastCall?.[1].body.avoid).toEqual(["Use Your First Payslip"]);
});

it("only requests a cache refresh when the user uses Refresh research", async () => {
  const {videos:_,...summary} = researched.competitors;
  backend.invoke.mockResolvedValue({data:{...researched,competitors:summary},error:null});
  show("free");
  fireEvent.change(screen.getByLabelText("Niche or video idea"),{target:{value:"Paychecks"}});
  fireEvent.click(screen.getByRole("button",{name:"Brainstorm titles"}));
  const refresh = await screen.findByRole("button",{name:"Refresh research"});
  expect(backend.invoke.mock.calls[0][1].body.force_refresh).toBeUndefined();
  fireEvent.click(refresh);
  await waitFor(()=>expect(backend.invoke.mock.lastCall?.[1].body.force_refresh).toBe(true));
  await waitFor(()=>expect(refresh).toBeEnabled());
});


function savedFixture() {
  backend.rows = ["Alpha title","Beta title","Gamma title"].map((title,index) => ({
    id:String(index+1), title, niche:"", style:null, favorite:index===2, created_at:"2026-01-01",
  }));
  show("free");
}

it("selects individual rows and all visible rows, copies titles in display order, and clears selection", async () => {
  savedFixture();
  const all = await screen.findByRole("checkbox",{name:"Select all visible"});
  const copy = vi.fn().mockResolvedValue(undefined);
  const previous = Object.getOwnPropertyDescriptor(navigator,"clipboard");
  Object.defineProperty(navigator,"clipboard",{value:{writeText:copy},configurable:true});
  try {
    fireEvent.click(screen.getByRole("checkbox",{name:"Select “Alpha title”"}));
    expect(all).toHaveAttribute("aria-checked","mixed");
    fireEvent.click(all);
    expect(all).toBeChecked();
    fireEvent.click(screen.getByRole("button",{name:"Copy selected"}));
    expect(copy).toHaveBeenCalledWith("Alpha title\nBeta title\nGamma title");
    expect(await screen.findByText("3 titles copied.")).toBeVisible();
    copy.mockRejectedValueOnce(new Error("Denied"));
    fireEvent.click(screen.getByRole("button",{name:"Copy selected"}));
    expect(await screen.findByText("Clipboard access is unavailable.")).toBeVisible();
    fireEvent.click(screen.getByRole("button",{name:"Clear"}));
    expect(all).not.toBeChecked();
    expect(screen.queryByRole("group",{name:"Selected title actions"})).not.toBeInTheDocument();
  } finally {
    if (previous) Object.defineProperty(navigator,"clipboard",previous);
    else Reflect.deleteProperty(navigator,"clipboard");
  }
});

it("confirms the visible count before deleting and never deletes rows hidden by search", async () => {
  savedFixture();
  fireEvent.click(await screen.findByRole("checkbox",{name:"Select all visible"}));
  fireEvent.click(screen.getByRole("button",{name:"Delete selected"}));
  const confirmation = screen.getByRole("alertdialog",{name:"Delete 3 titles?"});
  fireEvent.click(within(confirmation).getByRole("button",{name:"Cancel"}));
  expect(backend.remove).not.toHaveBeenCalled();

  const search = screen.getByRole("searchbox",{name:"Search saved titles"});
  fireEvent.change(search,{target:{value:"Beta"}});
  const beta = await screen.findByRole("checkbox",{name:"Select “Beta title”"});
  expect(beta).toBeChecked();
  expect(screen.getByText("1 selected")).toBeVisible();
  expect(screen.queryByRole("checkbox",{name:"Select “Alpha title”"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Delete selected"}));
  fireEvent.click(within(screen.getByRole("alertdialog",{name:"Delete 1 title?"})).getByRole("button",{name:"Delete 1 title"}));
  expect(await screen.findByText("1 title deleted.")).toBeVisible();
  expect(backend.remove).toHaveBeenCalledExactlyOnceWith("id",["2"]);
  fireEvent.change(search,{target:{value:""}});
  expect(await screen.findByRole("checkbox",{name:"Select “Alpha title”"})).not.toBeChecked();
  expect(screen.getByRole("checkbox",{name:"Select “Gamma title”"})).not.toBeChecked();
});

it("stars and unstars a selection, keeps it after refresh, and exposes request errors", async () => {
  savedFixture();
  fireEvent.click(await screen.findByRole("checkbox",{name:"Select all visible"}));
  const star = screen.getByRole("button",{name:"Star selected"});
  const unstar = screen.getByRole("button",{name:"Unstar selected"});
  backend.update.mockResolvedValueOnce({error:{message:"Could not update titles."}});
  fireEvent.click(star);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not update titles.");
  fireEvent.click(star);
  expect(await screen.findByText("3 titles starred.")).toBeVisible();
  expect(star).toBeDisabled();
  expect(screen.getByRole("checkbox",{name:"Select all visible"})).toBeChecked();
  fireEvent.click(unstar);
  expect(await screen.findByText("3 titles unstarred.")).toBeVisible();
  expect(backend.update).toHaveBeenLastCalledWith({favorite:false},"id",["1","2","3"]);
  expect(unstar).toBeDisabled();
});

it("prunes a selected row after single-row deletion and list refresh", async () => {
  savedFixture();
  fireEvent.click(await screen.findByRole("checkbox",{name:"Select all visible"}));
  fireEvent.click(screen.getByRole("button",{name:"Delete “Alpha title”"}));
  await waitFor(() => expect(screen.getByText("2 selected")).toBeVisible());
  expect(screen.queryByRole("checkbox",{name:"Select “Alpha title”"})).not.toBeInTheDocument();
  expect(screen.getByRole("checkbox",{name:"Select all visible"})).toBeChecked();
});

it("deduplicates bulk helper IDs and skips empty requests", async () => {
  await removeTitles([]);
  await setFavorites([],true);
  expect(backend.remove).not.toHaveBeenCalled();
  expect(backend.update).not.toHaveBeenCalled();
  await setFavorites(["a","a","b"],true);
  await removeTitles(["b","b"]);
  expect(backend.update).toHaveBeenCalledExactlyOnceWith({favorite:true},"id",["a","b"]);
  expect(backend.remove).toHaveBeenCalledExactlyOnceWith("id",["b"]);
});


it("uses the opted-in platform in title research and carries it into Create", async () => {
  localStorage.setItem("genvast:monetization-platform:research-test-owner", "linkedin");
  show("starter");
  fireEvent.change(screen.getByLabelText("Niche or video idea"), { target: { value: "Local businesses" } });
  fireEvent.click(screen.getByRole("button", { name: "Brainstorm titles" }));
  const ideas = await screen.findByRole("list", { name: "Title ideas" });
  expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", {
    body: expect.objectContaining({ action: "brainstorm_titles", platform: "linkedin" }),
  });
  expect(within(ideas).getByRole("link", {name: /Make a video titled “Why/})).toHaveAttribute("href",
    "/dashboard/create?title=Why%20Your%20First%20Salary%20Disappears&platform=linkedin");
  backend.invoke.mockResolvedValueOnce({ data: { viral_score: 81, curiosity_gap: { rating: 70, explanation: "Specific." }, emotional_valence: 60, mobile_character_safe: true, power_words: [], alternative_titles: [] } });
  fireEvent.click(within(ideas).getByRole("button", { name: "Test “Why Your First Salary Disappears”" }));
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", {
    body: expect.objectContaining({ action: "analyze_title", platform: "linkedin" }),
  }));
});
