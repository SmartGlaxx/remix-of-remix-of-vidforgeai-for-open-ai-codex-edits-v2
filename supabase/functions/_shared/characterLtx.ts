import { LTX_ENDPOINT, ltxInput } from "./prunaContract.ts";

export function runpod(endpoint:string,path:string,init:RequestInit={}) {
  const key=Deno.env.get("RUNPOD_API_KEY");
  if (!key) throw new Error("LTX engine is not configured.");
  return fetch(`https://api.runpod.ai/v2/${endpoint}${path}`,{...init,headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(25000)});
}

export async function warmCharacterEngine(image:Promise<string> | string) {
  const input=ltxInput(2,await image,"Hold still.");
  const response=await runpod(LTX_ENDPOINT,"/run",{method:"POST",body:JSON.stringify({input})});

  if (!response.ok) throw new Error("Warm-up HTTP "+response.status);
  return (await response.json()).id as string;
}
