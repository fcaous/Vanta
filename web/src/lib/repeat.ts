import { useSyncExternalStore } from "react";

export type RepeatMode = "off" | "all" | "one";

const KEY = "vanta.repeat";

const load = (): RepeatMode => {
  try {
    const v = localStorage.getItem(KEY);
    return v === "all" || v === "one" ? v : "off";
  } catch {
    return "off";
  }
};

let mode: RepeatMode = load();
const subs = new Set<() => void>();

export const getRepeat = () => mode;

export function setRepeat(m: RepeatMode) {
  mode = m;
  try {
    localStorage.setItem(KEY, m);
  } catch {}
  subs.forEach((f) => f());
}

/** off -> all (repeat playlist / queue) -> one (repeat song) -> off */
export const cycleRepeat = () => setRepeat(mode === "off" ? "all" : mode === "all" ? "one" : "off");

export const repeatLabel = (m: RepeatMode) => (m === "one" ? "Repeat song" : m === "all" ? "Repeat all" : "Repeat off");

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export const useRepeat = () => useSyncExternalStore(subscribe, getRepeat);
