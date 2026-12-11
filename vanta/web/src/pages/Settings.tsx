import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Backdrop } from "../components/Backdrop";
import { Sheet } from "../components/Sheet";
import { Seg, Switch } from "../components/Controls";
import { QualitySheet, demoLabel } from "../components/QualitySheet";
import { tiers } from "../audio/quality";
import { DownloadIcon, ChevronLeftIcon, ChevronRightIcon, InfoIcon, LogOutIcon, LyricsIcon, MinusIcon, MusicIcon, PaletteIcon, PlusIcon, ServerIcon, TrashIcon, UserIcon } from "../components/Icons";
import * as engine from "../lib/engine";
import { clearHistory } from "../lib/library";
import { setPrefs, usePrefs, type LyricsMode } from "../lib/prefs";
import { accents, setAccent, setBg, useAccentId, useBg, type Bg } from "../lib/theme";
import type { User } from "../lib/auth";

const ease = [0.22, 1, 0.36, 1] as const;

function Row({ icon, title, sub, children, onClick, danger, stack }: { icon: ReactNode; title: string; sub?: string; children?: ReactNode; onClick?: () => void; danger?: boolean; stack?: boolean }) {
  const body = (
    <>
      <span className={`set-ico${danger ? " danger" : ""}`}>{icon}</span>
      <span className="set-text">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      {children && <span className="set-ctl">{children}</span>}
    </>
  );
  return onClick ? (
    <button className={`set-row${stack ? " stack" : ""}`} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={`set-row${stack ? " stack" : ""}`}>{body}</div>
  );
}

