import {expect,it} from "vitest";
import {sceneArtPrompt,formatArt,whiteboardForeground} from "../components/explainer/formatArt.mjs";
import { singleFramePrompt } from "../../supabase/functions/_shared/videoFrameComposition";
import {compileExposureSheet} from "../components/explainer/exposureSheet";
it("carries the same cast and set into each shot without coloring silhouette subjects",()=>{
  for(const shot of ["arrives","leaves"]){
    const prompt=sceneArtPrompt("silhouette",formatArt.silhouette,"tan skin teal sweater",{world:"round hat, arched doorway"},shot);
    expect(prompt).toContain("solid black foreground");
    expect(prompt).toContain("round hat, arched doorway");
    expect(prompt).not.toContain("tan skin");
  }
});
it("holds each hand-drawn pose for its scheduled exposure including the last frame",()=>{
  const sheet=compileExposureSheet([{cel:"anticipation",frames:4},{cel:"contact",frames:1},{cel:"recovery",frames:3}]);
  expect([0,3,4,5,8].map(frame=>sheet.celAt(frame/24))).toEqual(["anticipation","anticipation","contact","recovery","recovery"]);
});

import { referenceOptions, usesArtReference } from "../components/explainer/formatArt.mjs";
import { shadowInterior } from "../components/explainer/silhouettePlate";
it("uses the same first picture on cuts and retakes; comic panels forbid even blank balloons",()=>{
  const scenes = [{image:"anchor"}, {image:"later"}];
  expect(referenceOptions("comic",scenes)).toEqual({reference_image_url:"anchor"});
  expect(referenceOptions("data",scenes)).toEqual({});
  expect(sceneArtPrompt("comic",formatArt.comic,"",{style:"hyperreal photograph"},"walk"))
    .toContain("No speech bubbles");
  expect(sceneArtPrompt("illustrated",formatArt.illustrated,"",{style:"hyperreal photograph"},"walk"))
    .not.toContain("hyperreal photograph");
});
it("flattens a bright patch enclosed by the shadow contour and keeps the sky",()=>{
  const pixels=new Uint8ClampedArray(5*5*4).fill(255);
  for(const i of [6,7,8,11,13,16,17,18]) pixels.fill(0,i*4,i*4+3);
  const outside=shadowInterior(pixels,5,5);
  expect(outside[12]).toBe(0);
  expect(outside[0]).toBe(1);
});

it("gives whiteboard art a pure-white clipart prompt without reusing production scenery", () => {
  const prompt = sceneArtPrompt("whiteboard", "Use closed dark outlines.", "Presenter in a studio",
    { style: "cinematic outdoor lighting", world: "historical rural settlement at dawn" },
    "Illustrated dirt road. Setting: Valley under a blue sky. Subject: Three elders in patterned robes around a campfire.");
  expect(prompt).toContain("pure blank white background (#FFFFFF)");
  expect(prompt).toContain("Three elders in patterned robes around a campfire");
  expect(prompt).not.toMatch(/full-bleed|cinematic outdoor lighting|historical rural settlement|Valley under a blue sky|Presenter in a studio|Illustrated dirt road/i);
});

it.each([
  ["Single isolated hand drawing a coin jar with stylized coins stacking inside", "coin jar with stylized coins stacking inside"],
  ["Hand sketching a simplified house shape with a dollar sign symbol next to it", "simplified house shape with a dollar sign symbol next to it"],
  ["Hand illustrating a large play button icon paired with stacked lesson cards", "large play button icon paired with stacked lesson cards"],
])("removes the production artist from saved whiteboard notes: %s", (shot, artwork) => {
  expect(whiteboardForeground(shot)).toBe(artwork);
  for (const prompt of [sceneArtPrompt("whiteboard", "", "", {}, shot), singleFramePrompt(shot, true)]) {
    expect(prompt).toContain(artwork);
    expect(prompt).not.toMatch(/hand (drawing|sketching|illustrating)/i);
  }
  expect(singleFramePrompt(shot)).toContain(shot);
});

it("keeps natural character hands while excluding the animated production hand from image requests", () => {
  const shot = "A teacher holds a coin jar in her hands beside a child raising his hand.";
  expect(whiteboardForeground(shot)).toBe(shot);
  const prompt = singleFramePrompt(shot, true);
  expect(prompt).toContain(shot);
  expect(prompt).toContain("Do not depict an artist drawing it, a drawing hand or arm, or a drawing pen or marker");
});

it("keeps the shared whiteboard wording neutral for a photo preset", () => {
  const art = sceneArtPrompt("whiteboard", "", "", {}, "A magnifying glass", "editorial-photo");
  const prompt = singleFramePrompt(art, true);
  expect(prompt).toContain("Studio cutout editorial photography");
  expect(prompt).toContain("Preserve the requested medium");
  expect(prompt).not.toMatch(/whiteboard illustration|every drawing|separate drawings|closed dark outlines/i);
});


it("anchors recurring Whiteboard leads while leaving object-only shots and saved drafts independent", () => {
  const scenes = [
    { image: "lead-picture", whiteboardAction: "Lifts one end of the beam" },
    { whiteboardAction: null },
    { whiteboardAction: "Moves the fulcrum closer to the load" },
  ];
  expect(usesArtReference("whiteboard", scenes)).toBe(true);
  expect(referenceOptions("whiteboard", scenes, 0)).toEqual({});
  expect(referenceOptions("whiteboard", scenes, 1)).toEqual({});
  expect(referenceOptions("whiteboard", scenes, 2)).toEqual({ reference_image_url: "lead-picture" });
  expect(usesArtReference("whiteboard", [{ image: "saved-legacy" }])).toBe(false);
});

it("does not carry the opening face onto other people or groups", () => {
  const shot = (type:string) => ({whiteboardAction:"A visible pose",direction:{before:`[${type} · contact · wide] frozen pose`}});
  const scenes=[{...shot("recurring"),image:"first"},shot("person"),shot("group"),shot("recurring")];
  expect(referenceOptions("whiteboard",scenes,1)).toEqual({});
  expect(referenceOptions("whiteboard",scenes,2)).toEqual({});
  expect(referenceOptions("whiteboard",scenes,3)).toEqual({reference_image_url:"first"});
  expect(usesArtReference("whiteboard",[shot("person")])).toBe(false);
});
