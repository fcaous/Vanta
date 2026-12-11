import type { StreamOption } from "./quality";

export type Candidate = { source: string; id: string; title: string; artist: string; duration: number; options: StreamOption[] };
export type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

const AUDIUS_HOSTS = ["https://discoveryprovider.audius.co", "https://discoveryprovider2.audius.co", "https://discoveryprovider3.audius.co"];
let audiusHost: string | null = null;

async function host(f: Fetcher): Promise<string> {
  if (audiusHost) return audiusHost;
  try {
    const r = await f("https://api.audius.co");
    if (r.ok) {
      const j = (await r.json()) as { data?: string[] };
      if (j.data?.length) return (audiusHost = j.data[Math.floor(Math.random() * j.data.length)]);
    }
  } catch {}
  return AUDIUS_HOSTS[0];
}

type AudiusTrack = { id: string; title: string; duration?: number; user?: { name?: string } };

export async function audiusSearch(q: string, f: Fetcher): Promise<Candidate[]> {
  const h = await host(f);
  const r = await f(`${h}/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=Vanta`);
  if (!r.ok) return [];
  const j = (await r.json()) as { data?: AudiusTrack[] };
  return (j.data ?? []).slice(0, 8).map((t) => ({
    source: "audius",
    id: t.id,
    title: t.title,
    artist: t.user?.name ?? "",
    duration: t.duration ?? 0,
    options: [{ url: `${h}/v1/tracks/${t.id}/stream?app_name=Vanta`, codec: "mp3", container: "mp3", bitrate_kbps: 320, lossless: false, source: "audius" }],
  }));
}

type JamendoTrack = { id: string; name: string; artist_name?: string; duration?: number; audio?: string; audiodownload?: string; audiodownload_allowed?: boolean };

export async function jamendoSearch(q: string, clientId: string, f: Fetcher): Promise<Candidate[]> {
  const r = await f(`https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}&format=json&limit=8&search=${encodeURIComponent(q)}&audiodlformat=flac`);
  if (!r.ok) return [];
  const j = (await r.json()) as { results?: JamendoTrack[] };
  return (j.results ?? []).map((t) => {
    const options: StreamOption[] = [];
    if (t.audio) options.push({ url: t.audio, codec: "mp3", container: "mp3", bitrate_kbps: 192, lossless: false, source: "jamendo" });
    if (t.audiodownload && t.audiodownload_allowed) options.push({ url: t.audiodownload, codec: "flac", container: "flac", bitrate_kbps: 0, sample_rate: 44100, bit_depth: 16, lossless: true, source: "jamendo" });
    return { source: "jamendo", id: t.id, title: t.name, artist: t.artist_name ?? "", duration: t.duration ?? 0, options };
  });
}

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\b(feat|ft|featuring|official|audio|video|lyrics|remaster(ed)?)\b.*$/, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const tokens = (s: string) => new Set(clean(s).split(" ").filter((t) => t.length > 1));

export function sameSong(a: { title: string; artist: string; duration?: number }, b: { title: string; artist: string; duration?: number }): boolean {
  const ta = tokens(a.title);
  const tb = tokens(b.title);
  if (!ta.size || !tb.size) return false;
  const inter = [...ta].filter((t) => tb.has(t)).length;
  const jac = inter / (ta.size + tb.size - inter);
  if (jac < 0.8) return false;
  const aa = tokens(a.artist);
  const ab = tokens(b.artist);
  if (![...aa].some((t) => t.length >= 3 && ab.has(t))) return false;
  if (a.duration && b.duration && Math.abs(a.duration - b.duration) > 4) return false;
  return true;
}

export async function upgradeOptions(track: { title: string; artist: string; duration?: number }, f: Fetcher, jamendoId?: string): Promise<StreamOption[]> {
  const q = `${track.artist} ${track.title}`;
  const jobs: Promise<Candidate[]>[] = [audiusSearch(q, f).catch(() => [])];
  if (jamendoId) jobs.push(jamendoSearch(q, jamendoId, f).catch(() => []));
  const found = (await Promise.all(jobs)).flat();
  return found.filter((c) => sameSong(track, c)).flatMap((c) => c.options);
}

export const defaultFetch: Fetcher = (url) => fetch(url) as unknown as ReturnType<Fetcher>;
