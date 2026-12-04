import {expect,it} from "vitest";
import {assembleScript, checkedScript} from "../../supabase/functions/_shared/spokenScript";
it("joins spoken words in order without names or section titles", () => {
  expect(assembleScript([{section:"Intro",text:{lines:[{speaker:"Host",dialogue:"Hello."},{line:{spoken:"Welcome back."}}]}},{text:"Goodbye."}])).toBe("Hello. Welcome back. Goodbye.");
});
it("rejects corrupted generated and previously saved narration", () => {
  expect(()=>assembleScript([{text:["Hello","[object Object]"]}])).toThrow();
  expect(()=>checkedScript("Hello [object Object]")).toThrow();
  expect(()=>assembleScript([{text:{speaker:"Host"}}])).toThrow();
});
