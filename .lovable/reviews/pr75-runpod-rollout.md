# PR #75 gateway-first deployment brief for Muse

PR #75 is merged at `56c6e33` (implementation commit `0f2facb`). Use this version or a later main commit containing it; do not deploy the older PR #74-only gateway.

## Muse: gateway and endpoint gate

1. Rebuild the existing RunPod stitch/API gateway from `runpod-deploy/api-gateway`, preserving its existing secrets, endpoint configuration and scaling. Report the source commit and immutable image digest. Never disclose secret values.
2. Use a saved clip only. Submit the non-generation utility envelope:

```json
{"input":{"route":"capscify/extract-frame","params":{"video_url":"SAVED_CLIP_URL","output_format":"png"}}}
```

3. Download `last_frame_url`. Verify the eight-byte PNG signature, successful decoding, and that it is the actual final decoded frame of the saved clip, not an earlier near-end frame. Compare decoded pixels against a local FFmpeg final-frame extraction; report dimensions, SHA-256, utility job ID and any exact error. Do not modify existing films or assets.
4. Inspect both primary LTX-2.5 and backup LTX-2.3 workers: confirm each supports first- and last-frame conditioning, including `IMAGE_ARG=--image` for the repository LTX handler, and can return `generation_metadata.end_frame_configured`. Check the actual deployed handler/configuration, not just the repository. Report source/image versions separately for both endpoints without revealing credentials.
5. Configuration inspection is not a live generation proof. If confirming last-frame behavior or returned metadata would require a new GPU generation, report that limitation and leave it for the user's paid café test. Do not submit warmups or generation jobs.

Gateway extraction uses saved media and no generation provider, but running the utility can still incur ordinary worker execution charges. Report failures rather than repeatedly dispatching it.

## Lovable: deploy only after the gate is confirmed

Deploy `generate-script`, `character-animation`, `character-film-worker` and `character-film` from the merged source, including shared imports. Because PR #74's narration deployment is still pending, also deploy `generate-speech` before the new workflow is used. Then verify Preview loads the updated Character Animation controls without invoking Prepare or Generate. No migration or public publishing.

Report the merged source commit, each function's deployment result and Preview URL. Distinguish endpoint configuration checks from actual conditioning tests. Preserve the first paid café generation for the user's click.

The separate PR #74 live narrated-stitch duration check remains pending; its local 30.000-second audio/video rehearsal is not proof of the deployed gateway.