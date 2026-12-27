import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CompetitorCharts, CompetitorTable } from "@/components/social/ResearchResults";
import type { RankedVideo } from "../../supabase/functions/_shared/socialIntelligence";

function video(n: number): RankedVideo {
  return {
    id: `video-${n}`, title: `Video ${n}`, channel: `Channel_${n}`, channel_id: `channel-${n}`,
    channel_subscriber_count: 10000 + n * 10000, view_count: 50000 - n,
    views_per_day: 400 + n, like_count: 750, comment_count: n, like_ratio: 1.5,
    engagement_ratio: 1.7, views_to_subs_ratio: 2.5, duration_seconds: 150,
    published_at: `2026-12-${String(n+1).padStart(2,"0")}T12:00:00Z`, age_days: n,
    viral_outlier: n === 0, small_channel_breakout: n === 0, tags: ["mortgage","housing"], category_id: "27",
    thumbnail_url: "https://i.ytimg.com/vi/example/mqdefault.jpg",
  };
}
const table = () => within(screen.getByRole("table"));
const rows = () => table().getAllByRole("row").slice(1);
const button = (name: string) => screen.getByRole("button",{name});
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label),{target:{value}});
const sortBy = (key: string) => change("Sort by",key);

it("shows the combined column and default ratio while sorting by hidden metrics and keeping missing values last", () => {
  const videos = [video(0),video(1),{...video(2),channel_subscriber_count:null,comment_count:null,published_at:"invalid"}];
  render(<CompetitorTable results={{source:"youtube",videos}} />);
  expect(table().getByRole("columnheader",{name:"Channel / Subscribers"})).toBeVisible();
  expect(table().getByRole("columnheader",{name:"Views / Subscribers"})).toBeVisible();
  expect(rows()[0]).toHaveTextContent("Channel_0 / 10,000");
  expect(within(rows()[0]).getByRole("link",{name:"Channel_0"})).toHaveAttribute("href","https://www.youtube.com/channel/channel-0");
  expect(rows()[0]).toHaveTextContent("2.5×");
  expect(rows()[2]).toHaveTextContent("Channel_2 / —");
  expect(table().queryByRole("columnheader",{name:"Comments"})).not.toBeInTheDocument();
  expect(screen.getByLabelText("Sort by").querySelectorAll("option")).toHaveLength(17);
  for (const key of ["channel_subscriber_count","comment_count","published_at"]) {
    sortBy(key);
    expect(rows()[0]).toHaveTextContent("Video 1");
    fireEvent.click(button("Sort direction: descending"));
    expect(rows()[0]).toHaveTextContent("Video 0");
    expect(rows()[2]).toHaveTextContent("Video 2");
  }
  sortBy("viral_outlier");
  expect(rows()[0]).toHaveTextContent("Video 0");
  fireEvent.click(button("Sort direction: descending"));
  expect(rows()[0]).toHaveTextContent("Video 1");
  sortBy("channel");
  expect(rows()[0]).toHaveTextContent("Video 0");
  fireEvent.click(table().getByRole("button",{name:"Channel / Subscribers"}));
  expect(table().getByRole("columnheader",{name:"Channel / Subscribers"})).toHaveAttribute("aria-sort","descending");
  expect(rows()[0]).toHaveTextContent("Video 1");
  expect(screen.getByLabelText("Sort by")).toHaveDisplayValue("Subscribers");
  fireEvent.click(table().getByRole("button",{name:"Channel / Subscribers"}));
  expect(table().getByRole("columnheader",{name:"Channel / Subscribers"})).toHaveAttribute("aria-sort","ascending");
  expect(rows()[0]).toHaveTextContent("Video 0");
  expect(rows()[2]).toHaveTextContent("Video 2");
});

const sortableVideos: RankedVideo[] = [
  {...video(1), title:"Video 10", channel:"Channel 2", channel_subscriber_count:10000,
    published_at:"2026-12-21T16:00:00Z", age_days:10, view_count:100000, views_per_day:1000,
    like_count:100, comment_count:10, like_ratio:10, engagement_ratio:11, views_to_subs_ratio:10,
    duration_seconds:10, viral_outlier:true, small_channel_breakout:false, tags:["Tag 10"], category_id:"10"},
  {...video(3), title:"  ", channel:"", channel_subscriber_count:null, published_at:"invalid",
    age_days:null, view_count:undefined, views_per_day:null, like_count:null, comment_count:undefined,
    like_ratio:null, engagement_ratio:null, views_to_subs_ratio:null, duration_seconds:null,
    viral_outlier:undefined, small_channel_breakout:undefined, tags:[], category_id:"  "},
  {...video(0), title:"video 2", channel:"channel 30", channel_subscriber_count:2000,
    published_at:"2026-12-21T17:00:00+02:00", age_days:2, view_count:20000, views_per_day:200,
    like_count:20, comment_count:2, like_ratio:2, engagement_ratio:2.2, views_to_subs_ratio:2,
    duration_seconds:2, viral_outlier:false, small_channel_breakout:true, tags:["tag 2"], category_id:"2"},
  {...video(2), title:"VIDEO 30", channel:"CHANNEL 10", channel_subscriber_count:30000,
    published_at:"2026-12-21T13:00:00-05:00", age_days:30, view_count:300000, views_per_day:3000,
    like_count:300, comment_count:30, like_ratio:30, engagement_ratio:33, views_to_subs_ratio:30,
    duration_seconds:30, viral_outlier:true, small_channel_breakout:false, tags:["TAG 30"], category_id:"30"},
];

