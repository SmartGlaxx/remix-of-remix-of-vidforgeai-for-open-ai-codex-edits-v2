# PR #74 RunPod gateway rollout gate for Muse

PR #74 is merged into `main` at `f2d9c1d958c9cbcbeb794ab0c84ab524849eb7c6` (code commit `ebd60a5b483c3be063ca86849d045d0485bcedbe`). Deploy the updated RunPod API gateway **before** Lovable deploys the four app functions.

## Deploy

- Repository: `SmartGlaxx/remix-of-remix-of-vidforgeai-for-open-ai-codex-edits-v2`
- Sync `main` at `f2d9c1d` or later.
- Build context: `runpod-deploy/api-gateway`.
- Image: that directory's `Dockerfile`; PR #74 adds `ffmpeg` and `fonts-dejavu-core`.
- Update the existing API gateway image used by stitch endpoint `j1w8fwnmokl1nf`. Preserve its existing environment variables, credentials, scaling and webhook behavior. Do not print secrets.
- Confirm the running image contains the PR #74 `narrated_cuts` branch and `narrated_frame_counts` function. Record the deployed source commit and immutable image/digest.

## Verify with saved assets only

Use the three already-saved café clips from film `cf44e4ea-288b-4fa5-bf63-24825e39368b`, shot indices 0, 1 and 2. Reuse their existing `output_url` values; do not regenerate them. Create narration locally (a deterministic 30-second synthetic WAV with pauses near 10 and 20 seconds is sufficient). Do not call PyAI, Kokoro, OpenAI, LTX or any other generation provider.

Submit one stitch-only job to endpoint `j1w8fwnmokl1nf` with this envelope, substituting the saved clip URLs and a locally served narration URL:

```json
{
  "input": {
    "route": "capscify/stitch-final",
    "params": {
      "narrated_cuts": true,
      "preserve_clip_audio": false,
      "voiceover_url": "LOCAL_NARRATION_URL",
      "resolution": "1280x720",
      "music_volume": 0.35,
      "ducking": true,
      "video_clips": [
        {"url":"SAVED_CLIP_0_URL","shot_index":0,"words":23},
        {"url":"SAVED_CLIP_1_URL","shot_index":1,"words":23},
        {"url":"SAVED_CLIP_2_URL","shot_index":2,"words":21}
      ]
    }
  }
}
```

Use the actual saved narration lines if word counts differ; every count must be at least one. The job may use CPU/ffmpeg only. No paid generation is authorized.

## Pass/fail evidence

1. Report the exact gateway source commit and image/digest, plus stitch job ID.
2. Confirm the deployed route accepts `narrated_cuts:true`; an `Unknown route` or missing-parameter response fails the gate.
3. Download the resulting MP4 and run `ffprobe` on the container and individual streams. Report audio duration, video duration and container duration separately, each to milliseconds.
4. Require audio/video duration difference no greater than one frame at 24 fps (0.041667s), all three clips used, 1280x720 H.264 video and AAC audio.
5. Run `ffmpeg -v error -i final.mp4 -f null -`; require a clean full decode.
6. Inspect frames immediately before and after both cuts and listen to the beginning, middle and end. Confirm the narration remains continuous, native clip speech is absent, cuts land near the local pauses, and no unintended second voice is mixed in.
7. Keep this test output separate from owner films. Do not modify any existing film, shot, job or export record.

Report exact errors if any. Only after this gate passes should Lovable deploy `generate-speech`, `generate-script`, `character-film-worker`, and `character-film`, then verify Preview. The first paid generation remains for the owner's click.

## Lovable offline rehearsal (not a production deployment)

Using the real PR #74 gateway handler, the three saved café clips above and a local 30-second synthetic WAV, the narrated-cut stitch passed without any generation-provider call:

- Frame allocation: 240 / 240 / 240 at 24 fps.
- Container: 30.000000 seconds.
- Video stream: 30.000000 seconds.
- Audio stream: 30.000000 seconds.
- Three clips used; native clip audio replaced by narration.
- Strict full-file FFmpeg decode: passed.
- Offline proof resolution: 640x360; Muse must verify the deployed gateway at 1280x720.
- Targeted app tests: 12 passed; gateway Python compilation and merged-diff checks passed.
