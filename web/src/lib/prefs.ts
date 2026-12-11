import { useSyncExternalStore } from "react";
import type { QualityId } from "../audio/quality";

export type LyricsMode = "syllable" | "word" | "line";

export type Prefs = {
  lyricsMode: LyricsMode;
  lyricsOffset: number;
  autoSync: boolean;
  calm: boolean;
  quality: QualityId;
  crossfade: number;
  normalize: boolean;
  offlineOnly: boolean;
  autoSave: boolean;
  wifiOnly: boolean;
  cacheLimitMB: number;
  jamendoId: string;
  discordRpc: boolean;
};

const KEY = "vanta.prefs";
const defaults: Prefs = { lyricsMode: "syllable", lyricsOffset: 0, autoSync: true, calm: false, quality: "auto", crossfade: 0, normalize: true, offlineOnly: false, autoSave: true, wifiOnly: true, cacheLimitMB: 2048, jamendoId: "", discordRpc: true };

const load = (): Prefs => {
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return defaults;
  }
};

let state = load();
const subs = new Set<() => void>();

const apply = () => {
  if (typeof document !== "undefined") document.documentElement.classList.toggle("calm", state.calm);
};
apply();

export const getPrefs = () => state;

export function setPrefs(p: Partial<Prefs>) {
  state = { ...state, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  apply();
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export const usePrefs = () => useSyncExternalStore(subscribe, getPrefs);
