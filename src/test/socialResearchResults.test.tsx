import { expect, it, vi } from "vitest";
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
  expect(rows()[0]).toHaveTextContent("Video 2");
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
  fireEvent.click(button("Next"));
  fireEvent.click(button("Sort direction: ascending"));
  expect(screen.getByText("Showing 1–20 of 25")).toBeVisible();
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
