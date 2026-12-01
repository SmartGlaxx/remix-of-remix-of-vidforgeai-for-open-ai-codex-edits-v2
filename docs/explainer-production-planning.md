# Explainer production planning

## Verified scope

FormatStudio exposes eight formats. Seven submit an explainer_exports job. Character Animation uses its own film planner, stored scene records, board references, LTX shots and chapter assembly. The shared generate-script endpoint selects the new contract for explainerBrief or characterScript requests. The dashboard script request still uses its existing sections contract.

| Format | Planned and executable today | Limits |
|---|---|---|
| Character Animation | Script from the creative brief; stage anticipation, action, gaze, reaction and settle within the existing 2–10 second shot budget. Reuse the observed opening, cast, prop and location records across chapters. | Depends on generated performance. Multiple-speaker lip-sync and long-form acting quality unverified. |
| Whiteboard / Hand Reveal | Stage cause and consequence spatially; trace actual ink across, down or outward from an authored origin. | Raster-derived pen paths, no semantic vector layers. |
| Illustrated Stories | Establish a location, inspect a clue or pull back for a reveal. Specify subject, focal point and prior state for recurring places. | One painted plate; no articulated motion. |
| Motion Comics | Generate a setup panel and its response. Vary panel proportions and time the second panel as an exchange, reaction or discovery. | Two panels; no automatic speech balloons. |
| Silhouette Animation | Direct profiles, distance and negative space in stable lighting. Execute focal travel or a pullback. | Camera moves over art; articulated silhouette acting needs layered assets or generated clips. |
| Paper Cutout | Compose overlapping paper shapes with consistent light; choose a still tableau, stepped slide or stepped lift. | The worker transforms one plate; independent joints and layers need separate assets. |
| Motion Graphics | Locate an object, connect two locations or isolate a region with a drawn frame. Position artwork and cues from normalized coordinates. | Alignment with generated art remains approximate. |
| Data Animation | Retain chart validation, cumulative operations, cue timing and presentation history. Integrate data beats with the production bible. | Supplied figures and illustrative assumptions require editorial verification; no independent source retrieval. |
| Kinetic Typography | Future | Requires text shaping, timed words and choreography. |
| Maps and Timelines | Future | Requires grounded coordinates, route and date geometry. |
| Scientific and Technical | Future | Requires validated subject diagrams and annotated layer assets. |
| 2.5D Parallax | Future | Requires mattes, depth layers, fill behind occlusions and camera compositing. |
| Frame-by-Frame | Future | Requires consistent cels, exposures and in-between generation. |
| 3D Animation | Future | Requires models, rigs, lighting and a scene renderer. |
| Stop Motion | Future | Requires pose sequences and controlled exposure timing. |
| Rotoscoping | Future | Requires licensed footage, tracked masks and temporally consistent stylization. |

## From topic to export

The worker requests the exact remaining scene count, at most six per batch. The first response supplies a production bible with genre, language, audience, artistic style, cast/world and complete arc. Each scene specifies purpose, stable subject and location, opening and resulting state, normalized focus and destination, treatment, relative duration and sound. The worker saves these records before requesting assets. Resumed chapters rebuild the bible, recent treatments, cast voices and the last known state for each recent subject/location pair. The original topic stays separate from production metadata.

The planner uses the genre to select staging and pacing. Fiction can plan a withheld clue or a reaction without asserting external facts. A factual script is directed to use supplied facts and explicit assumptions. Image requests receive world/style and beat state. The browser renderer consumes actual drawing and camera parameters. A silent beat skips TTS and uses a silent buffer of its allocated duration. A spoken beat follows the recorded audio duration. Dialogue can assign one supported voice per speaker per beat; ordinary narration uses the creator's selection. The worker saves all scene assets through the existing operation ledger. Existing jobs lacking direction retain the legacy playback path.

Schema validation rejects invalid coordinates, inconsistent silent/spoken cues, missing production state, and duplicate compositions without a reason. One bounded text-plan repair precedes asset generation. Treatment selection considers recent related shots across approximately five planned minutes; deliberate returns are allowed. Final assembly inspects the encoded streams, dimensions and A/V duration alignment before upload.

## Verification and limits

Run `npm test`, `npm run build`, and `node scripts/check-explainer-planner.mjs`. The latter calls the actual edge handler with fourteen different requests and mocked model replies. It checks dispatch and validation, not the quality of a live model's writing. To exercise seven worker renderers with deterministic offline plates, run `python scripts/proof-explainer-planning.py <output-directory>` with Playwright and FFmpeg installed. Set CHROMIUM_PATH to override the browser executable.

The release requires a frontend build, deployment of generate-script and the Character Film worker containing filmPreparationRuntime, and a Railway Docker rebuild. No schema changes or new service credentials. Deploy the planner before the new Railway image. Saved exports retain their existing media.

The proof clips use local test art and silence. Live AI planning, reference likeness, music-driven timing, fact verification, independent foreground animation, semantic footage inspection, non-landscape composition, exact spoken runtimes, project-to-project continuity and episode-scale editorial quality still require further capability or acceptance testing. The worker does not synthesize ambient audio, music or Foley. The production bible describes recurring assets in text; image identity in the seven worker formats is not guaranteed by an image-reference binding.

### Production references

- Animation Mentor, Staging and Anticipation — readable poses, focus, and anticipation before a change of state. https://www.animationmentor.com/blog/staging-the-12-basic-principles-of-animation/
- Adobe, How to Make a Storyboard — recording composition and action across sequential panels. https://www.adobe.com/uk/acrobat/resources/how-to-make-a-storyboard.html
- UK Office for National Statistics, Choosing a Chart Type — choose the graphic from the comparison the audience needs to make. https://service-manual.ons.gov.uk/data-visualisation/chart-types/choosing-a-chart-type
