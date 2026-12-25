export function runpod(endpoint:string,path:string,init:RequestInit={}) {
  const key=Deno.env.get("RUNPOD_API_KEY");
  if (!key) throw new Error("LTX engine is not configured.");
  return fetch(`https://api.runpod.ai/v2/${endpoint}${path}`,{...init,headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(25000)});
}
