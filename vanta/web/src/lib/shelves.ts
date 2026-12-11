import { useEffect, useState } from "react";
import type { Track } from "../data/catalog";
import * as engine from "./engine";
import type { Taste } from "./taste";

// Real songs, picked by YouTube Music's own "Songs" search category.
export type Shelf = { id: string; title: string; query: string };

export const defaultMixes = ["pop hits", "hip hop hits", "rock classics", "r&b hits", "indie favorites"];

export const mixQueries = (taste: Taste | null): string[] => {
  const mine = (taste?.genres ?? []).map((g) => `${g} songs`);
  return [...mine, ...defaultMixes].slice(0, 5);
};

export const shelves = {
  top: { id: "top", title: "Top songs right now", query: "top songs this week" },
  fresh: { id: "fresh", title: "New releases", query: "new songs this week" },
  chill: { id: "chill", title: "Chill", query: "chill songs" },
  workout: { id: "workout", title: "Workout", query: "workout songs" },
  throwback: { id: "throwback", title: "Throwbacks", query: "2000s hits" },
  latin: { id: "latin", title: "Latin", query: "latin hits" },
  night: { id: "night", title: "Late night", query: "late night songs" },
} satisfies Record<string, Shelf>;

const cache = new Map<string, Promise<Track[]>>();

export const songs = (query: string): Promise<Track[]> => {
  let hit = cache.get(query);
  if (!hit) {
    hit = engine.search(query).catch((e) => {
      cache.delete(query);
      throw e;
    });
    cache.set(query, hit);
  }
  return hit;
};

export type Loaded = { tracks: Track[]; loading: boolean; failed: boolean };

export function useSongs(query: string | null, limit = 12): Loaded {
  const [s, setS] = useState<Loaded>({ tracks: [], loading: !!query && engine.live, failed: false });
  useEffect(() => {
    if (!query || !engine.live) {
      setS({ tracks: [], loading: false, failed: false });
      return;
    }
    let alive = true;
    setS((x) => ({ ...x, loading: true, failed: false }));
    songs(query)
      .then((r) => alive && setS({ tracks: r.slice(0, limit), loading: false, failed: false }))
      .catch(() => alive && setS({ tracks: [], loading: false, failed: true }));
    return () => {
      alive = false;
    };
  }, [query, limit]);
  return s;
}
