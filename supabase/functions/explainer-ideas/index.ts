import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!);
 const {data:{user}}=await db.auth.getUser((req.headers.get("authorization")??"").replace(/^Bearer /,""));
 if(!user)return json({error:"Sign in first"},401);
 try {
  const {title="",prompt="",format=""}=await req.json();
  if(typeof title!=="string"||typeof prompt!=="string"||title.length>300||prompt.length>4500||!(title.trim()||prompt.trim()))return json({error:"Enter a title or prompt"},400);
  const response=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+Deno.env.get("OPENAI_API_KEY"),"Content-Type":"application/json"},body:JSON.stringify({
   model:"gpt-6.3-astra",reasoning_effort:"low",response_format:{type:"json_object"},
   messages:[{role:"system",content:'Suggest a concise accurate video title and exactly three distinct short creative descriptions. Honor supplied prompt, audience and language. Each idea should explain an angle and concrete scenes in 2 sentences. Return JSON {"title":"up to 120 characters","ideas":["description","description","description"]}.'},{role:"user",content:JSON.stringify({title,prompt,format})}]
  }),signal:AbortSignal.timeout(45000)});
  if(!response.ok){console.error("ideas upstream",response.status,(await response.text()).slice(0,300));throw new Error("Could not generate ideas. Please retry.");}
  const result=JSON.parse((await response.json()).choices[0].message.content);
  if(typeof result.title!=="string"||!result.title.trim()||result.title.length>300||!Array.isArray(result.ideas)||result.ideas.length!==3||result.ideas.some((x:unknown)=>typeof x!=="string"||!x.trim()||x.length>4500))throw new Error("Incomplete ideas. Please retry.");
  return json(result);
 }catch(error){return json({error:(error instanceof Error ? error.message : String(error)).slice(0,450)},502);}
});
