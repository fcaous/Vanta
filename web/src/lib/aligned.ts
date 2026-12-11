import { supabase } from "./supabase";
import { fromCharSpans, type CharLine } from "../lyrics/chars";
import type { RawLine } from "../lyrics/parse";

export async function loadAligned(trackKey: string): Promise<RawLine[] | null> {
  if (!supabase) return null;
  const { data } = await supabase.from("lyrics_sync").select("lines").eq("track_key", trackKey).maybeSingle();
  const lines = data?.lines as CharLine[] | undefined;
  return lines && lines.length ? lines.map(fromCharSpans) : null;
}
