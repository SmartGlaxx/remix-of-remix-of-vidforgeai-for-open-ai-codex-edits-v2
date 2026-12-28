# Hook Intelligence for Capscify

This replaces the earlier plan and folds in all three of your decisions.

## What exists today

- The narration writer asks the outline for "a specific hook" in one free-text field and tells short scripts to "start with a clear opening". Chapter 1 has no opening rule.
- The Visual Director has no hook rule; its rules cover continuity, object tracking and motion.
- Nothing scores an opening, and no screen reports on it.

## Your decisions

1. A failed opening is retried up to 5 times. If it still fails, writing continues and you are told the opening failed the hook check and is likely weak. Nothing blocks the video.
2. The Hook Check runs after every new video, and each hook is judged by its position and job in the video, not all against the opening's standard.
3. The planner always picks the best-fitting hook style automatically, and you can change it to another afterwards.

## How it works

```text
Brief, audience, video type, length
        |
        v
Hook Intelligence (text only, before anything paid)
  5 competing openings -> separate critic scores them -> best one chosen
  fails the check?  retry, up to 5 times
        |
        v
Chosen hook saved with the draft (passed, or marked "likely weak")
   |                          |
   v                          v
Narration writer         Visual Director
(opening line fixed)     (first picture + 5-second beats fixed)
        |
        v
Hook Quality Report on the Script step (you can change the style here)
        |
        v
Video made (never blocked by a weak hook)
        |
        v
Hook Check on the finished video (every hook point, judged by its role)
```

## 1. One shared hook, chosen before writing

- A library of 27 hook strategies. The planner picks what suits the topic, audience and video type, and avoids the strategies you used most recently.
- Five candidates per video. Each one pairs the exact opening words with the first picture, what changes on screen second by second, the question it plants, the payoff it promises and where that payoff lands.
- Words and pictures are judged as a pair, by a separate critic so the writer never marks its own work.

## 2. Scoring

- Eight criteria: immediate attention 20, curiosity 20, visual impact 15, audience relevance 10, words-and-picture fit 10, clarity 10, originality 5, truthfulness and payoff 10.
- Pass mark 85 out of 100, kept as one adjustable number. Attention, clarity and truthfulness each need at least 70; a high total cannot hide a failure in one of them.
- Checks the app does itself, with no AI request: the opening words fit 5 seconds at real narration pace (about 11 to 13 words); no banned openers ("Welcome", "In this video", a bare "Have you ever wondered", like-and-subscribe); the first picture is not an empty establishing shot, title card, logo or static pose; the promised payoff appears later in the script.
- Bands: 95+ Exceptional, 90 to 94 Excellent, 85 to 89 Approved, 75 to 84 Needs revision, under 75 Rejected.

## 3. When an opening fails

- Up to 5 retries, each using the critic's notes, alternating between rewriting the best candidate and writing a fresh set.
- After the fifth failure the best-scoring opening is kept and marked "likely weak". Narration, scene planning and video production carry on as normal.
- You see a warning on the Hook Quality Report and a one-time notice: "This opening failed the hook check after 5 tries and is likely weak", with the failed checks listed and optional "Rewrite hook" and "Edit it myself" actions.
- Worst case is 12 small text requests. No picture, voice or video is ever made for a rejected opening.

## 4. Narration writer

- The chosen opening line becomes the fixed first sentence of the script, for short scripts and for Chapter 1 of long ones.
- The outline also plans a bridge for seconds 5 to 15, a hook at each chapter handoff, open loops with the place each is closed, and the final payoff. No fake suspense, repeated cliffhangers or unsupported statistics.
- Long scripts decide the hook once; later chapters cost nothing extra.

## 5. Visual Director

- Shot 1 follows the chosen first picture and timed beats, with movement from the first second. It must add meaning to the words rather than illustrate them literally.
- Each video type gets its own first-beat rule: whiteboard opens on a partly drawn or instantly revealed hero drawing instead of slowly sketching a generic figure; character and stick-figure films open on a strong pose mid-action; data videos open on a readable, verified contrast.
- No arbitrary zooms, flashing or rapid cuts.

## 6. Hook Quality Report (before the video is made)

