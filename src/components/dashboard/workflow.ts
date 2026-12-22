/** One video workflow for every film: each step has a main page, and the deeper director tools open from inside the step they belong to. */
export type StagePage = { id: string; label: string; advanced?: boolean };
export type Stage = { id: string; label: string; hint: string; pages: StagePage[] };

export const stages: Stage[] = [
  { id: "script", label: "Script", hint: "Write the words", pages: [{ id: "script", label: "Screenplay" }, { id: "story-canvas", label: "Story Canvas", advanced: true }] },
  { id: "visuals", label: "Visuals", hint: "Plan the pictures", pages: [{ id: "storyboard", label: "Storyboard" }, { id: "story-frames", label: "Story Frames", advanced: true }] },
  { id: "generate", label: "Generate", hint: "Make the shots", pages: [{ id: "director", label: "Director" }, { id: "shot-lab", label: "Shot Lab", advanced: true }] },
  { id: "edit", label: "Edit", hint: "Assemble the film", pages: [{ id: "final-cut", label: "Final cut" }, { id: "music", label: "Music" }] },
  { id: "export", label: "Export", hint: "Deliver it", pages: [{ id: "export", label: "Export" }] },
];

export const stagePath = (stage: Stage) => `/dashboard/${stage.pages[0].id}`;
export const stageOf = (pageId?: string) => stages.find((stage) => stage.pages.some((page) => page.id === pageId));
export const nextStage = (stage: Stage) => stages[stages.indexOf(stage) + 1];
export const advancedTools = stages.flatMap((stage) => stage.pages.filter((page) => page.advanced || page.id === "music"));
