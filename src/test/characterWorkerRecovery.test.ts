import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it, vi } from "vitest";
import { rateLimitDelay } from "../../supabase/functions/_shared/filmRateLimit";

const source = readFileSync("supabase/functions/character-film-worker/index.ts", "utf8").replace(/^import .*;\n/gm, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
async function tick(error: string, failure?: Error) {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  const film = {id:"8c2b8e17-8141-44dc-96cb-0fbef85651ab",owner_id:"owner",state:"running",error,chapters:[]};
  const writes: {values:Record<string,unknown>;filters:unknown[][]}[]=[];
  const admin={rpc:async()=>({data:true}),from:()=>({update:(values:Record<string,unknown>)=>{
    const entry={values,filters:[] as unknown[][]};writes.push(entry);
    const query={eq:(...args:unknown[])=>{entry.filters.push(args);return query;},then:(resolve:(value:unknown)=>void)=>resolve({error:null})};
    return query;
  },select:()=>{const query:any={eq:()=>query,in:()=>query,limit:()=>query,then:(resolve:(value:unknown)=>void)=>resolve({data:[],error:null})};return query;}})};
  const advance=vi.fn(async()=>{if(failure)throw failure;});
  const kick=vi.fn();const delay=vi.fn((fn:()=>void,_ms:number)=>{fn();});
  new Function("Deno","corsHeaders","authenticateCronRequest","admin","serviceKey","loadFilm","filmServices","kick","advanceFilm","prepareFilm","preparationServices","rateLimitDelay","advanceFilmTakes","ACTIVE_TAKE_STATES","setTimeout",code)(
    {serve:(fn:typeof handler)=>{handler=fn;}},{},()=>null,admin,"test-only",async()=>({film,shots:[{state:"generating",request_id:"original-request"}]}),()=>({}),kick,advance,vi.fn(),vi.fn(),rateLimitDelay,vi.fn(),["pending","submitting","checking","queued","generating","saving"],delay,
  );
  if(!handler)throw Error("Worker handler not installed");
  await handler(new Request("https://test.invalid",{method:"POST",body:JSON.stringify({id:film.id})}));
  return {writes,kick,delay,advance};
}
it("clears the exact stale rate warning after a successful worker tick without resetting attempts",async()=>{
  const error="Rate limit exceeded for trace original. Retry after 4300ms.";
  const {writes,advance}=await tick(error);
  expect(advance).toHaveBeenCalledOnce();
  const clear=writes.find(w=>w.values.error===null);
  expect(clear?.filters).toContainEqual(["error",error]);
  expect(writes.every(w=>!("request_id" in w.values))).toBe(true);
});
it("preserves unrelated failures after a successful tick",async()=>{
  const {writes}=await tick("Saved clip needs attention.");
  expect(writes.some(w=>"error" in w.values)).toBe(false);
});
it("waits the full 4300ms plus margin before resuming existing work",async()=>{
  const message="Rate limit exceeded for trace original. Retry after 4300ms.";
  const {writes,delay,kick}=await tick("",new Error(message));
  expect(delay.mock.calls[0][1]).toBe(4550);
  expect(writes.find(w=>w.values.error===message)?.values.state).toBeUndefined();
  expect(kick).toHaveBeenCalledWith("8c2b8e17-8141-44dc-96cb-0fbef85651ab");
});