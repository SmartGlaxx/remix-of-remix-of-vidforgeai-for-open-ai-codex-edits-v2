import { cleanup, fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectThumbnail } from "@/components/projects/ProjectThumbnail";
import { exportPreview, previewCandidates, previewReferences, useProjectThumbnails, type PreviewRow } from "@/components/projects/projectThumbnail";

const db = vi.hoisted(() => ({ rpc: vi.fn(), createSignedUrls: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: db.rpc, storage: { from: () => ({ createSignedUrls: db.createSignedUrls }) } },
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const row: PreviewRow = { id: "video", kind: "export", scene: "owner/job/scene.png", scene_bucket: "film-media",
  poster: "owner/job/poster.jpg", video: "owner/job/final.mp4" };

it("uses the first available scene before the poster and the finished video", () => {
  const fromVideo = exportPreview({ id: "video", scenes: [{ image: "" }, { image_url: "owner/job/scene.png" }],
    thumbnail_path: row.poster, output_path: row.video });
  expect(fromVideo).toEqual(row);
  expect(previewCandidates(previewReferences(row, "owner"), {
    "film-media/owner/job/scene.png": "scene-url",
    "film-media/owner/job/poster.jpg": "poster-url", "film-media/owner/job/final.mp4": "video-url",
  })).toEqual([{ kind: "image", url: "scene-url" }, { kind: "image", url: "poster-url" }, { kind: "video", url: "video-url" }]);
});

it("never signs somebody else's files, outside paths, or unsafe schemes", () => {
  expect(previewReferences({ ...row, scene: "another/job/scene.png", poster: "owner/../other/poster.jpg", video: "javascript:alert(1)" }, "owner")).toEqual([]);
  expect(previewReferences({ ...row, scene: "https://storage.example/storage/v1/object/sign/character-inputs/another/key.png", poster: null, video: null }, "owner")).toEqual([]);
});

it("falls back to the stored poster and then the selected type art when images fail", () => {
  const { container, rerender } = render(<ProjectThumbnail fallback="/type.webp" candidates={[
    { kind: "image", url: "/scene.png" }, { kind: "image", url: "/poster.jpg" },
  ]} />);
  const image = container.querySelector("img")!;
  expect(image).toHaveAttribute("src", "/scene.png");
  fireEvent.error(image);
  expect(image).toHaveAttribute("src", "/poster.jpg");
  fireEvent.error(image);
  expect(image).toHaveAttribute("src", "/type.webp");
  rerender(<ProjectThumbnail fallback="/type.webp" candidates={[{ kind: "image", url: "/updated-frame.png" }]} />);
  expect(container.querySelector("img")).toHaveAttribute("src", "/updated-frame.png");
});

it("batches the current project page and signs private paths in one bucket request", async () => {
  db.rpc.mockResolvedValue({ data: [{...row, id: "p1", kind: "project"}, {...row, id: "p2", kind: "project"}], error: null });
  db.createSignedUrls.mockImplementation(async (paths: string[]) => ({
    data: paths.map(path => ({ path, signedUrl: "signed:" + path })), error: null,
  }));
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useProjectThumbnails("owner", "project", ["p2", "p1", "p2"]), { wrapper });
  await waitFor(() => expect(result.current.p1?.[0]?.url).toBe("signed:owner/job/scene.png"));
  expect(result.current.p1).toEqual(result.current.p2);
  expect(db.rpc).toHaveBeenCalledExactlyOnceWith("project_preview_media", { project_ids: ["p1", "p2"] });
  expect(db.createSignedUrls).toHaveBeenCalledExactlyOnceWith(["owner/job/final.mp4", "owner/job/poster.jpg", "owner/job/scene.png"], 3600);
  client.clear();
});
