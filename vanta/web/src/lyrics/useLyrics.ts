import { useEffect, useMemo, useState } from "react";
import type { Track } from "../data/catalog";
import * as engine from "../lib/engine";
import { loadAligned } from "../lib/aligned";
import { buildLines, type LLine, type RawLine } from "./parse";
import { envelopeFromPCM, monoFrom, refine } from "./refine";

export type SyncState = "estimated" | "analyzing" | "audio" | "aligned";

const memory = new Map<string, LLine[]>();
const key = (id: string) => `vanta.sync.${id}`;

const recall = (id: string): LLine[] | null => {
  const hit = memory.get(id);
  if (hit) return hit;
  try {
    const raw = localStorage.getItem(key(id));
    if (raw) {
      const v = JSON.parse(raw) as LLine[];
      memory.set(id, v);
      return v;
    }
  } catch {}
  return null;
};

const remember = (id: string, lines: LLine[]) => {
  memory.set(id, lines);
  try {
    localStorage.setItem(key(id), JSON.stringify(lines));
  } catch {}
};

async function analyze(track: Track, built: LLine[], signal: { stop: boolean }): Promise<LLine[] | null> {
  const url = await engine.streamUrl(track.id);
  const res = await fetch(url);
  if (!res.ok || signal.stop) return null;
  const bytes = await res.arrayBuffer();
  if (signal.stop) return null;
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(bytes);
    const factor = Math.max(1, Math.round(audio.sampleRate / 16000));
    const pcm = monoFrom(audio, factor);
    const env = envelopeFromPCM(pcm, audio.sampleRate / factor);
    return refine(built, env).lines;
  } finally {
    ctx.close().catch(() => {});
  }
}

export function useLyrics(track: Track, raw: RawLine[], analyzeAudio: boolean) {
  const built = useMemo(() => buildLines(raw), [raw]);
  const cacheable = engine.live && !!track.remote;
  const [refined, setRefined] = useState<LLine[] | null>(() => (cacheable ? recall(track.id) : null));
  const [state, setState] = useState<SyncState>(refined ? "audio" : "estimated");

  useEffect(() => {
    const hit = cacheable ? recall(track.id) : null;
    setRefined(hit);
    setState(hit ? "audio" : "estimated");
  }, [track.id, cacheable]);

  useEffect(() => {
    if (!cacheable) return;
    let alive = true;
    loadAligned(`yt:${track.id}`)
      .then((r) => {
        if (alive && r) {
          setRefined(buildLines(r));
          setState("aligned");
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [track.id, cacheable]);

  useEffect(() => {
    if (!analyzeAudio || !cacheable || refined || !built.length) return;
    const signal = { stop: false };
    setState("analyzing");
    analyze(track, built, signal)
      .then((out) => {
        if (signal.stop) return;
        if (out) {
          remember(track.id, out);
          setRefined(out);
          setState("audio");
        } else setState("estimated");
      })
      .catch(() => !signal.stop && setState("estimated"));
    return () => {
      signal.stop = true;
    };
  }, [analyzeAudio, cacheable, refined, built, track]);

  return { lines: refined ?? built, state };
}
