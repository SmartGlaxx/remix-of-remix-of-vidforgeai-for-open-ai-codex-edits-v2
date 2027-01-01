import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdaptiveVideo from "./VideoViewport";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));

const source = { kind: "explainer" as const, id: "finished-id" };

beforeEach(() => { invoke.mockReset(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); });

describe("finished video speed exports", () => {
  it("downloads the original at 1× and sends the player's 1.4× selection after switching modes", async () => {
    const downloadOriginal = vi.fn();
    const downloadSubtitles = vi.fn();
    invoke.mockResolvedValue({ data: { video: "https://download.example/fast.mp4", subtitles: "https://download.example/fast.srt" } });
    render(<AdaptiveVideo aria-label="Film" controls src="/finished.mp4" speedExport={{ ...source, downloadOriginal, downloadSubtitles }} />);
    fireEvent.click(screen.getByRole("button", { name: "Download MP4" }));
    fireEvent.click(screen.getByRole("button", { name: "Download SRT" }));
    expect(downloadOriginal).toHaveBeenCalledOnce();
    expect(downloadSubtitles).toHaveBeenCalledOnce();
    expect(invoke).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("combobox", { name: "Playback speed" }), { target: { value: "1.4" } });
    fireEvent.click(screen.getByRole("button", { name: "Widescreen" }));
    expect((screen.getByLabelText("Film") as HTMLVideoElement).playbackRate).toBe(1.4);
    fireEvent.click(screen.getByRole("button", { name: "Export MP4 at 1.4×" }));
    expect(await screen.findByRole("link", { name: "Download MP4 at 1.4×" })).toHaveAttribute("href", "https://download.example/fast.mp4");
    expect(screen.getByRole("link", { name: "Download SRT at 1.4×" })).toHaveAttribute("href", "https://download.example/fast.srt");
    expect(invoke).toHaveBeenCalledWith("video-speed-export", expect.objectContaining({ body: { ...source, rate: 1.4 } }));
    expect(downloadOriginal).toHaveBeenCalledOnce();
  });

  it("resumes a slower copy without submitting it again and offers the finished download", async () => {
    vi.useFakeTimers();
    const exportProps = { ...source, downloadOriginal: vi.fn() };
    invoke.mockResolvedValueOnce({ data: { receipt: "pending-job" } })
      .mockResolvedValueOnce({ data: { video: "https://download.example/slow.mp4" } });
    const first = render(<AdaptiveVideo controls speedExport={exportProps} src="/finished.mp4" />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "0.75" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Export MP4 at 0.75×" })); });
    expect(screen.getByRole("button", { name: "Export MP4 at 0.75×" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Preparing 0.75× export");
    first.unmount();

    render(<AdaptiveVideo controls speedExport={exportProps} src="/finished.mp4" />);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(invoke.mock.calls.map(([, options]) => options.body)).toEqual([
      { ...source, rate: 0.75 }, { ...source, rate: 0.75, receipt: "pending-job" },
    ]);
    expect(screen.getByRole("link", { name: "Download prepared 0.75× MP4" })).toHaveAttribute("href", "https://download.example/slow.mp4");
    expect(within(screen.getByRole("region")).getByRole("combobox")).toHaveValue("1");
  });

  it("surfaces failed exports and never offers the original as the retimed copy", async () => {
    invoke.mockResolvedValue({ data: { error: "This source could not be processed." } });
    render(<AdaptiveVideo controls speedExport={{ ...source, downloadOriginal: vi.fn() }} src="/finished.mp4" />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "1.4" } });
    fireEvent.click(screen.getByRole("button", { name: "Export MP4 at 1.4×" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This source could not be processed.");
    expect(screen.getByRole("button", { name: "Export MP4 at 1.4×" })).toBeEnabled();
    expect(screen.queryByRole("link", { name: "Download MP4 at 1.4×" })).not.toBeInTheDocument();
  });
});
