import { filmImagePrompt } from "./characterCreative.ts";
import { assertPreparedShot, checkPassed, reservePreparationCall, sharesBoundary, type Preparation } from "./automaticDirection.ts";
import { assertSpatialBoundary, sharesSpatialKeyframe } from "./spatialBoundary.ts";
import type { Film, Shot } from "./filmEngine.ts";
import type { PreparationServices } from "./filmPreparation.ts";
import { spatialReviewVersion } from "./spatialReview.ts";
import { oneFrameReminder } from "./videoFrameComposition.ts";

type Board = { path: string; shot: Shot; side: "start" | "end" };

export function spatialBoards(owner: string, shots: Shot[], revisions: Preparation["spatial_revisions"] = {}) {
  const revised = (path: string) => revisions[path]?.path ?? path;
  const unique: Board[] = [];
  const pairs = shots.map((shot, i) => {
    const stage = shot.direction?.spatial;
    if (!stage || !shot.direction?.chain || shot.index !== i) throw new Error("Incomplete spatial storyboard.");
    const prefix = owner + "/boards/" + shot.id + "-spatial-";
    let start = revised(prefix + "start.png");
    if (shot.transition === "continue") {
      const previous = shots[i - 1]?.direction;
      if (!previous?.spatial || previous.chain?.camera_end !== shot.direction.camera ||
        previous.scene_id !== shot.direction.scene_id || shot.direction.continuity !== "shared")
        throw new Error("Invalid continuation at shot " + (i + 1));
      assertSpatialBoundary(previous.spatial.end_coordinates, stage.start_coordinates);
      start = unique[unique.length - 1].path;
    } else unique.push({ path: start, shot, side: "start" });
    const sameFrame = sharesSpatialKeyframe(shot.direction);
    const end = sameFrame ? start : revised(prefix + "end.png");
    if (!sameFrame) unique.push({ path: end, shot, side: "end" });
    return { start, end };
  });
  return { pairs, unique };
}

function frameBrief({ shot, side }: Board, p: Preparation, film: Film) {
  const d = shot.direction!;
  const scene = film.scenes![0];
  const state = side === "start" ? d.spatial!.start_coordinates : d.spatial!.end_coordinates;
  const stage = p.master_components!.map(c => {
    const at = state[c.id];
    if (!at) throw new Error("Missing component " + c.id);
    if (at.visibility === "offscreen") return "";
    const attachment = c.mobility === "anchored" ? " Its mount stays fixed; articulate only the directed part." :
      c.mobility === "fixed" ? " Preserve this structural anchor unchanged." : "";
    return `${c.id} ${c.name} (${c.visual_spec}) ${at.visibility} at x=${at.x}, y=${at.y}, ${at.depth}, ${at.facing}, ${at.posture}${attachment}` +
      (at.holder ? `, in ${at.holder}'s ${at.hand} hand` : "");
  }).filter(Boolean);
  return `Stage this ONE instant using the reference for identity and architecture. No IDs or labels in the image.
${scene.layout}. ${scene.materials}. Lighting: ${scene.lighting}.
View: ${side === "start" ? d.camera : d.chain!.camera_end}. Keep the same side of the action axis. ${d.chain!.camera_mode === "static" ? "Lock the background and lens within this take." : ""}
Story beat: ${shot.purpose}. Show only the listed target poses. Normalized master-stage positions (x left to right, y top to bottom, feet for people, mounts for anchored parts, centers for free objects):
${stage.join("\n")}
These positions place every listed item inside one continuous room seen from one camera. Draw one borderless full-frame picture, never a grid, sheet, or separate panel per item.
${oneFrameReminder}`;
}

