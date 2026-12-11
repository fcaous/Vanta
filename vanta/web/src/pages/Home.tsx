import { motion, type Variants } from "motion/react";
import { BellIcon, PauseIcon, PlayIcon, SlidersIcon } from "../components/Icons";
import type { Track } from "../data/catalog";
import * as engine from "../lib/engine";
import { shelves, useSongs } from "../lib/shelves";
import type { Taste } from "../lib/taste";
import mark from "../assets/brand/vanta-mark.png";
import { usePlayer } from "../store/player";

const rise: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] } },
};

const stage: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Rail({ title, tracks, loading }: { title: string; tracks: Track[]; loading: boolean }) {
  const { play } = usePlayer();
  if (!loading && !tracks.length) return null;
  return (
    <motion.section className="section" variants={rise}>
      <div className="section-head">
        <h2>{title}</h2>
      </div>
      <div className="rail">
        {tracks.map((t) => (
          <button key={t.id} className="card" onClick={() => play(t, tracks)}>
            <img className="cover" src={t.cover} alt="" />
            <div className="card-title">{t.title}</div>
            <div className="card-sub">{t.artist}</div>
          </button>
        ))}
      </div>
    </motion.section>
  );
}

export function Home({ name, taste, onOpenPlayer, onOpenSettings }: { name: string; taste: Taste | null; onOpenPlayer: () => void; onOpenSettings: () => void }) {
  const { track, playing, position, toggle } = usePlayer();
  const lead = taste?.artists[0] ?? null;
  const mine = useSongs(lead);
  const top = useSongs(shelves.top.query);
  const fresh = useSongs(shelves.fresh.query);
  const chill = useSongs(shelves.chill.query);
  const idle = track.id === "none";

  return (
    <motion.div className="screen" variants={stage} initial="hidden" animate="show">
      <motion.header className="top" variants={rise}>
        <img className="mark" src={mark} alt="Vanta" />
        <div className="top-actions">
          <button className="round glass" aria-label="Notifications">
            <BellIcon />
          </button>
          <button className="round glass" aria-label="Settings" onClick={onOpenSettings}>
            <SlidersIcon />
          </button>
          <button className="round glass avatar" aria-label="Profile" onClick={onOpenSettings}>
            {name.slice(0, 1).toUpperCase()}
          </button>
        </div>
      </motion.header>

      <motion.h1 className="greeting" variants={rise}>
        {greeting()},<span>{name}</span>
      </motion.h1>

      {!engine.live && (
        <motion.p className="offline-banner" variants={rise}>
          Real songs need the built-in engine (the app) or a resolver server. Add one in Settings.
        </motion.p>
      )}

      {!idle && (
        <motion.button className="hero glass" variants={rise} onClick={onOpenPlayer}>
          <img className="cover hero-cover" src={track.cover} alt="" />
          <div className="hero-meta">
            <div className="hero-state">
              <span className={`bars${playing ? "" : " paused"}`}>
                <i />
                <i />
                <i />
              </span>
              Now playing
            </div>
            <div className="hero-title">{track.title}</div>
            <div className="hero-artist">{track.artist}</div>
          </div>
          <span
            className="play-btn"
            role="button"
            aria-label={playing ? "Pause" : "Play"}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </span>
          <div className="progress">
            <i style={{ width: `${(position / (track.duration || 1)) * 100}%` }} />
          </div>
        </motion.button>
      )}

      {lead && <Rail title={`Because you like ${lead}`} tracks={mine.tracks} loading={mine.loading} />}
      <Rail title={shelves.top.title} tracks={top.tracks} loading={top.loading} />
      <Rail title={shelves.fresh.title} tracks={fresh.tracks} loading={fresh.loading} />
      <Rail title={shelves.chill.title} tracks={chill.tracks} loading={chill.loading} />
    </motion.div>
  );
}
