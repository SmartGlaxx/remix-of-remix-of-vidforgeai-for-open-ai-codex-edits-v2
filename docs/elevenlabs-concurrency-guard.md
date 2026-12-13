# ElevenLabs concurrency guard verification

## Behavior

- Every generate-speech synthesis, including private Character Animation scene narration and public explainer narration, acquires one of two account-wide database leases before contacting ElevenLabs.
- The leases coordinate separate Edge Function instances and separate films. Video-render parallelism is unchanged.
- Excess requests poll for a free slot for up to 120 seconds. Slots expire after 90 seconds if a function cannot release one.
- Only an explicit ElevenLabs HTTP 429 is retried, after 2, 5 and 12 seconds (or a bounded longer Retry-After). The slot is released before each delay.
- Network errors and non-429 provider responses are never automatically repeated because their paid outcome can be uncertain.
- Queue failure stops the request before provider contact. Existing recordings and drafts are not modified.

## Offline checks

- Six independent callers sharing the same two-slot coordination service produced a measured peak of two simultaneous mocked provider requests; all six completed and all leases were released.
- Explicit 429 tests verify one retry and the complete four-attempt maximum with 2s/5s/12s delays.
- HTTP 401, HTTP 500 and a dropped connection each execute exactly once and release the lease.
- Actual generate-speech handler tests verify that queue failure prevents provider contact.
- Full suite: 463 passed, 8 opt-in live tests skipped. Latest preview build: OK.

## Live no-generation checks

- Applied `0032_elevenlabs_speech_concurrency.sql` and `0033_elevenlabs_release_integer_slot.sql`.
- Live queue probe returned first slot 0, second slot 1, third slot null; after release, slot 0 was reused and both temporary claims were cleaned up.
- Deployed generate-speech bundle SHA-256: `3a8f684a342e4ee5c7fea51dc04ad0e5b7fb598f9a1706d4998e861be7d4083d`.
- Deployed list_voices returned HTTP 200 and the account catalog. No speech synthesis, video generation, paid retry, saved-audio rewrite, or frontend publish was performed.
