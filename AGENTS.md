# Project rules

- Keep explainer format unions in application code, not generated database types, so schema regeneration cannot break renderer imports.

- Normalize character uploads and host references to PNG with the shared browser converter before storage; validate PNG signatures before masked decoding so JPEG/WebP inputs cannot reach the PNG-only decoder.

- Every Studio shot needs both a start and an end frame (HTTPS only, enforced in the client and the shared studio-clip/contract.ts schema), because shots render independently between keyframes; chaining reuses a shot's end as the next start with no render wait. Primary is the default; StudioClipPanel auto-resubmits the identical 9-field payload (same seed) to backup only when primary fails or is unavailable, because backup has one worker. Shots hold multiple takes that are never overwritten; approving sets the active take used for stitching and re-anchors the next unapproved shot; started-but-failed jobs are kept as video-less takes so their cost is counted. Cost = worker execution seconds × one editable pool rate. Keep validation, QC and cost math in studioClipUtils so it is testable without GPU jobs.
- Studio clips use the existing rehost-video service before playback; keep the source on saving failure and isolate playback recovery in StudioClipPlayer so storage outages never discard completed shots.
- Studio shots and final sequences live in persisted ProjectContext so switching to Music does not discard shots; stitch through the dedicated studio-stitch function with a fixed endpoint and route/params envelope, keeping worker credentials server-side and final playback on StudioClipPlayer.

- The Director workspace uses dedicated Script, Storyboard, Director and Sequence routes under one persistent Dashboard/ProjectProvider; editable drafts belong in ProjectContext, and visited tools remain mounted to preserve in-flight work during navigation.
- Sequence UI lives in StudioSequencePanel, with optional music on the Sequence page; StudioClipPanel can embed it for regression coverage, and final sequence records retain their worker job ID for traceability.
- Keep the compound-interest proof server-authorized and Shotstack sandbox-only; derive visuals and audio trims from one saved-word timeline and world-space foot anchors so caption, chart and gait timing remain testable without rendering.
- Keep illustration proofs in studio-render as sandbox-only formats with separate cached narration and pure word-timed plans, so new reviews cannot overwrite compound-interest assets or bypass server authorization.
- Keep cartoon host artwork in studio-render/host.ts with the existing joint IDs and segment lengths, so visual redesigns preserve word-timed gestures and planted-foot motion.
- Keep the replaceable Daniel character record, layered parts, pure named performance and room separate under studio-render/design; danielAnimation supplies identical seekable assets to local preview and the authorized daniel-proof sandbox format, with mouth motion derived from cached audio loudness.
- Keep image-animation attempts in server-owned records with globally unique request IDs, private owner-scoped inputs, verified Replicate completion webhooks, and deterministic video paths; uncertain submissions never create another prediction and save retries only recover the existing output.
- Build film submissions through the pure filmAnimationRequest helper; legacy continuation requires extracted frame_path, while automatically reviewed shared-boundary shots use one end/start asset plus identical scene state and camera so eligible jobs can overlap without a render wait.
- Expose capscify/extract-frame as a non-generation gateway utility and reverse the decoded tail before selecting one frame; otherwise an earlier near-end pose is mistaken for the actual final frame.
- Character film links may select an owner-scoped saved film with the film query parameter; direct review links must not silently open a newer draft.
- Both bulk and per-shot storyboard generation use drawFrame's single-moment, single-character constraints to prevent before/after collages from becoming animation inputs.
- Keep automatic film preparation as bounded server-owned ticks with saved scene/event records, operation intent, request allowances and frame-review results; preserve uncertain requests without automatic resubmission and authorize video only after every required frame review passes.
- Legacy chained drafts: replan unstarted actions once after two corrections within the allowance, keeping provenance and exact boundary assets so recovery cannot duplicate charges.
- Background explainer exports expose only owner-scoped reads and input-column inserts to authenticated users; only the service role may claim or update exports, because clients must not control ownership, leases, or completion.
- The external explainer worker talks only to the explainer-bridge function with a shared bearer token; the bridge enforces live leases and job-scoped storage paths, because the service-role key must never leave the backend.
- Whiteboard sampling returns BoardStroke records with points and average source-ink color; reveal rendering consumes those records so colored artwork survives export.

- New automatic explainers use independent single-opening-image shots with deliberate cuts and opening-frame safety review; preserve paired/shared contracts for existing continuous drafts so cut films avoid pixel-matched ending edits without bypassing identity checks.
- Persist an economy image policy on new automatic cut drafts: use up to three shots and two generated openings per 30 seconds, reuse the uploaded reference without separate scene-anchor renders, and pause hard review failures without automatic image corrections, so image spending stays bounded while legacy drafts retain their original contracts.

- New narration uses ElevenLabs. Legacy voice IDs resolve to the configured default, and saved recordings keep their existing URLs.
- Enforce exact explainer counts with strict provider schemas; reconcile optional fields, descriptions and finite bounds before both validations. Reject malformed direction; never pad or trim scenes, preserving story and worker contracts.
- Keep export canvases attached and explicitly request captured frames; retry recording saved inputs at most once, requiring video and audio streams before saving, so recorder glitches cannot publish audio-only clips or regenerate assets.
- Character worker ticks honor reported rate-limit cooldowns and clear only the same stale warning after success; never reset attempt IDs or automatically retry uncertain paid submissions.
- Declare the EdgeRuntime waitUntil global in the shared film runtime for compile-time checks; the host still supplies its implementation.
- Require strict provider JSON schemas and local semantic validation for automatic character shot plans. Normalize movements and poses locally, using the shot action as context for a missing pose. Return validation issues after one planning completion.
- Share one five-attempt Character film limit between dispatch and reconciliation; only eligible reviewed shots overlap, while actual-final-frame dependencies still wait. Pin chapter narration explicitly to one voice ID so service-default changes cannot switch voices mid-film.
- Preserve chapter-planner HTTP status and bounded error/message details without automatic retries, because platform failures otherwise become indistinguishable generic draft errors.
- Save one 24 fps narration-frame timeline in each Mixed shot and use it for animation selection, Preview totals and stitching; keep the original render duration for generation and convert over-budget beats to stills so narration alignment cannot exceed the selected animation allowance.
- Legacy static endings fall back to a whole-frame edit; saved null regions prevent buying the vision check twice.
- Functions use _shared/formatArt.mjs, a test-guarded copy of the src file, since functions can't import src/.
- New Character Animation drafts (incl. Mixed) use single-opening cuts with coverage planning; chaining stays only for old drafts, as ending frames exhausted CPU.
- Worker polls in-flight jobs every 12s (exact rate-limit cooldowns); reuse saved scene inspections by reference_path, to cut spend.
- The Visual Director (visual-director function, _shared/visualDirector.ts) plans keyframes from finished narration; same-location shots must edit the previous image, validated in pure code, because chained edits keep room, camera and character identical.
