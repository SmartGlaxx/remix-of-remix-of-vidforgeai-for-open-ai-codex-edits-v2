import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ExplainerEditPanel, { type EditableExport } from "./ExplainerEditPanel";

const mocks=vi.hoisted(()=>({invoke:vi.fn(),upload:vi.fn(),sign:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{
  functions:{invoke:mocks.invoke},
  storage:{from:()=>({upload:mocks.upload,createSignedUrl:mocks.sign,
    getPublicUrl:(path:string)=>({data:{publicUrl:"https://example.test/"+path}})})},
}}));
const owner="64d11fba-17f2-44ea-b78d-98d3fa0c3f07";
const id="88d1a1d7-ccf8-42fc-9a95-e024084ceec4";
const base:EditableExport={id,seconds:30,state:"done",output_path:`${owner}/${id}/final.mp4`,scenes:[{label:"Opening",line:"Hello",clip_path:`${owner}/${id}/scene-0.mp4`}],edit_request:null};

beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubEnv("VITE_SUPABASE_URL", "https://example.test");
  mocks.sign.mockImplementation(async path=>({data:{signedUrl:"https://example.test/"+path}}));
  mocks.upload.mockResolvedValue({error:null});
  mocks.invoke.mockResolvedValue({data:{ok:true},error:null});
});

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const picture = "https://example.test/storage/v1/object/public/visuals/generated/123-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png";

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


it("previews and removes a reference, then uploads the selected file with its replacement request", async () => {
  const createObjectURL = vi.fn(() => "blob:picture-preview");
  const revokeObjectURL = vi.fn();
  const previous = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  try {
    const view = render(<ExplainerEditPanel job={base} owner={owner} onChanged={vi.fn()} />);
    const upload = screen.getByLabelText("Upload reference image");
    fireEvent.change(upload, { target: { files: [new File(["invalid"], "bad.txt", { type:"text/plain" })] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a PNG, JPG, or WebP");
    const reference = new File(["image"], "portrait.webp", { type: "image/webp" });
    fireEvent.change(upload, { target: { files: [reference] } });
    expect(await screen.findByAltText("Uploaded reference preview")).toHaveAttribute("src", "blob:picture-preview");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("portrait.webp")).not.toBeInTheDocument();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:picture-preview");
    expect(mocks.upload).not.toHaveBeenCalled();
    fireEvent.change(upload, { target: { files: [reference] } });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate this scene" }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("explainer-edit", { body: expect.objectContaining({
      action: "retake", index: 0, reference_path: expect.stringMatching(new RegExp(`^${owner}/${id}/ref-[0-9a-f-]{36}\\.webp$`)),
    }) }));
    expect(mocks.upload).toHaveBeenCalledWith(mocks.invoke.mock.lastCall![1].body.reference_path, reference, { contentType: "image/webp" });
    view.unmount();
  } finally { Object.assign(URL, previous); }
});

it("suggests numbered pictures, warns about missing images or invalid numbers, and keeps upload and mentions together", async () => {
  const job = { ...base, scenes: [...base.scenes!, { label: "Portrait", image: picture }, { label: "Not yet saved" }] };
  render(<ExplainerEditPanel job={job} owner={owner} onChanged={vi.fn()} />);
  const direction = screen.getByLabelText("Direction for the replacement");
  fireEvent.change(direction, { target: { value: "Use @picture9" } });
  expect(screen.getByRole("alert")).toHaveTextContent("out of range");
  expect(screen.getByRole("button", { name: "Regenerate this scene" })).toBeDisabled();
  fireEvent.change(direction, { target: { value: "Use @PICTURE3" } });
  expect(screen.getByRole("alert")).toHaveTextContent("Scene 3 has no saved image yet");
  fireEvent.change(direction, { target: { value: "Use @" } });
  const portrait = screen.getByRole("button", { name: /Scene 2 · Portrait/ });
  expect(portrait.querySelector("img")).toHaveAttribute("src", expect.stringContaining("generated/123-"));
  expect(screen.getByRole("button", { name: /Scene 3 · Not yet saved/ })).toBeDisabled();
  fireEvent.click(portrait);
  expect(direction).toHaveValue("Use @picture2 ");
  expect(screen.getByRole("list", { name: "Selected picture references" })).toHaveTextContent("@picture2");
  fireEvent.change(screen.getByLabelText("Upload reference image"), { target: { files: [new File(["image"], "hat.jpg", { type:"image/jpeg" })] } });
  fireEvent.change(direction, { target: { value: "Use the person from @PICTURE2 wearing the uploaded hat." } });
  fireEvent.click(screen.getByRole("button", { name: "Regenerate this scene" }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("explainer-edit", { body: expect.objectContaining({
    action: "retake", index: 0, prompt: "Use the person from @PICTURE2 wearing the uploaded hat.",
    reference_path: expect.stringContaining(`${owner}/${id}/ref-`),
  }) }));
});

it("downloads the selected current and replacement pictures and explains when there is no saved image", async () => {
  const candidate = `${owner}/${id}/scene-0-take-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.mp4`;
  const signed = "https://example.test/storage/v1/object/sign/film-media/scene.png?token=test";
  const downloads: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.href); });
  mocks.invoke.mockResolvedValue({ data: { download_url: signed }, error: null });
  const view = render(<ExplainerEditPanel job={base} onChanged={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Download image" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Download image" })).toHaveAccessibleDescription("There is no saved image for this scene.");
  const job: EditableExport = { ...base, scenes: [{ ...base.scenes![0], image: picture }],
    edit_request: { kind: "retake", stage: "ready", index: 0, candidate_path: candidate, image: picture } };
  view.rerender(<ExplainerEditPanel job={job} onChanged={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Download image" }));
  fireEvent.click(screen.getByRole("button", { name: "Download replacement image" }));
  await waitFor(() => expect(downloads).toEqual([signed, signed]));
  expect(mocks.invoke).toHaveBeenNthCalledWith(1, "explainer-edit", { body: { action: "download_picture", export_id: id, index: 0, candidate: false } });
  expect(mocks.invoke).toHaveBeenNthCalledWith(2, "explainer-edit", { body: { action: "download_picture", export_id: id, index: 0, candidate: true } });
});

it("keeps the film above compact previews and updates the metadata from the scene dropdown", async () => {
  const job = { ...base, scenes: [
    { ...base.scenes[0], label: "Opening", clip_path: "owner/job/first.mp4" },
    { ...base.scenes[0], label: "Next chapter", line: "This is the second scene.", clip_path: "owner/job/second.mp4" },
  ] };
  render(<ExplainerEditPanel job={job} onChanged={vi.fn()} />);
  const film = await screen.findByLabelText("Current film");
  const clip = await screen.findByLabelText("In the film");
  expect(film.compareDocumentPosition(clip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Pop-out" })).toHaveLength(1);
  fireEvent.change(screen.getByLabelText(/^Scene$/), { target: { value: "1" } });
  await waitFor(() => expect(screen.getByLabelText("In the film")).toHaveAttribute("src", "https://example.test/owner/job/second.mp4"));
  expect(screen.getByText(/Next chapter/, { selector: "h5" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Play film from scene 2" })).toBeInTheDocument();
});
