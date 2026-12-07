# PR #80 live shared planner verification

Verified on 2026-12-07 UTC. Deployed only `generate-script`, from merge commit `699bdca` (implementation `2fca127`). Submitted source SHA-256: `269ccfbcf8a164effb30f24e0bf9ffc40ba2fe3a5103da033305b4567b27a08e`.

## Scope and safety

Three fresh, unrelated briefs requested 30 seconds. Each used the live character writer followed by the automatic chained storyboard planner, with `cameraMode: automatic`, `parallelShots: true`, `chapterSeconds: 30`, `maxShots: 10`, and a separate sample scene record. Requests were made directly to the deployed planner; no film creation, draft updates, worker ticks, image generation, speech generation, video generation, or stitching occurred. Existing customer drafts were not written. Narration preservation means the returned spoken text, not generated audio.

The initial short-lived storyboard tool calls returned `context canceled` without responses. A longer direct HTTP verification then returned the results below; no further requests were made to turn failed results into passes. Each planner request retains the function's existing single bounded repair policy.

## Results

| Brief | Mode | Writer | Storyboard | Own-location close-up | Narration |
| --- | --- | --- | --- | --- | --- |
| Mint-tiled kitchen pancake sitcom | Fully Animated | 200 | 502 | Not verifiable without a returned plan | Original text retained as input; output preservation unverified |
| Oil dipstick check in a red-brick garage | Mixed | 200 | 200, 8 shots | Yes: shots 3, 4 and 7 use `garage_repair_80`; every shot keeps this scene; no new scenes | Returned shot lines equal the original text after whitespace normalization |
| Fern fiddlehead beside a woodland pond | Mixed | 200 | 502 | Not verifiable without a returned plan | Original text retained as input; output preservation unverified |

Car repair returned 33 seconds of generation-duration beats for the 30-second narration target, within the existing planner tolerance. No exported or measured media duration is claimed; Mixed's later narration timeline is not exercised by this planner-only check.

### Exact failures

Kitchen:

```text
The scene planner could not repair the shot plan: shots Shot 3: explain what changes for pan.. No video was submitted.
```

Nature:

```text
The scene planner could not repair the shot plan: shots Shot 7: movement mode needs a different camera position or a visible change in subject position.. No video was submitted.
```

These are different continuity/movement validations, not the PR #80 separate-location schema error. No production planner behavior was changed beyond deploying PR #80.

## Local checks

15 tests passed across `characterScriptPacing.test.ts` and `characterFrameChain.test.ts`. Fixed the imported test's browser type compatibility by using `Object.prototype.hasOwnProperty.call` instead of `Object.hasOwn`; no function source changed. Automatic Preview build reports `build OK` at 05:02:18 UTC.