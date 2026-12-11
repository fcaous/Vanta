import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useDragControls, useMotionTemplate, useMotionValue, useSpring, useTransform } from "motion/react";
import {
  ArrowUpIcon,
  ChevronDownIcon,
  CloseIcon,
  EllipsisIcon,
  HeartIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  PrevIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  SkipSecondsIcon,
  ThumbDownIcon,
  ThumbUpIcon,
} from "../components/Icons";
import { Backdrop } from "../components/Backdrop";
import { Lyrics } from "../lyrics/Lyrics";
import { lyricsFor, type Line } from "../data/lyrics";
import { useLyrics } from "../lyrics/useLyrics";
import { usePrefs } from "../lib/prefs";
import { cycleRepeat, repeatLabel, useRepeat } from "../lib/repeat";
import * as engine from "../lib/engine";
import { usePlayer } from "../store/player";
import { toggleLike, useLibrary } from "../lib/library";
import { AddToPlaylistSheet } from "../components/PlaylistSheets";
import { QualitySheet, demoLabel } from "../components/QualitySheet";
import { MoreSheet } from "../components/MoreSheet";

export type NPMode = "cover" | "lyrics";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const ease = [0.22, 1, 0.36, 1] as const;

function Scrubber() {
  const { track, position, seek } = usePlayer();
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const at = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    seek(Math.min(1, Math.max(0, (x - r.left) / r.width)) * track.duration);
  };
  return (
    <div className="scrub">
      <span className="scrub-time">{fmt(position)}</span>
      <div
        ref={ref}
        className={`scrub-track${drag ? " drag" : ""}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(true);
          at(e.clientX);
        }}
        onPointerMove={(e) => drag && at(e.clientX)}
        onPointerUp={() => setDrag(false)}
        onPointerCancel={() => setDrag(false)}
      >
        <i style={{ width: `${(position / (track.duration || 1)) * 100}%` }} />
      </div>
      <span className="scrub-time end">{fmt(track.duration)}</span>
    </div>
  );
}

function CoverStage() {
  const { track, playing } = usePlayer();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [9, -9]), { stiffness: 170, damping: 17 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-11, 11]), { stiffness: 170, damping: 17 });
  const sheenX = useTransform(mx, [-0.5, 0.5], [0, 100]);
  const sheen = useMotionTemplate`${sheenX}% 50%`;
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const rest = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <div className="np-cover-area" onPointerMove={move} onPointerLeave={rest} onPointerUp={rest} onPointerCancel={rest}>
      <motion.div
        className="np-cover-box"
        animate={{ scale: playing ? 1 : 0.88 }}
        transition={{ type: "spring", stiffness: 210, damping: 21 }}
        style={{ rotateX: rx, rotateY: ry }}
      >
        <AnimatePresence initial={false}>
          <motion.img
            key={`g-${track.id}`}
            className="np-glow"
            src={track.cover}
            alt=""
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.7 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8, ease }}
          />
        </AnimatePresence>
        <AnimatePresence initial={false}>
          <motion.img
            key={track.id}
            className="np-cover"
            src={track.cover}
            alt=""
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease }}
          />
        </AnimatePresence>
        <motion.div className="np-sheen" style={{ backgroundPosition: sheen }} />
        <div className="np-rim" />
      </motion.div>
    </div>
  );
}

function Dots({ on }: { on: boolean }) {
  return (
    <div className={`dots${on ? " live" : ""}`} aria-hidden>
      {Array.from({ length: 26 }, (_, i) => (
        <i key={i} style={{ ["--i" as string]: i }} />
      ))}
    </div>
  );
}

function QueueSheet({ onClose }: { onClose: () => void }) {
  const { track, queue, queueJump, queueRemove, queueFront, queueClear } = usePlayer();
  const drag = useDragControls();
  return (
    <>
      <motion.div
        className="sheet-dim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        onClick={onClose}
      />
      <motion.div
        className="sheet glass"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 300, damping: 34 }}
        drag="y"
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, i) => (i.offset.y > 110 || i.velocity.y > 600) && onClose()}
      >
        <div className="sheet-grab" onPointerDown={(e) => drag.start(e)}>
          <i />
          <div className="sheet-head">
            <h3>Queue</h3>
            <button className="round glass" aria-label="Close queue" onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
        </div>
        <div className="sheet-body">
          <div className="sheet-label">Now playing</div>
          <div className="q-now">
            <img className="cover" src={track.cover} alt="" />
            <div className="q-meta">
              <div className="q-title accent">{track.title}</div>
              <div className="q-artist">{track.artist}</div>
            </div>
          </div>
          <div className="sheet-label row">
            <span>Next from your list</span>
            {queue.length > 0 && (
              <button className="pill-btn" onClick={queueClear}>
                Clear
              </button>
            )}
          </div>
          {queue.length === 0 && <p className="q-empty">Nothing queued. Pick a song and it will show up here.</p>}
          <AnimatePresence initial={false}>
            {queue.map((t, i) => (
              <motion.div
                key={t.id}
                layout="position"
                className="q-row"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.32, ease }}
              >
                <button className="q-tap" onClick={() => queueJump(t)}>
                  <img className="cover" src={t.cover} alt="" />
                  <div className="q-meta">
                    <div className="q-title">{t.title}</div>
                    <div className="q-artist">{t.artist}</div>
                  </div>
                </button>
                {i > 0 && (
                  <button className="q-act" aria-label="Play next" onClick={() => queueFront(t.id)}>
                    <ArrowUpIcon size={20} />
                  </button>
                )}
                <button className="q-act" aria-label="Remove" onClick={() => queueRemove(t.id)}>
                  <CloseIcon size={20} />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </motion.div>
    </>
  );
}

export function NowPlaying({
  mode,
  onMode,
  onClose,
  initialQueue = false,
}: {
  mode: NPMode;
  onMode: (m: NPMode) => void;
  onClose: () => void;
  initialQueue?: boolean;
}) {
  const { track, playing, status, delivered, toggle, next, prev, seek, skip, getTime } = usePlayer();
  const [qualityOpen, setQualityOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const lib = useLibrary();
  const liked = lib.liked.some((x) => x.t.id === track.id);
  const [adding, setAdding] = useState(false);
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const repeat = useRepeat();
  const [queueOpen, setQueueOpen] = useState(initialQueue);
  const drag = useDragControls();
  const demo = useMemo(() => lyricsFor(track.id, track.duration), [track.id, track.duration]);
  const [fetched, setFetched] = useState<Line[] | null>(null);

  useEffect(() => {
    if (!engine.live || !track.remote) {
      setFetched(null);
      return;
    }
    let alive = true;
    setFetched([]);
    engine
      .lyrics(track)
      .then((l) => alive && setFetched(l))
      .catch(() => alive && setFetched([]));
    return () => {
      alive = false;
    };
  }, [track]);

  const prefs = usePrefs();
  const prefsQuality = prefs.quality;
  const raw = fetched ?? demo;
  const { lines } = useLyrics(track, raw, mode === "lyrics" && prefs.autoSync);
  const offset = useRef(prefs.lyricsOffset);
  offset.current = prefs.lyricsOffset;
  const lyricTime = useCallback(() => getTime() + offset.current, [getTime]);

  return (
    <motion.div
      className="np"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 250, damping: 31, mass: 0.9 }}
      drag="y"
      dragControls={drag}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.5 }}
      onDragEnd={(_, i) => (i.offset.y > 140 || i.velocity.y > 700) && onClose()}
    >
      <Backdrop vivid />

      <header className="np-top" onPointerDown={(e) => drag.start(e)}>
        <button className="round glass" aria-label="Close" onClick={onClose}>
          <ChevronDownIcon />
        </button>
        <div className="np-pills">
          <button className="np-pill glass" onClick={() => setQueueOpen(true)}>
            Queue
          </button>
          <button className="np-pill glass" aria-pressed={mode === "lyrics"} onClick={() => onMode(mode === "lyrics" ? "cover" : "lyrics")}>
            Lyrics
          </button>
        </div>
        <button className="round glass" aria-label="More" onClick={() => setMoreOpen(true)}>
          <EllipsisIcon />
        </button>
      </header>

      <div className="np-stage">
        <AnimatePresence mode="wait" initial={false}>
          {mode === "cover" ? (
            <motion.div
              key="cover"
              className="np-cover-wrap"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.38, ease }}
            >
              <CoverStage />
              <div className="np-info">
                <div className="np-meta">
                  <div className="np-title">{track.title}</div>
                  <div className="np-artist">{track.artist}</div>
                </div>
                <motion.button className="glyph" aria-label="Add to playlist" whileTap={{ scale: 0.82 }} onClick={() => setAdding(true)}>
                  <PlusIcon size={28} />
                </motion.button>
                <motion.button
                  className={`glyph${liked ? " liked" : ""}`}
                  aria-label="Like"
                  whileTap={{ scale: 0.78 }}
                  onClick={() => toggleLike(track)}
                >
                  <HeartIcon size={28} filled={liked} />
                </motion.button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="lyrics"
              className="np-lyrics"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.38, ease }}
            >
              <div className="np-mini">
                <img className="cover" src={track.cover} alt="" />
                <div>
                  <div className="np-mini-title">{track.title}</div>
                  <div className="np-mini-artist">{track.artist}</div>
                </div>
              </div>
              {lines.length > 0 ? <Lyrics lines={lines} getTime={lyricTime} onSeek={(t) => seek(t - offset.current)} mode={prefs.lyricsMode} /> : <p className="empty">Lyrics aren't available for this song.</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <footer className="np-foot">
        <Scrubber />
        <div className="ctrl">
          <button aria-label="Shuffle" className={shuffle ? "on" : ""} onClick={() => setShuffle((v) => !v)}>
            <ShuffleIcon size={22} />
          </button>
          <button aria-label="Back 10 seconds" onClick={() => skip(-10)}>
            <SkipSecondsIcon size={28} />
          </button>
          <button aria-label="Previous" className="skip" onClick={prev}>
            <PrevIcon size={38} />
          </button>
          <motion.button className="play-big" aria-label={playing ? "Pause" : "Play"} whileTap={{ scale: 0.9 }} onClick={toggle}>
            {playing ? <PauseIcon size={34} /> : <PlayIcon size={34} />}
          </motion.button>
          <button aria-label="Next" className="skip" onClick={next}>
            <NextIcon size={38} />
          </button>
          <button aria-label="Forward 10 seconds" onClick={() => skip(10)}>
            <SkipSecondsIcon size={28} forward />
          </button>
          <button aria-label={repeatLabel(repeat)} aria-pressed={repeat !== "off"} className={repeat !== "off" ? "on" : ""} onClick={cycleRepeat}>
            {repeat === "one" ? <RepeatOneIcon size={22} /> : <RepeatIcon size={22} />}
          </button>
        </div>
        <div className="vote">
          <motion.button className={vote === "down" ? "on" : ""} aria-label="Dislike" whileTap={{ scale: 0.8 }} onClick={() => setVote(vote === "down" ? null : "down")}>
            <ThumbDownIcon size={26} filled={vote === "down"} />
          </motion.button>
          <Dots on={playing} />
          <motion.button className={vote === "up" ? "on" : ""} aria-label="Like song" whileTap={{ scale: 0.8 }} onClick={() => setVote(vote === "up" ? null : "up")}>
            <ThumbUpIcon size={26} filled={vote === "up"} />
          </motion.button>
        </div>
        <button className={`np-quality${delivered?.degraded ? " warn" : ""}`} onClick={() => setQualityOpen(true)}>
          {status === "error" ? "Couldn't load this song" : status === "loading" ? "Loading" : track.remote ? (delivered?.label ?? "Streaming") : demoLabel(prefsQuality)}
        </button>
        <button className="np-handle" aria-label="Open queue" onClick={() => setQueueOpen(true)}>
          <i />
          <span>Queue</span>
        </button>
      </footer>

      <AnimatePresence>{queueOpen && <QueueSheet onClose={() => setQueueOpen(false)} />}</AnimatePresence>
      <AddToPlaylistSheet open={adding} onClose={() => setAdding(false)} track={track} />
      <QualitySheet open={qualityOpen} onClose={() => setQualityOpen(false)} />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} track={track} onAddToPlaylist={() => setAdding(true)} />
    </motion.div>
  );
}
