# PR #75 rollout and Character Animation pose repair

## Source and deployment

- Gateway: Muse reports merged commit `56c6e33`, pinned image, live saved-clip PNG extraction (1280×720, approximately 2 seconds after start), and primary/backup first/last-frame conditioning configuration. No paid conditioning test was run.
- App: source based on `56c6e33`, with the current pose-planner repair and frame-chain compatibility fix. The final commit is reported in chat.
- All five functions deployed successfully with shared imports:

| Function | Submitted source SHA-256 |
| --- | --- |
| generate-speech | d7f347cd648678c5309479c3629002533b9066fac5b6ef21e4478e3cbc0bdb45 |
| generate-script | 3c0d7f924d907c1cee44b8341d84e8499ea7a02ba0bc495ce024d4a428973cab |
| character-animation | af3f14658a90721568409fdb3ef24e560ebe43cfe218ea6331d6ab41a6583d77 |
| character-film-worker | f3f6e0ca53dc336def3ebeb0eec86cbd158508869f1461f1d8ae308ba3c4d2f4 |
| character-film | 43535ec919a6964bb5dfdd93e1ce39a4f56e97ff34edabf62f3aa6058bc047a9 |

Submitted source hashes identify deployed files/settings, not a measured paid generation.

## Repair and verification

- Automatic planner now requests strict provider JSON-schema output requiring start_pose and end_pose for every shot, including frame-chain plans. The one existing repair also explicitly requires body/hands/seating/props; narration and local semantic checks remain authoritative.
- Missing or malformed poses are still rejected; no fallback from start_state/end_state or the opposite pose invents scene semantics. Null no-change entries from fixed entity-key chain output are removed before both validation passes.
- Existing frame-chain own-property checks use the ES target-compatible implementation; Preview typecheck reports build OK.
- Full regression suite before the final chained-contract test: 310 passed, 8 opt-in skipped. Subsequent targeted tests include the chained strict-output/null-normalization case.
- Live no-cost generate-script empty-request probe: HTTP 400, expected title/topic validation.
- Signed-in local Preview opened and refreshed the owner's selected saved film d2e516e1-892b-4acd-afa7-1f0a507756ab. The saved attention error remains visible; both film status requests succeeded through the UI, the same film ID persisted, and there were no page errors. No generation actions were clicked.
- Planner success/repair tests use actual handler source with mocked provider responses. A new live paid planning/render flow was intentionally not exercised; the existing failed draft is not silently retried or cleared.

## Still reserved for the owner

- First paid café generation and actual first/last-frame conditioning proof.
- Live narrated-cut stitch and measured audio/video durations. Gateway deployment alone is not proof of those results; previously measured offline rehearsal was 30.000s audio/video.
- No concurrency, speed, narration selection, saved draft policy, migrations, or public publishing changes were included.