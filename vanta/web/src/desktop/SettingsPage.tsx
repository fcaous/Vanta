import { useEffect, useState, type ReactNode } from "react";
import { DISCORD_INVITE, loadDiscordConfig, openInvite } from "../lib/discord";
import { tiers, type QualityId } from "../audio/quality";
import * as engine from "../lib/engine";
import { clearHistory } from "../lib/library";
import { setPrefs, usePrefs, type LyricsMode } from "../lib/prefs";
import { accents, setAccent, setBg, useAccentId, useBg, type Bg } from "../lib/theme";
import type { User } from "../lib/auth";
import { usePlayer } from "../store/player";

const sections = [
  { id: "account", label: "Account" },
  { id: "look", label: "Appearance" },
  { id: "play", label: "Playback" },
  { id: "lyrics", label: "Lyrics" },
  { id: "offline", label: "Offline" },
  { id: "discord", label: "Discord" },
  { id: "stream", label: "Streaming" },
  { id: "about", label: "About" },
] as const;
type Section = (typeof sections)[number]["id"];

function Row({ title, sub, children, wide }: { title: string; sub?: string; children?: ReactNode; wide?: boolean }) {
  return (
    <div className={`ds-row${wide ? " wide" : ""}`}>
      <div className="ds-text">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </div>
      {children && <div className="ds-ctl">{children}</div>}
    </div>
  );
}

const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button className="ds-switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
);

