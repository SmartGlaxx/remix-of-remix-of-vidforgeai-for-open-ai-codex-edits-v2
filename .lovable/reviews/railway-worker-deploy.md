# Railway: deploy the explainer export worker

Repo: SmartGlaxx/remix-of-remix-of-vidforgeai-for-open-ai-codex-edits-v2
Sync `main` at `6909fc7` (PR #72 merge `6fc2e0f` plus the assembly fix).

## What to run

One always-on CPU container. It is not a Vite process, an edge function, or a
serverless handler, so it needs a persistent service, not a scale-to-zero one.

Build with the repository root as the build context:

    docker build -f explainer-worker/Dockerfile -t capscify-explainers .

The image is Playwright-based with ffmpeg installed, so budget for a larger
image and a real filesystem: give it shared memory around 1 GB and local
scratch space for every chapter clip plus the final MP4.

## Environment

Set exactly two variables; no service-role key belongs on this host.

- `EXPLAINER_BRIDGE_URL` = `https://tsujvxpnpthjzkgpxmdv.supabase.co/functions/v1/explainer-bridge`
- `EXPLAINER_WORKER_TOKEN` = the same value already saved in the app's backend secrets

The worker talks only to the bridge, which claims jobs, writes lease-checked
progress, proxies the three generation functions and hands out short-lived
signed upload/download URLs scoped to one job folder.

## Verify before any paid work

1. Container starts and the log shows the worker loop, not a crash on a missing
   variable.
2. It reaches the bridge and claims work; lease renewal keeps running.
3. It can upload to the private `film-media` bucket under the job's own folder.
4. The ten whiteboard hand images are inside the built container. They are
   inlined into `bundle.js` by the esbuild data-url loader during the build, so
   check the bundle rather than looking for loose files:

       docker run --rm capscify-explainers sh -c "grep -c 'data:image/webp' /worker/bundle.js"

   Expect 10. If it is 0, the build context was wrong, not the asset folder.
5. `generate-script`, `generate-visual` and `generate-speech` are deployed and
   reachable through the bridge.

## Then

Re-run the saved-asset whiteboard check: existing artwork and narration should
produce about 4.8 seconds of speech inside about 9.7 seconds of picture, with
any silence added after the narration rather than the drawing being trimmed.
Confirm a completed export plays and downloads from Explainer Studio → Your
videos.

Do not start a paid export, and do not publish the site. Report the deployed
service URL, startup log evidence, the hand-image count, and any exact error.
