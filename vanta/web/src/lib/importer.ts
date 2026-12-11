import type { Track } from "../data/catalog";
import * as engine from "./engine";
import { pickMatch } from "./match";

export type Result = { name: string; tracks: Track[]; missed: string[] };
export type Progress = { done: number; total: number; matched: number };

const isYouTube = (u: string) => /(^|[/.])(youtube\.com|youtu\.be)\b/i.test(u);

export async function importFromLink(url: string, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<Result> {
  const link = url.trim();
  if (!link) throw new Error("Paste a playlist link first.");
  if (engine.native && isYouTube(link)) {
    const r = await engine.importPlaylist(link);
    return { name: r.name, tracks: r.tracks, missed: [] };
  }
  if (!engine.hasResolver) throw new Error("Link import needs your resolver server. Add its address in Settings, under Streaming.");

  const found = await engine.playlistFromLink(link);
  if (found.playable) return { name: found.name, tracks: found.tracks as Track[], missed: [] };

  const wanted = found.tracks as engine.Wanted[];
  const slots: (Track | null)[] = wanted.map(() => null);
  const missed: string[] = [];
  let next = 0;
  let done = 0;
  let matched = 0;
  let failures = 0;

  const worker = async () => {
    while (next < wanted.length) {
      if (signal.aborted) return;
      const i = next++;
      const w = wanted[i];
      try {
        const hits = await engine.search(`${w.artists[0] ?? ""} ${w.title}`.trim());
        slots[i] = pickMatch(w, hits);
      } catch {
        failures++;
      }
      if (!slots[i]) missed.push(`${w.title}${w.artists[0] ? ` — ${w.artists[0]}` : ""}`);
      else matched++;
      onProgress({ done: ++done, total: wanted.length, matched });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (signal.aborted) throw new Error("Cancelled");
  if (failures === wanted.length) throw new Error("Song search failed. Check your resolver connection.");

  const seen = new Set<string>();
  const tracks = slots.filter((t): t is Track => !!t && !seen.has(t.id) && !!seen.add(t.id));
  return { name: found.name, tracks, missed };
}
