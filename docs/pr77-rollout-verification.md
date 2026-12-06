# PR #77 Preview rollout

Verified on December 6, 2026 UTC.

## Source and gateway-first gate

- Merge: `4e08528cab35b3d73207e3e70076687f684d5831`.
- Implementation: `75259f85f31a4303d0c153b170b01c6b79172c78`.
- RunPod gateway template readback already matched `ghcr.io/smartglaxx/gateway:4e08528cab35b3d73207e3e70076687f684d5831` before application deployment. No duplicate rollout was performed.
- Anonymous registry pull verified; manifest digest `sha256:087a5ea873a7423abb56537ab5d3941c8f82f4aa33f1c2582270842edc994df5`.
- Gateway and Hallo2 read-only health requests returned HTTP 200. The gateway reported one initializing worker; Hallo2 reported no active workers. These checks do not prove a completed render.

## Application deployment

Deployed after the gateway template confirmation:

| Function | Submitted source SHA-256 |
| --- | --- |
| generate-script | `46215fa1d3ead3bc60a13b37aa8e81c19e6ca46fdf5829c12dc8260ceff6dcc1` |
| character-film-worker | `97363d9af232712843e0907dd54e1ba9352c7c5446caec5c5f88f8e6518fdef0` |
| character-film | `3ca59a67c7a5da5a09053260457f506c7756a47ed58c565b332d7042846c6935` |

## No-cost verification

- 43 targeted application tests passed, including Mixed allocation, script-only preparation, Talking Person submission/polling, narrator continuity and preview handling.
- Gateway Python tests: one illustrated-stitch integration and three frame-extraction checks passed.
- Signed-in Preview: Mixed offers 10/15/20/25/30 seconds of animation per minute; Talking Person exposes the podium preset. Screenshots inspected at 1068×639.
- An existing owner-scoped private film image decoded before and after a real page reload.
- No runtime errors in the initial Preview interaction check.
- Authenticated live function probes: film list HTTP 200, empty script input HTTP 400, ordinary-user worker access HTTP 401.
- OpenAI image credential configured. Existing Hallo2 endpoint and deployed image confirmed; required storage settings present. No secret values recorded.

## Pending owner approval

No image generation, speech synthesis, video generation, live stitch or warmup was submitted. No migration or public publishing.

After explicit paid approval, create one private script-only Mixed film and one Talking Person film from a generated podium image. Verify the new images after reload, visual/narration alignment and actual lip synchronization; deliver both exports and measured preparation-to-export elapsed times. No paid render times or successful live mixed/lip-sync exports are claimed by this rollout.