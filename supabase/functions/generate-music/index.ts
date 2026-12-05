import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!service || req.headers.get("authorization")!=="Bearer "+service)return json({error:"Unauthorized"},401);
  try {
    const body=await req.json();
    const key=Deno.env.get("RUNPOD_API_KEY");
    if(!key)throw new Error("Music service is not configured");
    const base="https://api.runpod.ai/v2/0kfc7l9nht1yr8";
    const headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
    if(body.job_id && !/^[a-zA-Z0-9_-]+$/.test(body.job_id))return json({error:"Invalid job"},400);
    if(!body.job_id && (typeof body.prompt!=="string" || !body.prompt.trim() || body.prompt.length>1200))return json({error:"Invalid music prompt"},400);
    const duration=Math.max(1,Math.min(47,Number(body.duration)||30));
    const response=await fetch(body.job_id?base+"/status/"+body.job_id:base+"/run",{
      method:body.job_id?"GET":"POST",headers,
      ...(body.job_id?{}:{body:JSON.stringify({input:{prompt:body.prompt,negative_prompt:"Vocals, speech, loud drums, low quality.",duration,output_format:"wav"}})}),
      signal:AbortSignal.timeout(25000),
    });
    const data=await response.json();
    if(!response.ok)throw new Error("Music provider HTTP "+response.status);
    if(["FAILED","CANCELLED","TIMED_OUT"].includes(data.status))throw new Error("Music generation failed");
    const url=data.output?.url ?? data.output?.output?.url;
    if(data.status==="COMPLETED"){
      if(typeof url!=="string" || !url.startsWith("https://"))throw new Error("Music output is missing");
      return json({status:"completed",audio_url:url,job_id:data.id});
    }
    if(!data.id)throw new Error("Music submission could not be confirmed");
    return json({status:"processing",job_id:data.id});
  }catch(error){return json({error:(error instanceof Error ? error.message : String(error)).slice(0,450)},502);}
});
