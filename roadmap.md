# GPT-6.3 Astra model floor

- [x] Upgraded every older OpenAI text/vision call to GPT-6.3 Astra, including shared continuity, image-layout, research, storyboard, title, topic and thumbnail helpers; image-generation models are unchanged.
- [x] Added a production-source regression guard; 170 focused tests, Deno checks and the build pass.
- [x] Deployed all 15 affected functions. Availability checks returned 200 for 13; explainer-bridge requires auth (401) and refresh-monetization-policy rejects OPTIONS (405). No paid AI generation was run.

# PR #162 Research and Full Depth release

- [x] Released merged main `822016d`: 123 focused offline tests and Deno checks for social-intelligence, generate-script and visual-director pass; no database migration or paid video generation.
- [x] Deployed social-intelligence, generate-script and visual-director; all three OPTIONS checks return 200. Published frontend serves `/assets/index-Bl0B-LsO.js` with Research and Full Depth present.
- [x] Signed-in preview verified Full Depth guidance and one live Research search with dated source links; the attempted project settings save was blocked and no research notes were added. Saved narration and story-format regressions pass.
- [ ] Muse must rebuild and roll out the external explainer-worker from `822016d` with current configuration preserved; no external-host access is available here.

# PR #159 release

- [x] Fixed one deployment-blocking shared argument type mismatch; backend typecheck, 53 focused offline tests and build pass. Independent review clean.
- [x] Deployed generate-speech, social-intelligence, generate-script, visual-director, plan-storyboard, character-film and character-film-worker; all seven OPTIONS checks return 200.
- [x] Signed-in preview checks pass for Audio controls, Monetization Check and full-film-above-compact-scene layout. No paid generation or saved-data writes. Voice catalog unavailable during check; free sample disabled. Playback itself not verified.
- [x] Requested frontend publication including the fix. Public confirmation is pending; the first fetch returned 403.
- [ ] Muse must rebuild and roll out external CPU explainer-worker from the current main commit using explainer-worker/Dockerfile, preserving configuration and progress, then report revision and health. No external-host credentials are available here.

# PR #156 / #157 playback speed and speed export rollout

- [x] Both PRs already merged (project at 58e1483); independent review clean (0 critical, 0 high); 11 frontend and 4 gateway tests pass.
- [x] Deployed runpod-gateway, pinned stitch template gjh21jjecq from gateway:bc14695 to ghcr.io/smartglaxx/gateway:58e14831f75fe0353ebf6f70e01c47b338205108 (all six settings and other fields read back unchanged), then deployed video-speed-export.
- [x] Live exports on saved videos: captioned Whiteboard b439c0a0 (51.667s → 68.900s at 0.75×, 36.905s at 1.4×; pitch within 1.4%; 3/3 SRT cues within 0.4 ms) and Character film 9eaf774c (42.353s → 56.471s / 30.252s; pitch unchanged). 1× downloads the original. Signed-in browser check of the selector, export and downloads passed.
- [x] Fixed 13 older type errors in generate-script, explainer-bridge and the shared draft helper (type annotations only; not redeployed).
- [ ] Publish the frontend. Director final-sequence export not tested live.

# Whiteboard human-led manuscript validation

- [x] Allow the optional `whiteboardAction` scene field (text up to 240 characters or null) in the live manuscript safety check; all other scene rules remain unchanged.
- [x] Added regression coverage and passed all 4 focused manuscript checks. Applied `20270101020000_allow_whiteboard_action.sql` and `0064_allow_whiteboard_action.sql`; live function readback confirms the new field is accepted.
- [x] No paid generation, video submission, or saved-project changes were made.

# PR #155 human-led Whiteboard rollout

- [x] Confirmed PR is open at head 6963e227d96a639940561f3d043f0623931f2254; applied its exact changed files locally without migrations. GitHub merge is blocked: no authenticated GitHub connection or merge tool.
- [x] 193 offline tests pass, compilation is green, exact PR file match and worker renderer bundling pass; signed-in Generate loads and reloads with generation and writes blocked. Independent review completed clean (0 critical, 0 high); the completion notice reported this result, but its referenced findings file was unavailable.
- [x] Deployed generate-script; submitted source SHA-256 48fc0eecc11b3b6dfc3457bda1c19e8e63434545bf21c90d8b7521ef20c4a06e. Local preview build is green.
- [ ] Publish refreshed frontend. Publish request was declined; local preview is refreshed and checked, but the published site is not updated by this request.
- [ ] Rebuild and redeploy external CPU explainer-worker. Blocked: no Railway connection, host credentials or Docker here; Muse must deploy the final merged commit with current configuration and progress preserved.

# PR #154 adaptive Whiteboard timing rollout

- [x] Confirmed PR #154 is already merged and this project is at merged commit 5dfb65fbf7933490d09ae31edda9e268118bc3c8; all six changed files are renderer/timing code or tests, with no migrations or Edge Function changes.
- [x] Passed 122 focused offline Whiteboard tests, compilation, and the renderer bundling command used by the worker Dockerfile. No paid requests, saved-export changes or configuration changes.
- [x] Independent review of exactly 6e7dd08..5dfb65f completed clean: no blocking regressions. Earlier findings were withdrawn after correcting the review base; both flagged duration gates predate this PR, and legacy compatibility is outside the owner's requirements.
- [ ] Rebuild and redeploy the existing external CPU explainer-worker from 5dfb65fbf7933490d09ae31edda9e268118bc3c8 using explainer-worker/Dockerfile. Blocked: no external-host connection, Railway credentials or Docker access here. Muse must preserve service configuration, saved progress and live lease handoff, then report deployed revision and health. Local renderer bundling does not verify the container or running worker.

# PR #152 narration-clock timing review

- [x] Reviewed timing migrations (identical additive JSON column + schema reload), generate-script, explainer-bridge and worker flow; 266 focused offline checks pass, including real FFmpeg timing tests; current compilation is green.
- [x] Independent PR #152 review completed: one high finding. Reassembling legacy Whiteboard clips can fail the new narration-duration gate; proposed correction is to gate only new narration-clock timings while recording timing for every export. No code fix authorized by the review-only request.
- [x] Report confirmed finding and owner rollout prerequisites: fix legacy reassembly compatibility, then apply timing migration before deploying generate-script, explainer-bridge and worker. Deployment remains owner-only; no migrations, functions, worker or frontend deployed for this request.
- [ ] After confirmed owner deployment and explicit paid-test approval: regenerate “Why Your Savings Account Is Losing You Money” exactly once, preserving its saved script and 180-second target; measure MP4 duration and report scene count and per-scene timings. Blocked on deployment and approval. Saved source export e544ee9a-0fdb-4188-a2a4-1d0830317cf3 has 18 scenes, 2,388 narration characters and a 180-second target; script MD5 92826223eda8e9e47fd5ec91fe21e0ec. Timing column is currently absent. No regenerated MP4 or new timing table exists yet.

# PR #150 saved Character Animation pictures

- [x] Confirm PR #150 is already merged; independent review found no blocking issues.
- [x] Initial 53 focused tests and compilation pass.
- [x] Fix repeated saved-picture signing after project refreshes; add regression coverage.
- [x] Generate and Edit passed on saved project first: all six rendered clips and both pictures loaded; shared/cut labels, both picture editors, full-size view and playback passed. Generation and live writes blocked; no paid requests.
- [ ] Frontend publication stopped because the approved version could not be confirmed. Await a new explicit publish request; do not include PR #152 in a rollout without owner approval.

# Hook Check rollout — PR #147 (Director and Classic Character Animation)

- [x] Confirmed PR #147 is merged; applied pending 0060 unchanged through the migration tool (0061 refreshes the schema) and verified the new columns and service-only access.
- [x] Deployed explainer-bridge first.
- [x] Review found two high issues, both fixed with tests: a finished Classic film restarted every 5 seconds while its check was pending; reviewing a user-written opening was always rejected (empty payoff anchor).
- [x] 1,136 mocked tests pass; signed-in browser checks with mocked providers pass for Explainer/joined films, Director (Script report, exactly two style-change requests, final cut playing before its report) and Classic Character Animation (plays through background checks, then report).
- [x] Muse: rebuilt and redeployed explainer-worker on Railway (deployment c2b5df2e from commit aa7187a); worker booted cleanly with hookIntelligence.ts loaded (first live Hook Check job remains unproven until a paid run is approved).
- [x] Deployed generate-script, plan-storyboard, studio-stitch, character-film and character-film-worker after Muse's worker rollout, and requested frontend publishing.

# Hook Check rollout — PRs #145 and #146

