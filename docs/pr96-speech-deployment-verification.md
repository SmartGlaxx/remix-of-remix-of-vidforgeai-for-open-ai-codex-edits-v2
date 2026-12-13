# PR #96 speech deployment verification

## Source and deployment

Merged PR #96 source commit: `8b360e57e6a87f6ad548e05a0b482d8a0e4e9652` (implementation `95f08e6`, test compatibility `f0893cb`). Function source has not been changed in this deployment task.

Both deployments succeeded. Submitted bundle fingerprints:

- generate-script: `1e082d72097a3433f0e61bd52584575024d5b3eb4637072deb94c85c3cdc4d0f`
- generate-speech: `e93357eb9bd49bb9ea7e3d3eb1de7549d57669a907295e5e6c0c80d5d00835c8`

These identify submitted files/settings, not independently retrieved remote source or numeric deployment versions.

## Mock verification

`bun run test -- src/test/elevenlabsSpeech.test.ts src/test/explainerSceneDirection.test.ts src/test/pyaiNarration.test.ts --maxWorkers=2`: 50 tests passed.

The added actual-handler test supplies provider `elevenlabs` to generate-script, checks the performance instructions and unchanged tagged narration, then sends that narration with voice `eleven_Voice123` to generate-speech. Provider and storage are fully mocked. It verifies the v3 request, retained sigh cue, format query, speech bucket selection and one save. No real provider calls or storage writes occur in the tests.

## Storage and secret

`ELEVENLABS_API_KEY` is already configured; its value was not read, printed or replaced. No ElevenLabs connector is linked. Existing manual secret configuration is preserved as requested.

`supabase/migrations/20261213000000_elevenlabs_speech_bucket.sql` only inserts a public `speech` bucket. Lovable Cloud requires bucket creation through its storage tool, not migration SQL. The tool returned `public_buckets_blocked`; a live bucket query confirmed `speech` did not exist before creation. No migration was recorded and no SQL bypass or private-bucket replacement was attempted.

A workspace owner/admin must allow public buckets in workspace Settings → Privacy & Security. Speech delivery via this PR's public storage contract remains blocked until that setting is changed and the bucket is created.

## Boundaries

No paid generation, regeneration, worker warm-up, endpoint allocation changes, speech picker changes or existing asset/job modifications. The owner approved one paid planner request and one ElevenLabs synthesis of up to 10 seconds, with no video generation or paid retries. A readiness recheck still found no speech bucket, so the approved test remains held until public speech storage is enabled and created. This deployment does not establish ElevenLabs account permissions, credits or voice/model availability.

## Live no-charge validation

Deployed generate-script rejected an empty request with HTTP 400 and the expected missing-topic message. Deployed generate-speech accepted the ElevenLabs route and rejected an empty voice ID with its expected validation message before synthesis or storage. These checks establish live validation, not successful paid speech generation.
