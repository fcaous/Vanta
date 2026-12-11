export type Accent = { id: string; name: string; hex: string };

export const accents: Accent[] = [
  { id: "song", name: "Match song", hex: "#a78bfa" },
  { id: "ice", name: "Ice", hex: "#6ea8ff" },
  { id: "violet", name: "Violet", hex: "#a78bfa" },
  { id: "rose", name: "Rose", hex: "#fb7185" },
  { id: "crimson", name: "Crimson", hex: "#ff4d5e" },
  { id: "amber", name: "Amber", hex: "#fbbf24" },
  { id: "lime", name: "Lime", hex: "#b7f05a" },
  { id: "mint", name: "Mint", hex: "#4fe3c1" },
  { id: "white", name: "White", hex: "#f2f3f5" },
];

import { useSyncExternalStore } from "react";

const KEY = "vanta.accent";
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function resolveAccent(v: string | null | undefined): Accent {
  if (!v) return accents[0];
  const hit = accents.find((a) => a.id === v);
  if (hit) return hit;
  const hex = v.startsWith("#") ? v : `#${v}`;
  return /^#[0-9a-f]{6}$/i.test(hex) ? { id: "custom", name: "Custom", hex } : accents[0];
}

export function applyAccent(a: Accent) {
  const root = document.documentElement;
  root.dataset.accent = a.id === "song" ? "song" : "fixed";
  root.style.setProperty("--accent", a.hex);
}

export type Bg = "theme" | "cover" | "mono";

export function getBg(): Bg {
  let v = new URLSearchParams(location.search).get("bg");
  if (!v) {
    try {
      v = localStorage.getItem("vanta.bg");
    } catch {}
  }
  return v === "cover" || v === "mono" ? v : "theme";
}

let accentId = "song";

export const useAccentId = () => useSyncExternalStore(subscribe, () => accentId);
export const useBg = () => useSyncExternalStore(subscribe, getBg);

export function setBg(v: Bg) {
  try {
    localStorage.setItem("vanta.bg", v);
  } catch {}
  notify();
}

export function setAccent(v: string) {
  const a = resolveAccent(v);
  accentId = a.id;
  notify();
  applyAccent(a);
  try {
    localStorage.setItem(KEY, a.id === "custom" ? a.hex : a.id);
  } catch {}
  return a;
}

export function initTheme() {
  const q = new URLSearchParams(location.search).get("accent");
  const a = resolveAccent(q ?? read());
  accentId = a.id;
  applyAccent(a);
}
