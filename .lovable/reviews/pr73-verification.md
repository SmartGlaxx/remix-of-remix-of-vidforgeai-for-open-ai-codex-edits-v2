# PR #73 deployment verification

- Merged source commit: b7d88dbb5be49ec712a870552f27c03585bd191a.
- Deployed character-film, character-film-worker and generate-script successfully, including shared imports; no migration or public publish.
- Preview loaded signed in as a disposable account with no page errors.
- Disposable persisted film IDs: d609a4b7-54f6-437f-adb2-a952d47d7359 and f5acdac3-5936-40e8-975e-2d89723902bc. Both were deleted through the live UI and verified absent in the database.
- Playback: local generated test-pattern media substituted at the signed-media response; video advanced beyond 0.72 seconds with 320px decoded width and was not paused. Download returned the same 77,074-byte fixture. Private production-media delivery was not exercised because authenticated accounts cannot upload finished film-media outputs, and the administrative upload tool returned unsupported application/octet-stream MIME. No storage permissions were changed.
- Retry: live failed-shot request returned confirmation required. Cancel sent no generation. Confirmed retry UI sent the same film ID with ack_uncertain=true; that dispatch was intercepted before worker execution. Actual retryFilm tests prove ready clips/request IDs stay untouched, save failures recover existing output, and failed generation is reset only after confirmation.
- Delete: real owner-scoped requests removed each disposable film; reusable uploaded PNG still existed after both deletes. It was removed separately only during test cleanup. Actual deleteFilm test also checks reusable narration is excluded from deletion.
- Whiteboard: all five dropdown hand canvases painted and appeared to the right of their labels in the 1145x639 viewport; screenshot inspected.
- Three-minute narration: actual generate-script handler with mocked provider accepts 360 spoken words and rejects 354 after its one repair attempt. No live model call was made.
- Regression suite: 297 passed, 8 opt-in skipped, no unhandled errors. Updated parent-component test isolation for the new history child; original reconciliation fixtures now use Illustrated format so the new Whiteboard-specific word floor is tested independently.
- No video generation, paid provider request, or publishing was initiated.
