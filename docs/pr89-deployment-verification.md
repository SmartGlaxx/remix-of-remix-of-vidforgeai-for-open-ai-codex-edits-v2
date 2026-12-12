# PR #89 deployment verification

Date: 12 December 2026.

## Source and database

- Repository already contains merge `96b45d1`, including requested implementation `0167c28`; no Git merge was needed or performed.
- `0028_character_parallel.sql` existed outside Drizzle's journal and was not applied. A schema refresh alone did not execute that unjournaled file.
- Applied its exact bytes as `0029_apply_character_parallel.sql` using the migration tool. `cmp` confirms identity with the requested file.
- Verified live columns: films `cap_cents`, `reserved_cents`, `stitch_sections`, `warmup_id`; shots `started_ms`, `render_ms`, `poll_failures`, `poll_after`.
- Live `reserve_character_cost` atomically checks owner, eligible state, positive amount and available cap. Authenticated clients cannot execute it; service-role workers can.
- Tool reported historical skipped `0018_explainer_brief_music`; all seven affected columns already exist, so no unrelated repair was applied.

## Functions deployed

| Function | Submitted source SHA-256 |
| --- | --- |
| generate-speech | 51357e8069c7b9d04ad6415b5e13873d8dce51e8f1f280e40a942eacee5ba54a |
| runpod-gateway | 0b80758a0196ddc2b03be5ffee7217c089a1e90350b2c20c463b2bfac79f4e90 |
| generate-script | 21c45fe687c062c5179a46ab86bd4ec0ee31221b180717a13327b8d7817cc450 |
| character-animation | 53720d3f119963832a90f313daa9f77ac545c6bd0b64435bad8810f7e00926e7 |
| character-film | 0ebef9bc6a309f6bee11abadb5506d687a7aff1e140584727cce62b10336aba3 |
| character-film-worker | bc2f7a852f2abb8471dcd09f5f92249f810603d2ed30eaa09551cbb41b9881c1 |

## No-spending verification

- Full regression suite: 433 passed, 8 opt-in tests skipped. No live paid provider test enabled.
- Parallel tests exercise eight concurrent dispatches, configurable smaller limits, refill, polling backoff, preservation of request IDs and saved boards.
- Section tests exercise six consecutive sections for sixty slots, frame-aligned WAV assembly, early stitching while later clips generate, final order and checkpoint reuse.
- PyAI handler tests exercise stock voices, legacy voice normalization to Ava, emotion fallback and rejection of retired queue polling without submission.
- Budget and recovery verified through tests and live function definition/privilege inspection, not charge-producing requests. Reservation units are estimates, not exact provider invoices.
- Signed-in browser reopened and refreshed a real saved draft; only character-film status and speech voice-catalog actions were requested, with zero page errors. A network guard blocked any generation or database-write request; no blocked requests occurred.
- Eight recent films retained identical script/preparation hashes, state and final output paths before/after migration and deployment. New reservation counters are zero and legacy caps/section checkpoints remain null; no legacy budgets were rewritten.
- Current preview build reports OK. Basic database/MCP security checks are current with no findings; dependency scan is older and deep code analysis was not run.

## Boundaries

Eight is the application default, not verified physical GPU capacity; deployment does not modify RunPod worker pools or externally hosted explainer/stitch worker images. Actual paid section export, completion time, and throughput remain unmeasured by design. Existing saved audio is preserved; an explicit future regeneration uses PyAI.

Frontend publication is requested separately after saving these changes; a publish scheduling response is not proof of completed deployment or reachability.
