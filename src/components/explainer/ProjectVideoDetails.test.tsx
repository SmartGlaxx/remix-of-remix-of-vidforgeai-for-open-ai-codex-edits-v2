import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import ProjectVideoDetails from "./ProjectVideoDetails";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ createSignedUrl: async () => ({ data: null }) }) } },
}));

it("contains 60 scenes' accessible save labels inside their badges and the two scrolling lists", () => {
  const scenes = Array.from({ length: 60 }, (_, i) => ({
    label: `Scene ${i + 1}`, line: "Spoken narration.", prompt: "Draw a house.",
    image: "image", audio: "audio", clip_path: "clip", saved: true,
  }));
  render(<ProjectVideoDetails open expected={60} format="whiteboard" formatName="Whiteboard"
    onOpenChange={vi.fn()} onOpenInEditor={vi.fn()}
    video={{ id: "test", format: "whiteboard", topic: "Houses", prompt: "Draw houses",
      seconds: 600, state: "done", progress: "Ready", error: null, created_at: "2026-12-24", output_path: "final.mp4", scenes }} />);
  const dialog = within(screen.getByRole("dialog"));
  const manuscript = within(dialog.getByRole("region", { name: "Saved manuscript" })).getByRole("list");
  const guides = within(dialog.getByRole("region", { name: "Saved scene visual guides" })).getByRole("list");
  for (const list of [manuscript, guides]) {
    expect(list).toHaveClass("relative", "max-h-80", "overflow-y-auto");
    expect(within(list).getAllByRole("listitem")).toHaveLength(60);
  }
  for (const item of within(guides).getAllByRole("listitem")) {
    for (const label of ["Picture saved", "Narration saved", "Clip saved"]) {
      const badge = within(item).getByText((_, node) => node?.textContent === label);
      expect(badge).toHaveClass("relative");
      expect(badge.querySelector(".sr-only")).toHaveTextContent("saved");
    }
  }
});
