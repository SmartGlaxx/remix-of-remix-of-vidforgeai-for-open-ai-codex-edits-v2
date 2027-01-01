import { createRef } from "react";
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdaptiveVideo from "./VideoViewport";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("video viewing modes", () => {
  it("switches all three sizes without replacing the playing video or captions", () => {
    render(<AdaptiveVideo aria-label="Finished film" src="/saved.mp4" controls><track kind="captions" src="/saved.vtt" /></AdaptiveVideo>);
    const video = screen.getByLabelText("Finished film");
    (video as HTMLVideoElement).currentTime = 12;
    const region = screen.getByRole("region");
    fireEvent.click(screen.getByRole("button", { name: "Widescreen" }));
    expect(region).toHaveAttribute("data-view-mode", "wide");
    fireEvent.click(screen.getByRole("button", { name: "Pop-out" }));
    expect(region).toHaveAttribute("data-view-mode", "popout");
    fireEvent.click(screen.getByRole("button", { name: "Normal size" }));
    expect(region).toHaveAttribute("data-view-mode", "normal");
    expect(screen.getByLabelText("Finished film")).toBe(video);
    expect((video as HTMLVideoElement).currentTime).toBe(12);
    expect(video.querySelector("track")).toHaveAttribute("src", "/saved.vtt");
  });
  it("pops out only a playing video scrolled past, honors normal size, and resets on returning", () => {
    let notify: IntersectionObserverCallback;
    vi.stubGlobal("IntersectionObserver", class { constructor(cb: IntersectionObserverCallback) { notify = cb; } observe() {} disconnect() {} });
    render(<AdaptiveVideo aria-label="Film" />);
    const region = screen.getByRole("region");
    const scroll = (above: boolean) => act(() => notify([{ isIntersecting: !above, boundingClientRect: { bottom: above ? -10 : 100, height: 200 } } as IntersectionObserverEntry], {} as IntersectionObserver));
    scroll(true);
    expect(region).toHaveAttribute("data-view-mode", "normal");
    fireEvent.play(screen.getByLabelText("Film"));
    expect(region).toHaveAttribute("data-view-mode", "popout");
    fireEvent.click(screen.getByRole("button", { name: "Normal size" }));
    expect(region).toHaveAttribute("data-view-mode", "normal");
    scroll(false); scroll(true);
    expect(region).toHaveAttribute("data-view-mode", "popout");
    scroll(false);
    expect(region).toHaveAttribute("data-view-mode", "normal");
  });
  it("keeps only one floating player and supports Escape", () => {
    render(<><AdaptiveVideo aria-label="First" /><AdaptiveVideo aria-label="Second" /></>);
    const first = screen.getByRole("region", { name: "First viewing options" });
    const second = screen.getByRole("region", { name: "Second viewing options" });
    fireEvent.click(first.querySelectorAll("button")[2]);
    fireEvent.click(second.querySelectorAll("button")[1]);
    expect(first).toHaveAttribute("data-view-mode", "normal");
    expect(second).toHaveAttribute("data-view-mode", "wide");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(second).toHaveAttribute("data-view-mode", "normal");
  });
});

describe("playback speed", () => {
  it("defaults to 1.0× and preserves pitch when switching to a slower or faster speed", () => {
    render(<AdaptiveVideo aria-label="Film" src="/first.mp4" controls />);
    const video = screen.getByLabelText<HTMLVideoElement>("Film");
    const speed = screen.getByRole("combobox", { name: "Playback speed" });
    expect(speed).toHaveDisplayValue("1.0×");
    expect(video.playbackRate).toBe(1);

    fireEvent.change(speed, { target: { value: "0.65" } });
    expect(video.playbackRate).toBe(.65);
    expect(video.defaultPlaybackRate).toBe(.65);
    expect(video.preservesPitch).toBe(true);

    fireEvent.change(speed, { target: { value: "1.5" } });
    expect(video.playbackRate).toBe(1.5);
  });

  it("keeps the selected speed and video ref through view modes, source changes and metadata reloads", () => {
    const ref = createRef<HTMLVideoElement>();
    const onLoadedMetadata = vi.fn();
    const { rerender } = render(<AdaptiveVideo ref={ref} aria-label="Film" src="/first.mp4" onLoadedMetadata={onLoadedMetadata} />);
    const video = screen.getByLabelText<HTMLVideoElement>("Film");
    const speed = screen.getByRole("combobox", { name: "Playback speed" });
    fireEvent.change(speed, { target: { value: "0.8" } });

    for (const [button, mode] of [["Widescreen", "wide"], ["Pop-out", "popout"], ["Normal size", "normal"]]) {
      fireEvent.click(screen.getByRole("button", { name: button }));
      expect(screen.getByRole("region")).toHaveAttribute("data-view-mode", mode);
      expect(screen.getByLabelText("Film")).toBe(video);
      expect(speed).toHaveDisplayValue("0.80×");
      expect(video.playbackRate).toBe(.8);
    }

    video.playbackRate = 1;
    rerender(<AdaptiveVideo ref={ref} aria-label="Film" src="/replacement.mp4" onLoadedMetadata={onLoadedMetadata} />);
    expect(ref.current).toBe(video);
    expect(video).toHaveAttribute("src", "/replacement.mp4");
    expect(video.playbackRate).toBe(.8);

    video.playbackRate = 1;
    fireEvent.loadedMetadata(video);
    expect(video.playbackRate).toBe(.8);
    expect(onLoadedMetadata).toHaveBeenCalledOnce();
  });
});

it("keeps playback controls without offering view modes on a compact player", () => {
  render(<AdaptiveVideo showViewModes={false} controls aria-label="Scene clip" src="/clip.mp4" />);
  expect(screen.queryByRole("group", { name: "Video size" })).toBeNull();
  expect(screen.getByRole("combobox", { name: "Playback speed" })).toBeInTheDocument();
  fireEvent.play(screen.getByLabelText("Scene clip"));
  expect(screen.getByRole("region")).toHaveAttribute("data-view-mode", "normal");
  expect(screen.getByLabelText("Scene clip")).not.toHaveAttribute("showViewModes");
});
