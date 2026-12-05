// Owner-authorized export retry and deletion. Worker-owned columns stay server-side.
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth:{persistSession:false},
});
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info"};
const json = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const input = z.discriminatedUnion("action",[
  z.object({action:z.literal("retry"),export_id:z.string().uuid(),ack_uncertain:z.boolean().optional()}),
  z.object({action:z.literal("delete"),export_id:z.string().uuid()}),
]);

Deno.serve(async request => {
  if(request.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(request.method!=="POST")return json({error:"POST only"},405);
  const bearer=request.headers.get("authorization")?.replace(/^Bearer /i,"");
  if(!bearer)return json({error:"Sign in to manage videos."},401);
  const {data:{user},error:authError}=await admin.auth.getUser(bearer);
  if(authError||!user)return json({error:"Sign in to manage videos."},401);
  const parsed=input.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return json({error:"Invalid video request."},400);
  const b=parsed.data;
  const {data:job,error}=await admin.from("explainer_exports")
    .select("id,owner_id,state,operation")
    .eq("id",b.export_id).eq("owner_id",user.id).maybeSingle();
  if(error)return json({error:"Could not load the video."},500);
  if(!job)return json({error:"Video not found."},404);

  if(b.action==="retry"){
    if(job.state!=="attention")return json({error:"Only failed videos can be retried."},409);
    if(job.operation && !b.ack_uncertain)return json({
      error:"The previous paid request may have completed without saving its result. Confirm a retry that may incur another charge.",
      requires_confirmation:true,
    },409);
    // Keep the same export ID, scene assets, clip paths and operation history.
    // Only an explicit owner confirmation may release an uncertain paid operation.
    const update=admin.from("explainer_exports")
      .update({state:"queued",progress:"Retry queued",error:null,lease:null,lease_until:null,operation:null})
      .eq("id",job.id).eq("owner_id",user.id).eq("state","attention");
    const {data:updated,error:updateError}=await (job.operation
      ? update.eq("operation",job.operation)
      : update.is("operation",null)).select("id").maybeSingle();
    return updateError?json({error:updateError.message},500):updated?json({ok:true}):json({error:"Video changed. Refresh and retry."},409);
  }

  if(job.state!=="deleting"){
    const {data:stopped,error:stopError}=await admin.from("explainer_exports")
      .update({state:"deleting",progress:"Deleting",lease:null,lease_until:null})
      .eq("id",job.id).eq("owner_id",user.id).eq("state",job.state).select("id").maybeSingle();
    if(stopError)return json({error:stopError.message},500);
    if(!stopped)return json({error:"Video changed. Refresh and try again."},409);
  }
  const prefix=`${user.id}/${job.id}`;
  const bucket=admin.storage.from("film-media");
  // Repeat from offset zero after removal so each pass includes every saved take.
  for(let batch=0;batch<30;batch++){
    const {data:files,error:listError}=await bucket.list(prefix,{limit:1000});
    if(listError)return json({error:"Could not list saved video files. Try Delete again."},500);
    if(!files?.length)break;
    const paths=files.filter(file=>file.name && file.id).map(file=>`${prefix}/${file.name}`);
    if(!paths.length)return json({error:"Could not remove every saved video file. Try Delete again."},500);
    const {error:removeError}=await bucket.remove(paths);
    if(removeError)return json({error:"Could not remove saved video files. Try Delete again."},500);
  }
  const {data:remaining,error:remainingError}=await bucket.list(prefix,{limit:1});
  if(remainingError||remaining?.length)return json({error:"Video cleanup is incomplete. Try Delete again."},500);
  const {error:deleteError}=await admin.from("explainer_exports").delete()
    .eq("id",job.id).eq("owner_id",user.id).eq("state","deleting");
  return deleteError?json({error:"Could not remove the video record. Try Delete again."},500):json({ok:true});
});
