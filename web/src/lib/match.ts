import type { Track } from "../data/catalog";
import type { Wanted } from "./engine";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*[([]\s*(feat|ft|with)\b[^)\]]*[)\]]/g, " ")
    .replace(/\b(remaster(ed)?( \d{4})?|\d{4} remaster(ed)?)\b/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const tokens = (s: string) => new Set(norm(s).split(" ").filter(Boolean));

const jaccard = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  a.forEach((x) => b.has(x) && n++);
  return n / (a.size + b.size - n);
};

const VERSIONS = ["live", "remix", "karaoke", "cover", "instrumental", "acoustic", "slowed", "sped", "reverb", "nightcore", "tribute"];

export function score(w: Wanted, c: Track): number {
  const wt = tokens(w.title);
  const ct = tokens(c.title);
  const title = norm(w.title) === norm(c.title) ? 1 : jaccard(wt, ct);
  const hay = tokens(`${c.artist} ${c.title}`);
  const wa = tokens(w.artists.join(" "));
  let hit = 0;
  wa.forEach((x) => hay.has(x) && hit++);
  const artist = wa.size ? hit / wa.size : 0.5;
  let dur = 0.5;
  if (w.duration_ms && c.duration) {
    const d = Math.abs(w.duration_ms / 1000 - c.duration);
    dur = d <= 3 ? 1 : d <= 8 ? 0.6 : d <= 15 ? 0.2 : 0;
  }
  const extra = VERSIONS.filter((v) => ct.has(v) && !wt.has(v)).length;
  return 0.55 * title + 0.3 * artist + 0.15 * dur - 0.4 * Math.min(1, extra);
}

/** Best search hit for a wanted song, or null if nothing is close enough. */
export function pickMatch(w: Wanted, cands: Track[]): Track | null {
  let best: Track | null = null;
  let top = 0;
  for (const c of cands.slice(0, 8)) {
    const s = score(w, c);
    if (s > top) {
      top = s;
      best = c;
    }
  }
  return best && top >= 0.6 && jaccard(tokens(w.title), tokens(best.title)) >= 0.5 ? best : null;
}
