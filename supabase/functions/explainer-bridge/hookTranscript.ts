export async function transcriptWords(signedUrl:string,key:string,send = fetch) {
  const audio = await send(signedUrl,{redirect:"error",signal:AbortSignal.timeout(15000)});
  const maxBytes = 10 * 1024 * 1024;
  if (!audio.ok || Number(audio.headers.get("content-length")) > maxBytes) throw new Error("Hook audio was unavailable.");
  const bytes = await audio.blob();
  if (bytes.size > maxBytes) throw new Error("Hook audio exceeded the review limit.");
  const payload = new FormData();
  payload.append("file",bytes,"hook-audio.mp3");
  payload.append("model","whisper-1");
  payload.append("response_format","verbose_json");
  payload.append("timestamp_granularities[]","word");
  payload.append("temperature","0");
  const response = await send("https://api.openai.com/v1/audio/transcriptions",{
    method:"POST",headers:{Authorization:`Bearer ${key}`},body:payload,signal:AbortSignal.timeout(100000),
  });
  if (!response.ok) throw new Error("Hook transcription did not finish.");
  const result = await response.json();
  return ((Array.isArray(result.words) ? result.words : []) as {word:string;start:number;end:number}[]).slice(0,50000)
    .filter(word=>typeof word?.word === "string" && Number.isFinite(word.start) && Number.isFinite(word.end) && word.end >= word.start && word.start >= 0)
    .map(({word,start,end})=>({word:word.trim().slice(0,100),start,end}));
}
