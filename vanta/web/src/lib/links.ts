import type { Track } from "../data/catalog";
import { supabase } from "./supabase";

const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function cyrb53(str: string, seed = 0) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export const trackKey = (t: Track) => (t.remote ? `yt:${t.id}` : `demo:${t.id}`);

export function shortOf(key: string): string {
  let n = cyrb53(key);
  let out = "";
  for (let i = 0; i < 9; i++) {
    out = B62[n % 62] + out;
    n = Math.floor(n / 62);
  }
  return out;
}

const LOCAL = "vanta.tracks";

const readLocal = (): Record<string, Track> => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? "{}") as Record<string, Track>;
  } catch {
    return {};
  }
};

export async function rememberTrack(t: Track): Promise<string> {
  const key = trackKey(t);
  const short = shortOf(key);
  if (t.remote) {
    const all = readLocal();
    all[short] = t;
    try {
      localStorage.setItem(LOCAL, JSON.stringify(all));
    } catch {}
  }
  if (supabase && t.remote) {
    await supabase
      .from("tracks")
      .upsert({ short, key, title: t.title, artist: t.artist, album: t.album || null, duration_s: t.duration, cover: t.cover, source: "youtube", source_id: t.id, last_played_at: new Date().toISOString() }, { onConflict: "short" })
      .then(() => undefined, () => undefined);
  }
  return short;
}

const base = () => ((import.meta.env.VITE_LINK_BASE as string | undefined) ?? `${location.origin}${location.pathname}`).replace(/\?.*$/, "");

export const trackLink = (t: Track) => `${base()}?s=${shortOf(trackKey(t))}`;

export async function resolveShort(short: string): Promise<Track | null> {
  if (!/^[0-9A-Za-z]{9}$/.test(short)) return null;
  const hit = readLocal()[short];
  if (hit) return hit;
  if (!supabase) return null;
  const { data } = await supabase.from("tracks").select("*").eq("short", short).maybeSingle();
  if (!data) return null;
  return { id: data.source_id, title: data.title, artist: data.artist, album: data.album ?? "", cover: data.cover ?? "", duration: data.duration_s, remote: true };
}

export const readLinkParam = () => new URLSearchParams(location.search).get("s");