function Pick<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="ds-seg" role="radiogroup">
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsPage({ user, onSignOut, onRedoTaste, onDownloads }: { user: User; onSignOut: () => void; onRedoTaste: () => void; onDownloads: () => void }) {
  const prefs = usePrefs();
  const accent = useAccentId();
  const bg = useBg();
  const { delivered, track, status } = usePlayer();
  const [sec, setSec] = useState<Section>("account");
  const [sure, setSure] = useState(false);
  const [url, setUrl] = useState(() => localStorage.getItem("vanta.resolver") ?? "");
  const [key, setKey] = useState(() => localStorage.getItem("vanta.resolver.key") ?? "");
  const [discord, setDiscord] = useState<{ feature: boolean } | null>(null);
  useEffect(() => {
    loadDiscordConfig().then(setDiscord).catch(() => {});
  }, []);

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
  const qualities: { id: QualityId; label: string; sub: string }[] = [
    { id: "auto", label: "Auto", sub: "Best your connection can handle" },
    ...[...tiers].reverse().map((t) => ({ id: t.id as QualityId, label: t.label, sub: t.sub })),
  ];

  return (
    <div className="page ds">
      <header className="phead">
        <div>
          <small>Vanta</small>
          <h1>Settings</h1>
        </div>
      </header>
      <div className="ds-layout">
        <nav className="ds-nav" aria-label="Settings sections">
          {sections.map((s) => (
            <button key={s.id} aria-current={sec === s.id ? "page" : undefined} onClick={() => setSec(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>

        <section className="ds-panel" key={sec}>
          <h2>{sections.find((s) => s.id === sec)!.label}</h2>

          {sec === "account" && (
            <>
              <div className="ds-me">
                <i>{user.name.slice(0, 1).toUpperCase()}</i>
                <div>
                  <b>{user.name}</b>
                  <small>{user.username ? `@${user.username}` : ""}{user.username && user.email ? " · " : ""}{user.email || (user.username ? "" : "Demo account")}</small>
                </div>
                <button className="btn" onClick={onSignOut}>
                  Sign out
                </button>
              </div>
              <Row title="Music taste" sub="Answer the sign-up questions again">
                <button className="btn" onClick={onRedoTaste}>
                  Redo
                </button>
              </Row>
              <Row title="Listening history" sub="Clearing it also resets your stats. Liked songs and playlists stay.">
                {sure ? (
                  <span className="ds-inline">
                    <button
                      className="btn danger"
                      onClick={() => {
                        clearHistory();
                        setSure(false);
                      }}
                    >
                      Yes, clear it
                    </button>
                    <button className="btn" onClick={() => setSure(false)}>
                      Keep
                    </button>
                  </span>
                ) : (
                  <button className="btn" onClick={() => setSure(true)}>
                    Clear history
                  </button>
                )}
              </Row>
            </>
          )}

          {sec === "look" && (
            <>
              <Row title="Accent color" sub="Buttons, highlights and progress" wide>
                <div className="ds-swatches">
                  {accents.map((a) => (
                    <button key={a.id} className={a.id === "song" ? "song" : ""} aria-pressed={accent === a.id} aria-label={a.name} title={a.name} style={a.id === "song" ? undefined : { background: a.hex }} onClick={() => setAccent(a.id)} />
                  ))}
                </div>
              </Row>
              <Row title="Background" sub="What sits behind your music">
                <Pick<Bg>
                  value={bg}
                  onChange={setBg}
                  options={[
                    { id: "theme", label: "Cover theme" },
                    { id: "cover", label: "Full cover" },
                    { id: "mono", label: "Silver" },
                  ]}
                />
              </Row>
              <Row title="Calm mode" sub="Fewer animations and transitions">
                <Toggle on={prefs.calm} onChange={(v) => setPrefs({ calm: v })} label="Calm mode" />
              </Row>
            </>
          )}

          {sec === "play" && (
            <>
              <div className="ds-now">
                <small>{track.remote ? "Playing now" : "Nothing from the live service playing"}</small>
                <b>{status === "loading" ? "Loading…" : (delivered?.label ?? "—")}</b>
                {delivered?.degraded && delivered.reason && <em>{delivered.reason}</em>}
              </div>
              <Row title="Audio quality" sub="All qualities are free. The player shows what you are really getting." wide>
                <div className="ds-radios">
                  {qualities.map((q) => (
                    <button key={q.id} role="radio" aria-checked={prefs.quality === q.id} onClick={() => setPrefs({ quality: q.id })}>
                      <i />
                      <span>
                        <b>{q.label}</b>
                        <small>{q.sub}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </Row>
              <Row title="Crossfade" sub="Blend the end of one song into the next">
                <select className="ds-select" value={prefs.crossfade} onChange={(e) => setPrefs({ crossfade: Number(e.target.value) })}>
                  <option value={0}>Off</option>
                  <option value={3}>3 seconds</option>
                  <option value={6}>6 seconds</option>
                  <option value={10}>10 seconds</option>
                </select>
              </Row>
              <Row title="Normalize volume" sub="Keeps loud songs from jumping out">
                <Toggle on={prefs.normalize} onChange={(v) => setPrefs({ normalize: v })} label="Normalize volume" />
              </Row>
            </>
          )}

          {sec === "lyrics" && (
            <>
              <Row title="Highlight style" sub="How lyrics light up as they are sung">
                <Pick<LyricsMode>
                  value={prefs.lyricsMode}
                  onChange={(v) => setPrefs({ lyricsMode: v })}
                  options={[
                    { id: "syllable", label: "Syllable" },
                    { id: "word", label: "Word" },
                    { id: "line", label: "Line" },
                  ]}
                />
              </Row>
              <Row title="Sync to the audio" sub="Listens to the song to line syllables up with the vocals">
                <Toggle on={prefs.autoSync} onChange={(v) => setPrefs({ autoSync: v })} label="Sync to the audio" />
              </Row>
              <Row title="Timing offset" sub="Nudge lyrics earlier or later for every song">
                <span className="ds-range">
                  <input type="range" min={-3} max={3} step={0.1} value={off} aria-label="Timing offset" onChange={(e) => setPrefs({ lyricsOffset: Math.round(Number(e.target.value) * 10) / 10 })} />
                  <output>
                    {off > 0 ? "+" : ""}
                    {off.toFixed(1)} s
                  </output>
                  <button className="btn" disabled={off === 0} onClick={() => setPrefs({ lyricsOffset: 0 })}>
                    Reset
                  </button>
                </span>
              </Row>
            </>
          )}

          {sec === "offline" && (
            <>
              <Row title="Offline mode" sub="Only play songs saved on this computer">
                <Toggle on={prefs.offlineOnly} onChange={(v) => setPrefs({ offlineOnly: v })} label="Offline mode" />
              </Row>
              <Row title="Save songs as I listen" sub="Keeps a copy so replays work without internet">
                <Toggle on={prefs.autoSave} onChange={(v) => setPrefs({ autoSave: v })} label="Save songs as I listen" />
              </Row>
              <Row title="Only on Wi-Fi or Ethernet" sub="Do not save over a metered connection">
                <Toggle on={prefs.wifiOnly} onChange={(v) => setPrefs({ wifiOnly: v })} label="Wi-Fi only" />
              </Row>
              <Row title="Storage limit" sub="Oldest songs are removed first">
                <select className="ds-select" value={prefs.cacheLimitMB} onChange={(e) => setPrefs({ cacheLimitMB: Number(e.target.value) })}>
                  <option value={500}>500 MB</option>
                  <option value={1024}>1 GB</option>
                  <option value={2048}>2 GB</option>
                  <option value={5120}>5 GB</option>
                  <option value={20480}>20 GB</option>
                </select>
              </Row>
              <Row title="Downloads" sub="See and remove saved songs">
                <button className="btn" onClick={onDownloads}>
                  Manage downloads
                </button>
              </Row>
            </>
          )}

          {sec === "stream" && (
            <>
              {engine.native ? (
                <Row title="Built-in engine" sub="Songs are found and streamed on this computer." />
              ) : (
                <Row title="Resolver server" sub="Address and key of your Vanta resolver. The browser needs this for songs." wide>
                  <div className="ds-fields">
                    <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.20:8787" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                    <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Key" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                    <button className="btn solid" onClick={saveResolver}>
                      Save and reload
                    </button>
                  </div>
                </Row>
              )}
              <Row title="Audius" sub="Always on. Finds higher quality copies of some songs." />
              <Row title="Jamendo client ID" sub="Optional. Adds FLAC copies of Jamendo songs. Free ID from devportal.jamendo.com" wide>
                <div className="ds-fields">
                  <input value={prefs.jamendoId} onChange={(e) => setPrefs({ jamendoId: e.target.value.trim() })} placeholder="Client ID" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                </div>
              </Row>
            </>
          )}

          {sec === "discord" && (
            <>
              <Row title="Discord Rich Presence" sub={discord && !discord.feature ? "Turned off for everyone right now" : "Shows your song, how far in you are, and a button to join our server on your Discord profile"}>
                <Toggle on={prefs.discordRpc} onChange={(v) => setPrefs({ discordRpc: v })} label="Discord Rich Presence" />
              </Row>
              <Row title="Join our Discord" sub={DISCORD_INVITE}>
                <button className="ds-link" onClick={() => openInvite()}>Open</button>
              </Row>
            </>
          )}

          {sec === "about" && (
            <>
              <Row title="Vanta" sub="Version 0.1.0" />
              <Row title="Keyboard" sub="Space plays or pauses. Left and right arrows skip 5 seconds. Slash focuses search." />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
