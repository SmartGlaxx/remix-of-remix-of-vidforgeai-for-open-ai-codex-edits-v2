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
    fireEvent.click(screen.getByRole("button", { name: "Widescreen", exact: true }));
    expect(region).toHaveAttribute("data-view-mode", "wide");
    fireEvent.click(screen.getByRole("button", { name: "Pop-out", exact: true }));
    expect(region).toHaveAttribute("data-view-mode", "popout");
    fireEvent.click(screen.getByRole("button", { name: "Normal size", exact: true }));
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
    fireEvent.click(screen.getByRole("button", { name: "Normal size", exact: true }));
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