On the Script step, beside the manuscript:
- Overall score and band, eight bars each with a one-line reason.
- The chosen opening line and first picture, and the hook style by name.
- "Change hook style": the four runners-up first (already scored, switching is instant and free), then the rest of the library (one new opening is written and scored for that style).
- Changing the hook replaces only the opening line and the first scene guide. If audio or pictures already exist for that scene, the app tells you they need regenerating and waits for you; it never regenerates paid work on its own.
- A style you choose is still graded and flagged if weak, never blocked or switched back.
- A fixed note: scores are editorial judgement, not a prediction of views.

## 7. Hook Check (after the video is made)

Runs automatically on every new video and reviews each hook point against its own job:

| Point | What it is judged on |
| --- | --- |
| Opening, 0 to 5 s | Attention, curiosity, planned first picture on frame 1, planned change visible, opening line finished inside 5 s; full regrade beside the planned score |
| Bridge, 5 to 15 s | Keeps the question open and gives a reason to stay; not judged on shock |
| Chapter handoffs | Last line and picture point forward to the next chapter |
| Open loops | Each one is actually closed where planned |
| Payoff | The ending delivers what the opening promised |

- For each point it takes a few stills from the finished video and the words actually spoken there.
- The screen shows a timeline of the points, each with its stills, the spoken words underneath, and "pass" or "weak" with the reason.
- It only advises. It never delays delivery, re-renders or spends on regeneration; "Regenerate this scene" just opens the existing scene editor.
- Short videos with no chapters check only the opening, bridge and payoff. Stills per point are capped so long videos stay affordable.

## 8. Your own openings

If you write or edit the opening line or first scene guide yourself, the app grades it and flags weaknesses but never rewrites it.

## 9. Scope

- Phase 1: all 13 Explainer Studio video types, including long chaptered scripts, resumed drafts and background drafting.
- Phase 2: Story Frames / Director picture planning and Character Animation.
- Later, not in this build: learning from real audience retention.
- Saved drafts and finished videos are untouched; they show "No hook report" until re-drafted.

## 10. Steps

1. On approval I give you one complete Codex prompt (a single text, no separate amendments) to paste with the OpenAI document.
2. Codex opens the PR and you send me the link.
3. I inspect it against the checklist, run the mocked tests, apply the database update, deploy the backend services, and check both screens on desktop and mobile in light and dark.
4. Muse rebuilds the Explainer worker.
5. One real video as final proof, only with your go-ahead.

## My inspection checklist

- Every new automatic plan goes through the hook step on every path.
- Exactly 5 retries at most, and a weak hook never blocks writing or Generate video.
- The warning appears for weak openings and not for passing ones.
- Minimums override a high total; opening length uses real spoken words.
- Each hook point is graded only on its own role.
- Switching to a runner-up makes no request; a new style makes two.
- Changing the hook never regenerates paid work automatically.
- User-written openings are graded, never rewritten.
- Old drafts open, save and export as before.
- Hook Check cannot fail, delay or re-render a video.

## Technical details

- Shared pure module `supabase/functions/_shared/hookIntelligence.ts`: strategies, `HookSpec`, weights, `HOOK_PASS_SCORE = 85`, `HOOK_MINIMUM = 70`, `HOOK_MAX_RETRIES = 5`, `HOOK_ROLE_RULES`, `scoreHook`, `gateHook`, `selectHook`, `hookBand`. Mirrored for the worker like `formatArt.mjs`, with a guard test.
- `generate-script/explainerWriter.ts`: new `story_hooks` and `story_hook_review` actions with strict schemas; `story_outline` gains `openingHook`, `bridge`, `chapterHooks`, `openLoops`; `story_narration` and chapter 0 must open with the chosen line. Spec carries `status: "passed" | "weak"` and `strategySource: "auto" | "user"`.
- `_shared/visualDirector.ts`, `visual-director/index.ts`, `generate-script/index.ts`: optional `hook` input for the plan and batch 0, shot-1 rule block, per-format first-beat rules, shot-1 validation.
- Storage: spec, candidates and report inside `manuscript.story` (`story_draft`); new nullable `hook_report jsonb` on `explainer_exports`, written only by the service role through `explainer-bridge`; both migration histories updated with grants and a schema reload.
- Draft autosave, fingerprint, submission and `projectVideo.ts` updated together.
- `explainer-worker`: FFmpeg stills per hook window, saved word timeline, vision review via the bridge; new files added to both Docker COPY lists.
- UI: `HookQualityReport.tsx` and `HookCheck.tsx` in `src/components/explainer/`, wired into `FormatStudio.tsx`.
- All tests mocked; no paid calls.