type SortCase = {key: string; label: string; header?: string; desc: boolean; ascending?: number[]; descending?: number[]};
const ascending = [0,1,2,3];
const descending = [2,1,0,3];
const keyCases: SortCase[] = [
  {key:"title",label:"Video",desc:false},
  {key:"channel_subscriber_count",label:"Subscribers",header:"Channel / Subscribers",desc:true},
  {key:"view_count",label:"Views",desc:true},
  {key:"views_per_day",label:"Views/Day",desc:true},
  {key:"age_days",label:"Age",desc:true},
  {key:"duration_seconds",label:"Duration",desc:true},
  {key:"engagement_ratio",label:"Engagement %",desc:true},
  {key:"views_to_subs_ratio",label:"Views / Subscribers",desc:true},
];
const extraCases: SortCase[] = [
  {key:"published_at",label:"Published",desc:true},
  {key:"like_count",label:"Likes",desc:true},
  {key:"comment_count",label:"Comments",desc:true},
  {key:"like_ratio",label:"Like %",desc:true},
  {key:"viral_outlier",label:"Viral outlier",desc:true,descending:[1,2,0,3]},
  {key:"small_channel_breakout",label:"Small-channel breakout",desc:true,ascending:[1,2,0,3],descending:[0,1,2,3]},
  {key:"tags",label:"Tags",desc:false},
  {key:"category_id",label:"Category",desc:false},
];
const channelSort: SortCase = {key:"channel",label:"Channel name",desc:false,ascending:[1,2,0,3],descending:[0,2,1,3]};
const visibleIds = () => rows().map(row => row.querySelector('td a')?.getAttribute("href")?.split("=").at(-1));

function expectSorted(sortCase: SortCase, desc: boolean) {
  expect(screen.getByLabelText("Sort by")).toHaveValue(sortCase.key);
  const order = desc ? sortCase.descending ?? descending : sortCase.ascending ?? ascending;
  expect(visibleIds()).toEqual(order.map(index => `video-${index}`));
}

describe.each([
  {view:"key columns", showAll:false, cases:keyCases},
  {view:"all columns", showAll:true, cases:[...keyCases,...extraCases]},
])("$view header sorting", ({showAll,cases}) => {
  it.each(cases)("sorts $label both ways and updates the accessible header", sortCase => {
    render(<CompetitorTable results={{source:"youtube",videos:sortableVideos}} />);
    if (showAll) fireEvent.click(button("Show all columns"));
    expect(table().getAllByRole("columnheader")).toHaveLength(cases.length);
    // Move away from the default Views sort so this test starts on an inactive header.
    sortBy("channel");
    const name = sortCase.header ?? sortCase.label;
    const header = table().getByRole("columnheader",{name});
    const headerButton = within(header).getByRole("button",{name});
    expect(header).toHaveAttribute("aria-sort","none");
    for (const desc of [sortCase.desc,!sortCase.desc]) {
      fireEvent.click(headerButton);
      expectSorted(sortCase,desc);
      expect(header).toHaveAttribute("aria-sort",desc ? "descending" : "ascending");
      expect(headerButton).toHaveTextContent(desc ? "↓" : "↑");
      expect(table().getAllByRole("columnheader").filter(cell => cell.getAttribute("aria-sort") !== "none")).toEqual([header]);
    }
  });
});

it.each([...keyCases,...extraCases,channelSort])("sorts by $label from the dropdown in either column view", sortCase => {
  render(<CompetitorTable results={{source:"youtube",videos:sortableVideos}} />);
  const dropdown = within(screen.getByLabelText("Sort by"));
  expect(dropdown.getAllByRole("option")).toHaveLength(17);
  const option = dropdown.getByRole("option",{name:sortCase.label});
  expect(option).toHaveValue(sortCase.key);
  if (sortCase.key === "view_count") sortBy("title");
  sortBy(sortCase.key);
  expectSorted(sortCase,sortCase.desc);
  if (sortCase.key === "channel") {
    expect(table().getByRole("columnheader",{name:"Channel / Subscribers"})).toHaveAttribute("aria-sort","none");
  }
  fireEvent.click(button(`Sort direction: ${sortCase.desc ? "descending" : "ascending"}`));
  expectSorted(sortCase,!sortCase.desc);
  fireEvent.click(button("Show all columns"));
  expectSorted(sortCase,!sortCase.desc);
});

