import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import FormatStudio from "./FormatStudio";

const db = vi.hoisted(() => ({
  insert: vi.fn(), limit: vi.fn(), eq: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => db } }));
vi.mock("./CharacterFilm", () => ({ default: () => null }));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

it.each([
  ["Silhouette Animation", "silhouette", "Sunlight", "studio"],
  ["Paper Cutout", "papercut", "Saving money", "finance"],
  ["Motion Graphics", "motiongraphics", "Seasons", "studio"],
  ["Data Animation", "data", "Population", "studio"],
  ["Whiteboard / Hand Reveal", "whiteboard", "Seasons", "none"],
])("submits the selected %s format and its recommended host", async (label, format, topic, host) => {
  db.limit.mockResolvedValue({ data: [] });
  db.insert.mockResolvedValue({ error: null });
  render(<MemoryRouter><FormatStudio /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(label) }));
  fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "  " + topic + "  " } });
  fireEvent.click(screen.getByRole("button", { name: "Generate video" }));
  await waitFor(() => expect(screen.getByText("queued")).toBeInTheDocument());
  expect(db.insert).toHaveBeenCalledWith({ id: expect.any(String), topic, format, host, voice:"stock_ava_en_us", presenter_mode:format==="whiteboard"?"voice_only":"illustrated_host", seconds: 60 });
});

it("refreshes the selected format every five seconds and displays each job state", async () => {
  vi.useFakeTimers();
  let state = "queued";
  db.limit.mockImplementation(async () => ({ data: [{ id: "film", topic: "Test film", state, created_at: new Date().toISOString() }] }));
  render(<MemoryRouter initialEntries={["/?format=data"]}><FormatStudio /></MemoryRouter>);
  await act(async () => {});
  expect(screen.getByText(state)).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(4999));
  expect(db.limit).toHaveBeenCalledTimes(1);
  for (state of ["running", "attention", "ready"]) {
    await act(() => vi.advanceTimersByTimeAsync(state === "running" ? 1 : 5000));
    expect(screen.getByText(state)).toBeInTheDocument();
  }
  expect(db.eq).toHaveBeenCalledWith("owner_id", "owner");
  expect(db.eq).toHaveBeenCalledWith("format", "data");
});

it("queues an animated presenter using the saved reference", async () => {
  localStorage.setItem("presenter:owner","owner/host.png");
  db.limit.mockResolvedValue({data:[]});db.insert.mockResolvedValue({error:null});
  render(<MemoryRouter><FormatStudio/></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Presenter mode"),{target:{value:"animated_presenter"}});
  fireEvent.change(screen.getByLabelText("Topic"),{target:{value:"Compound interest"}});
  fireEvent.click(screen.getByRole("button",{name:"Generate video"}));
  await waitFor(()=>expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({presenter_reference:"owner/host.png",presenter_mode:"animated_presenter",host:"none"})));
});

it("persists narrator and highlighted caption settings on the export", async () => {
  db.limit.mockResolvedValue({data:[]});db.insert.mockResolvedValue({error:null});
  render(<MemoryRouter initialEntries={["/?format=data"]}><FormatStudio/></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Voice engine"),{target:{value:"kokoro"}});
  fireEvent.change(screen.getByLabelText("Narrator voice"),{target:{value:"bm_george"}});
  fireEvent.click(screen.getByLabelText("Enable captions"));
  fireEvent.click(screen.getByLabelText("Burn captions into video"));
  fireEvent.click(screen.getByLabelText("Highlight spoken word"));
  fireEvent.change(screen.getByLabelText("Topic"),{target:{value:"Savings"}});
  fireEvent.click(screen.getByRole("button",{name:"Generate video"}));
  await waitFor(()=>expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
    voice:"bm_george",caption_config:expect.objectContaining({enabled:true,burnIn:true,highlight:true})
  })));
});
