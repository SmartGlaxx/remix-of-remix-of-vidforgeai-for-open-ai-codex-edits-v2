# Character Animation frame chaining

Use Explainer Studio → Character Animation → Create a film. Automatic chooses a camera treatment per beat. Static holds the camera and uses a localized ending edit. Moving stages a visible change in camera or subject position. A continuous film stays in the reference location for this release.

Prepare records a chapter voiceover and allocates 2–5 second LTX clips around its spoken beats. Each new board is an ending. The next planned opening references that same asset. The prepared storyboard shows the pair per clip and the actual clip count determines the displayed video estimate. Prepare is separate from Generate.

During generation, keep two kinds of boundaries distinct. The planned ending instructs LTX where to go. The lossless PNG decoded from the saved result instructs the next LTX clip where to start. Store the PNG hash and predecessor ID on the next shot before submitting. The chain crosses chapter boundaries. If extraction fails, use Retry to recover from the saved clip. The app pauses instead of using an unrelated start image. Completed takes remain available. To change a prepared scene or replace a completed take, prepare a new film. Changing one take in place requires validating or regenerating its dependent takes.

A present prop has an ID, position, holder and visibility. Keep hidden props in the same record. Changes to placement, holder or visibility need a staged cause. The planner rejects missing props and unexplained state changes before image generation. The bitmap check catches identical planned stills. Matching endpoints and metadata cannot establish that the middle of a handoff looks correct.

## Rollout and acceptance

1. Deploy the RunPod stitch gateway with lossless PNG support for `capscify/extract-frame`. Test the utility with a saved clip. Verify both LTX workers are configured for first/last conditioning (`IMAGE_ARG=--image` on the repository's LTX handler) and return `generation_metadata.end_frame_configured`. Chained exports pause if the endpoint produces footage without this confirmation.
2. Deploy `generate-script`, `character-animation`, `character-film-worker`, `character-film`, and the Preview frontend. If PR #74's narration services are pending, deploy `generate-speech` as well. The workflow uses existing tables and private buckets.
3. Before expanding to long films, use one approved 30-second café test. Review both planned frames per clip. On mute, follow the card, cup and barista through the handoff. Inspect the middle of each handoff for duplication or drift. Then listen for synchronization and check that the app waits when extraction is interrupted. Verify that the next request's first-frame path and hash match the previous saved PNG, and that its planned ending differs. Exercise both LTX endpoints with deliberately different endpoints.
4. Review actual provider timing and charges. The GPU work is sequential, so runtime and per-clip costs grow with the number of beats. Use a short test first. Existing single-opening films and Director retain their own paths.