it("paginates 10 or 20 rows and resets for search, filters, sorting, size, and refreshed results", () => {
  const videos = Array.from({length:25}, (_, index) => video(index));
  const { rerender } = render(<CompetitorTable results={{source:"demo",videos}} />);
  expect(screen.getByText("Showing 1–10 of 25")).toBeVisible();
  expect(rows()).toHaveLength(10);
  expect(button("Previous")).toBeDisabled();
  fireEvent.click(button("Next"));
  expect(screen.getByText("Showing 11–20 of 25")).toBeVisible();
  fireEvent.click(button("Next"));
  expect(screen.getByText("Showing 21–25 of 25")).toBeVisible();
  expect(rows()).toHaveLength(5);
  expect(button("Next")).toBeDisabled();
  fireEvent.click(button("Previous"));
  change("Rows per page","20");
  expect(screen.getByText("Showing 1–20 of 25")).toBeVisible();
  expect(rows()).toHaveLength(20);
  fireEvent.click(button("Next"));
  sortBy("channel");
  expect(screen.getByText("Showing 1–20 of 25")).toBeVisible();
  expect(rows()[0]).toHaveTextContent("Video 0");
  fireEvent.click(button("Next"));
  fireEvent.click(button("Sort direction: ascending"));
  expect(screen.getByText("Showing 1–20 of 25")).toBeVisible();
  expect(rows()[0]).toHaveTextContent("Video 24");
  fireEvent.click(button("Next"));
  change("Search competitors","Video 2");
  expect(screen.getByText("Showing 1–6 of 6")).toBeVisible();
  change("Search competitors","");
  fireEvent.click(button("Next"));
  change("Filter competitors","recent");
  expect(screen.getByText("Showing 1–8 of 8")).toBeVisible();
  change("Filter competitors","all");
  fireEvent.click(button("Next"));
  rerender(<CompetitorTable results={{source:"demo",videos:videos.slice(0,22)}} />);
  expect(screen.getByText("Showing 1–20 of 22")).toBeVisible();
  fireEvent.click(button("Next"));
  rerender(<CompetitorTable results={{source:"demo",videos:videos.slice(0,4)}} />);
  expect(screen.getByText("Showing 1–4 of 4")).toBeVisible();
  expect(button("Previous")).toBeDisabled();
  expect(button("Next")).toBeDisabled();
});

it("opens the live video's channel metrics from a bar and restores keyboard focus when closed", async () => {
  vi.stubGlobal("ResizeObserver",class { observe() {} disconnect() {} });
  const bounds = vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockReturnValue({
    width:680,height:280,left:0,right:680,top:0,bottom:280,x:0,y:0,toJSON:()=>({}),
  });
  try {
    render(<CompetitorCharts videos={[video(0),video(1)]} live />);
    const bar = screen.getByRole("button",{name:"Channel details for Video 0"});
    fireEvent.click(bar);
    const details = screen.getByRole("dialog",{name:"Channel details"});
    expect(within(details).getByRole("link",{name:"Video 0"})).toHaveAttribute("href","https://www.youtube.com/watch?v=video-0");
    expect(within(details).getByRole("link",{name:"Channel_0"})).toHaveAttribute("href","https://www.youtube.com/channel/channel-0");
    expect(details).toHaveTextContent("Subscribers 10,000");
    expect(details.querySelector("img")).toHaveAttribute("src",video(0).thumbnail_url);
    for (const label of ["Views","Views/Day","Likes","Comments","Like %","Engagement %","Views / Subscribers","Duration","Published","Age","Category","Tags"])
      expect(within(details).getByText(label,{exact:true})).toBeVisible();
    expect(details).toHaveTextContent("2.5×");
    expect(details).toHaveTextContent("Viral outlier");
    expect(details).toHaveTextContent("Small-channel breakout");
    expect(details).toHaveTextContent("mortgage, housing");
    fireEvent.keyDown(within(details).getByRole("link",{name:"Video 0"}),{key:"Escape"});
    await waitFor(() => expect(bar).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(bar,{key:"Enter"});
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.click(button("Close"));
    await waitFor(() => expect(bar).toHaveFocus());
  } finally {
    bounds.mockRestore();
    vi.unstubAllGlobals();
  }
});
