// Exercise the actual Edge handler without credentials, AI charges, or Deno deployment.
import {build} from "esbuild";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {outputFiles}=await build({
  entryPoints:["supabase/functions/generate-script/index.ts"],write:false,bundle:true,platform:"node",format:"esm",
  plugins:[{name:"deno-imports",setup(b){
    b.onResolve({filter:/^npm:zod/},()=>({path:require.resolve("zod")}));
    b.onResolve({filter:/^npm:.*\/cors$/},()=>({path:"cors",namespace:"stub"}));
    b.onLoad({filter:/.*/,namespace:"stub"},()=>({contents:"export const corsHeaders={};"}));
  }}],
});
let handler, modelReply, request;
globalThis.Deno={serve:fn=>{handler=fn},env:{get:()=>"test"}};
globalThis.fetch=async (_url,init)=>{
  request=JSON.parse(init.body);
  return Response.json({choices:[{message:{content:JSON.stringify(modelReply)}}]});
};
await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].contents).toString("base64"));
const cases=[
  ["comic","dialogue-driven roommate sitcom","reaction"],["kinetic","spoken poetry","phrase_reveal"],["maps","fictional voyage","route_trace"],["scientific","How a wind turbine works","assemble"],["parallax","Adventure across a mountain valley","push_depth"],["illustrated","romantic short in French","inspect"],
  ["silhouette","silent mystery on a pier","negative_space"],["illustrated","historical documentary","establish"],
  ["motiongraphics","scientific explanation of rain","connect"],["papercut","children’s cartoon","tableau"],
  ["whiteboard","technical tutorial on a bicycle gear","trace_down"],["data","financial explainer using supplied amounts","evidence"],
  ["silhouette","motivational story","distance"],["papercut","silent visual story in clay-colored paper","paper_lift"],
  ["motiongraphics","product advertisement","isolate"],["illustrated","long-form adventure","reveal"],
  ["comic","multi-character drama","exchange"],["whiteboard","music-driven visual production","trace_outward"],
];
for(const [format,brief,treatment] of cases){
  const silent=brief.includes("silent"), line=silent?"":"Look again.";
  modelReply={production:{genre:brief,audience:"general",language:"chosen in brief",arc:"discovery then resolution",world:"lighthouse on pier",style:"ink"},
    scenes:[{line,prompt:"A lamp",endPrompt:"A lit lamp",label:"Signal",transitionText:"Lamp lights",
      direction:{purpose:"Reveal the source",subject:"lamp",location:"pier",before:"dark",after:"lit",focus:[.4,.5],destination:[.7,.4],seconds:4,treatment,sound:silent?"silence":"speech"},
      ...(format==="kinetic"?{typography:{text:"Look again"}}:{}),
      ...(format==="scientific"?{technical:{title:"Wind turbine",parts:[{id:"blade",label:"Blade",shape:"blade",x:.3,y:.4},{id:"shaft",label:"Shaft",shape:"pipe",x:.65,y:.4}],links:[{from:"blade",to:"shaft"}]}}:{}),
      ...(format==="parallax"?{depth:{planes:[{kind:"ridge",color:"#294956",height:.3,offset:.2},{kind:"foliage",color:"#152e39",height:.55,offset:.4}]}}:{}),
      ...(format==="maps"?{map:{kind:"route",points:[{label:"Pier",x:.2,y:.5},{label:"Light",x:.7,y:.3}]}}:{}),
      ...(format==="data"?{chart:{type:"comparison",title:"Comparison",series:[{label:"A",value:4},{label:"B",value:6}],cue_phrase:"again"}}:{})}]};
  const res=await handler(new Request("http://localhost",{method:"POST",body:JSON.stringify({explainerBrief:brief,sceneCount:1,format})}));
  const result=await res.json();
  assert.equal(res.status,200,JSON.stringify(result));
  assert.equal(result.scenes[0].direction.treatment,treatment);
  assert.equal(result.scenes[0].direction.sound,silent?"silence":"speech");
  assert.match(result.scenes[0].prompt,/lighthouse on pier/);
  assert.ok(request.messages[1].content.includes(brief));
}
console.log(cases.length+" mocked genre-to-planner contracts passed");
