import { useMemo, useState } from "react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { ChevronLeftIcon, CloseIcon, GridIcon, HeartIcon, LinkIcon, ListIcon, MusicIcon, PlayIcon, PlusIcon, RepeatIcon, RepeatOneIcon, SearchIcon, ShuffleIcon, TrashIcon } from "../components/Icons";
import { NewPlaylistSheet } from "../components/PlaylistSheets";
import { ImportSheet } from "../components/ImportSheet";
import { Sheet } from "../components/Sheet";
import type { Track } from "../data/catalog";
import { deletePlaylist, removeFromPlaylist, toggleLike, useLibrary, type Library as Lib } from "../lib/library";
import { usePlayer } from "../store/player";
import { cycleRepeat, repeatLabel, useRepeat } from "../lib/repeat";

const tabs = ["Playlists", "Albums", "Artists", "Stats", "History"] as const;
type Tab = (typeof tabs)[number];

const periods: [string, number][] = [
  ["4 weeks", 28],
  ["6 months", 183],
  ["Year", 365],
  ["All time", Infinity],
];

type View = { kind: "liked" } | { kind: "playlist"; id: string } | { kind: "album"; key: string } | { kind: "artist"; name: string };

const rise: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};
const stage: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Mosaic({ tracks }: { tracks: Track[] }) {
  const u = tracks.slice(0, 4);
  if (!u.length)
    return (
      <div className="mosaic empty">
        <MusicIcon size={34} />
      </div>
    );
  if (u.length < 4)
    return (
      <div className="mosaic">
        <img src={u[0].cover} alt="" />
      </div>
    );
  return (
    <div className="mosaic four">
      {u.map((t) => (
        <img key={t.id} src={t.cover} alt="" />
      ))}
    </div>
  );
}

const albumKey = (t: Track) => `${t.album || t.title}\u0000${t.artist}`;

function allTracks(lib: Lib): Track[] {
  const m = new Map<string, Track>();
  [...lib.liked.map((x) => x.t), ...lib.playlists.flatMap((p) => p.tracks), ...lib.history.map((x) => x.t)].forEach((t) => m.set(t.id, t));
  return [...m.values()];
}

