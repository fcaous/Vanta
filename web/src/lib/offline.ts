import { useSyncExternalStore } from "react";
import type { Track } from "../data/catalog";
import { probeBytes } from "../audio/probe";
import { describe, netClass, type StreamOption } from "../audio/quality";
import { getPrefs } from "./prefs";

export type Saved = {
  id: string;
  track: Track;
  bytes: number;
  mime: string;
  codec: string;
  lossless: boolean;
  kbps: number;
  sample_rate?: number;
  bit_depth?: number;
  label: string;
  loudness_db?: number | null;
  savedAt: number;
  lastUsed: number;
};
type Row = Saved & { blob: Blob };

const STORE = "audio";
let dbp: Promise<IDBDatabase> | null = null;
const open = () =>
  (dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open("vanta-offline", 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

type Snap = { list: Saved[]; usage: number; progress: Record<string, number> };
let snap: Snap = { list: [], usage: 0, progress: {} };
const subs = new Set<() => void>();
const urls = new Map<string, string>();
const inflight = new Map<string, Promise<Saved>>();
let loaded = false;

const strip = (r: Row): Saved => {
  const { blob: _b, ...rest } = r;
  return rest;
};

async function refresh() {
  const rows = await tx<Row[]>("readonly", (s) => s.getAll());
  const list = rows.map(strip).sort((a, b) => b.savedAt - a.savedAt);
  snap = { ...snap, list, usage: list.reduce((a, r) => a + r.bytes, 0) };
  subs.forEach((f) => f());
}

const setProgress = (id: string, v: number | null) => {
  const p = { ...snap.progress };
  if (v === null) delete p[id];
  else p[id] = v;
  snap = { ...snap, progress: p };
  subs.forEach((f) => f());
};

const subscribe = (f: () => void) => {
  subs.add(f);
  if (!loaded) {
    loaded = true;
    refresh().catch(() => {});
  }
  return () => subs.delete(f);
};

export const useOffline = () => useSyncExternalStore(subscribe, () => snap);
export const getOffline = () => snap;

export async function init() {
  if (!loaded) {
    loaded = true;
    await refresh().catch(() => {});
  }
}

export async function optionFor(id: string): Promise<StreamOption | null> {
  let row: Row | undefined;
  try {
    row = await tx<Row | undefined>("readonly", (s) => s.get(id));
  } catch {
    return null;
  }
  if (!row) return null;
  let url = urls.get(id);
  if (!url) {
    url = URL.createObjectURL(row.blob);
    urls.set(id, url);
  }
  tx("readwrite", (s) => s.put({ ...row, lastUsed: Date.now() })).catch(() => {});
  return { url, codec: row.codec, container: row.mime, bitrate_kbps: row.kbps, sample_rate: row.sample_rate, bit_depth: row.bit_depth, lossless: row.lossless, loudness_db: row.loudness_db, source: "offline" };
}

export const isSaved = (id: string) => snap.list.some((r) => r.id === id);

async function evict(room: number) {
  const limit = getPrefs().cacheLimitMB * 1024 * 1024;
  const rows = [...snap.list].sort((a, b) => a.lastUsed - b.lastUsed);
  let used = snap.usage;
  for (const r of rows) {
    if (used + room <= limit) break;
    await remove(r.id);
    used -= r.bytes;
  }
  if (used + room > limit) throw new Error("Not enough space. Raise the storage limit in Settings.");
}

export function saveTrack(track: Track, option: StreamOption): Promise<Saved> {
  const hit = inflight.get(track.id);
  if (hit) return hit;
  const job = (async () => {
    const existing = snap.list.find((r) => r.id === track.id);
    if (existing) return existing;
    setProgress(track.id, 0);
    try {
      const res = await fetch(option.url);
      if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
      const total = Number(res.headers.get("content-length")) || 0;
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        if (total) setProgress(track.id, Math.min(0.99, got / total));
      }
      const blob = new Blob(parts as BlobPart[], { type: res.headers.get("content-type") ?? "audio/mpeg" });
      await evict(blob.size);
      const probed = probeBytes(new Uint8Array(await blob.slice(0, 65536).arrayBuffer()), blob.size);
      const merged = {
        codec: probed?.codec ?? option.codec,
        bitrate_kbps: probed?.bitrate_kbps ?? option.bitrate_kbps,
        sample_rate: probed?.sample_rate ?? option.sample_rate ?? undefined,
        bit_depth: probed?.bit_depth ?? option.bit_depth ?? undefined,
        lossless: probed ? probed.lossless : option.lossless,
        vbr: probed?.vbr,
      };
      const row: Row = {
        id: track.id,
        track,
        bytes: blob.size,
        mime: blob.type,
        codec: merged.codec,
        lossless: merged.lossless,
        kbps: merged.bitrate_kbps,
        sample_rate: merged.sample_rate,
        bit_depth: merged.bit_depth,
        label: describe(merged),
        loudness_db: option.loudness_db,
        savedAt: Date.now(),
        lastUsed: Date.now(),
        blob,
      };
      await tx("readwrite", (s) => s.put(row));
      await refresh();
      return strip(row);
    } finally {
      setProgress(track.id, null);
      inflight.delete(track.id);
    }
  })();
  inflight.set(track.id, job);
  return job;
}

export async function remove(id: string) {
  await tx("readwrite", (s) => s.delete(id));
  const u = urls.get(id);
  if (u) URL.revokeObjectURL(u);
  urls.delete(id);
  await refresh();
}

export async function clear() {
  await tx("readwrite", (s) => s.clear());
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls.clear();
  await refresh();
}

export async function autoSave(track: Track, option: StreamOption) {
  const p = getPrefs();
  if (!p.autoSave || !track.remote || option.source === "offline" || isSaved(track.id)) return;
  if (p.wifiOnly && netClass() !== "good") return;
  await saveTrack(track, option).catch(() => {});
}
