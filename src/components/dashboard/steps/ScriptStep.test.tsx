import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProjectProvider } from "@/contexts/ProjectContext";
import ScriptStep from "./ScriptStep";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
beforeEach(() => { localStorage.clear(); invoke.mockReset(); });
afterEach(cleanup);

it("blocks both regeneration buttons when a saved title contains only whitespace", () => {
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({
    topic: "  ", selectedTitle: "  ", scriptSections: [{ section: "Opening", text: "Keep this draft." }],
  }));
  render(<ProjectProvider><ScriptStep /></ProjectProvider>);
  expect(screen.getByRole("button", { name: /^Regenerate$/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Regenerate Script", hidden: true })).toBeDisabled();
  expect(invoke).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Script section 1")).toHaveValue("Keep this draft.");
});

it("sends the trimmed topic and saves returned script sections", async () => {
  invoke.mockResolvedValue({ data: { sections: [{ section: "Opening", text: "Rain begins with evaporation." }] }, error: null });
  render(<ProjectProvider><ScriptStep /></ProjectProvider>);
  fireEvent.change(screen.getByLabelText("Title / topic"), { target: { value: "  How rain forms  " } });
  fireEvent.click(screen.getByRole("button", { name: "Generate Script" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("generate-script", expect.objectContaining({ body: expect.objectContaining({ title: "How rain forms" }) })));
  expect(await screen.findByLabelText("Script section 1")).toHaveValue("Rain begins with evaporation.");
});
it("shows only spoken words when the writer nests dialogue inside a section", async () => {
  invoke.mockResolvedValue({ data: { sections: [{ section: "Opening", text: [{ speaker: "Host", dialogue: "Clouds gather." }, { line: "Rain falls." }] }] }, error: null });
  render(<ProjectProvider><ScriptStep /></ProjectProvider>);
  fireEvent.change(screen.getByLabelText("Title / topic"), { target: { value: "How rain forms" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate Script" }));
  expect(await screen.findByLabelText("Script section 1")).toHaveValue("Clouds gather. Rain falls.");
});

it("stops script generation and keeps the saved draft", async () => {
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({
    topic: "How rain forms", scriptSections: [{ section: "Opening", text: "Keep this draft." }],
  }));
  invoke.mockImplementation((_name, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new Error("The request was aborted")));
  }));
  render(<ProjectProvider><ScriptStep /></ProjectProvider>);
  fireEvent.click(screen.getByRole("button", { name: /^Regenerate$/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Stop script generation" }));
  await waitFor(() => expect(screen.getByRole("button", { name: /^Regenerate$/ })).toBeEnabled());
  expect(screen.getByLabelText("Script section 1")).toHaveValue("Keep this draft.");
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("scores five paired openings before writing, locks the winner, and switches to a scored runner-up without a request", async () => {
  const {hookCandidates,hookRatings} = await import("../../../test/hookFixtures");
  const candidates = hookCandidates.map((candidate,i)=>({...candidate,openingNarration:`Signal ${i+1} just turned red.`}));
  invoke.mockImplementation(async (_name,{body})=>({data:body.action === "story_hooks" ? {candidates}
    : body.action === "story_hook_review" ? {reviews:body.candidates.map((_:unknown,i:number)=>hookRatings(96-i))}
    : {sections:[{section:"Opening",text:"This is the temporary opening. The brakes respond to the signal."}]}}));
  render(<ProjectProvider><ScriptStep /></ProjectProvider>);
  fireEvent.change(screen.getByLabelText("Title / topic"),{target:{value:"How train signals work"}});
  fireEvent.click(screen.getByRole("button",{name:"Generate Script"}));
  await waitFor(()=>expect(screen.getByLabelText("Script section 1")).toHaveValue("Signal 1 just turned red. The brakes respond to the signal."));
  expect(invoke.mock.calls.map(([, {body}])=>body.action ?? "write")).toEqual(["story_hooks","story_hook_review","write"]);
  expect(invoke.mock.calls[2][1].body.openingHook).toEqual(candidates[0]);
  fireEvent.change(screen.getByLabelText("Change hook style"),{target:{value:candidates[1].strategy}});
  expect(screen.getByLabelText("Script section 1")).toHaveValue("Signal 2 just turned red. The brakes respond to the signal.");
  expect(invoke).toHaveBeenCalledTimes(3);
});