export function Settings({ user, onClose, onSignOut, onRedoTaste, onOpenDownloads }: { user: User; onClose: () => void; onSignOut: () => void; onRedoTaste: () => void; onOpenDownloads: () => void }) {
  const prefs = usePrefs();
  const accent = useAccentId();
  const bg = useBg();
  const [confirm, setConfirm] = useState(false);
  const [quality, setQuality] = useState(false);
  const [url, setUrl] = useState(() => localStorage.getItem("vanta.resolver") ?? "");
  const [key, setKey] = useState(() => localStorage.getItem("vanta.resolver.key") ?? "");

  const saveResolver = () => {
    try {
      if (url.trim()) {
        localStorage.setItem("vanta.resolver", url.trim());
        localStorage.setItem("vanta.resolver.key", key.trim());
      } else {
        localStorage.removeItem("vanta.resolver");
        localStorage.removeItem("vanta.resolver.key");
      }
    } catch {}
    location.reload();
  };

  const off = prefs.lyricsOffset;
  const step = (d: number) => setPrefs({ lyricsOffset: Math.round(Math.max(-3, Math.min(3, off + d)) * 10) / 10 });

  return (
    <motion.div className="set" initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", stiffness: 280, damping: 32 }}>
      <Backdrop />
      <div className="set-scroll">
        <div className="set-top">
          <button className="round glass" aria-label="Back" onClick={onClose}>
            <ChevronLeftIcon />
          </button>
        </div>
        <h1 className="page-title">Settings</h1>

        <motion.div className="set-profile glass" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
          <span className="set-avatar">{user.name.slice(0, 1).toUpperCase()}</span>
          <span className="set-text">
            <b>{user.name}</b>
            <small>{user.username ? `@${user.username}` : ""}{user.username && user.email ? " · " : ""}{user.email || (user.username ? "" : "Demo account")}</small>
          </span>
        </motion.div>

        <h2 className="set-h">Appearance</h2>
        <div className="set-card glass">
          <Row icon={<PaletteIcon size={21} />} title="Accent color" sub="Used for buttons, highlights and progress" stack>
            <div className="swatches">
              {accents.map((a) => (
                <button key={a.id} className={`swatch${a.id === "song" ? " song" : ""}`} aria-pressed={accent === a.id} aria-label={a.name} style={a.id === "song" ? undefined : { background: a.hex }} onClick={() => setAccent(a.id)} />
              ))}
            </div>
          </Row>
          <Row icon={<MusicIcon size={21} />} title="Background" sub="What sits behind your music" stack>
            <Seg<Bg>
              id="bg"
              value={bg}
              onChange={setBg}
              options={[
                { id: "theme", label: "Cover theme" },
                { id: "cover", label: "Full cover" },
                { id: "mono", label: "Silver" },
              ]}
            />
          </Row>
          <Row icon={<InfoIcon size={21} />} title="Calm mode" sub="Fewer animations and transitions">
            <Switch on={prefs.calm} onChange={(v) => setPrefs({ calm: v })} label="Calm mode" />
          </Row>
        </div>

        <h2 className="set-h">Audio</h2>
        <div className="set-card glass">
          <Row icon={<MusicIcon size={21} />} title="Audio quality" sub={prefs.quality === "auto" ? "Auto" : (tiers.find((t) => t.id === prefs.quality)?.label ?? demoLabel(prefs.quality))} onClick={() => setQuality(true)}>
            <ChevronRightIcon size={20} />
          </Row>
          <Row icon={<InfoIcon size={21} />} title="Crossfade" sub="Blend the end of one song into the next" stack>
            <Seg<string>
              id="cf"
              value={String(prefs.crossfade)}
              onChange={(v) => setPrefs({ crossfade: Number(v) })}
              options={[
                { id: "0", label: "Off" },
                { id: "3", label: "3 s" },
                { id: "6", label: "6 s" },
                { id: "10", label: "10 s" },
              ]}
            />
          </Row>
          <Row icon={<MusicIcon size={21} />} title="Normalize volume" sub="Keeps loud songs from jumping out">
            <Switch on={prefs.normalize} onChange={(v) => setPrefs({ normalize: v })} label="Normalize volume" />
          </Row>
        </div>

        <h2 className="set-h">Lyrics</h2>
        <div className="set-card glass">
          <Row icon={<LyricsIcon size={21} />} title="Highlight style" sub="How lyrics light up as they are sung" stack>
            <Seg<LyricsMode>
              id="hl"
              value={prefs.lyricsMode}
              onChange={(v) => setPrefs({ lyricsMode: v })}
              options={[
                { id: "syllable", label: "Syllable" },
                { id: "word", label: "Word" },
                { id: "line", label: "Line" },
              ]}
            />
          </Row>
          <Row icon={<MusicIcon size={21} />} title="Sync to the audio" sub="Listens to the song to line syllables up with the vocals">
            <Switch on={prefs.autoSync} onChange={(v) => setPrefs({ autoSync: v })} label="Sync to the audio" />
          </Row>
          <Row icon={<InfoIcon size={21} />} title="Timing offset" sub="Nudge lyrics earlier or later for every song">
            <div className="stepper">
              <button aria-label="Earlier" onClick={() => step(-0.1)}>
                <MinusIcon size={18} />
              </button>
              <span>{off > 0 ? "+" : ""}{off.toFixed(1)} s</span>
              <button aria-label="Later" onClick={() => step(0.1)}>
                <PlusIcon size={18} />
              </button>
            </div>
          </Row>
        </div>

        <h2 className="set-h">Offline</h2>
        <div className="set-card glass">
          <Row icon={<DownloadIcon size={21} />} title="Offline mode" sub="Only play songs saved on this device">
            <Switch on={prefs.offlineOnly} onChange={(v) => setPrefs({ offlineOnly: v })} label="Offline mode" />
          </Row>
          <Row icon={<MusicIcon size={21} />} title="Save songs as I listen" sub="Keeps a copy so replays work without internet">
            <Switch on={prefs.autoSave} onChange={(v) => setPrefs({ autoSave: v })} label="Save songs as I listen" />
          </Row>
          <Row icon={<InfoIcon size={21} />} title="Wi-Fi only" sub="Do not save over mobile data">
            <Switch on={prefs.wifiOnly} onChange={(v) => setPrefs({ wifiOnly: v })} label="Wi-Fi only" />
          </Row>
          <Row icon={<ServerIcon size={21} />} title="Storage limit" sub="Oldest songs are removed first" stack>
            <Seg<string>
              id="cache"
              value={String(prefs.cacheLimitMB)}
              onChange={(v) => setPrefs({ cacheLimitMB: Number(v) })}
              options={[
                { id: "500", label: "500 MB" },
                { id: "1024", label: "1 GB" },
                { id: "2048", label: "2 GB" },
                { id: "5120", label: "5 GB" },
              ]}
            />
          </Row>
          <Row icon={<DownloadIcon size={21} />} title="Manage downloads" onClick={onOpenDownloads}>
            <ChevronRightIcon size={20} />
          </Row>
        </div>

        <h2 className="set-h">Streaming</h2>
        <div className="set-card glass">
          {engine.native ? (
            <Row icon={<ServerIcon size={21} />} title="Built-in engine" sub="Songs are found and streamed on this device" />
          ) : (
            <Row icon={<ServerIcon size={21} />} title="Resolver server" sub="Address of your Vanta resolver. Songs need this in the browser." stack>
              <div className="set-fields">
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.20:8787" autoCapitalize="none" autoCorrect="off" />
                <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Key" autoCapitalize="none" autoCorrect="off" />
                <button className="wide-btn slim" onClick={saveResolver}>
                  Save and reload
                </button>
              </div>
            </Row>
          )}
        </div>

        <h2 className="set-h">Extra sources</h2>
        <div className="set-card glass">
          <Row icon={<MusicIcon size={21} />} title="Audius" sub="Always on. Finds higher quality copies of some songs. Nothing to set up." />
          <Row icon={<MusicIcon size={21} />} title="Jamendo client ID" sub="Optional. Adds FLAC copies of Jamendo songs. Free ID from devportal.jamendo.com" stack>
            <div className="set-fields">
              <input value={prefs.jamendoId} onChange={(e) => setPrefs({ jamendoId: e.target.value.trim() })} placeholder="Client ID" autoCapitalize="none" autoCorrect="off" />
            </div>
          </Row>
        </div>

        <h2 className="set-h">Your data</h2>
        <div className="set-card glass">
          <Row icon={<MusicIcon size={21} />} title="Redo music taste" sub="Answer the sign-up questions again" onClick={onRedoTaste}>
            <ChevronRightIcon size={20} />
          </Row>
          <Row icon={<TrashIcon size={21} />} title="Clear listening history" sub="Resets your stats too" onClick={() => setConfirm(true)}>
            <ChevronRightIcon size={20} />
          </Row>
          <Row icon={<LogOutIcon size={21} />} title="Sign out" onClick={onSignOut} danger />
        </div>

        <h2 className="set-h">About</h2>
        <div className="set-card glass">
          <Row icon={<UserIcon size={21} />} title="Vanta" sub="Version 0.1.0" />
        </div>
      </div>

      <QualitySheet open={quality} onClose={() => setQuality(false)} />
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Clear history?">
        <p className="sheet-note">Your history and listening stats will be erased. Liked songs and playlists stay.</p>
        <button
          className="wide-btn danger"
          onClick={() => {
            clearHistory();
            setConfirm(false);
          }}
        >
          Clear history
        </button>
        <button className="wide-btn ghost" onClick={() => setConfirm(false)}>
          Cancel
        </button>
      </Sheet>
    </motion.div>
  );
}
