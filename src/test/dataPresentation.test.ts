import {it,expect} from "vitest";
import {choosePresentation} from "../components/explainer/dataPresentation.mjs";
it("holds chart reuse until five minutes after its end and requires an editorial reason",()=>{
  const scene={chart:{type:"bar",title:"Income"},reprise_reason:"Compare the ending to the opening"};
  const history=[{family:"bar",variant:0,end:18}];
  expect(choosePresentation(scene,history,317).family).toBe("illustration");
  expect(choosePresentation(scene,history,318)).toMatchObject({family:"bar",variant:1});
  expect(choosePresentation({...scene,reprise_reason:""},history,400).family).toBe("illustration");
});
