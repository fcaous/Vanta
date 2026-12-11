import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { placeholder, type Track } from "../data/catalog";
import { paletteOf, type Palette } from "../lib/color";
import * as engine from "../lib/engine";
import { recordPlay } from "../lib/library";
import { AudioEngine, type Delivered, type TrackRef } from "../audio/engine";
import { resolveStreams } from "../lib/streams";
import { usePrefs } from "../lib/prefs";
import { rememberTrack } from "../lib/links";
import * as offline from "../lib/offline";
import { getRepeat, useRepeat } from "../lib/repeat";

type Status = "ready" | "loading" | "error";

type Player = {
  track: Track;
  playing: boolean;
  position: number;
  palette: Palette;
  queue: Track[];
  status: Status;
  error: string;
  delivered: Delivered | null;
  getTime: () => number;
  play: (t: Track, context?: Track[]) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (s: number) => void;
  volume: number;
  setVolume: (v: number) => void;
  skip: (delta: number) => void;
  queueJump: (t: Track) => void;
  queueRemove: (id: string) => void;
  queueFront: (id: string) => void;
  queueClear: () => void;
};

const Ctx = createContext<Player | null>(null);

let audio: AudioEngine | null = null;
const getAudio = () => (audio ??= new AudioEngine(resolveStreams));
const ref = (t: Track): TrackRef => ({ id: t.id, title: t.title, artist: t.artist, duration: t.duration });

const after = (t: Track, list: Track[] = []) => {
  const i = list.findIndex((x) => x.id === t.id);
  if (i < 0) return list.filter((x) => x.id !== t.id);
  return [...list.slice(i + 1), ...list.slice(0, i)];
};

