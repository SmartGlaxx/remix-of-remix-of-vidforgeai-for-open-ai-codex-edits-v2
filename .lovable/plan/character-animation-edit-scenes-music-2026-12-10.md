# Character Animation: Edit scenes & music

1. **Add a Character Animation editor**
   - Show **Edit scenes & music** for finished films in the preview and Your videos.
   - Select a shot, preview its current clip, enter replacement direction, and explicitly confirm the estimated paid retake before rendering.
   - Review the replacement beside the current clip, then accept or discard it without losing the original.
   - Browse, play, download, and restore earlier accepted takes without rendering again.

2. **Add optional background music**
   - Upload MP3, WAV, or M4A up to 30 MB into owner-scoped private storage.
   - Add, replace, or remove music and reassemble from saved clips with the existing narration, native audio, ducking, and 0.35 music-volume settings.
   - Keep the current finished MP4 available while an updated version is assembled.

3. **Make editing durable and non-destructive**
   - Add an owner-readable take-history table; only server functions may create or change takes.
   - Process retakes through the existing animation worker with unique request IDs, reconciling existing jobs instead of blindly resubmitting uncertain paid requests.
   - Accepting/restoring a take invalidates only the affected chapter and final assembly, preserving prior media and all narration timing.
   - Extend cleanup so deleting a film also removes its owned retake outputs and music.

4. **Verify and deploy**
   - Add focused tests for paid-retake confirmation, candidate acceptance/discard/restore, music validation, soundtrack stitching, and preservation of existing clips.
   - Run the relevant Character Animation suites, apply the database migration, deploy the film API/worker, and verify the signed-in Preview without starting a paid render.

## Technical notes
- Reuse `character-animation`, `filmAnimationRequest`, `filmServices.animate`, and `stitchEnvelope`; no new rendering provider.
- Apply music only to the final deliverable (or the sole chapter), never independently to every chapter.
- Existing saved films and legacy chained drafts remain readable; legacy chained-shot retakes stay unavailable rather than bypassing their continuity contract.
