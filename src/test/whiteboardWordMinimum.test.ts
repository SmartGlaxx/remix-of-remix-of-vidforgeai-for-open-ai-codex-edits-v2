import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { z } from 'zod';
import { expect,it,vi } from 'vitest';
import { directingBrief,performanceBrief,paceBeats,treatments,resolveTreatment,reconcileSceneDirection } from '../../supabase/functions/_shared/explainerDirection';
import { pacingBrief } from '../../supabase/functions/_shared/explainerPacing';
const code=ts.transpile(readFileSync('supabase/functions/generate-script/index.ts','utf8').replace(/^import .*;\n/gm,''),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None});
async function plan(words:number){let handler:any;const output={production:{genre:'Tutorial',audience:'Adults',language:'English',style:'Ink',arc:'Water heats',world:'Kitchen'},scenes:Array.from({length:6},(_,i)=>({line:Array.from({length:words/6},()=> 'water').join(' '),prompt:`A kettle at stage ${i}`,endPrompt:'Steam rises',label:'Water',transitionText:'Heat builds',direction:{purpose:'Explain heat',subject:'water',location:'kitchen',before:'Cold water',after:'Hot water',treatment:'trace_across',focus:[.2,.5],destination:[.8,.5],seconds:30,sound:'speech'}}))};const fetchMock=vi.fn(async()=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(output)}}]})));
new Function('Deno','z','corsHeaders','directingBrief','performanceBrief','paceBeats','treatments','resolveTreatment','reconcileSceneDirection','pacingBrief','fetch',code)({env:{get:()=> 'test-only'},serve:(fn:any)=>handler=fn},z,{},directingBrief,performanceBrief,paceBeats,treatments,resolveTreatment,reconcileSceneDirection,pacingBrief,fetchMock);
const response=await handler(new Request('https://test.invalid',{method:'POST',body:JSON.stringify({explainerBrief:'Water becomes steam',sceneCount:6,format:'whiteboard',productionContext:{recent:[],states:{},start:0,total:6,seconds:180}})}));return {response,body:await response.json()};}
it('a three-minute Whiteboard plan accepts 360 spoken words',async()=>{const {response,body}=await plan(360);expect(response.status).toBe(200);expect(body.scenes.flatMap((s:any)=>s.line.split(' '))).toHaveLength(360);});
it('a three-minute Whiteboard plan rejects narration below 360 spoken words after repair',async()=>{const {response,body}=await plan(354);expect(response.status).toBe(502);expect(body.error).toContain('at least 360 spoken words');});