- [x] Confirm both PRs are merged; review joined-film code and apply pending 0057/0058 unchanged through the migration tool.
- [x] Verify the hook report column, private joined-check queue, service-only claims and blocked anonymous endpoints.
- [x] Deploy generate-script, visual-director, explainer-bridge and studio-stitch; fix the shared hook-writer import so visual-director bundles.
- [x] Pass 97 mocked tests and a signed-in browser check: close during joining, reopen with film while check runs, reopen with report, no duplicate submission; Script report and exactly two style-change calls.
- [x] Request frontend publication; completion not independently verified.
- [x] Rebuilt and redeployed explainer-worker from aa7187a (Railway deployment c2b5df2e, covers PRs #145, #146 and #147).

# Batched picture planning and lifted caps

- [x] Split long Story Frames / Character Animation scripts into sequential 12-beat (~2-minute) picture-planning batches (`plan_batch`) carrying continuity context and checkpointing each completed batch for one-click resume.
- [x] Lift the 12,000-character script cap, 96-clip / 192-picture limits, and 200-part narration batch cap; surface exact error details instead of generic "Request failed" or "Invalid narration batch." messages.
- [x] All 44 focused mocked tests and preview build pass; deployed `visual-director` and `generate-speech`. No paid API calls were made.

# Eleven v4 narration batching

- [x] Default new speech to Eleven v4 and split long narration at paragraph, sentence or word boundaries below 10,000 characters.
- [x] Save owner-scoped parts and paid-request markers, assemble PCM WAV plus shifted word timings, and connect main narration controls.
- [x] All 52 focused mocked tests and compilation pass; desktop/mobile browser checks confirm bounded part requests and one assembled recording. Independent review finding fixed: release only definitively uncharged requests for retry. No paid audio tests.
- [x] Deployed generate-speech, character-film and character-film-worker. The preview has the frontend update; publishing the frontend remains the owner’s action.

# PR #143 continuous whiteboard pages, lettering and motion inserts

- [x] Reviewed the full diff (28 files) on a scratch copy of the current head: 141 focused mocked tests and compilation pass; upload rule matches the existing owner-scoped film-media rules; bridge signs only the attached clip. No blocking findings.
- [x] Rendered one three-beat page plus a following slide through the worker's renderer and FFmpeg path (synthetic artwork, tones and a stand-in MP4; no paid calls): earlier marks unchanged pixel for pixel, colour fills and per-beat lettering present, no hand pixels, slide finished at 0.433 s with narration starting at 0.433 s, narration audio byte-identical after the clip insert.
- [ ] Owner must merge PR #143 on GitHub (still open; no merge access here). PR #142 overlaps it (same migration number, same files) and its features are inside #143: close #142 rather than merging both.
- [ ] After the merge: apply the whiteboard options migration, deploy generate-script and explainer-bridge, publish the frontend.
- [ ] Muse must rebuild and redeploy the Explainer worker from the merge commit (also covers PR #140). No worker-host access here.
- Noted for the owner: a page with a motion clip draws the board at about 63% width, and the clip shows only during its own beat and disappears when it ends.

# PR #142 whiteboard pans, zooms and floating entrances

- [x] Reviewed the full diff (19 files) against the current head: 140 focused mocked tests and compilation pass on a scratch copy; worker image already copies the new renderer file; no saved-value constraint blocks the new transition. No blocking findings. Minor: the drawing hand is hidden while an object floats in.
- [ ] Owner must merge PR #142 on GitHub (still open; no GitHub merge access here).
- [ ] After the merge: apply the whiteboard_motion migration, deploy generate-script, publish the frontend.
- [ ] Muse must rebuild and redeploy the Explainer worker from the merge commit (also covers the PR #140 chapter flow). No Docker or worker-host access here.

# Voice audition controls

- [x] Add visible voice samples, editable sentence trials and confirmed whole-script audio in the Script Audio section; long narration is played in bounded parts.
- [x] Preserve successful parts on failure and reuse matching completed requests during the current visit. Explain credits and separate preview audio from video narration.
- [x] Compilation and 20 focused mocked tests passed. Five browser checks covered samples, sentence trials, whole-script confirmation, mobile layout and light theme; no paid API calls made.

# PR #141 structured master-outline release

- [x] Confirmed PR #141 already merged at eeaa705; reviewed both changed files. Independent review found no critical or high-severity issues.
- [x] All 63 focused mocked outline, chapter, scene-direction and manuscript-editor tests passed; `oj typecheck -b --noEmit` passed. No paid API calls or customer-draft changes.
- [x] Redeployed generate-script successfully; submitted bundle SHA-256: db469833c2c9f1fc3e240eea09bb31bbbe1adebe73470a96f2c7bfadfe6f1ab0. Live model output remains deliberately untested.

# PR #140 custom lengths and chaptered Astra drafting

- [x] PR #140 was already merged (584c01b); reviewed the full diff. Custom target lengths (30 s to 30 min) and ~1,000-word resumable chapters with outline and handoff continuity.
- [x] Applied the custom-duration constraint (0051 plus 0052 safety re-apply); live check confirms seconds between 30 and 1800 and no saved row outside it.
- [x] Deployed generate-script. No paid draft generated; verification was mocked tests only.
- [ ] Muse must rebuild and redeploy the Explainer worker image from 584c01b or later so background drafting uses the chapter flow. No Docker or worker-host access exists here; until then background jobs over ~1,000 words still request the whole narration in one call and can time out.

# Highest-quality manuscript drafting

- [x] Switch all new prose drafting to GPT-6.3 Astra, preserving saved work and leaving visual-only planning unchanged. All 70 focused mocked tests pass; compilation and independent review are clean. Deployed generate-script and visual-director; no paid draft was generated.

# PR #137 paired-keyframe release

- [x] Owner confirmed Muse pinned the PR #137 worker image after registry and template readback; no duplicate paid smoke test submitted here.
- [x] Deployed character-animation, visual-director and generate-script from the merged source; compilation and 23 focused request/planner regressions pass.
- [x] Requested frontend publishing at https://framebound-story-forge.lovable.app; scheduling is not completed-release verification.
- [ ] Await Muse's running smoke-test result: acceptance of end_image_url, runtime/VRAM and first/middle/last-frame inspection. Endpoint capacity and final-frame quality are not yet verified here.

# Style-card references across video types

- [x] Attach exact Whiteboard and video-type card artwork to image requests; keep Character Animation style references on later frames and edits.
- [x] Forward Whiteboard selection from the worker and FilmBuilder; keep fixed style and content references separate.
- [x] 120 focused reference/image tests pass; full suite 950 passed, 8 skipped (plus two later reference regressions passed); build OK. Deployed generate-visual, visual-director, character-film and character-film-worker. Independent review clean. No paid generation.
- [ ] Muse must rebuild/redeploy the explainer worker for Whiteboard's selected style ID forwarding.

# Missing saved-video fields

- [x] Apply the saved story draft migration and the pending Whiteboard settings and project-preview migrations; refresh the exposed schema and regenerate types.
- [x] Confirm owner-only preview lookup access and preserve older narration/transition defaults.
- [x] Generate and Projects checked signed in with live reads: saved-video queries and preview lookup return 200; 23 focused tests pass. No paid generation or real project edits.

# Whiteboard drawing-hand prompts

- [x] Remove production-hand wording from manuscript visual instructions; describe finished artwork only.
- [x] Sanitize older whiteboard drawing-hand phrases in shared image requests while preserving story characters' hands.
- [x] Verify prompt regressions (836 tests passed, 8 skipped) and deploy the updated script and image functions. Existing pictures remain untouched; no paid generation was started.
- [ ] Muse must redeploy the explainer worker so new scenes and retakes explicitly identify Whiteboard requests and use the updated shared prompt sanitizer.

# Saving video progress instantly

- [x] Each finished picture, narration track and clip is saved into its own scene at once; saves retry through a blip; an older scene list can no longer erase saved work; a clip already in storage is reused after a restart.
- [x] A finished project shows Watch video and Download MP4 on every step. Checked live on the owner's finished Whiteboard video with saving and generation blocked.
- [x] 738 tests pass, including a crash mid-run followed by a restart. The backend save step is deployed.
- [ ] The updated explainer worker image must be rebuilt and deployed by the infrastructure owner (Muse) before live runs save one scene at a time; until then the deployed backend guard still stops older copies from erasing saved scenes.

# Project resume flow

- [x] Add Revert last change, persist the clean draft baseline, and recognize manual undo without a repeated prompt.
- [x] Fifteen focused tests pass; browser verified video and manuscript-only reverts, manual undo, and saved-video retention with isolated records and no paid generation or live writes.

- [x] Projects always open on Script; the type dropdown is gone once a type is chosen; each project reads only its own video (linked by ID in project state).
- [x] Video details (film or placeholder, manuscript, scene guides with saved marks, settings, why it paused, what Retry reuses) with Open in editor landing on Script.
- [x] Changed drafts ask before moving on or generating: remove previous progress, or keep it as a separate project named name-2; alternative scripts can be kept beside the current one.
- [x] Generate shows a Draft summary with links back; Edit is the redesigned scene and music editor; Export plays and downloads the project's film.
- [x] Videos made before projects are listed on Projects and open as a project. The owner's paused 60-scene Whiteboard video was opened as a project this way.
- [x] 724 tests pass. Live check as the owner with generation, retry and edits blocked; two temporary projects for the finished "banks" video were removed afterwards.
- [ ] Not done: Character Animation and Stick Figures keep their own picture-by-picture flow; they gained only the Script landing and the hidden type dropdown. Version copies and Video details there need a separate pass.

# Video viewing modes

- [x] Add shared normal, widescreen and pop-out controls across playable videos, with scroll-triggered mini playback.
- [x] 57 focused tests pass; browser checked all 11 worker-format views, scroll pop-out, return, Escape, same-element playback and phone sizing using intercepted records and local sample media. No generation or saved-video changes.

# Explainer workspace redesign

## Current request: image corrections and production progress

- [x] Improve the existing three-attempt layout retry with explicit correction instructions; preserve image allowances and uncertain-request safeguards.
- [x] Show saved-step video progress in all Explainer production views, including simple and classic Character Animation.
- [x] All 92 focused tests pass; deployed generate-visual, visual-director, character-film and character-film-worker. Browser verified the real paused Whiteboard job and all 13 format views with mock inputs; no paid generation or retry was started.

- [x] Replace the stacked Explainer form with Script / Visuals / Generate / Edit / Export panels matching the reference workspace.
- [x] Stage the Character Animation and Stick Figures tools without discarding saved pictures or in-flight work.
- [x] Verified all five steps, project-preserving navigation and mobile layout without paid generation or live writes; 54 focused tests passed.

# Combined video workflow

- [x] Share Script / Visuals / Generate / Edit / Export across Director and Explainer, with contextual director tools and project-preserving explainer links.
- [x] Signed-in desktop and phone navigation, Director draft retention and explainer format retention checked with writes and generation blocked; all 58 workflow/video-tool tests pass.

# Reference page layouts

- [x] Shell: Studio / Video workflow / Advanced tools / Workspace navigation, video switcher header with saved status, numbered workflow strip.
- [x] Rebuilt in the reference layouts: Projects (video library), Script, Storyboard, Story Canvas, Shot Lab, Export, Assets, Production, Settings. Signed-in desktop/phone checks passed with saving and generation blocked.
- [ ] Still in their earlier layouts: Final cut (reference: program monitor, clip inspector, timeline), Music (score + mix panels), standalone Story Frames (reference: brief, visuals, generate steps). Explainer Studio and its embedded Character Animation now use staged workspace panels. Director already uses the reference's three-pane layout.

# Current UI update

- [x] Add the missing reference Create page with the uploaded artwork and existing project dialog; desktop/mobile navigation, filtering and refresh checked without live writes or generation. All 18 workspace tests passed.
- [x] Match the uploaded Genvast Director theme across workspace surfaces and controls.
- [x] Expose Social Readiness Lab in navigation and title checks in Character Animation.
- [x] Check desktop/mobile navigation and theme switching with intercepted service calls; 12 existing picture/narration/social tests passed. No paid generation or real analysis request.

# Story picture corrections

- [x] Add per-picture prompted revisions with candidate review and continuity-safe acceptance.
- [x] Twenty focused tests pass; signed-in dialog and acceptance verified with mocked pictures. Deployed visual-director without paid generation.

# Story Frames style and audio choices

- [x] Curate the visual picker to the owner's 24 styles while keeping retired preset IDs compatible with saved drafts.
- [x] Apply the selected style to the first image and every chained edit, and support narration-only, native-audio, and mixed-audio films.
- [x] Verify the signed-in 24-image gallery and mixed-audio controls without paid generation; deploy visual-director.

# Permanent ElevenLabs concurrency guard

- [x] Coordinate all speech-service instances with two account-wide database leases; queue excess narration without reducing video-render parallelism.
- [x] Retry only explicit ElevenLabs 429 responses at 2s/5s/12s, never uncertain network/provider failures; release leases on every path and preserve saved audio.
- [x] Six-caller mocks peak at two requests; targeted regressions and all 463 full-suite checks pass. Applied service-only migrations, deployed generate-speech, and verified live slot 0/1 claims, third-request waiting, release/reuse/cleanup and the voice-list endpoint without paid synthesis.

# ElevenLabs voice catalog rollout

- [x] Limit account-available voices to 30 with male/female balance and preserve smaller catalogs; offline checks pass.
- [x] Apply merged voice migration, deploy six requested functions, and verify existing public tts-audio storage and its mocked save fallback.
- [x] Signed-in picker shows the account error without blank screens or generation. API key exists; ElevenLabs reports missing voices_read permission.
- [x] Owner securely replaced the key; live catalog returned 23 account voices and all are shown. Sarah (`EXAVITQu4vr4xnSDxMaL`) is saved as ELEVENLABS_VOICE_ID. Signed-in Whiteboard and Character Animation pickers pass with no page errors. Publishing requested and the site returns HTTP 200; no paid generation or saved recording changes.

# Project preview blank screen

- [x] Isolate project context identity from the refreshed provider/hook module without changing saved data or dashboard navigation.
- [x] Four project/auth regression tests pass; build OK. Signed-in browser verified Character Animation, reload, Projects/Script/Explainer navigation and no unhandled page errors.
- [x] Refreshed the user's crashed preview tab; it disconnected before final inspection, so its post-refresh display is unconfirmed. No saved project changes or generation requests were made.

# Borderless explainer images

- [x] Strengthen shared image prompts and pre-save review for borderless single images; remove conflicting collage and panel art directions.
- [x] Full regression suite: 457 passed, 8 skipped. Mocked grids, borders, layered pictures and dividers are rejected before storage; a single full-frame image passes. Build OK.
- [x] Deployed generate-visual, character-film, character-film-worker, generate-script and plan-storyboard with the shared safeguards. Existing assets/jobs remain unchanged; no paid generation or live provider image test ran.

# PR #96 ElevenLabs speech deployment

- [x] Confirm merged PR #96 at 8b360e57e6a87f6ad548e05a0b482d8a0e4e9652; existing ELEVENLABS_API_KEY is set and preserved. Current voice catalog remains unchanged.
- [x] Fifty mocked checks pass, including actual planner provider=elevenlabs narration passed to actual generate-speech handler with eleven_Voice123, provider/storage mocks, and PyAI regressions. No paid request.
- [x] Deploy generate-script and generate-speech from PR #96; submitted bundle fingerprints recorded in docs/pr96-speech-deployment-verification.md.
- [ ] Speech bucket creation is blocked by workspace public-bucket policy. The PR SQL only creates this bucket; Lovable Cloud requires the storage tool instead of SQL. Workspace admin/owner must allow public buckets before this exact public-URL contract can be applied. No private-bucket substitution or SQL bypass.
- [x] Owner approved one paid planner request and one ElevenLabs synthesis of up to 10 seconds, with no video generation or paid retries.
- [ ] Run the approved test only after public speech storage is enabled and created. Readiness recheck still found no speech bucket; no paid request has run. Existing saved audio, images and jobs are untouched.

# PR #91 single-frame artwork deployment

- [x] Confirmed clean main at 16b7008ec89ca44df1e160b3bd0fa97a0601a153; all deployed function source matched that commit.
- [x] Added and ran explicit mocked 2×2-grid rejection before storage and single-full-frame acceptance checks. Twelve targeted tests pass with provider and storage mocks; no paid generation.
- [x] Deployed generate-visual, character-film, character-film-worker, generate-script and plan-storyboard; source hashes and verification are recorded in docs/pr91-single-frame-deployment-verification.md. No saved images, jobs, migrations or infrastructure settings changed.
- [ ] Independent remote source/version readback remains unavailable through the exposed deployment tools; deployment success and submitted source fingerprints are recorded, not represented as remote source readback.

# PR #92 storage function deployment

- [x] Confirm current main is a9f2af0 and both requested functions import the updated filmRuntime.ts; source accepts R2 and legacy Filebase hosts without a new secret.
- [x] Deploy character-film and character-film-worker; record source commit and deployment bundle fingerprints in docs/pr92-deployment-verification.md. All five targeted voice/storage host tests pass; no paid generation or infrastructure settings changed.
- [ ] Independent remote source/version readback remains unavailable through the exposed deployment tools; deployment success and submitted source fingerprints are recorded, not represented as remote source readback.

# Muse upload-retry resilience

- [x] Apply Muse’s patch to the LTX and gateway upload paths without regenerating clips or changing saved films.
- [x] All 14 offline gateway tests pass, including bounded retries in both handlers, same-key uploads, fresh clients, temporary-file cleanup and existing frame/stitch workflows; no paid jobs submitted.
- [ ] Muse to deploy rebuilt LTX and gateway images and verify on RunPod; external infrastructure deployment is not performed here.

# PR #89 parallel Character Animation deployment

- [x] Confirmed PR #89 already merged at 96b45d1, including 0167c28; applied 0028_character_parallel.sql byte-for-byte through a forward migration (0029), including stitch_sections, and verified all eight new columns and worker-only reservation access.
- [x] Deployed generate-speech, runpod-gateway, generate-script, character-animation, character-film and character-film-worker. All 433 tests pass (8 opt-in skipped), including eight-slot defaults, PyAI-only legacy voice mapping, early section stitching and restart/charge safeguards.
- [x] Signed-in saved draft opens and refreshes with zero page errors and status/catalog calls only; eight recent films retain identical script/preparation hashes, states and output paths. No paid generation or worker warm-up started.
- [x] Frontend publishing requested for https://framebound-story-forge.lovable.app; scheduling does not confirm completed deployment. Actual eight-GPU throughput and live section stitching are deliberately untested without paid generation; external worker images are outside this deployment request.

# 20-second Character Animation films

- [x] Add the 20-second preset, lower API/planning/writing minimums, and retain the 30-minute maximum without changing Explainer formats.
- [x] Applied the 20–1800 second database constraint; deployed character-film, character-film-worker and generate-script. All 421 tests pass (8 opt-in skipped); signed-in Preview selects 20 seconds in Fully animated mode with no page errors. No paid generation.

# Permanent explainer scene-count fix

- [x] Enforce the requested batch count in the provider schema for every explainer format, preserving exact-count worker compatibility and strict scene-direction validation.
- [x] Five/seven-to-six repairs, optional null fields and bounded failures pass actual-handler tests; all 396 regressions pass (8 opt-in checks skipped), preview build OK, generate-script deployed. No paid generation or customer-export retry was started.

# Character Animation scene editing and music

- [x] Added owner-scoped durable take history, explicitly confirmed paid retakes, candidate review, restore, save-only recovery, and non-destructive chapter/final assembly invalidation.
- [x] Added optional owner-scoped MP3/WAV/M4A music up to 30 MB with final-film-only soundtrack, existing ducking/volume settings, and saved-clip reassembly.
- [x] Added Edit scenes & music to Preview and Your videos, with current/candidate playback and downloadable/restorable previous takes.
- [x] All 386 regressions passed (8 opt-in live tests skipped); types and Preview build passed. Applied character-film editing migration and deployed character-film + character-film-worker. Signed-in Preview verified the farms editor, 5.04s saved clip metadata, music controls, paid confirmation/cancel, and unconfirmed API rejection with zero takes or animation jobs. No paid retake or music reassembly was started.

# Fixed-camera Character Animation planner repair

- [x] Constrain fixed-camera plans to the selected mode and chained shots to integer 2–5 second durations in the strict provider schema; the prompt now repeats the fixed selection instead of offering both modes.
- [x] Replace the combined frame-chain rejection with specific scene, camera-mode, duration, and missing-chain errors so the single repair receives actionable feedback. Mocked actual-handler tests cover fixed static/moving schemas, exact camera mismatch feedback, scene IDs, durations, and missing chains without provider spending.
- [x] All 348 regressions passed (8 opt-in live tests skipped). Deployed generate-script (source SHA-256 `c6a8b98aaa014dc25c9364c115adfbadfa42a4efaf9bccd76ad3116e4a21d628`), character-film (`a89af1e19fdbd4abb2b7efdb9154b20de5a7b361c728ac56c660f84d467c7e82`) and character-film-worker (`2db12822c319aaf04e8265c8f129137a657f38f6007df7bac0939efc42868cda`). Live invalid-runtime probe returns the expected 400 without AI use; signed-in Preview loads saved farm/seed drafts with status/list only and no planning/generation requests. Existing saved errors remain unchanged; no paid planning retry or media generation was started.

# PR #80 shared planner deployment

- [x] Deployed generate-script from merged PR #80 (`699bdca`, implementation `2fca127`); submitted source SHA-256 `269ccfbcf8a164effb30f24e0bf9ffc40ba2fe3a5103da033305b4567b27a08e`.
- [x] Tested three fresh 30-second briefs with live writing and planning only. Mixed car repair passed (8 shots), same-garage close-ups and exact narration preservation. Fully Animated kitchen failed on unaccounted pan changes; Mixed nature failed on a moving-camera/subject-change rule. No completed plans for those failures, so their close-ups/narration remain unverified. No customer draft writes or media calls. Details in docs/pr80-planner-verification.md.
- [x] All 15 planner/frame-chain regressions passed; replaced the imported test's unsupported Object.hasOwn call with hasOwnProperty.call. Preview build OK.

# Mixed gateway narration-frame tolerance

- [x] Reproduced a 719-frame saved plan against 720 measured MP3 narration frames; the old exact-match check failed the export.
- [x] Absorb only one- or two-frame differences in a positive final still, preserving planned animation and narration; reject larger or unabsorbable mismatches with both frame counts.
- [x] Kept the existing WAV export regression and added a real 30-second MP3 export using sample media: 9s planned and exported animation, 21s stills, 720 video frames and 30.00s audio. Seven gateway tests and all 342 application tests pass; no paid generation.
- [ ] Build, deploy and verify the live external RunPod stitching gateway; report its planned/exported animation timing. The endpoint is reachable through RunPod management, but the updated image requires the external GitHub container build after source sync; no suitable saved 30-second Mixed export exists for the live check.

# Mixed mode narration timing

- [x] Reproduced the old schedule numerically: two five-second shots planned 10 seconds, but their narration weights aligned to 18 seconds of a 30-second track.
- [x] Save one 24 fps narration-frame timeline in each Mixed shot; use it for animation selection, Preview totals and the stitch request while retaining render durations and every narration word. The only saved Mixed draft is still at direction with no installed shots, so no settled film needed changes.
- [x] Make the stitching gateway consume the explicit timeline, reject partial/mismatched timelines, retain legacy word-weight timing for older drafts, and report animation/illustrated seconds.
- [x] Local sample-media export: 30.00 seconds narration/video, planned 9 seconds animation + 21 seconds stills within the 10-second allowance; actual 9 seconds animation + 21 seconds stills. Pixel checks before/after 9 seconds confirm the animated-to-still cut. Focused tests 35 passed; full suite 342 passed, 8 opt-in skipped; Preview build OK. No paid render.
- [x] Deploy character-film-worker (`87073a4d402933962506a97c10f36fa4df589fcf4976023bac01d385dc031f99`) and character-film (`fd511c53db1e7e42a28f96d065e3a833a55126ea9f79c9a7daeb402689f8c042`).
- [ ] Redeploy the external RunPod stitching gateway with the updated handler and confirm its returned timing metadata; blocked on external gateway deployment access.

# Latest Character Animation failure and PR #78

- [x] Inspect the owner's saved farm draft and signed-in Preview without Retry/Prepare/Generate. Mixed, 15 animation seconds/minute, moving camera, requested 60s; attention at direction chapter 1, 81.6s saved narration, six pending clips and no video paths. Exact saved error: “The director could not complete this chapter.” Historical logs at 01:20:49 UTC are no longer returned; do not infer a timeout or storyboard validation cause.
- [x] Deployed merged PR #78 (`84b5614`) in generate-script, character-film-worker and character-film, plus planner HTTP status/message diagnostics. All 29 targeted tests pass. Live authenticated 30s no-charge validation accepts empty unheld ownership and a known offscreen prop, then returns the expected infeasible-shot-allowance 400 before calling AI. Signed-in Preview refresh preserves the farm draft/images with zero page errors and status/list-only film calls. Original cause remains unclassified because historical logs are unavailable; no claim of successful storyboard generation.
- [ ] A real successful storyboard retry requires owner approval for AI spending; the existing 60s draft also exceeds the owner's new 30s test cap. Do not retry it or create another test without appropriate approval.

# Email/password for Google accounts

- [x] Add an optional password to the signed-in Google account from Settings, using the existing account email and keeping Google connected. Existing profile storage remains unchanged and no migration is needed.
- [x] Require the current password for subsequent password changes; validate matching passwords and keep email/password sign-in enabled.
- [x] All 332 regressions passed (8 opt-in live tests skipped). Signed-in Preview shows the owner's Google-connected account, read-only Gmail address and enabled Add password action after fresh account lookup, with zero page errors. No password was submitted or changed; actual Google-to-email credential creation remains for the owner to perform.

# Character Animation script length and shot planning

- [x] Cap generated Character Animation narration at 2.2 spoken words per requested second (132 words for 60 seconds), with one writer repair and no media submission on failure. Both manual Write and automatic preparation use this server-side limit.
- [x] Give chained chapters an explicit feasible shot target/range (17–20 for 82 seconds), reject impossible allowances before a provider call, repair one-shot collapse, and preserve every narration word below 600 characters per shot.
- [x] All 327 full-suite regressions passed (8 opt-in live tests skipped), followed by four passing final planner checks. Deployed generate-script (`b1f45902151963da3e13fc7e3c32cf01d16b9892f03148e082c61bcc0e7aed81`) and character-film-worker (`6f18a28678f19f4410bcd03ae25ca579f3ad4b73fb89da7051833e333409e4d6`). Live invalid-runtime probe returns 400 without AI use; signed-in farm draft survives reload with zero page errors and no planner/warmup/video requests. Existing failed draft remains paused; no paid retry or live writer/planner success was initiated.

# PR #77 gateway-first Preview rollout and private exports

- [x] PR #77 synced at merge `4e08528cab35b3d73207e3e70076687f684d5831` (implementation `75259f85f31a4303d0c153b170b01c6b79172c78`). No migration or public publishing.
- [x] Gateway-first gate: fresh RunPod template readback already pins `ghcr.io/smartglaxx/gateway:4e08528cab35b3d73207e3e70076687f684d5831`, registry digest `sha256:087a5ea873a7423abb56537ab5d3941c8f82f4aa33f1c2582270842edc994df5`; no redundant template mutation. Subsequently deployed generate-script, character-film-worker and character-film successfully. Signed-in Preview displays Mixed density 10/15/20/25/30 and Talking Person podium controls; existing private image survives reload, zero runtime errors. Live authenticated probes return list 200, empty script 400 and non-worker tick 401. All 43 targeted application tests and four Python gateway checks pass. Live mixed stitching and lip-sync quality remain reserved for paid approval.
- [x] Inspect existing services without generation: OPENAI_API_KEY is configured and image code uses the existing OpenAI service. Live RunPod readback confirms Hallo2 endpoint `sbzo98l4kq8x5x`, template `rmxb2hhnol`, image `registry.runpod.net/smartglaxx-vidforgeai-main-runpod-deploy-hallo2-dockerfile:8840cf91b`, and four configured storage settings. Current gateway's default Hallo2 target matches this endpoint; successful lip-sync remains untested.
- [ ] After explicit paid-test approval, export one private script-only Mixed video and one Talking Person video from a generated podium image; inspect newly generated previews after reload, narration/illustration timing and lip sync; deliver both exports and measured preparation-to-export times. Blocked only on owner approval; no paid media, stitch job or worker warmup submitted.

# PR #76 Preview deployment and private measurement

- [x] Deployed merged PR #76 (`975a627`) to Preview and generate-script, character-animation, character-film-worker, character-film and generate-speech; repaired its incomplete regression fixture. All 54 targeted tests pass; latest automatic build OK. Signed-in phone Preview loads Character Animation and survives refresh without runtime errors; no Generate click, paid media request, migration or public publish.
- [ ] Muse: create one new private 60-second Character Animation film, deliver the finished video, measure storyboard-preparation-to-export time and maximum actual simultaneous rendering. Blocked on an available Muse handoff channel; do not substitute mocks or dispatch a duplicate generation.

# Character Animation parallel rendering and voice

- [x] Allow five eligible video attempts per film and reconcile all five without duplicating requests; retain actual-final-frame dependencies and saved budgets. Independent economy/paired jobs fill five slots; restart polls the same five request IDs.
- [x] Pin chapter narration to the same voice explicitly and verify native scene voices are replaced; retain strict pose-schema repair. Actual runtime mocks confirm stock_ava_en_us across chapters, saved narration reuse, narrated_cuts and preserve_clip_audio=false.
- [x] All 316 regressions passed (8 opt-in live tests skipped). Deployed character-film-worker and character-film; signed-in Preview status and refresh both return the selected saved film with HTTP 200 and no page errors. No paid generation or migration. Saved film remains in attention with a separate blank-prop-position planner error; no Retry/Prepare/Generate clicked. Five-minute render completion is not measured or promised, and actual-final-frame chains remain dependent.

# PR #75 frame-chain rollout (current priority)

- [x] Confirm PR #75 merged at 56c6e33; current Preview source includes it. No migration is required.
- [x] Muse reports gateway image pinned to 56c6e33, live saved-clip PNG extraction, and both endpoints configured for first/last conditioning. Conditioning is config/code evidence, not a paid generation proof.
- [x] Fix missing start_pose planning failure using strict provider schemas requiring both poses, retain semantic rejection and one bounded repair. Actual-handler mock tests cover repaired/exhausted and chained output; no paid planner/media calls.
- [x] Deploy generate-script, character-animation, character-film-worker, character-film and generate-speech with shared imports. Signed-in Preview refresh retains the selected saved film and shows its existing attention error; no Retry/Prepare/Generate was clicked. Build OK; deployed source hashes recorded in rollout verification.
- [ ] First paid café generation is reserved for the user's click; no operator-initiated generation.

# PR #74 narrated-cut rollout (return after PR #75 gate)

- [x] Confirm PR #74 merged at f2d9c1d; Preview source is synced and no migration is required.
- [x] Check targeted narration/film tests and gateway Python syntax; prepare Muse's saved-clip/local-narration deployment gate. Twelve tests passed; local three-saved-clip/30-second synthetic-narration stitch produced 240 frames per clip, 30.000000s audio and video, and clean strict decode at 640x360. This is offline evidence, not live-gateway confirmation.
- [x] Muse reports gateway 56c6e33 includes narrated cuts. Live narrated stitching remains untested because asset upload was declined; first real proof is reserved for the owner's café test, including measured audio/video durations.
- [x] Deploy generate-speech, generate-script, character-film-worker and character-film after PR #75 gateway confirmation; signed-in Preview refreshed. No new measured live stitch durations, paid generation, migration or public publish.

# PR #73 deployment and safe verification

- [x] Confirm merged commit b7d88db; deploy character-film, character-film-worker and generate-script. No migration.
- [x] Signed-in disposable fixtures: playback/download with local media responses, live Retry charge confirmation/cancel, intercepted confirmed Retry, live Delete and preserved reusable reference. Actual manage/planner handlers verified with provider mocks for ready-clip reuse and the 360-word minimum. Five right-side hand previews painted; no page errors; 297 tests passed, 8 opt-in skipped. Both disposable films and the test upload were cleaned up; no paid render or migration.

# PR #72 slower whiteboard drawing

- [x] Confirmed merged main at 6fc2e0f; Preview source includes the slower drawing and smooth pen-travel changes.
- [x] Rendered saved scene 1 of export 25c85fbb-5d8d-458b-8163-fe96a9adaba4 locally with its saved artwork/narration; inspected hand positions at 25/50/75%, preserved 4.8-second narration over a 9.7-second drawing, and passed strict audio/video decoding with no page errors.
- [x] Fixed worker assembly so silence pads the post-narration drawing hold instead of trimming away the slower second half. Full suite: 290 passed, 8 opt-in tests skipped; Preview build OK and six existing Ready whiteboard exports load.
- [ ] Rebuild and deploy the Railway explainer worker and verify its bridge connection; blocked until Railway access is available.

# PR #70 hand, voice and video-library review

- [x] Confirmed merged main f44699a; identified and repaired narrator-state and test-selector type errors.
- [x] Applied existing 0022 via a cache-refresh migration; verified five hand tones, stock voice bounds and owner-only policies. Deployed generate-speech and explainer-manage successfully.
- [x] Signed-in Preview loads ten live PyAI voices (five per gender), five hand tones with loaded male artwork, ten existing silhouette exports, page sizes and deletion confirmation. No user videos were retried or deleted; no media generation or publishing.
- [x] Full regression suite: 284 passed, 8 opt-in tests skipped; latest Preview build OK. Added handler-level owner and retry safety checks.
- [ ] Redeploy the external Railway export worker; requires external-host deployment access.

# Illustrated recording and Character Animation rate limits

- [x] Attached recording canvas, requested captured frames, required both streams and added one saved-input retry. Exact failed Illustrated scene 3 recorded locally with saved image/audio; VP9/Opus and converted H.264/AAC MP4 passed strict decoding. All 279 regression tests pass; 8 opt-in live tests skipped; Preview build OK.
- [x] Deployed character-film-worker (ff3bcce273594723d35b7e95d9b27f1fd2757e97d7bc04413f95680f825b5319). Existing scheduled tick cleared the warning; shots 1/2 ready with saved MP4s and original request IDs, shot 3 generating. Signed-in Preview shows Generating clips without the rate warning. No operator resets, new jobs, asset regeneration or public publishing.
- [ ] Deploy the external export worker before requeueing illustrated export 24fe3417-531a-4a13-9675-940855f867f8; blocked on external-host deployment access.

# PR #67 deployment and planning-only retry

- [x] Confirmed merged PR #67 at c7d57aad3329ca556c8ec981787e3913ba9623e7; deployed generate-script with shared imports (source SHA-256 0e8db395bb9bdaa40cf00504f34c439cdd50da51f0dd8fbe27badc337aba0a58). All 18 actual-handler repair tests pass.
- [x] Retried the exact saved brief/settings for steam export 7006e626-ae1a-44a5-96d0-d56b94d37936 through the live planner; saved all six returned scenes and production context unchanged, cleared only the old planning error/expired operation/lease, and kept state attention to prevent media generation. Signed-in Your videos shows Planning complete; paused before media generation; readback matches the live response exactly and has no page errors.
- [x] Resolved the carried-over missing OpenAI SDK type dependency; latest Preview build OK. No images, audio, video, new export, migration, or public publishing.

# Explainer scene-direction validation repair

- [x] Reconcile blank/missing and oversized opening/ending descriptions and finite coordinate/timing bounds before both validation passes; preserve narration and strict malformed-record rejection. Fourteen actual-handler regression tests pass; full suite 267 passed, 8 opt-in live tests skipped; Preview build OK.
- [x] Deployed generate-script (source SHA-256 a8819412abe58f77ff5c56bdfdf05b6bf4094db1824d9a623ba798666a92b0c4); live blank-brief probe returns expected HTTP 400. No paid model/media calls, export retries, or publishing; full live planning intentionally untested.

# PR #66 Preview verification

- [x] Preview already serves merged PR #66 at f7aa213; signed-in checks confirm female → male → female narrator changes update the displayed hand while skin tone stays White. Sixteen targeted tests pass; no generation or write requests.
- [x] Corrected carried-over Edge Function type errors; latest Preview build OK and 253 tests pass (8 opt-in live tests skipped). No function deployment or paid generation performed.

# PR #63 recurring explainer artwork continuity

- [x] Confirmed main/origin main at merged PR #63 commit 3ab223bcf2140d46cef8ceb69e706e4604355223. Eleven targeted tests and the full suite pass: 242 passed, 8 opt-in live tests skipped; low explainer image quality remains unchanged.
- [x] Deployed generate-visual (source SHA-256 f9c5bdb524d68b61841371edd1da139ff115b581a998ba61797be34159abbbaa). A non-billable unsafe-reference probe returned the expected HTTP 400 "Invalid explainer artwork reference"; no image was generated.
- [x] Signed-in Preview serves the new referenceOptions/sceneArtPrompt code, anchors recurring formats to the first saved illustration, loads existing Ready exports, and records no page errors or generate-visual requests.
- [ ] Redeploy explainer-worker/sceneAssets.mjs and worker.mjs on the external persistent export-worker host. No Railway credential, connector, CLI or Docker host is available here, so that separate deployment and a real reference-guided image/edit remain unverified.
- [x] No migration was included or applied; no paid generation, export retry or public publishing occurred.

# PR #61 reference replacement and export retry

- [x] Preview synced to merged main e44b366 (PR #61); 21 reference/alignment tests pass and the latest build is OK. No migration or Edge Function deployment performed.
- [x] Signed-in Preview exposes Replace reference and the image preview. A real replacement upload disables Generate; a mocked prepare-only completion re-enables it without generation. Existing film f9ecd932-155d-41a5-9f9f-22af2007bcf0 and its completed MP4 remain unchanged.
- [x] Reset only explainer export dcadd0fc-0664-471e-917f-ebf813de99be. All 18 saved clips, 18 narration references, captions and settings retained their original hashes. The same job reached attention again with "Export inspection failed: audio and picture durations differ by more than one second." No output MP4 or second retry.
- [ ] Completed export remains blocked on the separate export worker running the PR #61 narration-alignment code; syncing Preview does not deploy that worker. The active worker returned the pre-alignment error, so its updated deployment is unconfirmed.
- [x] Removed accidental Preview test draft 13806028-2a95-43d7-935f-cb8d1ff93e6f after one unintended scene-inspection call; zero test images/videos and no new film remain. No paid video/image generation or public publishing.

# Character Animation generation unlock

- [x] Omit absent ending paths from cut requests; endpoint accepts null while retaining paired-path limits. Actual endpoint schema and restart tests: 45 passed; Preview build OK.
- [x] Deployed character-animation and character-film-worker. Recovered f9ecd932-155d-41a5-9f9f-22af2007bcf0 as draft/ready, first shot pending with original request ID, zero animation attempts. Script/reference/preparation/review/asset hashes and budget 14/17 images, 1/19 checks, 18 clips unchanged.
- [x] Signed-in Preview shows Ready to render, 93-second planned runtime and enabled Generate. Click targets the same saved draft and was intercepted before submission. Live null-ending probe passed schema and stopped at expected ownership rejection; no paid jobs or publishing.

# Character Animation cut-preparation repair

- [x] New automatic cut drafts use the economy image policy; independent cuts never generate ending frames or localize movement under economy or legacy paired policies.
- [x] Localized arm/prop swept regions allow up to 35% of the opening while whole-frame safeguards remain. Full suite: 231 passed, 8 opt-in live tests skipped; existing React act warnings only.
- [x] Deployed character-film (d64229f4988a580363f007263691b61266b2fdf07c8bf7d5e34c62385a93cc08) and character-film-worker (758609486ae7d05413b6df81e45f90846715bdd1d425f6c5f96049df02183901).
- [x] Recovered draft 6b656511-f8c7-4b47-8490-a3ba389a3b70 as draft/paused at frames, task/error/leases cleared, authorized=false. Preserved 2,019-character script, reference path, seven shots, two saved openings, one saved ending, six edit receipts and budget counters 6/35 images, 7/19 checks; zero animation attempts.
- [x] Signed-in Preview status HTTP 200 confirms economy/frames/draft with no error; Prepare scene-cut draft enabled and Generate video disabled. No page errors; latest builds OK. No billable continuation, video generation or public publishing.

# PR #59 flexible Character Animation timing

- [x] Main and origin/main match merged PR #59 commit ec15c60af4cc273d497c65c04001d512527082bf; deployed generate-script, character-film and character-film-worker with shared imports.
- [x] Actual generate-script handler executed with mocked OpenAI: 88 seconds accepted for a 90-second target, all narration preserved, clip durations [10,10,10,10,10,10,10,10,8]; worker validation accepts it. All 56 relevant tests pass (one existing React act warning).
- [x] Reconcile draft 20eeafdc-c4d0-4d2e-8686-3cac98539113 as stopped at direction/chapter 0, task/error cleared, authorized=false. Script/chapter/scene hashes and reference path unchanged; 18 saved shots retained; check_calls=1/image_calls=0 and max allowances 19/35/18 unchanged; no active lease. Prepare now resumes the same unchanged recovered draft rather than creating another.
- [x] Signed-in Preview live status HTTP 200 confirms paused saved draft; Prepare enabled, Generate disabled. Click intercepted and verified resume for same ID, with no create/generate or worker request. Mocked ready-plan displays Planned runtime · 88 seconds; actual draft retains its initial 180-second placeholders until the owner resumes planning. No page errors; latest build OK. No billable planning, image/video generation or publication.
- [x] All three function deployments successful (tool source SHA-256 recorded). Non-billable probes: character-film status 200; missing-title generate-script 400 and non-worker character-film-worker 401 are expected safeguards, not deployment errors. Live preparation deliberately untested while paused; continuing will require billable planning/images.

# PR #58 Character Animation pose correction

- [x] Confirm main/origin main already match merged PR #58 commit 5212f821d7bee3fd7cfa062f83beab1670c48ed4; deploy generate-script and character-film-worker with the updated shared schema.
- [x] Ten schema/prepare-only tests and 29 existing automatic-direction tests pass; nested poses flatten to labeled text through both validation passes, strings remain valid, empty/over-1800 descriptions fail, mocked direction advances without provider calls.
- [x] Recover pose-failed draft 740c0942-3a57-48f3-842e-0641418c0f35 as stopped at direction/chapter 0 with task/error cleared and authorized=false. Script/chapter/scene hashes and reference path match before recovery; original counters remain check_calls=1/image_calls=0 with 19/35 allowances. Signed-in status HTTP 200 returns all 18 saved shots; Preview opens without page errors (its existing generic stopped-state label misleadingly says Generating clips; the draft is not running).
- [x] Owner explicitly chose to keep preparation paused and use mocks only. Live preparation is not exercised because it requires billable planning and image generation; no worker kick, generation or publishing performed.
- [x] Both deployments succeeded. Non-billable live probes: generate-script rejects missing title with expected HTTP 400; character-film-worker rejects ordinary user auth with expected HTTP 401. Deployment source hashes recorded by tool; no deployment errors.

# PR #52 OpenAI planning deployment

- [x] Confirm merged commit 08b483946dc82f95dc7f3e59a4c617c80bd26316 is already checked out; deploy all seven updated planning/idea functions with their shared imports. OPENAI_API_KEY is configured without exposing its value; every function returned HTTP 200 using gpt-4.1-mini.
- [x] Signed-in Preview: title-only offers three selectable ideas; prompt-only suggests a title; title-plus-prompt submission captured before export insertion and its same brief successfully planned three scenes; Script returns five sections and Storyboard returns nineteen valid frames plus a visual bible. Eleven existing silhouette exports load. Ten form tests pass. No export insert, image/video generation, or public publish.
- [x] Report existing carried-over edge typecheck failure separately: "Found 20 errors. error: Type checking failed." These precede this deployment; all seven live deployments and request checks succeeded. No unrelated application changes made.

# PR #49 scene-edit database activation

- [x] Applied existing 0017 byte-for-byte (matching recorded SHA-256), verified edit_request/music_path/output_history and unchanged owner-only export policies; added cache-refresh-only 0018 and regenerated schema types. Signed-in Your videos returned HTTP 200 with 10 existing silhouette exports and all new fields, remained visible after reload, and had no alerts or page errors. No generation or publishing.

# Lower-cost Character Animation images

# Image model availability repair

- [x] Replace retired image model fallbacks with gpt-image-2.5-flare / gpt-image-2; both verified in the account catalog. Eight model/asset regression tests pass; generate-visual and generate-thumbnail deployed. Low explainer / medium storyboard quality preserved.
- [x] Requeue the two model-rejected exports exactly once using guarded expired-lease updates; saved scripts and narration unchanged. Signed-in format-specific Your videos confirms comic running and silhouette queued; comic has new image receipts, proving the repaired live image path works. Final MP4/SRT completion remains dependent on the Railway worker, not yet verified.

# Saved export upload recovery

- [x] Allow text/plain subtitles in film-media without changing privacy or existing media types; confirmed all three Banks scene MP4s exist with nonzero sizes, saved=true, and ready presenter jobs, with no pending operation.
- [x] Requeued export 5cd7e59e-acb0-4b80-a98e-082b48226692 exactly once with saved scenes unchanged; worker completed with no pending operation or error. Confirmed final.mp4 (1,470,040 bytes, video/mp4) and subtitles.srt (423 bytes, text/plain) in storage; signed-in Your videos shows Ready with MP4/SRT download controls. No new generation submitted.

# Presenter job repair

- [x] Forward explicit server authorization for presenter and sibling bridge calls; expose sanitized downstream errors. Deployed explainer-bridge; 10 mocked regression tests pass and live unauthorized/expired-lease probes return 401/409. Both failed presenter exports remain in attention with expired leases; no claim, retry, job update, or paid render was started. Successful rendered presenter output remains unverified until an owner-authorized render.

# Live Explainer caption schema repair

- [x] Applied the existing caption, presenter, and voice migrations byte-for-byte; refreshed the API schema cache. Authenticated input-column grants exist; owner-only SELECT/INSERT RLS remains enabled and ownership/state/lease inserts remain denied. Fixed the bridge's undefined presenter lease-token schema and deployed it successfully.
- [x] Signed-in Animated Presenter selected; Your videos returned HTTP 200 before and after refresh and displayed both saved Paper Cutout jobs without errors. No generation requests made. Eight form tests and Preview build passed; no new export since the earlier completed job on November 29 at 02:56 UTC.

# PR #38 live format support

- [x] Applied the existing format migration to the live database; all seven values allowed. Four new-format inserts passed inside a rolled-back transaction; zero test jobs persisted. Owner-only SELECT/INSERT policies and the five input-column insert grants remain intact; no authenticated update/delete or anonymous read privileges. Eight format/renderer tests and preview build passed. Authenticated live submission and cross-owner denial were not re-exercised in this turn; Railway speed/scaling and completed MP4 verification remain Muse's work, not proven by this migration.

- [x] Limit new cut drafts to three shots / two generated openings per 30 seconds, reuse the upload, and stop automatic image corrections while preserving identity checks and legacy drafts. Output-image estimate is $0.10 plus variable reference-image input charges, leaving room toward the owner's ~$0.20 target; not a cash cap.
- [x] Test limits and restart reuse; deploy generate-script, character-film and character-film-worker. Signed-in Preview displays the new allowance; prepare-only submission intercepted before any provider request. No paid generation, no public publish. Actual OpenAI charges and a real economy render remain unmeasured pending owner generation.

# PR #33 saved-draft recovery

- [x] Deployed character-film-worker from merged PR #33 (source SHA-256 a67fa1d2038a7dbaa445c6e002603429c3e67568397fa699126644768171f421). Resumed film fcdedc3b-d39a-4e08-b27e-d5922e8c4511 with authorized=false; all five saved openings passed and signed-in Preview shows Ready to render after reopening. Forty targeted regression tests passed; no animation IDs or video submissions. No public publish.

# Cut-based Character Animation

- [x] Default new automatic explainer drafts to independent single-image shots with opening-frame safety review; retain paired/shared contracts for existing films. Deployed generate-script, character-film and character-film-worker. 146 regression tests pass (8 opt-in live checks skipped); signed-in saved draft and prepare-only payload checked with submission intercepted before provider execution. No paid generation or public publish; actual generated cut-film MP4 remains unverified pending owner rendering.

# Video playback update

# Character reference PNG fix

- [x] Convert film uploads, host templates, and single-image uploads to PNG; guard masked decoding. All 41 Explainer tests and Preview build pass; real browser conversion preserves dimensions and PNG bytes for JPG/WebP/PNG. No paid generation. Live upload flow and function deployment remain unverified; existing non-PNG references need re-upload and replanning.

# Explainer narration and colored whiteboard render

- [x] Play narration at rate 1 and stop clips at the decoded narration duration; regression test verifies 2s + 3s narration stops at 5s, not the requested 60s slot. Local Chromium recording with 2s sample audio contains playable video/audio (1.949s container duration); no paid generation.
- [x] Sample colored ink and reveal each stroke in its average color; both whiteboard prompts updated. Yellow/blue/red local recording inspected; 27 Explainer tests and worker syntax check pass. Prepared for commit; Railway rebuild remains externally unverified.

# Explainer Studio release verification

- [x] Apply the existing background export migration to the connected live backend, preserve owner-only RLS and worker-only claiming, remove the disallowed auth foreign key in a follow-up migration, and refresh the schema cache.
- [x] Live opt-in security test passed: owner reads, foreign/anonymous denial, ownership spoof/update/delete denial, worker-only claim RPC. Signed-in 30-second submission was held before generation, persisted across browser close/reopen, then cleaned up; schema cache table read returned HTTP 200.
- [ ] Deploy a persistent CPU Docker export worker connected to this backend; no export worker is found on RunPod (two stopped unrelated pods), no persistent host is connected, and this sandbox cannot host Docker. Run on an always-on Linux CPU VPS/container service; securely provision backend access or implement a server-side worker bridge since Cloud owners cannot retrieve the managed service-role key.
- [ ] Authorized browser-closed export and reopened MP4 playback; blocked on worker deployment and owner authorization of paid image/speech generation. Do not mark the factory complete.

# Automatic Character Animation direction

- [x] Add bounded action replanning after two failed camera/location corrections; validate live planner against the actual opening, preserve durations/narration/cuts, retain private edit provenance and reviews, and pass 118 regression tests. Deploy character-film and character-film-worker.
- [ ] Accepted seated café A → B → C proof: localized masked edits still change framing and lift too far; saved candidates share B exactly but both fail continuity review. Used 9/20 image calls; video remains unauthorized. Original attempts predate provenance receipts, so their actual provider input cannot be independently verified.
- [x] Add durable one-click topic/script → observed scene direction → paired frames → continuity checks → Pruna → saved assembly; retain deliberate storyboard editing, three unwired format placeholders and the existing single-clip tool.
- [x] Test scene anchors, shared boundary asset IDs, 2–10 second action timing, preparation allowance bounds, two overlapping jobs, restart safety, and rejection before paid submission. Full regression suite passed (113 tests), followed by the additional authoritative-boundary test.
- [x] Deploy generate-script, character-film and character-film-worker; signed-in café preparation inspected the original image, saved three directed shots and frames, automatically attempted two bounded corrections, then STOPPED at failed continuity review without any animation attempts. Draft 260b6a70-3989-458e-af5b-b6f6ef65f95a; shot two end and shot three start use the identical asset. Desktop/phone checks show no page errors or mobile horizontal overflow; placeholders are disabled.
- [ ] Café proof is not ready to render: the live frame reviewer rejects shot one's camera/landmark/pose changes after two corrections. Saved opening and corrected ending are available in Preview; no video authorization or public publish. Rendered 0/25/50/75/100% motion inspection remains blocked until valid frames and the owner's paid render.

# PR #26 Preview verification

- [x] Restore original single-Daniel café opening, replace seated and mug-raised poses, reuse reviewed end poses as continuation storyboard starts, verify all three pairs signed in and after refresh; Generate film remains unclicked and draft has no animation attempts.
- [ ] Live café continuity blocked: gateway template is ghcr.io/smartglaxx/gateway:latest but worker hbzukmct16pwhi rejects capscify/extract-frame. Live job sync-b7ef8337-a627-4286-9018-abd49287f27f-e1 failed with Unknown route: capscify/extract-frame. Commit dfa657b-or-later activation cannot be confirmed. Request builder stops with Waiting for the preceding final frame; no returned frame or actual Pruna image exists to compare. Locally decoded saved-clip last frame and blocked-comparison evidence delivered; owner must activate the updated gateway before live continuity can be verified.

- [x] Apply storyboard columns and deploy the four requested functions; both frame columns confirmed in the database.
- [x] Verify all four signed-in Explainer formats without paid video generation; three six-scene planners now succeed with per-scene end poses and transitions, Character Animation restores the saved café draft.
- [x] Verify paired Pruna frame payloads and continuation selection with regression tests; 97 app tests and two actual-frame utility tests pass. Café draft has six saved medium-quality storyboard images, no animation attempts, 30 seconds and US$0.15 estimated video cost.
- [ ] Verify live extracted final-frame continuation; blocked until the updated RunPod gateway image is built by the existing GitHub workflow and loaded by the worker. The current live gateway rejects capscify/extract-frame. Do not start a paid film while this is unresolved.
- [x] Correct café opening artwork: original uploaded single-Daniel image is the actual shot-one input; reviewed seated and mug-raised images replace the inconsistent draft boards. No settled films or paid clips changed.
- [x] Return the direct Preview link and leave paid rendering to the owner; no paid video render or public publish.

# Character long-film workflow

- [x] Add separate film setup, editable chapter/shot plan, native or uploaded chapter narration, and a prepared 30-second draft; preserve the single-clip tool. Character Animation now shows "Animate an image" above "Create a film"; the 30-second draft (3 shots, US$0.15, state draft) is planned and waiting, and no paid prediction was submitted.
- [x] Deploy durable owner-scoped film execution, idempotent clip submissions, saved chapter/final assembly, stop and recovery controls. character-film (client API + assembly callback), character-film-worker (durable tick, 4-minute lease, self-wake) and character-animation (service-key internal calls, film wake on clip completion) are deployed; a 5-minute reconciliation sweep (288 runs/day) re-arms any lost wake.
- [x] Test mocked 3-minute and 30-minute paths, duplicate/restart safety and stitch recovery; check signed-in Preview without paid provider calls or public publishing. 18-clip/2-chapter and 180-clip/16-MP4 paths pass with one paid prediction per shot; billing pause, worker restart, stitch retry, continuation ordering and stop all pass. Signed-in preview confirms the panel, the US$0.15 estimate, restore after refresh, foreign film 404, bad duration 400 and unsigned 401.

# Animate an image

- [x] Add private illustration upload, fixed 10-second 720p/24fps Draft/native-audio generation, saved takes and downloads above the existing Character Animation tools.
- [x] Deploy authenticated, idempotent Replicate jobs with verified completion webhooks and same-prediction storage recovery. Signed-in duplicate submission returns the existing attempt; alternative owner is ignored; foreign input, missing session, unknown job and forged webhook are rejected.
- [x] All 75 tests passed; automatic build OK. Signed-in desktop/mobile upload and failed-take/image/prompt refresh restoration checked with no browser errors or horizontal overflow.
- [ ] Real saved clip, audio metadata, webhook completion, refresh playback and download verification blocked by Replicate HTTP 402 (account needs credit). One authorized submission attempted, no prediction ID returned, no paid retry; published estimate is $0.05, actual charge unavailable. Owner must add Replicate credit before another deliberate attempt.

# Phase 0 Daniel visual approval

- [x] Prepare one 3840×2160 board from original reusable Daniel artwork: stand, walk, wave, point, and a furnished 16:9 teaching scene; inspect the 480×270 phone-size scene. Corrected an overlapping caption highlight and inverted waving palm; nine existing proof tests passed, build OK. No render submitted or active preview changed.
- [x] Owner accepted the current Daniel as a temporary host; skip further board reviews and keep his artwork independently replaceable.
- [x] Integrated separate Daniel art/performance/room into the server-only daniel-proof sandbox format; reused saved narration and derived its loudness without new speech charges. Thirteen regression tests passed. Render 4c0e9828-8ef4-4c43-a3ba-a972e4aaf251 completed: 1920×1080 H.264/AAC, 61.433333s, 33.576s active rendering, 2m45s observed completion, $0 Shotstack sandbox. Consecutive exported walk/wave frames, each saved-number growth cue, shrug, and beginning/middle/end captions inspected. Local Playwright preview startup hung; deterministic JS execution and actual exported frames verified instead. No production render or app-page changes.
- [ ] After moving-proof review, prioritize the self-service in-app flow: own narration → host → layout → Preview → edit a line → Preview again; blocked on owner video review.

# Cartoon host redesign

- [x] Replace tubular limbs with contoured cartoon artwork, collared shirt, defined hands/shoes and expressive blinking eyes while retaining the existing motion and narration timeline.
- [x] Check walking, wave, shrug, pointing and captions in a local animated preview with no runtime errors; nine timing/cartoon regression tests passed. No new Shotstack or production render submitted.

# Egg-price sandbox preview

- [x] Create the ordered illustration proof with exact Darian narration, word-synced captions, and illustrative receipt reveals; 11 proof/regression tests passed.
- [x] Render one Shotstack sandbox MP4 (c772cb77-9abe-4c77-82f9-ad8c1fdba800), verified 1920×1080 H.264/AAC and exactly 30.00 seconds. Exported beginning/middle/end spoken captions highlight current words; receipt values reveal in order without caption overlap. Saved narration is 22.18 seconds followed by the final receipt hold; active render 23.76 seconds, observed submission-to-download 7m 16s. No production render.

# Compound-interest sandbox revision

- [x] Refine world-space planted-foot walking, larger host, wave/shrug/per-bar reaches and uncropped bottom captions using saved Darian audio.
- [x] Eight retained tests passed; submitted one 1080p Shotstack sandbox render (67ffb01c-3366-408a-8a0a-d3177c2849d9).
- [x] Export verified as 1920×1080 H.264/AAC, 61.766667s; entrance/exit and beginning/middle/end captions inspected. Four chart cues match exported saved audio within 40ms. Shotstack total render time 387532ms, active render 52148ms, sandbox cost $0; no production render.

# Explainer script service

- [x] Deploy the existing brief-aware script function to resolve the live Missing title error (reproduced HTTP 400 before deployment, HTTP 200 afterward).
- [x] Verify authenticated Generate film plans and saves six scenes from a brief alone with no uncaught errors; three regression tests passed. Image/audio generation intentionally not run.
- [x] Check Script generation/regeneration, Explainer planning/resume/refresh, Storyboard handoff, and direct script requests. Fixed whitespace-only saved titles and gated both Script regeneration buttons. Five tests passed; authenticated phone/desktop light/dark checks passed, with live title/brief planning and cached responses for repeat appearance checks. Direct empty title/brief requests return helpful HTTP 400 messages. No script callers in background jobs or database function source; image/audio generation and final rendering not run.

# Director workspace

- [x] Replace the locked wizard with Script, Storyboard, Director, and Sequence URLs and honest navigation.
- [x] Persist editable Script, Director, and optional Music drafts; keep ongoing work alive during navigation.
- [x] Move sequence tools and optional music to Sequence; save and display sequence job IDs.
- [x] Verify authenticated draft refresh/navigation and mobile layout; 31 regression tests passed. No new paid GPU renders were started.

- [x] Automatically save completed Studio clips through existing video storage service.
- [x] Add playback error handling and direct video links.
- [x] Verify rehosting, fallback, and chaining tests and authenticated browser playback using a sample clip (no paid GPU job).
- [x] Unlock the backup engine (LTX-2.3) for chained/first-frame shots after conditioning was verified cross-model; update tests, fallback hint, and docs.

# Studio sequence stitching

- [x] Connect the live stitch endpoint with the confirmed route/params envelope and preserved clip audio.
- [x] Add Stitch Sequence, optional Music-tab soundtrack, saved final playback/download, and retain shots across tab changes.
- [x] Run 16 contract/panel/player tests and authenticated live stitching: two saved clips produced a stored/downloadable 16.06s H.264/AAC MP4; shots survived Music-tab navigation. Sandbox Chromium rejected media playback (including original clips), so in-browser playback remains unverified; storage download and audio/video tracks verified.

## PR #60 spoken-script deployment (verified)
- Synced `a6ba322`; deployed generate-script and character-film-worker (plus character-film so paused drafts read "Paused").
- Nested dialogue fixture test: only spoken words reach scene planning; saved `[object Object]` scripts are refused before planning.
- Draft `6b656511-f8c7-4b47-8490-a3ba389a3b70`: no original writer response was saved, so it returned to the script-writing step, paused (`stopped`), prepare-only, budget 4/35 images and 4/19 checks kept. Waits on the owner clicking Prepare.

# PR #101 actor/object interaction deployment

- [x] Confirm merged PR #101 at 452a8c9; 38 mocked spatial/interaction checks and eight recovery-control checks pass. Full regression suite: 502 passed, eight live-only skipped; TypeScript check passes.
- [x] Deploy generate-script, character-film-worker, character-film and character-animation; unauthenticated GET probes return expected validation/authentication errors without starting work.
- [x] Preserve remaining saved films and assets: after the owner's intentional deletion of The Missing Office Key (c5dbd8f6-ed0d-40ca-bf1e-1dd7210fb411), repeated checks retain identical checksums for all 68 films and 513 shots; take count remains zero. No Retry, migration, paid generation or infrastructure change.
- [x] Confirm mocked Retry safeguards preserve saved clips and require owner confirmation for possible new charges. Actual successful paid planning/animation is deliberately untested.

# PR #102 automatic runtime deployment

- [x] Confirm merged PR #102 at f4c1b51; repair journal numbering using the platform tool and apply pending 0034_character_script_runtime.sql. The tool also records its identical service-permissions SQL as migration 0036.
- [x] Verify resize_character_script is SECURITY DEFINER with search_path=public; EXECUTE denied to anon/authenticated and granted only to postgres/service_role.
- [x] Deploy generate-script, character-film-worker and character-film; owner-scoped status succeeds, invalid GET probes start no work.
- [x] Run 51 targeted mocked tests and full regressions (512 passed, 8 live-only skipped). Correct a voice-catalog test to await its callback rather than racing its effect.
- [x] Browser: preserved owner draft opens at 60 seconds; mocked 115-second saved runtime displays adjusted duration and unchanged spending-limit notice after reload. No Retry or generation submitted.
- [x] Verify identical row checksums for all 69 films, 519 shots and zero takes after migration/deployment; retain existing drafts and media.
- [x] Request frontend publication for https://framebound-story-forge.lovable.app after final checks; scheduling confirmed, deployment completion not independently verified. No paid generation or real runtime resize during verification.

# Projects and closed captions

- [x] Saved projects: New project → Director or Explainer, explainer type chosen inside, progress saved and resumable; old device film adopted as a project.
- [x] Closed captions for Story pictures and classic Character Animation (player track + SRT); other explainer types keep their existing caption settings, now saved with the project.
- [x] Signed-in browser checks with sample data and stubbed clip status (no paid generation): create, type choice, reload, resume without resubmitting, captions in player, phone-size Director project, delete.
- [ ] Link finished videos of the other explainer types to their project (waits on the owner: needs a change to the paid export records).
- [x] Owner-requested rollout (Dec 31): timing column applied and confirmed in the database; generate-script and explainer-bridge deployed. Worker rebuild (Muse) and the legacy-reassembly fix remain open.
- [x] PR #161 rollout (Jan 1): generate-script deployed and frontend published from bd01c4a; 139 focused tests pass. Explainer worker rebuild from bd01c4a waits on Muse (no host access here).
