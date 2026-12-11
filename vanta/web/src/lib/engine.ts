import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Track } from "../data/catalog";
import type { Line } from "../data/lyrics";
import type { StreamOption } from "../audio/quality";

const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);

const stored = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

const base = (params.get("resolver") ?? stored("vanta.resolver") ?? (import.meta.env.VITE_RESOLVER_URL as string | undefined) ?? "").replace(/\/$/, "");
const key = params.get("key") ?? stored("vanta.resolver.key") ?? (import.meta.env.VITE_RESOLVER_KEY as string | undefined) ?? "";

if (params.get("resolver")) {
  try {
    localStorage.setItem("vanta.resolver", base);
    localStorage.setItem("vanta.resolver.key", key);
  } catch {}
}

export const native = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const live = native || base !== "";
export const hasResolver = base !== "";

type RTrack = {
  id: string;
  title: string;
  artists: string[];
  album: string | null;
  duration_ms: number;
  cover: string | null;
};

type RLine = { start_ms: number; end_ms: number; text: string };

const blank =
  "data:image/svg+xml;utf8," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#1b1b22"/></svg>');

const bigger = (u: string) => u.replace(/=w\d+-h\d+[^/]*$/, "=w544-h544-l90-rj");

const fromRust = (t: RTrack): Track => ({
  id: t.id,
  title: t.title,
  artist: t.artists.filter(Boolean).join(", ") || "Unknown artist",
  album: t.album ?? "",
  cover: t.cover ? bigger(t.cover) : blank,
  duration: Math.round(t.duration_ms / 1000) || 200,
  remote: true,
});

const toRust = (t: Track): RTrack => ({
  id: t.id,
  title: t.title,
  artists: [t.artist],
  album: t.album || null,
  duration_ms: t.duration * 1000,
  cover: t.cover,
});

const http = async <T>(path: string, q: Record<string, string>): Promise<T> => {
  const url = `${base}${path}?${new URLSearchParams({ ...q, key })}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`resolver ${r.status}`);
  return r.json() as Promise<T>;
};

export const search = (query: string): Promise<Track[]> =>
  (native ? invoke<RTrack[]>("search", { query }) : http<RTrack[]>("/search", { q: query })).then((r) => r.map(fromRust));

export const streamUrl = (id: string): Promise<string> =>
  native ? invoke<string>("stream_url", { id }) : Promise.resolve(`${base}/stream/${id}?${new URLSearchParams({ key })}`);

export const lyrics = (track: Track): Promise<Line[]> =>
  (native
    ? invoke<RLine[]>("lyrics", { track: toRust(track) })
    : http<RLine[]>("/lyrics", { title: track.title, artist: track.artist, duration: String(track.duration) })
  ).then((r) => r.map((l) => ({ start: l.start_ms / 1000, end: l.end_ms / 1000, text: l.text })));

export type Wanted = { id?: string; title: string; artists: string[]; album: string | null; duration_ms: number; cover: string | null };

export const playlistFromLink = (url: string) =>
  http<{ name: string; source: string; playable: boolean; tracks: Wanted[] }>("/playlist", { url }).then((r) => ({
    ...r,
    tracks: r.playable ? r.tracks.map((t) => fromRust(t as RTrack)) : r.tracks,
  })) as Promise<{ name: string; source: string; playable: boolean; tracks: Wanted[] | Track[] }>;

export const importPlaylist = (url: string) =>
  invoke<[string, RTrack[]]>("import_playlist", { url }).then(([name, tracks]) => ({ name, tracks: tracks.map(fromRust) }));

type HttpOption = { itag: string; codec: string; container: string; bitrate_kbps: number; sample_rate: number | null; lossless: boolean; loudness_db: number | null };

const proxied = (o: StreamOption & { user_agent?: string }): StreamOption => {
  if (!o.user_agent || !o.url.startsWith("https://")) return o;
  return { ...o, url: convertFileSrc(`${o.user_agent}||${o.url}`, "vanta") };
};

export const streamOptions = async (id: string): Promise<StreamOption[]> => {
  if (native) return (await invoke<StreamOption[]>("stream_options", { id })).map(proxied);
  try {
    const list = await http<HttpOption[]>(`/options/${id}`, {});
    if (list.length)
      return list.map((o) => ({
        url: `${base}/stream/${id}?${new URLSearchParams({ itag: o.itag, key })}`,
        codec: o.codec,
        container: o.container,
        bitrate_kbps: o.bitrate_kbps,
        sample_rate: o.sample_rate,
        lossless: o.lossless,
        loudness_db: o.loudness_db,
        source: "youtube",
      }));
  } catch {}
  const url = await streamUrl(id);
  return [{ url, codec: "unknown", container: "unknown", bitrate_kbps: 0, lossless: false, source: "youtube" }];
};
