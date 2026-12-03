import {expect,it} from "vitest";
import {sceneArtPrompt,formatArt} from "../components/explainer/formatArt.mjs";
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