// Preparation owns the film lease. Save the entire wave's intent before any
// billable calls. A confirmed retry probes deterministic keys before drawing.
export async function prepareSpatialBoards(s: PreparationServices, film: Film, shots: Shot[], p: Preparation) {
  if (!film.image_path || !film.scenes?.[0] || !p.master_components || !shots.length || !s.frameDigest)
    throw new Error("Spatial preparation needs a complete scene and sheet.");
  const { pairs, unique } = spatialBoards(film.owner_id, shots, p.spatial_revisions);
  const master = unique[0].path;
  const automatic = p.auto_reference && film.image_path.endsWith("/awaiting-illustration.png");
  const hashes = { ...p.spatial_boards };
  const limit = Math.max(1, s.boardLimit ?? 1);
  const edits = [...(p.edits ?? [])];
  const pending = unique.filter(board => !hashes[board.path]).slice(0, hashes[master] ? limit : 1);
  const started = p.boardsStartedAt ?? Date.now();
  let budget = p.budget;
  if (pending.length) {
    const source = hashes[master] ? master : film.image_path;
    const corrections = new Map(Object.values(p.spatial_revisions ?? {}).map(v => [v.path, v.correction]));
    const calls = await Promise.all(pending.map(async board => ({
      ...board, saved: await s.exists(board.path), prompt: [frameBrief(board, p, film), corrections.get(board.path)].filter(Boolean).join("\nCorrection: "),
    })));
    const activeTasks = calls.filter(b => !b.saved).map(b => b.side + " " + b.shot.id);
    for (const _ of activeTasks) budget = reservePreparationCall(budget, "image");
    const intent = { ...p, budget, activeTasks, task: "spatial boards", boardsStartedAt: started };
    await s.film({ preparation: intent });
    const results = await Promise.allSettled(calls.map(async board => {
      if (!board.saved) {
        if (automatic && board.path === master) {
          if (!s.generateReference) throw new Error("Master reference generation is unavailable.");
          await s.generateReference(master, filmImagePrompt([p.image_prompt, board.prompt].filter(Boolean).join("\n"), false));
        } else {
          const receipt = await s.draw(source, board.path, board.prompt, undefined, true);
          if (receipt) edits.push(receipt);
        }
      }
      hashes[board.path] = await s.frameDigest!(board.path, true);
    }));
    const failure = results.find(r => r.status === "rejected");
    await s.film({ ...(automatic && hashes[master] ? { image_path: master } : {}),
      preparation: { ...intent, edits, spatial_boards: hashes,
      master_path: hashes[master] ? master : undefined,
      activeTasks: failure ? calls.filter(b => !hashes[b.path]).map(b => b.side + " " + b.shot.id) : undefined,
      task: failure ? intent.task : null } });
    if (failure) throw failure.reason;
    return;
  }

  const scene = { ...film.scenes[0], reference_path: master,
    cast: p.master_components.filter(c => c.kind === "character").map(c => ({ id:c.id, appearance:c.name+" "+c.visual_spec,
      position:c.initial.posture, facing:c.initial.facing })),
    props: p.master_components.filter(c => c.kind === "prop" || c.mobility === "anchored").map(c => ({ id:c.id, position:c.name+" "+c.visual_spec +
      (c.mobility === "anchored" ? ". Fixed mount; directed opening, rotation or sliding is allowed." : ""),
      owner:c.initial.holder ?? "", hand:c.initial.hand ?? "" })),
    landmarks: p.master_components.filter(c => c.kind === "landmark" && c.mobility !== "anchored").map(c => ({id:c.id,position:c.name+" "+c.visual_spec})),
  };
  // A shared replacement invalidates both neighboring reviews, even after a restart.
  const reviews = shots.filter(shot => shot.board_start_path !== pairs[shot.index].start ||
    shot.board_end_path !== pairs[shot.index].end).slice(0, limit);
  if (reviews.length) {
    const candidates = reviews.map(shot => {
      const { start, end } = pairs[shot.index];
      const boards = { start_sha256: hashes[start], end_sha256: hashes[end] };
      if (boards.start_sha256 === boards.end_sha256 && !sharesSpatialKeyframe(shot.direction))
        throw new Error("Duplicate spatial frames for shot " + (shot.index + 1));
      return { ...shot, board_start_path: start, board_end_path: end,
        direction: { ...shot.direction!, chain: { ...shot.direction!.chain!, boards } } };
    });
    for (const _ of candidates) budget = reservePreparationCall(budget, "check");
    const reviewIntent = { ...p, budget, spatial_review_version: spatialReviewVersion };
    await s.film({ preparation: { ...reviewIntent, activeTasks: reviews.map(shot => "spatial review " + shot.id), task: "spatial review" } });
    const rejections: Record<string, string> = {};
    const results = await Promise.allSettled(candidates.map(async candidate => {
      const check = await s.review(candidate, scene);
      if (!checkPassed(check)) {
        const path = check.offending_frame === "start" ? candidate.board_start_path : candidate.board_end_path;
        rejections[path] = check.correction || check.issues.join("; ") || "Match the directed pose.";
        await s.shot(candidate.id, { frame_check: check });
        throw new Error(`Shot ${candidate.index + 1} needs a new ${check.offending_frame} frame. ${check.issues.join("; ") || check.correction}`);
      }
      await s.shot(candidate.id, { frame_check: check, board_start_path: candidate.board_start_path,
        board_end_path: candidate.board_end_path, image_path: candidate.board_start_path, direction: candidate.direction });
    }));
    const failure = results.find(r => r.status === "rejected");
    if (failure) {
      await s.film({ preparation: { ...reviewIntent, task: "spatial review",
        activeTasks: reviews.flatMap((shot,i) => results[i].status === "rejected" ? ["spatial review " + shot.id] : []),
        spatial_rejections: rejections } });
      throw failure.reason;
    }
    await s.film({ preparation: { ...reviewIntent, task: null, activeTasks: undefined } });
    return;
  }
  for (const [i, shot] of shots.entries()) {
    assertPreparedShot(shot);
    if (shot.board_start_path !== pairs[i].start || shot.board_end_path !== pairs[i].end ||
        shot.transition === "continue" && !sharesBoundary(shot, shots[i-1])) throw new Error("Spatial storyboard changed at shot " + (i+1));
  }
  await s.film({ state: p.authorized ? "running" : "draft", preparation: { ...p, phase: "ready", task: null } });
}
