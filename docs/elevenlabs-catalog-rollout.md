# ElevenLabs catalog rollout

Source baseline: `aae3569`, including merged `c9ed82b` / PR #97. This rollout adds the 30-voice balanced catalog and explicit voice-list permission diagnostics.

## Completed

- Applied the voice migration through `0031_apply_elevenlabs_voice_default.sql`; the migration service also applied the pending `0030` entry. Live voice default is `eleven_default`. Legacy IDs remain accepted; saved recordings were not changed.
- Deployed generate-speech, generate-script, character-film, character-film-worker, explainer-edit and runpod-gateway.
- Verified existing public `tts-audio` bucket and the mocked public-storage fallback. No speech bucket was created.
- Catalog rules retain all voices for small catalogs, reserve 15 slots per gender for large catalogs and fill shortages from remaining account voices. No fabricated IDs are inserted.
- Signed-in Character Animation picker loads without page errors and exposes the live catalog failure. No generation actions were clicked.

## Deployment fingerprints

The deployment tool reports submitted-source fingerprints, not independent remote source readback:

- generate-script: `962420439bb3b76314feb0439bb510a864fdc1b560b6a02f7b797ccc24f5217f`
- character-film: `5b97c8f78e187e9956d122bede81608df26fb99147cb8be3229e61e7e04da655`
- character-film-worker: `3eac501c4116fab95ce89919b287fa9bb16bde4d89166d47279280e36b871c6b`
- explainer-edit: `baed220fe9f745300918d318fcb0fc97bc462a944ee2d73a21919ec475df14e8`
- runpod-gateway: `00537cd3232f22eb0afd3e57fdfafb632e9a56434301896d54c3eb2382fc8e8d`

generate-speech final fingerprint: `30e0e14132792d108eb951265371bca3bdba42e4fcc434f6f0f6559b8706d641`.

Final checks: 456 tests passed, 8 opt-in tests skipped, latest build OK. The final signed-in browser check confirmed the explicit Voices Read message and no page errors. The live constraint accepts ElevenLabs and legacy IDs.

## Live account verification and publishing

The owner replaced ELEVENLABS_API_KEY through the secure secret form. The live catalog request now succeeds and returns 23 account-available voices; because the catalog is below 30, every voice is shown. The signed-in Whiteboard and Character Animation pickers each show the default plus all 23 voices, with no permission message or page errors. No generation action was clicked.

ELEVENLABS_VOICE_ID is set to the account-verified Sarah voice (`EXAVITQu4vr4xnSDxMaL`, shown as “Sarah - Mature, Reassuring, Confident”). The secret listing confirms both ElevenLabs settings exist without exposing their values. Existing public `tts-audio` remains the narration-storage fallback; saved recordings are unchanged.

Publishing was requested for https://framebound-story-forge.lovable.app after these checks, and the site subsequently returned HTTP 200 with the Capscify title. That confirms reachability, not independent deployed-version readback. No paid synthesis, planner request or video generation ran; actual synthesis and public audio playback remain untested.