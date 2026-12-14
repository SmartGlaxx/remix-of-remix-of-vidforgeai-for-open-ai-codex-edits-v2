import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { VoiceSettings } from "./VoiceSettings";

const invoke=vi.hoisted(()=>vi.fn());
vi.mock("@/integrations/supabase/client",()=>({supabase:{functions:{invoke}}}));

it("offers five female and five male voices returned by ElevenLabs, with their actual voice IDs",async()=>{
  const voices=Array.from({length:10},(_,i)=>({id:`eleven_voice_${i}_en_us`,name:`Voice ${i+1}`,gender:i<5?"female":"male",accent:"US"}));
  invoke.mockResolvedValueOnce({data:{voices}});
  const onChange=vi.fn(),onCatalog=vi.fn();
  render(<VoiceSettings value={voices[0].id} onChange={onChange} onCatalog={onCatalog}/>);
  await waitFor(()=>expect(screen.getAllByRole("option")).toHaveLength(11));
  expect(invoke).toHaveBeenCalledWith("generate-speech",{body:{action:"list_voices"}});
  await waitFor(()=>expect(onCatalog).toHaveBeenCalledWith(voices));
  fireEvent.change(screen.getByLabelText("Narrator voice"),{target:{value:voices[7].id}});
  expect(onChange).toHaveBeenCalledWith(voices[7].id);
});