export function PlayerProvider({ children }: { children: ReactNode }) {
  const prefs = usePrefs();
  const repeat = useRepeat();
  const [track, setTrack] = useState<Track>(placeholder);
  const [queue, setQueue] = useState<Track[]>([]);
  const [playing, setPlaying] = useState(false);
  const startAt = 0;
  const [position, setPos] = useState(startAt);
  const [status, setStatus] = useState<Status>("ready");
  const [error, setError] = useState("");
  const [delivered, setDelivered] = useState<Delivered | null>(null);
  const [trackKey, setTrackKey] = useState(0);
  const [volume, setVolumeState] = useState(1);
  const counted = useRef<string | null>(`${placeholder.id}:0`);
  const [palette, setPalette] = useState<Palette>({ c1: "rgb(167, 110, 255)", c2: "rgb(255, 120, 214)" });
  const trackRef = useRef(track);
  const queueRef = useRef(queue);
  const playingRef = useRef(playing);
  const nextRef = useRef<() => void>(() => {});
  const endedRef = useRef<() => void>(() => {});
  const contextRef = useRef<Track[]>([]);
  const skipLoad = useRef<string | null>(null);
  const lastQuality = useRef(prefs.quality);
  const anchor = useRef({ pos: startAt, at: performance.now() });
  trackRef.current = track;
  queueRef.current = queue;
  playingRef.current = playing;

  const live = (t: Track) => engine.live && !!t.remote;

  const setPosition = useCallback((p: number) => {
    anchor.current = { pos: p, at: performance.now() };
    setPos(p);
  }, []);

  useEffect(() => {
    let alive = true;
    paletteOf(track.cover).then((p) => {
      if (!alive) return;
      setPalette(p);
      const r = document.documentElement.style;
      r.setProperty("--song1", p.c1);
      r.setProperty("--song2", p.c2);
    });
    return () => {
      alive = false;
    };
  }, [track]);

  useEffect(() => {
    if (counted.current === `${track.id}:${trackKey}`) return;
    if (position >= Math.min(20, track.duration * 0.5)) {
      counted.current = `${track.id}:${trackKey}`;
      recordPlay(track, Math.round(track.duration));
      if (track.remote) {
        void rememberTrack(track);
        const opt = audio?.delivered?.option;
        if (opt) void offline.autoSave(track, opt);
      }
    }
  }, [position, track, trackKey]);

  const start = useCallback(
    (t: Track, rest: Track[]) => {
      setTrackKey((k) => k + 1);
      setTrack(t);
      setQueue(rest);
      setPosition(0);
      setPlaying(true);
    },
    [setPosition],
  );

  const play = useCallback(
    (t: Track, context?: Track[]) => {
      const list = context?.length ? (context.some((x) => x.id === t.id) ? context : [t, ...context]) : [t];
      contextRef.current = list;
      start(t, after(t, list));
    },
    [start],
  );

  const next = useCallback(() => {
    const q = queueRef.current;
    if (q.length) return start(q[0], q.slice(1));
    const ctx = contextRef.current;
    if (getRepeat() === "all" && ctx.length) return start(ctx[0], ctx.slice(1));
    setPlaying(false);
    setPosition(0);
  }, [start, setPosition]);
  nextRef.current = next;

  const restart = useCallback(() => {
    counted.current = null;
    if (live(trackRef.current)) {
      const a = getAudio();
      a.seek(0);
      void a.play();
    }
    setPosition(0);
    setPlaying(true);
  }, [setPosition]);

  // Natural end of a track: repeat-one loops it, everything else moves on.
  endedRef.current = () => (getRepeat() === "one" ? restart() : next());

  const prev = useCallback(() => {
    const t = live(trackRef.current) ? getAudio().getTime() : anchor.current.pos + (performance.now() - anchor.current.at) / 1000;
    if (t > 3) {
      if (live(trackRef.current)) getAudio().seek(0);
      return setPosition(0);
    }
    if (live(trackRef.current)) getAudio().seek(0);
    setPosition(0);
  }, [setPosition]);

  useEffect(() => {
    if (!engine.live) return;
    const a = getAudio();
    const offs = [
      a.on("time", (t) => trackRef.current.remote && setPosition(t)),
      a.on("state", (s) => {
        if (!trackRef.current.remote) return;
        setStatus(s === "loading" || s === "buffering" ? "loading" : s === "error" ? "error" : "ready");
        if (s === "paused" && playingRef.current) setPlaying(false);
      }),
      a.on("quality", (d) => trackRef.current.remote && setDelivered(d)),
      a.on("needNext", () => {
        const mode = getRepeat();
        if (mode === "one") return;
        const ctx = contextRef.current;
        const n = queueRef.current[0] ?? (mode === "all" && ctx.length > 1 ? ctx[0] : undefined);
        if (n?.remote) void a.preload(ref(n));
      }),
      a.on("advance", (id) => {
        const q = queueRef.current;
        const i = q.findIndex((x) => x.id === id);
        if (i < 0) {
          if (id === trackRef.current.id) {
            counted.current = null;
            setPos(0);
            return;
          }
          const ctx = contextRef.current;
          if (getRepeat() !== "all" || ctx[0]?.id !== id) return;
          skipLoad.current = id;
          setTrackKey((k) => k + 1);
          setTrack(ctx[0]);
          setQueue(ctx.slice(1));
          setPos(0);
          return;
        }
        skipLoad.current = id;
        setTrackKey((k) => k + 1);
        setTrack(q[i]);
        setQueue(q.slice(i + 1));
        setPos(0);
      }),
      a.on("ended", () => endedRef.current()),
      a.on("error", (m) => {
        setError(m);
        setStatus("error");
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [setPosition]);

  useEffect(() => {
    if (!live(track)) {
      if (engine.live && audio) audio.pause();
      setStatus("ready");
      setDelivered(null);
      return;
    }
    if (skipLoad.current === track.id) {
      skipLoad.current = null;
      return;
    }
    setDelivered(null);
    void getAudio().load(ref(track), { autoplay: playingRef.current });
  }, [track, trackKey]);

  useEffect(() => {
    if (!live(trackRef.current)) return;
    const a = getAudio();
    if (playing) void a.play();
    else a.pause();
  }, [playing]);

  useEffect(() => {
    if (!engine.live) return;
    const a = getAudio();
    a.setQuality(prefs.quality);
    a.setCrossfade(prefs.crossfade);
    a.setNormalize(prefs.normalize);
    if (lastQuality.current !== prefs.quality) {
      lastQuality.current = prefs.quality;
      if (live(trackRef.current)) void a.refreshQuality();
    }
  }, [prefs.quality, prefs.crossfade, prefs.normalize]);

  useEffect(() => {
    if (!playing || live(track)) return;
    anchor.current = { pos: anchor.current.pos, at: performance.now() };
    const id = setInterval(() => {
      const t = anchor.current.pos + (performance.now() - anchor.current.at) / 1000;
      if (t >= trackRef.current.duration) {
        endedRef.current();
        return;
      }
      setPos(t);
    }, 250);
    return () => clearInterval(id);
  }, [playing, track]);

  // Switching to repeat-one after the next track was already preloaded: point the
  // standby deck back at the current song so the engine loops it instead of advancing.
  useEffect(() => {
    if (repeat !== "one" || !engine.live || !audio || !live(trackRef.current)) return;
    const p = audio.preloadedId;
    if (p && p !== trackRef.current.id) void audio.preload(ref(trackRef.current));
  }, [repeat]);

  const getTime = useCallback(() => {
    if (live(trackRef.current)) return getAudio().getTime();
    const x = anchor.current;
    const t = playingRef.current ? x.pos + (performance.now() - x.at) / 1000 : x.pos;
    return Math.min(t, trackRef.current.duration);
  }, []);

  const seek = useCallback(
    (s: number) => {
      if (live(trackRef.current)) getAudio().seek(s);
      setPosition(s);
    },
    [setPosition],
  );

  const skip = useCallback((d: number) => seek(Math.min(trackRef.current.duration - 0.5, Math.max(0, getTime() + d))), [getTime, seek]);

  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    if (engine.live) getAudio().setVolume(v);
  }, []);

  const toggle = useCallback(() => setPlaying((p) => !p), []);

  useEffect(() => {
    if (!("mediaSession" in navigator) || track.id === placeholder.id) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: track.album, artwork: [{ src: track.cover }] });
    ms.setActionHandler("play", () => setPlaying(true));
    ms.setActionHandler("pause", () => setPlaying(false));
    ms.setActionHandler("nexttrack", next);
    ms.setActionHandler("previoustrack", prev);
  }, [track, next, prev]);

  const value: Player = {
    track,
    playing,
    position,
    palette,
    queue,
    status,
    error,
    delivered,
    getTime,
    play,
    toggle,
    next,
    prev,
    seek,
    volume,
    setVolume,
    skip,
    queueJump: (t) => {
      const i = queueRef.current.findIndex((x) => x.id === t.id);
      start(t, queueRef.current.slice(i + 1));
    },
    queueRemove: (id) => setQueue((q) => q.filter((x) => x.id !== id)),
    queueFront: (id) =>
      setQueue((q) => {
        const hit = q.find((x) => x.id === id);
        return hit ? [hit, ...q.filter((x) => x.id !== id)] : q;
      }),
    queueClear: () => {
      contextRef.current = [trackRef.current];
      setQueue([]);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayer() {
  const v = useContext(Ctx);
  if (!v) throw new Error("PlayerProvider missing");
  return v;
}
