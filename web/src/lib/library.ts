import { useSyncExternalStore } from "react";
import type { Track } from "../data/catalog";

export type Playlist = { id: string; name: string; tracks: Track[]; createdAt: number };
export type Play = { t: Track; at: number; secs: number };
export type Library = {
  liked: { t: Track; at: number }[];
  playlists: Playlist[];
  history: Play[];
};

type StoredTrack = { id: string } | Track;
type Stored = {
  liked: { t: StoredTrack; at: number }[];
  playlists: { id: string; name: string; tracks: StoredTrack[]; createdAt: number }[];
  history: { t: StoredTrack; at: number; secs: number }[];
};

const empty: Library = { liked: [], playlists: [], history: [] };
let user: string | null = null;
let state: Library = empty;
const subs = new Set<() => void>();

const key = () => `vanta.lib.${user}`;
const slim = (t: Track): StoredTrack => (t.remote ? t : { id: t.id });
const hydrate = (t: StoredTrack): Track | null => ("title" in t ? t : null);
const keep = <T extends { t: Track | null }>(xs: T[]) => xs.filter((x): x is T & { t: Track } => x.t !== null);

function save() {
  if (!user) return;
  const out: Stored = {
    liked: state.liked.map((x) => ({ t: slim(x.t), at: x.at })),
    playlists: state.playlists.map((p) => ({ ...p, tracks: p.tracks.map(slim) })),
    history: state.history.slice(0, 2000).map((x) => ({ t: slim(x.t), at: x.at, secs: x.secs })),
  };
  try {
    localStorage.setItem(key(), JSON.stringify(out));
  } catch {}
}

function commit(next: Library) {
  state = next;
  save();
  subs.forEach((f) => f());
}

function seeded(): Library {
  return { liked: [], playlists: [], history: [] };
}

export function setLibraryUser(id: string | null) {
  user = id;
  let next = empty;
  if (id) {
    try {
      const raw = localStorage.getItem(key());
      if (raw) {
        const s = JSON.parse(raw) as Stored;
        next = {
          liked: keep(s.liked.map((x) => ({ t: hydrate(x.t), at: x.at }))),
          playlists: s.playlists.map((p) => ({ ...p, tracks: p.tracks.map(hydrate).filter((t): t is Track => !!t) })),
          history: keep(s.history.map((x) => ({ t: hydrate(x.t), at: x.at, secs: x.secs }))),
        };
      }
    } catch {}
    if (next === empty && new URLSearchParams(location.search).has("seed")) next = seeded();
  }
  state = next;
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export const useLibrary = () => useSyncExternalStore(subscribe, () => state);
export const getLibrary = () => state;

export const toggleLike = (t: Track) =>
  commit({
    ...state,
    liked: state.liked.some((x) => x.t.id === t.id) ? state.liked.filter((x) => x.t.id !== t.id) : [{ t, at: Date.now() }, ...state.liked],
  });

export function createPlaylist(name: string, tracks: Track[] = []): string {
  const id = `p${Date.now().toString(36)}`;
  commit({ ...state, playlists: [{ id, name: name.trim() || "New playlist", tracks, createdAt: Date.now() }, ...state.playlists] });
  return id;
}

export const deletePlaylist = (id: string) => commit({ ...state, playlists: state.playlists.filter((p) => p.id !== id) });

export const addToPlaylist = (id: string, t: Track) =>
  commit({ ...state, playlists: state.playlists.map((p) => (p.id === id && !p.tracks.some((x) => x.id === t.id) ? { ...p, tracks: [...p.tracks, t] } : p)) });

export const removeFromPlaylist = (id: string, trackId: string) =>
  commit({ ...state, playlists: state.playlists.map((p) => (p.id === id ? { ...p, tracks: p.tracks.filter((x) => x.id !== trackId) } : p)) });

export const recordPlay = (t: Track, secs: number) => commit({ ...state, history: [{ t, at: Date.now(), secs }, ...state.history] });

export const clearHistory = () => commit({ ...state, history: [] });
