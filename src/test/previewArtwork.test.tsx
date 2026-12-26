import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

it("orders Whiteboard tabs and keeps the original styles in each category", () => {
  render(<WhiteboardStylePicker value="classic-clipart" onChange={vi.fn()} />);
  const tabs = within(screen.getByRole("group", { name: "Image style categories" }));
  const cards = within(screen.getByRole("group", { name: "Image types" }));
  expect(tabs.getAllByRole("button").map(button => button.textContent)).toEqual([
    "All", "Realistic & 3D", "Illustration & Print", "Black & White",
  ]);
  const expectations = [
    { tab: "Realistic & 3D", count: 7, sample: "Hyper-realistic studio photo", absent: "Classic whiteboard clipart" },
    { tab: "Illustration & Print", count: 15, sample: "Classic whiteboard clipart", absent: "Charcoal drawing" },
    { tab: "Black & White", count: 10, sample: "Charcoal drawing", absent: "Classic whiteboard clipart" },
  ];
  for (const { tab, count, sample, absent } of expectations) {
    fireEvent.click(tabs.getByRole("button", { name: tab }));
    expect(cards.getAllByRole("button")).toHaveLength(count);
    expect(cards.getByRole("button", { name: sample })).toBeInTheDocument();
    expect(cards.queryByRole("button", { name: absent })).not.toBeInTheDocument();
  }
});

it("shows distinct artwork mapped to all video type cards", () => {
  render(<MemoryRouter><CreatePage /></MemoryRouter>);
  expect(screen.queryByRole("button", { name: "Create Explainer" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Create 3D Animation" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Create Rotoscoping" })).not.toBeInTheDocument();
  const titles = { director: "Short Film", ...Object.fromEntries(
    Object.entries(formats).map(([id, [, title]]) => [id, title]),
  ) };
  const urls = Object.entries(titles).map(([id, title]) => {
    const thumbnail = within(screen.getByRole("button", { name: `Create ${title}` })).getByRole("presentation");
    expect(thumbnail).toHaveAttribute("src", typeArtwork[id]);
    expect(typeArtwork[id]).toContain(`/${id}.webp`);
    return thumbnail.getAttribute("src");
  });
  expect(new Set(urls).size).toBe(Object.keys(formats).length + 1);
});
