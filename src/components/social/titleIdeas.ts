import { supabase } from "@/integrations/supabase/client";

export type SavedTitle = { id: string; title: string; niche: string; style: string | null; favorite: boolean; created_at: string };
const FIELDS = "id,title,niche,style,favorite,created_at";

export async function listSavedTitles(limit: number, search = "") {
  let query = supabase.from("title_ideas").select(FIELDS, { count: "exact" });
  // Escape the pattern characters so a typed % or _ is matched literally.
  if (search.trim()) query = query.ilike("title", `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`);
  const { data, error, count } = await query.order("favorite", { ascending: false }).order("created_at", { ascending: false }).order("id").range(0, limit - 1);
  if (error) throw new Error(error.message);
  return { titles: (data ?? []) as SavedTitle[], total: count ?? 0 };
}

/** Saves a title; saving one you already have is not an error. */
export async function saveTitle(input: { title: string; niche?: string; style?: string | null }) {
  const { error } = await supabase.from("title_ideas").insert({
    title: input.title.replace(/\s+/g, " ").trim().slice(0, 150), niche: (input.niche ?? "").trim().slice(0, 300), style: input.style ?? null,
  });
  if (error && error.code !== "23505") throw new Error(error.message);
  return { alreadySaved: error?.code === "23505" };
}

export async function setFavorite(id: string, favorite: boolean) {
  const { error } = await supabase.from("title_ideas").update({ favorite }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function removeTitle(id: string) {
  const { error } = await supabase.from("title_ideas").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function removeTitles(ids: string[]) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return;
  const { error } = await supabase.from("title_ideas").delete().in("id", uniqueIds);
  if (error) throw new Error(error.message);
}

export async function setFavorites(ids: string[], favorite: boolean) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return;
  const { error } = await supabase.from("title_ideas").update({ favorite }).in("id", uniqueIds);
  if (error) throw new Error(error.message);
}
