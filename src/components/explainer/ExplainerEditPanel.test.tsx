import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import ExplainerEditPanel, { type EditableExport } from "./ExplainerEditPanel";

const mocks=vi.hoisted(()=>({invoke:vi.fn(),upload:vi.fn(),sign:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{
  functions:{invoke:mocks.invoke},
  storage:{from:()=>({upload:mocks.upload,createSignedUrl:mocks.sign})},
}}));
const owner="64d11fba-17f2-44ea-b78d-98d3fa0c3f07";
const id="88d1a1d7-ccf8-42fc-9a95-e024084ceec4";
const base:EditableExport={id,seconds:30,state:"done",output_path:`${owner}/${id}/final.mp4`,scenes:[{label:"Opening",line:"Hello",clip_path:`${owner}/${id}/scene-0.mp4`}],edit_request:null};

beforeEach(()=>{
  vi.clearAllMocks();
  mocks.sign.mockImplementation(async path=>({data:{signedUrl:"https://example.test/"+path}}));
  mocks.upload.mockResolvedValue({error:null});
  mocks.invoke.mockResolvedValue({data:{ok:true},error:null});
});

it("requests a replacement for only the selected scene and keeps the original playable",async()=>{
  render(<ExplainerEditPanel job={base} onChanged={vi.fn()}/>);
  expect(await screen.findByText("In the film")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Direction for the replacement"),{target:{value:"Show the lighthouse at dusk"}});
  fireEvent.click(screen.getByRole("button",{name:"Regenerate this scene"}));
  await waitFor(()=>expect(mocks.invoke).toHaveBeenCalledWith("explainer-edit",{body:expect.objectContaining({action:"retake",export_id:id,index:0,prompt:"Show the lighthouse at dusk"})}));
  expect(screen.getByText("In the film")).toBeInTheDocument();
});

it("reviews a candidate before accepting or discarding it",async()=>{
  const candidate=`${owner}/${id}/scene-0-take-39bbf038-15d0-45cc-bb50-09159a1ced38.mp4`;
  render(<ExplainerEditPanel job={{...base,edit_request:{kind:"retake",stage:"ready",index:0,candidate_path:candidate}}} onChanged={vi.fn()}/>);
  expect(await screen.findByText("Replacement to review")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Use replacement in film"}));
  await waitFor(()=>expect(mocks.invoke).toHaveBeenCalledWith("explainer-edit",{body:expect.objectContaining({action:"accept",export_id:id})}));
});

it("uploads owner music before asking for a new assembly",async()=>{
  render(<ExplainerEditPanel job={base} onChanged={vi.fn()}/>);
  const input=screen.getByLabelText("Music file") as HTMLInputElement;
  const file=new File(["notes"],"theme.mp3",{type:"audio/mpeg"});
  Object.defineProperty(input,"files",{configurable:true,value:[file]});
  fireEvent.change(input);
  fireEvent.input(input);
  await waitFor(()=>expect(screen.getByRole("button",{name:"Add music to film"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"Add music to film"}));
  await waitFor(()=>expect(mocks.upload).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${owner}/${id}/music-[0-9a-f-]+\\.mp3$`)),expect.any(File),{contentType:"audio/mpeg"}));
  expect(mocks.invoke).toHaveBeenCalledWith("explainer-edit",{body:expect.objectContaining({action:"music",export_id:id,path:expect.stringContaining(`${owner}/${id}/music-`)})});
});

it("retakes narration with the selected emotion and keeps the current clip visible",async()=>{
  render(<ExplainerEditPanel job={{...base,voice:"stock_aria_en"}} onChanged={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText("Emotion"),{target:{value:"happy"}});
  fireEvent.click(screen.getByRole("button",{name:"Regenerate narration"}));
  await waitFor(()=>expect(mocks.invoke).toHaveBeenCalledWith("explainer-edit",{body:expect.objectContaining({
    action:"retake",export_id:id,index:0,emotion:"happy",
  })}));
  expect(screen.getByText("In the film")).toBeInTheDocument();
});
