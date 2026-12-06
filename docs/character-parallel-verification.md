# Character Animation parallel rendering verification

## Deployed changes

- One shared five-attempt limit controls eligible dispatch and active-attempt reconciliation per film. It is not a global endpoint capacity reservation.
- Economy and paired drafts keep their saved allowances and frame contracts. Actual-final-frame chains remain sequential at their dependent boundaries.
- Chapter narration explicitly requests `stock_ava_en_us`; cached narration is reused. Narrated assembly already replaces native LTX speech with the saved narrator track.
- The existing strict pose-schema requirement and one bounded repair remain intact. No missing pose or prop position is invented.

## Evidence

- Full regression suite: 316 passed; 8 opt-in live checks skipped.
- Actual runtime tests use provider mocks: five slots, restart with identical request IDs, replacement after a completed slot, same chapter voice, narration cache reuse, and the outgoing `narrated_cuts` / `preserve_clip_audio: false` stitch envelope.
- Signed-in Preview opened and refreshed the selected owner-scoped film. Both status responses were HTTP 200, the same ID was retained, and no page errors occurred.
- The selected saved draft remains in `attention` because its previous planner output contains blank positions for props 14–16. The Generate control correctly remains disabled. No saved records were repaired or retried.
- Latest Preview diagnostic: build OK.

## Function deployment source hashes

- `character-film-worker`: `fed4b02814abb58bd1b763c9ddfe23520feac30972722c440c62242d6ebc52ff`
- `character-film`: `57f9e4057d4d872baabc239a200302c12d7db6fe8ba1ea35beb5d6f0c26cd2a8`

These are submitted deployment source hashes, not Git commit IDs or measured render results.

No migration, publishing, worker warm-up request, planner call, speech synthesis, or video generation was initiated by verification. Existing early warm-up behavior was not changed. A five-minute turnaround is unproven; GPU execution time and continuity dependencies still bound completion. The first paid test remains the owner's action.