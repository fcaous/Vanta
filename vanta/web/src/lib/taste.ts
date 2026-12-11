import { supabase } from "./supabase";

export type Discovery = "familiar" | "mix" | "new";

export type Taste = {
  artists: string[];
  genres: string[];
  moods: string[];
  languages: string[];
  discovery: Discovery;
  at: number;
};

const key = (id: string) => `vanta.taste.${id}`;

const readLocal = (id: string): Taste | null => {
  try {
    const raw = localStorage.getItem(key(id));
    return raw ? (JSON.parse(raw) as Taste) : null;
  } catch {
    return null;
  }
};

export async function loadTaste(userId: string): Promise<Taste | null> {
  if (supabase && userId !== "demo") {
    const { data } = await supabase.from("user_settings").select("data").eq("user_id", userId).maybeSingle();
    const t = (data?.data as { taste?: Taste } | null)?.taste;
    if (t) return t;
  }
  return readLocal(userId);
}

export async function saveTaste(userId: string, taste: Taste): Promise<void> {
  try {
    localStorage.setItem(key(userId), JSON.stringify(taste));
  } catch {}
  if (supabase && userId !== "demo") {
    const { data } = await supabase.from("user_settings").select("data").eq("user_id", userId).maybeSingle();
    const merged = { ...((data?.data as object) ?? {}), taste };
    await supabase.from("user_settings").upsert({ user_id: userId, data: merged, updated_at: new Date().toISOString() });
  }
}
