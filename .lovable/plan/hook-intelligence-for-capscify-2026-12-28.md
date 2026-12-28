# Hook Intelligence for Capscify

## What I checked

- The narration writer today only asks the outline for "a specific hook" (one free-text field) and tells single-pass scripts to "start with a clear opening". Chapter 1 has no opening rule.
- The Visual Director has no hook rule at all; its rules cover continuity, object tracking and motion.
- Nothing scores an opening, and no screen reports on it.

So the attached document is right: this is a new shared capability, not a line added to two prompts. I agree with its direction and would change four things, listed under "Where I differ from the document".

## How it will work

```text
Brief, audience, video type, length
        |
        v
Hook Intelligence  (text only, before anything paid)
  1. write 5 competing openings (words + pictures together)
  2. a separate critic scores each one
  3. pick the best, refine once, check timing and feasibility
        |
        v
Approved hook (saved with the draft)
   |                         |
   v                         v
Narration writer        Visual Director
(opening line fixed)    (first picture + 5-second beats fixed)
        |
        v
Hook Quality Gate  -> pass: production may start
                   -> fail: one bounded rewrite, then a clear message
        |
        v
Video made
        |
        v
Hook Check on the finished video (watches the first 5 seconds)
```

### 1. One shared hook, written before anything else
- A library of 27 hook strategies (the document's list). The planner picks what suits the topic, audience and video type, and the last few strategies used by the same person are passed in so it does not repeat one formula.
- Five candidates per video. Each has: strategy, exact opening words, first picture, what changes on screen second by second, the question it plants, the payoff it promises and where that payoff lands, and the spoken length.
- Words and pictures are judged as a pair, never separately.

### 2. Scoring and the gate
- Eight criteria with the document's weights: immediate attention 20, curiosity 20, visual impact 15, relevance 10, words-and-picture fit 10, clarity 10, originality 5, truthfulness and payoff 10.
- Pass mark 85, kept as one adjustable number. Attention, clarity and truthfulness each have their own minimum (70) that a high total cannot override.
- Checks the app does itself, with no AI call: opening words fit 5 seconds at the real narration pace (about 11 to 13 words), no banned openers ("Welcome", "In this video", bare "Have you ever wondered", like-and-subscribe), the first picture is not an empty establishing shot, title card or static pose, and the promised payoff appears later in the outline.
- A separate critic request does the scoring, so the writer does not mark its own work.
- On a fail: one rewrite of the best candidate using the critic's notes, then one fresh set. After that the app stops and says why, with the option to edit the opening yourself or accept it anyway (see decision 1).

### 3. Narration writer
- The approved opening line becomes the fixed first sentence of the script (single-pass scripts, the master outline and Chapter 1).
- The outline also plans a bridge for seconds 5 to 15, a hook at each chapter handoff, open loops with the place each one is closed, and the final payoff. No fake suspense or repeated cliffhangers.

### 4. Visual Director
- Shot 1 follows the approved first picture and timed beats. It must add meaning to the words rather than illustrate them literally, with movement from the first second.
- Per video type: whiteboard opens on a partly drawn or instantly revealed hero drawing instead of slowly sketching a generic figure; character and stick-figure films open on a strong pose mid-action; data videos open on a readable, verified contrast; the remaining types get their own first-beat rule.
- No arbitrary zooms, flashes or rapid cuts.

### 5. The hook grading screens
Two views, because they answer different questions.

**Hook Quality Report (before production)** on the Script step, next to the manuscript:
- Overall score with its band (Exceptional, Excellent, Approved, Needs revision, Rejected).
- Eight bars, one per criterion, each with a one-line reason.
- The chosen opening line and first picture, plus the four runners-up with their scores and a "Use this one" button.
- Any failed check in plain words, with "Rewrite hook" and "Edit it myself".
- A fixed note: scores are editorial judgement, not a prediction of views.

**Hook Check (after the video is made)** on the finished video:
- Takes about six stills from the first 5 seconds, the words actually spoken in that window from the saved narration timing, and the approved hook.
- Reports: did the opening line finish inside 5 seconds, did the planned first picture appear on frame 1, did the planned change happen on screen, and a regraded score beside the planned score.
- Shows the stills as a strip with the spoken words underneath, so you can see why it scored as it did.
- It never re-renders anything. It only advises: "Regenerate opening scene" stays your choice.

### 6. Your own openings
If you write or edit the first lines or the first scene guide yourself, the app grades it and flags weaknesses but does not change it.

### 7. Scope
- Phase 1: all 13 Explainer Studio video types (single-pass and chaptered scripts, in-browser drafting and the background worker).
- Phase 2: Story Frames / Director picture planning and Character Animation.
- Phase 3 (later, not in this build): learn from real retention once platform analytics are connected.
- Saved drafts and finished videos are untouched; they simply show "No hook report" until re-drafted.

## Where I differ from the document

1. It asks for a hard stop on every failed hook. I recommend a stop with an "accept anyway" escape, so a strict critic can never lock you out of making a video.
2. It mixes pre-production scoring with "watching the video". I split these into the two screens above so the cheap text check gates spending and the video check only reports.
3. Five candidates and the critic should be two text requests, not ten. Worst case with retries is six. No image, voice or video is made for rejected candidates.
4. Long batched scripts: the hook is decided once at the outline and passed into chapter 1 and picture batch 1 only, so later batches cost nothing extra.

## Decisions I need from you

1. Failed hook after retries: stop with an "accept anyway" button (my recommendation), or a hard stop with no override?
2. Hook Check on finished videos: run automatically on every new video (my recommendation), or only when you press a button?
3. Should viewers see a simple "Hook style" picker (five choices plus Automatic), or keep it fully automatic?

## How the work is split

1. I write the merged Codex prompt: the document's sections plus the points above, the existing prompt batch (Visual Director persona, anti-copy rules, object-repeat cap, expression presets, Claude writer option, click-to-edit boxes) referenced so the two do not collide.
2. Codex opens the PR. You share the link.
3. I inspect it against the checklist below, run the mocked tests, apply the database update, deploy the affected backend services, and check both screens in the preview on desktop and mobile in light and dark.
4. Muse rebuilds the Explainer worker.
5. One real video of your choice as the final proof, only with your go-ahead.

## My inspection checklist

- Every new automatic plan passes through the hook step; no path skips it (single-pass, chaptered, resumed draft, background worker, batched picture plans).
- No paid image, voice or video request can start while the gate is failed and not overridden.
- Retries are bounded and counted; an uncertain paid request is never re-sent.
- Minimums really override a high total.
- Opening length is measured in real spoken words, using the existing word counter.
- A user-edited opening is graded but never rewritten.
- Old drafts open, save and export exactly as before.
- Both screens match what is saved, including runners-up and failure reasons.
- Hook Check uses the finished video's real frames and real narration timing, and cannot trigger a re-render.

## Technical details

- New pure module `supabase/functions/_shared/hookIntelligence.ts`: strategy list, `HookSpec` type, weights, threshold, `scoreHook`, `gateHook` (minimums, banned openers, 5-second word budget via `countSpokenWords`, payoff-present check), `selectHook`. Mirrored for the worker the same way `formatArt.mjs` is, with a guard test.
- `generate-script/explainerWriter.ts`: new actions `story_hooks` (five candidates, strict JSON schema) and `story_hook_review` (critic). `story_outline` gains `openingHook`, `bridge`, `chapterHooks`, `openLoops`; `story_narration` and `story_chapter` (index 0) receive the approved spec and must open with its line. Strict schemas and local validation, as the outline already does.
- `_shared/visualDirector.ts` and `visual-director/index.ts`: optional `hook` input on `plan` and on `plan_batch` index 0; a shot-1 rule block in `visualDirectorSystem`; validation that shot 1 carries the approved first frame and motion. `generate-script/index.ts` scene planning prompts get the same first-scene rule per format.
- Storage: hook spec and plan-stage report inside `manuscript.story` (`story_draft`); a new nullable `hook_report` jsonb column on `explainer_exports` for the post-render check, written only by the service role through `explainer-bridge`. Both migration histories (Drizzle and Supabase) updated together, with the insert grant and schema reload; `validate_explainer_manuscript` extended only if scene-level keys are added.
- Draft fingerprint, autosave, submission and `projectVideo.ts` reconstruction updated together so the hook survives reopen, revert and "keep separate".
- Hook Check: `explainer-worker` extracts stills from the first 5 seconds after assembly (FFmpeg is already in the image), reads the saved word timeline, calls a vision review through the bridge, saves `hook_report`. New worker files added to both Docker COPY lists. A failed check never fails the export.
- UI: `HookQualityReport.tsx` and `HookCheck.tsx` under `src/components/explainer/`, wired into `FormatStudio.tsx` Script step and the finished-video view.
- Tests (all mocked, no paid calls): candidate selection, weights and minimums, over-length openings, banned openers, weak or delayed first picture, word-picture mismatch, missing payoff, bounded retries, locked openings, each video type's first-beat rule, chaptered and batched flows, old-draft compatibility, both screens.
