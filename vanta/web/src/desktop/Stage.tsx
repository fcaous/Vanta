import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Backdrop } from "../components/Backdrop";
import { ChevronDownIcon, CloseIcon, HeartIcon, NextIcon, PauseIcon, PlayIcon, PlusIcon, PrevIcon, RepeatIcon, RepeatOneIcon, SkipSecondsIcon } from "../components/Icons";
import type { NPMode } from "../pages/NowPlaying";
import { lyricsFor, type Line } from "../data/lyrics";
import * as engine from "../lib/engine";
import { addToPlaylist, createPlaylist, toggleLike, useLibrary } from "../lib/library";
import { usePrefs } from "../lib/prefs";
import { cycleRepeat, repeatLabel, useRepeat } from "../lib/repeat";
import { Lyrics } from "../lyrics/Lyrics";
import { useLyrics } from "../lyrics/useLyrics";
import { usePlayer } from "../store/player";
import { fmt } from "./pages";

export function Stage({ mode, onMode, onClose }: { mode: NPMode; onMode: (m: NPMode) => void; onClose: () => void }) {
  const { track, playing, position, toggle, next, prev, seek, skip, getTime, queue, queueJump, queueRemove, queueClear, status, error } = usePlayer();
  const lib = useLibrary();
  const prefs = usePrefs();
  const repeat = useRepeat();
  const liked = lib.liked.some((x) => x.t.id === track.id);
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [fetched, setFetched] = useState<Line[] | null>(null);
  const tab = mode === "lyrics" ? "lyrics" : "queue";

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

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

  const demo = lyricsFor(track.id, track.duration);
  const { lines } = useLyrics(track, fetched ?? demo, tab === "lyrics" && prefs.autoSync);
  const offset = useRef(prefs.lyricsOffset);
  offset.current = prefs.lyricsOffset;
  const lyricTime = useCallback(() => getTime() + offset.current, [getTime]);

  const dur = track.duration || 0;
  const shown = drag ?? position;
  const commit = () => {
    if (drag !== null) seek(drag);
    setDrag(null);
  };

  return (
    <motion.div className="stage" initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.99 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
      <Backdrop vivid />
      <div className="stage-wash" />
      <button className="stage-x" aria-label="Close" onClick={onClose}>
        <ChevronDownIcon size={22} />
      </button>

      <section className="stage-l">
        <img className="stage-cover" src={track.cover} alt="" />
        <div className="stage-meta">
          <div>
            <h1>{track.title}</h1>
            <p>{track.artist}</p>
            {status === "error" && <small className="bad">{error || "Couldn't load this song"}</small>}
          </div>
          <button className={`ic${liked ? " is-on" : ""}`} aria-label="Like" onClick={() => toggleLike(track)}>
            <HeartIcon size={24} filled={liked} />
          </button>
          <span className="rel">
            <button className="ic" aria-label="Add to playlist" onClick={() => setAdding((v) => !v)}>
              <PlusIcon size={24} />
            </button>
            {adding && (
              <>
                <div className="scrim" onClick={() => setAdding(false)} />
                <div className="pop up">
                  <p>Add to playlist</p>
                  <button
                    onClick={() => {
                      createPlaylist("New playlist", [track]);
                      setAdding(false);
                    }}
                  >
                    <PlusIcon size={16} /> New playlist
                  </button>
                  {lib.playlists.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        addToPlaylist(p.id, track);
                        setAdding(false);
                      }}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </span>
        </div>

        <div className="stage-seek">
          <span>{fmt(shown)}</span>
          <input
            type="range"
            aria-label="Seek"
            min={0}
            max={dur || 1}
            step={0.1}
            value={Math.min(shown, dur || 1)}
            style={{ ["--p" as string]: `${dur ? (shown / dur) * 100 : 0}%` }}
            onChange={(e) => setDrag(Number(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
          />
          <span>{fmt(dur)}</span>
        </div>
        <div className="stage-ctl">
          <button className="ic" aria-label="Back 10 seconds" onClick={() => skip(-10)}>
            <SkipSecondsIcon size={26} />
          </button>
          <button className="ic" aria-label="Previous" onClick={prev}>
            <PrevIcon size={28} />
          </button>
          <button className="pp" aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? <PauseIcon size={30} /> : <PlayIcon size={30} />}
          </button>
          <button className="ic" aria-label="Next" onClick={next}>
            <NextIcon size={28} />
          </button>
          <button className="ic" aria-label="Forward 10 seconds" onClick={() => skip(10)}>
            <SkipSecondsIcon size={26} forward />
          </button>
          <button className={`ic${repeat !== "off" ? " is-on" : ""}`} aria-label={repeatLabel(repeat)} aria-pressed={repeat !== "off"} title={repeatLabel(repeat)} onClick={cycleRepeat}>
            {repeat === "one" ? <RepeatOneIcon size={24} /> : <RepeatIcon size={24} />}
          </button>
        </div>
      </section>

      <section className="stage-r">
        <nav className="stabs">
          <button aria-pressed={tab === "lyrics"} onClick={() => onMode("lyrics")}>
            Lyrics
          </button>
          <button aria-pressed={tab === "queue"} onClick={() => onMode("cover")}>
            Up next
          </button>
        </nav>
        {tab === "lyrics" ? (
          lines.length > 0 ? (
            <div className="stage-lyrics">
              <Lyrics lines={lines} getTime={lyricTime} onSeek={(t) => seek(t - offset.current)} mode={prefs.lyricsMode} />
            </div>
          ) : (
            <p className="stage-empty">{fetched === null || fetched.length ? "Lyrics aren't available for this song." : "Looking for lyrics…"}</p>
          )
        ) : (
          <div className="stage-queue">
            {queue.length === 0 ? (
              <p className="stage-empty">Nothing queued. Songs you play from a list continue here.</p>
            ) : (
              <>
                <button className="btn" onClick={queueClear}>
                  Clear queue
                </button>
                {queue.map((t) => (
                  <div key={t.id} className="qrow">
                    <button onClick={() => queueJump(t)}>
                      <img src={t.cover} alt="" />
                      <span>
                        <b>{t.title}</b>
                        <small>{t.artist}</small>
                      </span>
                    </button>
                    <button className="ic" aria-label="Remove from queue" onClick={() => queueRemove(t.id)}>
                      <CloseIcon size={17} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </section>
    </motion.div>
  );
}
