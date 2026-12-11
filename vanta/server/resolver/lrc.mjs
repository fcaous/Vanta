export function parseLrc(raw, totalMs) {
  const rows = String(raw)
    .split("\n")
    .map((l) => l.trim())
    .map((l) => {
      const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
      return m ? { start_ms: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000), text: m[3].trim() } : null;
    })
    .filter((r) => r && r.text)
    .sort((a, b) => a.start_ms - b.start_ms);
  return rows.map((r, i) => ({ ...r, end_ms: i + 1 < rows.length ? rows[i + 1].start_ms : Math.min(Math.max(totalMs, r.start_ms + 4000), r.start_ms + 8000) }));
}

const clean = (t) => t.split(/ \(| \[| - | \| /)[0].trim();

export async function fetchLyrics({ title, artist, duration }) {
  const headers = { "user-agent": "Vanta/0.1" };
  const name = clean(title);
  const secs = Number(duration) || 0;
  const exact = await fetch(
    `https://lrclib.net/api/get?${new URLSearchParams({ artist_name: artist, track_name: name, duration: String(Math.round(secs)) })}`,
    { headers },
  );
  if (exact.ok) {
    const h = await exact.json();
    if (h.syncedLyrics) return parseLrc(h.syncedLyrics, secs * 1000);
  }
  const res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: name, artist_name: artist })}`, { headers });
  if (!res.ok) return [];
  const hits = (await res.json()).filter((h) => h.syncedLyrics);
  hits.sort((a, b) => Math.abs((a.duration ?? 1e9) - secs) - Math.abs((b.duration ?? 1e9) - secs));
  return hits[0] ? parseLrc(hits[0].syncedLyrics, secs * 1000) : [];
}
