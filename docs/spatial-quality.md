# Quality mode continuity

New animated Quality films store `spatial_version: 1` on preparation. No migration or backfill is needed. Existing drafts retain their original frame contracts.

## How it works

1. The first planning window reads the entire story and any uploaded scene observations. It creates one ordered roster of characters, props and landmarks. Stable IDs refer to entries in this sheet. The master picture is the first staged group image. Offscreen components retain their records until they appear. No numbers or panels belong in the footage.
2. A strict model response contains initial poses and ordered changes. The server expands these into full start and end maps, camera handoffs, shot timings, immutable narration lines and motion prompts. The planner classifies each boundary. Cuts allow new framing on the same side of the action axis. A continuation shares one file and hash. It inherits pose, coordinates, visibility, facing, depth, holder, hand and camera exactly.
3. A 30-second film gets one planning completion. Longer scripts keep the bounded chapter requests to avoid the previous Edge timeout. Every window receives the full story, the same roster, and the previous ending. All chapters are installed before drawing boards. No completion is required per image. No generated video frame is needed for the next clip.
4. The worker generates the master once and fans out the unique remaining images from it using the configured board concurrency. It saves each wave's intent and allowance first. The spatial path hashes encoded PNG bytes without decoding full images on the Edge. The continuity reviewer sees the master and each pair. A failed review prevents video submission. An owner-confirmed replacement gets a new filename and invalidates both reviews that used that boundary.
5. LTX receives the two image conditions at frame 0 and the last latent-compatible frame, plus a timeline of named actions. The model receives coordinates through image staging and motion text. It has no separate skeletal or numeric coordinate control tensor. The worker resamples the output once to the saved narration frame count, blends toward each reference over the adjacent two frames, checks the encoded count and reports it. Spatial frames must use external narration. Legacy requests omit this option.
6. Exact schedule equality cannot guarantee correct hands, smooth velocity, or identity inside the generated clip. Edge blending can ghost if the model misses a pose. Inspect the approach and departure as well as the seam.

Camera descriptions name the framing. Matching descriptions can accompany walking, a handoff or a tracking shot. Automatic mode holds the camera when the opening and ending views match. Static mode always locks the camera while subjects act. Moving mode allows subject tracking with the same framing as well as a planned change of view. Physical movement, ownership and shared boundaries are still validated. Different wording alone does not prove that the subjects moved.

Components also have mobility. Free components can travel and be carried. Anchored parts such as doors can rotate or open while their mount stays at the same coordinates and depth. Fixed scenery retains its pose. Each action identifies the component that changes pose, the character performing it through `actor_id`, and any object being pointed at or approached through `interaction_target_id`. Autonomous movement can have a null actor.

Before the initial roster is saved, explicit performer roles and held-object states reconcile conflicting category labels. Older responses without mobility can identify a mounted part through rotation or opening at an unchanged anchor. Later chapters preserve the saved roles and receive a wire schema restricted to the roster's movable components and character actors. When a gesture is mistakenly attached to fixed scenery and names its actor explicitly, the compiler stages that actor at their own coordinates and retains the scenery as the interaction target. It preserves both shared-boundary states and the original narration. Unresolved or contradictory physical actions return a named component error without another model call.

## Deployment and verification

After merge, Muse should pin the new LTX image first, confirm the image-conditioning flag is configured and retire stale workers before Lovable enables spatial requests. Preserve existing secrets, allocations, speaker settings and storage. Lovable deploys character-animation, generate-script, character-film-worker, then character-film and the frontend. No Railway or gateway change. Keep the compatible LTX image available for in-progress spatial drafts during rollback.

Local checks use mocks or synthetic frames only.

- `npx vitest run src/test/spatialChaining.test.ts src/test/characterFilmManage.test.ts`
- `python3 -m unittest discover runpod-deploy/ltx2 -v` with FFmpeg and ffprobe
- `npx vitest run` and `npm run build`

## Owner-approved 30-second live test

Use a fresh Fully Animated project, Quality · Chained shots, static camera, 30 seconds, a single selected narrator and Prepare storyboard. No uploaded reference is required. Preparation can incur image, voice, review and warm-up costs. Obtain spend approval before starting.

**Image prompt**

A continuous wide view of a sunlit design studio. Short Mira wears a red coat and has dark curls. Tall Bo wears a navy suit and has a shaved head. Lina wears a green dress with long braids. All three are visible head to toe. Bo holds one blue mug in his right hand. A paper calendar hangs above a low oak desk at screen right. Keep faces, heights, clothing, room layout and daylight stable. Use one uninterrupted camera angle throughout.

**Script**

Mira walks across the studio and asks if the plans are ready. Bo steps toward her with the blue mug and says they have one more day. Mira reaches out her right hand. Bo passes her the mug and steps aside. Lina walks to the desk and points at the calendar. Mira carries the mug over to Lina and nods.

**Acceptance**

- Inspect the sheet and the six planned beats. Require one room, three distinguishable people, the handoff, stable landmarks, five continuous joins and seven unique images for this test. If the planner chose a cut, report it and stop before buying clips.
- Check that all twelve frame references resolve, consecutive paths and digests match, and the review succeeds. Obtain approval for rendering if only preparation was approved.
- Record actual shot durations, concurrency and job IDs. Confirm both LTX image bindings, verified spatial frame counts, one narrator, no native speech and a playable delivered file. The selected duration is a target. Use the cumulative saved narration frames divided by 24 for the actual boundaries.
- Watch each join at full speed and step through the six frames before and after it. Fail on changing faces, duplicated limbs, disappearing props, jumps, ghosting, broken contact, or a camera flip. Report each defect with timestamp. Keep the original assets and do not buy another take automatically.
