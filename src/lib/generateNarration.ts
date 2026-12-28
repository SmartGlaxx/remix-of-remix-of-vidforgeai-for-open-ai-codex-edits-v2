import { readFunctionError } from "./functionError";
import { supabase } from "@/integrations/supabase/client";
import { splitSpeech, defaultSpeechModel } from "../../supabase/functions/_shared/speechBatch";

type Body = Record<string, unknown> & { text: string };
export async function generateNarration(body: Body, onProgress?: (part: number, total: number) => void, signal?: AbortSignal) {
  const invoke = async (payload: Record<string, unknown>) => {
    signal?.throwIfAborted();
    const { data, error } = await supabase.functions.invoke("generate-speech", { body: payload, ...(signal ? {signal} : {}) });
    signal?.throwIfAborted();
    if (error) throw new Error(await readFunctionError(error));
    if (data?.error) throw new Error(data.error);
    if (!data) throw new Error("No narration response was returned.");
    return data;
  };
  const parts = splitSpeech(body.text);
  if (parts.length < 2) return invoke(body);
  const identity = JSON.stringify([body.text, body.voice, body.emotion, body.word_timing, defaultSpeechModel]);
  const batch_id = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity))), byte => byte.toString(16).padStart(2, "0")).join("");
  const part_keys: string[] = [];
  for (const [index, text] of parts.entries()) {
    onProgress?.(index + 1, parts.length);
    const result = await invoke({ action: "batch_part", batch_id, batch_index: index, text, voice: body.voice, ...(body.emotion ? { emotion: body.emotion } : {}), ...(body.word_timing ? { word_timing: true } : {}) });
    if (!result.part_key) throw new Error("Narration part was not saved. Completed parts are retained.");
    part_keys.push(result.part_key);
  }
  return invoke({ action: "assemble", batch_id, part_keys });
}
