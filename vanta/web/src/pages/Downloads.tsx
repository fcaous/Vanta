import { useState } from "react";
import { motion, type Variants } from "motion/react";
import { CloseIcon, DownloadIcon } from "../components/Icons";
import { Switch } from "../components/Controls";
import { getLibrary } from "../lib/library";
import { remove, useOffline, getOffline } from "../lib/offline";
import { setPrefs, usePrefs } from "../lib/prefs";
import { saveForOffline } from "../lib/streams";
import { usePlayer } from "../store/player";

const rise: Variants = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } } };
const stage: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };

const size = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1048576))} MB`);

export function DownloadsPage() {
  const off = useOffline();
  const prefs = usePrefs();
  const { play } = usePlayer();
  const [busy, setBusy] = useState<string | null>(null);
  const limit = prefs.cacheLimitMB * 1048576;
  const pct = Math.min(100, (off.usage / limit) * 100);
  const tracks = off.list.map((r) => r.track);
  const active = Object.keys(off.progress);

  const saveLiked = async () => {
    const todo = getLibrary().liked.map((x) => x.t).filter((t) => t.remote && !getOffline().list.some((r) => r.id === t.id));
    for (let i = 0; i < todo.length; i++) {
      setBusy(`Saving ${i + 1} of ${todo.length}`);
      await saveForOffline(todo[i]).catch(() => {});
    }
    setBusy(null);
  };

  return (
    <motion.div className="screen" variants={stage} initial="hidden" animate="show">
      <motion.h1 className="page-title" variants={rise}>
        Downloads
      </motion.h1>

      <motion.div className="set-card glass" variants={rise}>
        <div className="set-row">
          <span className="set-ico">
            <DownloadIcon size={21} />
          </span>
          <span className="set-text">
            <b>Offline mode</b>
            <small>Only play songs saved on this device</small>
          </span>
          <span className="set-ctl">
            <Switch on={prefs.offlineOnly} onChange={(v) => setPrefs({ offlineOnly: v })} label="Offline mode" />
          </span>
        </div>
      </motion.div>

      <motion.div className="meter-card" variants={rise}>
        <div className="meter">
          <i style={{ width: `${pct}%` }} />
        </div>
        <small>
          {size(off.usage)} of {size(limit)} used
        </small>
      </motion.div>

      <motion.div variants={rise}>
        <button className="det-shuffle glass wide-pill" onClick={saveLiked} disabled={!!busy}>
          <DownloadIcon size={20} />
          {busy ?? "Save my liked songs"}
        </button>
      </motion.div>

      <motion.div variants={rise}>
        {off.list.length === 0 && active.length === 0 && (
          <p className="empty">
            {prefs.autoSave ? "Songs you listen to are saved here automatically, so they play without internet." : "Save songs from the player menu to listen without internet."}
          </p>
        )}
        <div className="rows dl">
          {off.list.map((r) => (
            <div key={r.id} className="trow">
              <button className="trow-main" onClick={() => play(r.track, tracks)}>
                <img className="cover" src={r.track.cover} alt="" />
                <span className="trow-meta">
                  <b>{r.track.title}</b>
                  <small>
                    {r.track.artist}
                  </small>
                  <small className="dl-q">
                    {r.label}, {size(r.bytes)}
                  </small>
                </span>
                <span />
              </button>
              <button className="trow-x" aria-label="Remove download" onClick={() => remove(r.id)}>
                <CloseIcon size={20} />
              </button>
            </div>
          ))}
          {active.map((id) => (
            <div key={id} className="dl-active">
              <span>Saving</span>
              <div className="meter">
                <i style={{ width: `${(off.progress[id] ?? 0) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
