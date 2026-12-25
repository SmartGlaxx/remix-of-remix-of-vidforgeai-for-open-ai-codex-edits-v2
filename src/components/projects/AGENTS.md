# Projects

- Saved work lives in one `story_projects` row per project (owner-scoped RLS); explainer type names stay in app code (`explainerTypes.ts`), not a database constraint, so new types need no migration.
- An explainer project's pages receive a `ProjectSlot` and save only their own slice of `state` through `slot.save`; `ProjectStudio` owns the merged state and the single autosave, because two pages writing whole-state copies wiped each other's progress.
- One Director film is open at a time: `DirectorProjects` loads its state into `ProjectProvider` (remounted on open) and saves later changes; the first persist after load is skipped so a stale device copy cannot overwrite the saved project.
- Story Frames clips keep their job and request IDs in the saved state and resume by polling, because resubmitting an in-flight clip after a reload pays twice.
- Character Animation captions are closed captions built in the browser (`closedCaptions.ts`: player track + SRT), not burned in; the stitch service contract is unchanged.
- Video-making pages render `ProjectNameGate` until a named project exists (Explainer without `?project=`, Director pages without an open film); Story Frames inside a Director film saves through the film's `storyFrames` state, so no page keeps unsaved scratch work.
- Anything that debounces project saves registers a flusher (`registerSaveFlusher`); sign-out awaits them and leaving the tab writes through `updateProjectOnLeave` (keepalive), because an ordinary request is cancelled when the page closes.
- An explainer project links its own video by ID in the `video` state slice (`ids`, plus a fingerprint of the draft it was made from) and reads only those IDs; exports have no project column, because clients may not update exports and kept versions must move a video between projects.
- A project always opens on Script (no saved step); a draft that changed since its video asks before moving on or generating, and a kept version becomes a new project through `createVersion` (`name-2`).
- Exports no project links yet are offered on Projects (`EarlierVideos`) to open as a project; the format-wide list in `FormatStudio` remains only for the project-less studio used by tests.
