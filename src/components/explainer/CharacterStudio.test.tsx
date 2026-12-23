import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import {afterEach,expect,it,vi} from "vitest";
import FormatStudio from "./FormatStudio";
vi.mock("@/components/dashboard/StoryFramesPage", () => ({ default: () => null }));

function chooseVideoType(name: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Video type" }), { key: "ArrowDown" });
  fireEvent.click(screen.getByRole("option", { name: new RegExp(name) }));
}

// Radix scrolls the selected option into view when the dropdown opens.
HTMLElement.prototype.scrollIntoView ??= () => {};

vi.mock("@/contexts/AuthContext",()=>({useAuth:()=>({user:{id:"viewer"}})}));
const insert=vi.hoisted(()=>vi.fn(async()=>({error:null})));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:()=>({
  insert, select:()=>({eq:()=>({
    eq:()=>({order:()=>({range:async()=>({data:[],count:0})})}),
    neq:()=>({order:()=>({order:()=>({range:async()=>({data:[],count:0})})})}),
  })})
}),functions:{invoke:async()=>({data:{voices:[]}})}}}));
afterEach(cleanup);
it("queues the chosen type, topic and runtime without collecting artwork or opening an editor",async()=>{
  render(<MemoryRouter initialEntries={["/?stage=generate"]}><FormatStudio/></MemoryRouter>);
  chooseVideoType("Whiteboard / Hand Reveal");
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"What is inflation?"}});
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Explain with concrete examples"}});
  fireEvent.change(screen.getByLabelText("Length"),{target:{value:"180"}});
  fireEvent.click(screen.getByRole("button",{name:"Generate video"}));
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({format:"whiteboard",topic:"What is inflation?",seconds:180,host:"none"}));
});

it.each([["Silhouette Animation","silhouette"],["Paper Cutout","papercut"],["Motion Graphics","motiongraphics"],["Data Animation","data"]])("queues a 30 second %s export", async (name,format)=>{
  render(<MemoryRouter initialEntries={["/?stage=generate"]}><FormatStudio/></MemoryRouter>);
  chooseVideoType(name);
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Sales growth"}});
  fireEvent.change(screen.getByLabelText("Prompt"),{target:{value:"Explain with concrete examples"}});
  fireEvent.change(screen.getByLabelText("Length"),{target:{value:"30"}});
  fireEvent.click(screen.getByRole("button",{name:"Generate video"}));
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({format,seconds:30}));
});