function Rows({ tracks, onPlay, onRemove }: { tracks: Track[]; onPlay: (t: Track) => void; onRemove?: (t: Track) => void }) {
  return (
    <div className="rows">
      {tracks.map((t) => (
        <div key={t.id} className="trow">
          <button className="trow-main" onClick={() => onPlay(t)}>
            <img className="cover" src={t.cover} alt="" />
            <span className="trow-meta">
              <b>{t.title}</b>
              <small>{t.artist}</small>
            </span>
            <span className="trow-time">{fmt(t.duration)}</span>
          </button>
          {onRemove && (
            <button className="trow-x" aria-label="Remove" onClick={() => onRemove(t)}>
              <CloseIcon size={20} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function Detail({ view, lib, onBack }: { view: View; lib: Lib; onBack: () => void }) {
  const { play } = usePlayer();
  const [confirm, setConfirm] = useState(false);

  let title = "";
  let sub = "";
  let tracks: Track[] = [];
  let remove: ((t: Track) => void) | undefined;
  let deletable: string | null = null;
  let liked = false;

  if (view.kind === "liked") {
    title = "Liked Songs";
    tracks = lib.liked.map((x) => x.t);
    remove = (t) => toggleLike(t);
    liked = true;
  } else if (view.kind === "playlist") {
    const p = lib.playlists.find((x) => x.id === view.id);
    title = p?.name ?? "Playlist";
    tracks = p?.tracks ?? [];
    remove = (t) => removeFromPlaylist(view.id, t.id);
    deletable = p ? p.id : null;
  } else if (view.kind === "album") {
    tracks = allTracks(lib).filter((t) => albumKey(t) === view.key);
    title = tracks[0]?.album || tracks[0]?.title || "Album";
    sub = tracks[0]?.artist ?? "";
  } else {
    title = view.name;
    tracks = allTracks(lib).filter((t) => t.artist === view.name);
    sub = "Artist";
  }

  const repeat = useRepeat();
  const go = (list: Track[]) => list.length && play(list[0], list);
  const shuffle = () => go([...tracks].sort(() => Math.random() - 0.5));
  const mins = Math.round(tracks.reduce((a, t) => a + t.duration, 0) / 60);

  return (
    <motion.div className="screen" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
      <div className="det-top">
        <button className="round glass" aria-label="Back" onClick={onBack}>
          <ChevronLeftIcon />
        </button>
        {deletable && (
          <button className="round glass" aria-label="Delete playlist" onClick={() => setConfirm(true)}>
            <TrashIcon />
          </button>
        )}
      </div>
      <div className="det-head">
        {liked ? (
          <div className="mosaic liked-tile">
            <HeartIcon size={64} filled />
          </div>
        ) : (
          <Mosaic tracks={tracks} />
        )}
        <h1 className="det-title">{title}</h1>
        <p className="det-sub">
          {sub && `${sub}, `}
          {plural(tracks.length, "song")}
          {tracks.length ? `, ${mins} min` : ""}
        </p>
        <div className="det-actions">
          <button className="det-play" disabled={!tracks.length} onClick={() => go(tracks)}>
            <PlayIcon size={22} />
            Play
          </button>
          <button className="det-shuffle glass" disabled={!tracks.length} onClick={shuffle}>
            <ShuffleIcon size={21} />
            Shuffle
          </button>
          <button className={`det-repeat glass${repeat !== "off" ? " on" : ""}`} disabled={!tracks.length} aria-label={repeatLabel(repeat)} aria-pressed={repeat !== "off"} onClick={cycleRepeat}>
            {repeat === "one" ? <RepeatOneIcon size={21} /> : <RepeatIcon size={21} />}
          </button>
        </div>
      </div>
      {tracks.length ? <Rows tracks={tracks} onPlay={(t) => play(t, tracks)} onRemove={remove} /> : <p className="empty">Nothing here yet. Add songs from the player with the plus button.</p>}

      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Delete playlist?">
        <p className="sheet-note">"{title}" will be removed. The songs stay in your library.</p>
        <button
          className="wide-btn danger"
          onClick={() => {
            if (deletable) deletePlaylist(deletable);
            setConfirm(false);
            onBack();
          }}
        >
          Delete
        </button>
        <button className="wide-btn ghost" onClick={() => setConfirm(false)}>
          Cancel
        </button>
      </Sheet>
    </motion.div>
  );
}

export function LibraryPage() {
  const lib = useLibrary();
  const { play } = usePlayer();
  const [tab, setTab] = useState<Tab>("Playlists");
  const [view, setView] = useState<View | null>(null);
  const [grid, setGrid] = useState(true);
  const [q, setQ] = useState("");
  const [period, setPeriod] = useState(1);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const needle = q.trim().toLowerCase();

  const albums = useMemo(() => {
    const m = new Map<string, Track[]>();
    allTracks(lib).forEach((t) => m.set(albumKey(t), [...(m.get(albumKey(t)) ?? []), t]));
    return [...m.entries()].map(([key, ts]) => ({ key, name: ts[0].album || ts[0].title, artist: ts[0].artist, tracks: ts }));
  }, [lib]);

  const artists = useMemo(() => {
    const m = new Map<string, Track[]>();
    allTracks(lib).forEach((t) => m.set(t.artist, [...(m.get(t.artist) ?? []), t]));
    return [...m.entries()].map(([name, ts]) => ({ name, tracks: ts }));
  }, [lib]);

  const stats = useMemo(() => {
    const days = periods[period][1];
    const cutoff = days === Infinity ? 0 : Date.now() - days * 86400000;
    const h = lib.history.filter((p) => p.at >= cutoff);
    const bySong = new Map<string, { t: Track; n: number }>();
    const byArtist = new Map<string, { t: Track; n: number }>();
    h.forEach((p) => {
      bySong.set(p.t.id, { t: p.t, n: (bySong.get(p.t.id)?.n ?? 0) + 1 });
      byArtist.set(p.t.artist, { t: bySong.get(p.t.id)!.t, n: (byArtist.get(p.t.artist)?.n ?? 0) + 1 });
    });
    return {
      count: h.length,
      minutes: Math.round(h.reduce((a, p) => a + p.secs, 0) / 60),
      artists: byArtist.size,
      songs: [...bySong.values()].sort((a, b) => b.n - a.n).slice(0, 5),
      top: [...byArtist.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5),
    };
  }, [lib.history, period]);

  const days = useMemo(() => {
    const out: { label: string; items: Lib["history"] }[] = [];
    const today = new Date().toDateString();
    const yest = new Date(Date.now() - 86400000).toDateString();
    lib.history.slice(0, 200).forEach((p) => {
      const d = new Date(p.at);
      const label = d.toDateString() === today ? "Today" : d.toDateString() === yest ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(p);
      else out.push({ label, items: [p] });
    });
    return out;
  }, [lib.history]);

  const playlists = lib.playlists.filter((p) => !needle || p.name.toLowerCase().includes(needle));
  const showLiked = !needle || "liked songs".includes(needle);

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {view ? (
          <Detail key="detail" view={view} lib={lib} onBack={() => setView(null)} />
        ) : (
          <motion.div key="main" className="screen" variants={stage} initial="hidden" animate="show" exit={{ opacity: 0, x: -30 }}>
            <motion.h1 className="page-title" variants={rise}>
              Library
            </motion.h1>

            <motion.div className="lib-tabs glass" variants={rise}>
              {tabs.map((t) => (
                <button key={t} className="lib-tab" aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {tab === t && <motion.span layoutId="lib-pill" className="seg-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span>{t}</span>
                </button>
              ))}
            </motion.div>

            {(tab === "Playlists" || tab === "Albums" || tab === "Artists") && (
              <motion.div className="lib-tool" variants={rise}>
                <label className="field glass lib-search">
                  <SearchIcon />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${tab.toLowerCase()}`} />
                </label>
                {tab === "Playlists" && (
                  <button className="round glass" aria-label="Import from a link" onClick={() => setImporting(true)}>
                    <LinkIcon size={20} />
                  </button>
                )}
                {tab === "Playlists" && (
                  <div className="view-toggle glass">
                    <button aria-pressed={grid} aria-label="Grid" onClick={() => setGrid(true)}>
                      <GridIcon size={21} />
                    </button>
                    <button aria-pressed={!grid} aria-label="List" onClick={() => setGrid(false)}>
                      <ListIcon size={21} />
                    </button>
                  </div>
                )}
              </motion.div>
            )}

            {tab === "Playlists" && (
              <motion.div className={grid ? "pl-grid" : "pl-list"} variants={rise}>
                {showLiked && (
                  <button className="pl-card" onClick={() => setView({ kind: "liked" })}>
                    <span className="mosaic liked-tile">
                      <HeartIcon size={grid ? 52 : 26} filled />
                    </span>
                    <span className="pl-card-text">
                      <b>Liked Songs</b>
                      <small>{plural(lib.liked.length, "song")}</small>
                    </span>
                  </button>
                )}
                {playlists.map((p) => (
                  <button key={p.id} className="pl-card" onClick={() => setView({ kind: "playlist", id: p.id })}>
                    <Mosaic tracks={p.tracks} />
                    <span className="pl-card-text">
                      <b>{p.name}</b>
                      <small>{plural(p.tracks.length, "song")}</small>
                    </span>
                  </button>
                ))}
              </motion.div>
            )}

            {tab === "Albums" && (
              <motion.div className="pl-grid" variants={rise}>
                {albums
                  .filter((a) => !needle || (a.name + a.artist).toLowerCase().includes(needle))
                  .map((a) => (
                    <button key={a.key} className="pl-card" onClick={() => setView({ kind: "album", key: a.key })}>
                      <Mosaic tracks={a.tracks} />
                      <span className="pl-card-text">
                        <b>{a.name}</b>
                        <small>{a.artist}</small>
                      </span>
                    </button>
                  ))}
                {albums.length === 0 && <p className="empty wide">Play or like some songs and their albums will show up here.</p>}
              </motion.div>
            )}

            {tab === "Artists" && (
              <motion.div className="artist-grid" variants={rise}>
                {artists
                  .filter((a) => !needle || a.name.toLowerCase().includes(needle))
                  .map((a) => (
                    <button key={a.name} className="artist-card" onClick={() => setView({ kind: "artist", name: a.name })}>
                      <img src={a.tracks[0].cover} alt="" />
                      <b>{a.name}</b>
                      <small>{plural(a.tracks.length, "song")}</small>
                    </button>
                  ))}
                {artists.length === 0 && <p className="empty wide">Artists you play or like will show up here.</p>}
              </motion.div>
            )}

            {tab === "Stats" && (
              <motion.div variants={rise}>
                <div className="chips lib-chips">
                  {periods.map(([label], i) => (
                    <button key={label} className="chip" aria-pressed={period === i} onClick={() => setPeriod(i)}>
                      {label}
                    </button>
                  ))}
                </div>
                {stats.count === 0 ? (
                  <p className="empty">Nothing played in this period yet.</p>
                ) : (
                  <>
                    <div className="stat-tiles">
                      <div className="stat glass">
                        <b>{stats.minutes.toLocaleString()}</b>
                        <small>minutes</small>
                      </div>
                      <div className="stat glass">
                        <b>{stats.count.toLocaleString()}</b>
                        <small>plays</small>
                      </div>
                      <div className="stat glass">
                        <b>{stats.artists}</b>
                        <small>artists</small>
                      </div>
                    </div>
                    <h2 className="lib-h2">Top songs</h2>
                    <div className="rank">
                      {stats.songs.map((s, i) => (
                        <button key={s.t.id} className="rank-row" onClick={() => play(s.t, stats.songs.map((x) => x.t))}>
                          <span className="rank-n">{i + 1}</span>
                          <img className="cover" src={s.t.cover} alt="" />
                          <span className="trow-meta">
                            <b>{s.t.title}</b>
                            <small>{s.t.artist}</small>
                          </span>
                          <span className="trow-time">{plural(s.n, "play")}</span>
                        </button>
                      ))}
                    </div>
                    <h2 className="lib-h2">Top artists</h2>
                    <div className="rank">
                      {stats.top.map(([name, v], i) => (
                        <button key={name} className="rank-row" onClick={() => setView({ kind: "artist", name })}>
                          <span className="rank-n">{i + 1}</span>
                          <img className="cover round-img" src={v.t.cover} alt="" />
                          <span className="trow-meta">
                            <b>{name}</b>
                          </span>
                          <span className="trow-time">{plural(v.n, "play")}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </motion.div>
            )}

            {tab === "History" && (
              <motion.div variants={rise}>
                {days.length === 0 && <p className="empty">Songs you listen to will show up here, newest first.</p>}
                {days.map((d) => (
                  <div key={d.label}>
                    <h2 className="lib-h2 day">{d.label}</h2>
                    <div className="rows">
                      {d.items.map((p) => (
                        <button key={p.at} className="trow-main solo" onClick={() => play(p.t, d.items.map((x) => x.t))}>
                          <img className="cover" src={p.t.cover} alt="" />
                          <span className="trow-meta">
                            <b>{p.t.title}</b>
                            <small>{p.t.artist}</small>
                          </span>
                          <span className="trow-time">{new Date(p.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {!view && tab === "Playlists" && (
        <motion.button className="fab glass" aria-label="New playlist" initial={{ scale: 0 }} animate={{ scale: 1 }} whileTap={{ scale: 0.9 }} transition={{ type: "spring", stiffness: 420, damping: 24 }} onClick={() => setCreating(true)}>
          <PlusIcon size={26} />
        </motion.button>
      )}
      <NewPlaylistSheet open={creating} onClose={() => setCreating(false)} />
      <ImportSheet
        open={importing}
        onClose={() => setImporting(false)}
        onOpen={(id) => {
          setTab("Playlists");
          setView({ kind: "playlist", id });
        }}
      />
    </>
  );
}
