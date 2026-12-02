# Explainer Studio format plans 9–16

All plans receive the same genre, audience, language, arc, cast and location state. Each scene must name the change the audience sees, its audio cue, and its consequence for the next scene. These formats describe the visual method and accept fiction, documentary, tutorials or silent storytelling where their renderer can carry it. The plan cannot claim a format is available until its operations execute and an export passes playback review.

## 9. Kinetic Typography — implemented in this batch

The planner selects a short contiguous phrase spoken in the scene and quotes it exactly in `typography.text`. It chooses phrase reveal, word stack or contrasting words based on emphasis, rhythm or argument. Spoken timing controls when each word appears. The renderer shapes the words at readable size over quiet artwork and uses a distinct accent on the newest word. The production bible preserves language, spelling and typography style across scenes. The current Kokoro audio gives scene duration, while within-scene pacing is proportional to words. Word alignment from the actual speech is needed for exact syllable hits and music-driven visuals.

## 10. Maps and Timelines — implemented in this batch

The planner selects a route, place reveal or chronology. Each scene returns two to eight ordered `{label,x,y}` points in normalized canvas coordinates. A route draws toward the next point, and a timeline reveals successive dated events. Place names, dates and locations must be supported by the supplied brief or factual source. The generated backdrop contains no text. The renderer adds the labels itself. The production bible tracks locations and chronology between chapters. Geographic accuracy depends on a validated base map and geocoding, which this batch does not supply. Production use of historical claims needs source verification before export.

## 11. Scientific and Technical — planned, renderer pending

The planner needs a claim and evidence record, stable part identifiers, scale and physical constraints, a cutaway layer order, and the causal sequence. A cell division should track original and daughter cells, while a machine teardown should preserve part connectivity. Explanatory labels must attach to exact parts; uncertainty needs a visual qualifier. Operations would include assemble, isolate, cutaway, flow and measure with timed cues. An export gate must compare every label and numerical unit with the source. This needs controlled vector layers or validated 3D diagrams, plus factual source retrieval. A generated background alone cannot satisfy the cutaway operations.

## 12. 2.5D Parallax — planned, renderer pending

The planner describes a depth stack for each scene with foreground occluders, subject, middle ground and background, plus intended camera path and reveal. It must preserve subject silhouette, occlusion order and screen direction across cuts. The renderer needs separate transparent image planes, masks, content behind moving occluders, and a camera transform constrained by exposed edges. A single flattened picture cannot supply these assets. Preview validation should detect gaps and incorrect overlap when the camera moves.

## 13. Frame-by-Frame — planned, renderer pending

Plan key poses, anticipation, contacts, holds, spacing, smear and recovery by exposure count. Track character model sheets and object ownership across frames. Dialogue requires timed mouth shapes. Execution needs a consistent cel sequence, in-between generation, onion-skin review and a frame-accurate compositing pipeline. Review should catch limb detachment, drifting facial proportions and dropped frames. No existing Ken Burns path qualifies as frame animation.

## 14. 3D Animation — planned, renderer pending

Plan reusable rigs, mesh and material references, scene units, blocking, camera, lighting, animation curves and render passes. Maintain persistent character and environment assets across shots, with collision and camera checks. Execution needs a 3D runtime or render service plus rigged assets. A moving 2D image does not meet this contract. QA must inspect clipping, deformation, continuity and render time.

## 15. Stop Motion — planned, renderer pending

Plan physical sets, puppet joints, pose increments, exposure cadence, contact points, shadows and intentional hand-made imperfections. Reuse the same puppet and miniature environment across takes. Rendering needs consistently lit pose frames with controlled stepped timing; scene edits must invalidate only affected frames. QA should reject shape drift and flicker beyond the chosen aesthetic.

## 16. Rotoscoping — planned, renderer pending

Plan the underlying live-action performance, footage rights, shot boundaries, tracking points, masks and art treatment. Each stylized frame must follow tracked motion and preserve identity, color and edge continuity. Execution needs footage ingest, frame extraction, optical tracking, temporal stylization and compositing. The present explainer worker lacks this input and renderer. Rights and privacy checks belong with footage upload.
