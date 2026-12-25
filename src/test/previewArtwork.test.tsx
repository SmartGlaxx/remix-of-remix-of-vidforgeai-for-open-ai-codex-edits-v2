import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import CreatePage from "@/components/dashboard/CreatePage";
import { WhiteboardStylePicker } from "@/components/explainer/WhiteboardStylePicker";
import { whiteboardStyles } from "@/components/explainer/whiteboardStyles.mjs";
import { whiteboardPreviewArt } from "@/components/explainer/whiteboardPreviewArt";
import { formats } from "@/components/explainer/explainerTypes";
import { typeArtwork } from "@/components/projects/projectArt";

vi.mock("@/components/projects/NewProjectButton", () => ({
  default: ({ label, children }: { label: string; children?: ReactNode }) => <button aria-label={label}>{children}</button>,
}));

afterEach(cleanup);

it("shows a unique lazy thumbnail for every Whiteboard style", () => {
  render(<WhiteboardStylePicker value="classic-clipart" onChange={vi.fn()} />);
  const urls = whiteboardStyles.map(({ id, name }) => {
    const card = screen.getByRole("button", { name });
    const thumbnail = within(card).getByRole("presentation");
    expect(thumbnail).toHaveAttribute("alt", "");
    expect(thumbnail).toHaveAttribute("loading", "lazy");
    expect(thumbnail).toHaveAttribute("src", whiteboardPreviewArt[id]);
    expect(whiteboardPreviewArt[id]).toContain(`/${id}.webp`);
    return thumbnail.getAttribute("src");
  });
  expect(new Set(urls).size).toBe(32);
});

it("shows distinct artwork mapped to all video type cards", () => {
  render(<MemoryRouter><CreatePage /></MemoryRouter>);
  const titles = { director: "Short Film", explainer: "Explainer", ...Object.fromEntries(
    Object.entries(formats).map(([id, [, title]]) => [id, id === "character" ? "Animation" : title]),
  ) };
  const urls = Object.entries(titles).map(([id, title]) => {
    const thumbnail = within(screen.getByRole("button", { name: `Create ${title}` })).getByRole("presentation");
    expect(thumbnail).toHaveAttribute("src", typeArtwork[id]);
    expect(typeArtwork[id]).toContain(`/${id}.webp`);
    return thumbnail.getAttribute("src");
  });
  expect(new Set(urls).size).toBe(15);
});
