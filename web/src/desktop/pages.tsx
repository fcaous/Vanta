import { useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, DownloadIcon, HeartIcon, HistoryIcon, LinkIcon, MusicIcon, PauseIcon, PlayIcon, PlusIcon, RepeatIcon, RepeatOneIcon, TrashIcon } from "../components/Icons";
import { Switch } from "../components/Controls";
import { coverUrl, type Track } from "../data/catalog";
import * as engine from "../lib/engine";
import { addToPlaylist, clearHistory, createPlaylist, deletePlaylist, removeFromPlaylist, toggleLike, useLibrary } from "../lib/library";
import { getOffline, remove as removeSaved, useOffline } from "../lib/offline";
import { setPrefs, usePrefs } from "../lib/prefs";
import { mixQueries, shelves, useSongs } from "../lib/shelves";
import { saveForOffline } from "../lib/streams";
import type { Taste } from "../lib/taste";
import { ImportPanel } from "../components/ImportPanel";
import { cycleRepeat, repeatLabel, useRepeat } from "../lib/repeat";
import { usePlayer } from "../store/player";

export type View =
  | { page: "home" }
  | { page: "new" }
  | { page: "charts" }
  | { page: "search"; q: string }
  | { page: "library"; tab: "liked" | "playlists" | "history"; pl?: string }
  | { page: "downloads" }
  | { page: "settings" };

export type Go = (v: View) => void;

export const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const span = (tracks: Track[]) => {
  const m = Math.round(tracks.reduce((a, t) => a + t.duration, 0) / 60);
  return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`;
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 60000);
  if (d < 1) return "Just now";
  if (d < 60) return `${d} min ago`;
  if (d < 1440) return `${Math.floor(d / 60)} hr ago`;
  return `${Math.floor(d / 1440)} d ago`;
};
const shuffled = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);

function Eq() {
  return (
    <span className="eq">
      <i />
      <i />
      <i />
    </span>
  );
}

function Ghost({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="ghost-row" />
      ))}
    </>
  );
}

/* ---------- shared pieces ---------- */

export function Mosaic({ tracks, size = 200 }: { tracks: Track[]; size?: number }) {
  const u = tracks.slice(0, 4);
  return (
    <div className={`dmosaic${u.length >= 4 ? " dfour" : ""}`} style={{ width: size, height: size }}>
      {u.length === 0 ? <MusicIcon size={40} /> : u.length < 4 ? <img src={u[0].cover} alt="" /> : u.map((t) => <img key={t.id} src={t.cover} alt="" />)}
    </div>
  );
}

function AddMenu({ track, onClose }: { track: Track; onClose: () => void }) {
  const lib = useLibrary();
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="pop">
        <p>Add to playlist</p>
        <button
          onClick={() => {
            createPlaylist("New playlist", [track]);
            onClose();
          }}
        >
          <PlusIcon size={16} /> New playlist
        </button>
        {lib.playlists.map((p) => (
          <button
            key={p.id}
            onClick={() => {
              addToPlaylist(p.id, track);
              onClose();
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
    </>
  );
}

export function TrackTable({ tracks, showAlbum = true, onRemove, when }: { tracks: Track[]; showAlbum?: boolean; onRemove?: (t: Track) => void; when?: (i: number) => string }) {
  const { track: cur, playing, play, toggle } = usePlayer();
  const lib = useLibrary();
  const liked = useMemo(() => new Set(lib.liked.map((x) => x.t.id)), [lib.liked]);
  const [menu, setMenu] = useState<string | null>(null);
  return (
    <div className={`ttable${showAlbum ? "" : " no-album"}`}>
      <div className="tt head">
        <span>#</span>
        <span>Title</span>
        {showAlbum && <span>Album</span>}
        <span>{when ? "Played" : ""}</span>
        <span className="r">Time</span>
        <span />
      </div>
      {tracks.map((t, i) => {
        const on = cur.id === t.id;
        return (
          <div key={`${t.id}-${i}`} className={`tt${on ? " is-on" : ""}`} onDoubleClick={() => play(t, tracks)}>
            <button className="idx" aria-label="Play" onClick={() => (on ? toggle() : play(t, tracks))}>
              <b>{on && playing ? <Eq /> : i + 1}</b>
              <span>{on && playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}</span>
            </button>
            <span className="who">
              <img src={t.cover} alt="" />
              <span>
                <b>{t.title}</b>
                <small>{t.artist}</small>
              </span>
            </span>
            {showAlbum && <span className="alb">{t.album}</span>}
            <span className="alb">{when ? when(i) : ""}</span>
            <span className="r dim">{t.duration ? fmt(t.duration) : ""}</span>
            <span className="acts">
              <button className={liked.has(t.id) ? "is-on" : ""} aria-label="Like" onClick={() => toggleLike(t)}>
                <HeartIcon size={17} filled={liked.has(t.id)} />
              </button>
              <button aria-label="Add to playlist" onClick={() => setMenu(menu === t.id ? null : t.id)}>
                <PlusIcon size={17} />
              </button>
              {onRemove && (
                <button aria-label="Remove" onClick={() => onRemove(t)}>
                  <CloseIcon size={17} />
                </button>
              )}
              {menu === t.id && <AddMenu track={t} onClose={() => setMenu(null)} />}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Shelf({ title, query, limit = 16 }: { title: string; query: string; limit?: number }) {
  const { play } = usePlayer();
  const { tracks, loading, failed } = useSongs(query, limit);
  const box = useRef<HTMLDivElement>(null);
  if (!loading && !failed && !tracks.length) return null;
  const scroll = (d: number) => box.current?.scrollBy({ left: d * 640, behavior: "smooth" });
  return (
    <section className="shelf">
      <header>
        <h2>{title}</h2>
        <span>
          <button aria-label="Scroll left" onClick={() => scroll(-1)}>
            <ChevronLeftIcon size={18} />
          </button>
          <button aria-label="Scroll right" onClick={() => scroll(1)}>
            <ChevronRightIcon size={18} />
          </button>
        </span>
      </header>
      {failed && <p className="note">Couldn't load this right now.</p>}
      <div className="strip" ref={box}>
        {loading && !tracks.length && Array.from({ length: 8 }, (_, i) => <div key={i} className="gcard" />)}
        {tracks.map((t) => (
          <button key={t.id} className="gcard" onClick={() => play(t, tracks)}>
            <span className="art">
              <img src={t.cover} alt="" />
              <i>
                <PlayIcon size={20} />
              </i>
            </span>
            <b>{t.title}</b>
            <small>{t.artist}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function Head({ kicker, title, sub, art, children }: { kicker?: string; title: string; sub?: string; art?: ReactNode; children?: ReactNode }) {
  return (
    <header className="phead">
      {art}
      <div>
        {kicker && <small>{kicker}</small>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
        {children && <div className="pact">{children}</div>}
      </div>
    </header>
  );
}

const Actions = ({ tracks }: { tracks: Track[] }) => {
  const { play } = usePlayer();
  const repeat = useRepeat();
  return (
    <>
      <button className="btn solid" disabled={!tracks.length} onClick={() => play(tracks[0], tracks)}>
        <PlayIcon size={18} /> Play
      </button>
      <button className="btn" disabled={tracks.length < 2} onClick={() => { const s = shuffled(tracks); play(s[0], s); }}>
        Shuffle
      </button>
      <button className={`btn${repeat !== "off" ? " on" : ""}`} disabled={!tracks.length} aria-label={repeatLabel(repeat)} aria-pressed={repeat !== "off"} title={repeatLabel(repeat)} onClick={cycleRepeat}>
        {repeat === "one" ? <RepeatOneIcon size={18} /> : <RepeatIcon size={18} />} {repeat === "one" ? "Repeat song" : "Repeat"}
      </button>
    </>
  );
};

/* ---------- home ---------- */

function QuickMix({ n, query }: { n: number; query: string }) {
  const { play } = usePlayer();
  const { tracks, loading } = useSongs(query, 20);
  const t = tracks[0];
  return (
    <button className="quick" disabled={!t} onClick={() => t && play(t, tracks)}>
      <img src={t?.cover ?? coverUrl(query)} alt="" />
      <span>
        <b>Daily Mix {n}</b>
        <small>{loading ? "Loading" : [...new Set(tracks.map((x) => x.artist))].slice(0, 2).join(", ") || "Nothing found"}</small>
      </span>
    </button>
  );
}

export function HomePage({ name, taste, go }: { name: string; taste: Taste | null; go: Go }) {
  const { play } = usePlayer();
  const lib = useLibrary();
  const top = useSongs(shelves.top.query, 25);
  const lead = taste?.artists[0];
  const hero = top.tracks[0];
  const h = new Date().getHours();
  const hi = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return (
    <div className="page">
      <p className="hello">
        {hi}, <b>{name}</b>
      </p>
      {!engine.live && <p className="note">Real songs need the built-in engine. Run the desktop app, or set a resolver server in Settings.</p>}

      <section className="dhero">
        {hero ? (
          <>
            <img src={hero.cover} alt="" />
            <div>
              <small>#1 right now</small>
              <h1>{hero.title}</h1>
              <p>{hero.artist}</p>
              <div className="pact">
                <button className="btn solid" onClick={() => play(hero, top.tracks)}>
                  <PlayIcon size={18} /> Play top songs
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="hero-empty">{top.loading ? "Loading" : "Top songs will show up here"}</div>
        )}
      </section>

      <section className="quicks">
        {mixQueries(taste).map((q, i) => (
          <QuickMix key={q} n={i + 1} query={q} />
        ))}
        <button className="quick" onClick={() => go({ page: "library", tab: "liked" })}>
          <i className="qi heart">
            <HeartIcon size={22} filled />
          </i>
          <span>
            <b>Liked songs</b>
            <small>{plural(lib.liked.length, "song")}</small>
          </span>
        </button>
        <button className="quick" onClick={() => go({ page: "library", tab: "history" })}>
          <i className="qi">
            <HistoryIcon size={22} />
          </i>
          <span>
            <b>Recently played</b>
            <small>{plural(lib.history.length, "play")}</small>
          </span>
        </button>
        <button className="quick" onClick={() => go({ page: "downloads" })}>
          <i className="qi">
            <DownloadIcon size={22} />
          </i>
          <span>
            <b>Downloads</b>
            <small>Offline songs</small>
          </span>
        </button>
      </section>

      {lead && <Shelf title={`Because you like ${lead}`} query={lead} />}
      <Shelf title={shelves.fresh.title} query={shelves.fresh.query} />
      <Shelf title={shelves.chill.title} query={shelves.chill.query} />
      <Shelf title={shelves.night.title} query={shelves.night.query} />
      <Shelf title={shelves.throwback.title} query={shelves.throwback.query} />
    </div>
  );
}

/* ---------- browse ---------- */

export function ChartsPage() {
  const top = useSongs(shelves.top.query, 30);
  return (
    <div className="page">
      <Head kicker="Charts" title="Top songs" sub="What people are playing right now" />
      {top.loading && <Ghost n={8} />}
      {top.failed && <p className="note">Couldn't load the charts right now.</p>}
      {top.tracks.length > 0 && <TrackTable tracks={top.tracks} />}
      <Shelf title="Hip hop" query="top hip hop songs" />
      <Shelf title="Pop" query="top pop songs" />
      <Shelf title="Latin" query={shelves.latin.query} />
    </div>
  );
}

export function NewPage() {
  return (
    <div className="page">
      <Head kicker="Fresh" title="New music" sub="Songs that just came out" />
      <Shelf title="This week" query={shelves.fresh.query} />
      <Shelf title="Hip hop" query="new hip hop songs" />
      <Shelf title="Pop" query="new pop songs" />
      <Shelf title="Rock" query="new rock songs" />
    </div>
  );
}

export function SearchPage({ q }: { q: string }) {
  const { play } = usePlayer();
  const { tracks, loading, failed } = useSongs(q.trim() || null, 30);
  const best = tracks[0];
  return (
    <div className="page">
      <Head kicker="Search" title={q.trim() ? q.trim() : "Search"} sub={q.trim() ? undefined : "Type in the box above to find songs"} />
      {loading && <Ghost n={6} />}
      {failed && <p className="note">Search failed. Check your connection and try again.</p>}
      {!loading && !failed && q.trim() && !tracks.length && <p className="note">No songs found.</p>}
      {best && (
        <button className="best" onClick={() => play(best, tracks)}>
          <img src={best.cover} alt="" />
          <span>
            <small>Top result</small>
            <b>{best.title}</b>
            <em>{best.artist}</em>
          </span>
          <i>
            <PlayIcon size={22} />
          </i>
        </button>
      )}
      {tracks.length > 0 && <TrackTable tracks={tracks} />}
    </div>
  );
}

/* ---------- library ---------- */

export function LibraryPage({ view, go }: { view: Extract<View, { page: "library" }>; go: Go }) {
  const lib = useLibrary();
  const [name, setName] = useState("");
  const [importing, setImporting] = useState(false);
  const likedTracks = lib.liked.map((x) => x.t);
  const pl = view.pl ? lib.playlists.find((p) => p.id === view.pl) : undefined;
  const tabs: [typeof view.tab, string][] = [
    ["liked", "Liked songs"],
    ["playlists", "Playlists"],
    ["history", "History"],
  ];

  if (view.pl) {
    if (!pl) return <div className="page"><p className="note">That playlist is gone.</p></div>;
    return (
      <div className="page">
        <Head kicker="Playlist" title={pl.name} sub={`${plural(pl.tracks.length, "song")}${pl.tracks.length ? `, ${span(pl.tracks)}` : ""}`} art={<Mosaic tracks={pl.tracks} size={200} />}>
          <Actions tracks={pl.tracks} />
          <button
            className="btn"
            onClick={() => {
              deletePlaylist(pl.id);
              go({ page: "library", tab: "playlists" });
            }}
          >
            <TrashIcon size={17} /> Delete
          </button>
        </Head>
        {pl.tracks.length === 0 ? <p className="note">Nothing here yet. Use the + on any song to add it.</p> : <TrackTable tracks={pl.tracks} onRemove={(t) => removeFromPlaylist(pl.id, t.id)} />}
      </div>
    );
  }

  return (
    <div className="page">
      <nav className="tabs">
        {tabs.map(([k, l]) => (
          <button key={k} aria-current={view.tab === k ? "page" : undefined} onClick={() => go({ page: "library", tab: k })}>
            {l}
          </button>
        ))}
      </nav>

      {view.tab === "liked" && (
        <>
          <Head
            kicker="Playlist"
            title="Liked songs"
            sub={`${plural(likedTracks.length, "song")}${likedTracks.length ? `, ${span(likedTracks)}` : ""}`}
            art={
              <i className="bigheart">
                <HeartIcon size={72} filled />
              </i>
            }
          >
            <Actions tracks={likedTracks} />
          </Head>
          {likedTracks.length === 0 ? <p className="note">Tap the heart on a song and it will show up here.</p> : <TrackTable tracks={likedTracks} />}
        </>
      )}

      {view.tab === "playlists" && (
        <>
          <Head kicker="Library" title="Playlists" sub={plural(lib.playlists.length, "playlist")}>
            <form
              className="newpl"
              onSubmit={(e) => {
                e.preventDefault();
                const id = createPlaylist(name.trim() || "New playlist");
                setName("");
                go({ page: "library", tab: "playlists", pl: id });
              }}
            >
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Playlist name" />
              <button className="btn solid" type="submit">
                <PlusIcon size={17} /> Create
              </button>
              <button className="btn" type="button" aria-expanded={importing} onClick={() => setImporting((v) => !v)}>
                <LinkIcon size={17} /> Import from link
              </button>
            </form>
          </Head>
          {importing && <ImportPanel desktop onOpen={(id) => go({ page: "library", tab: "playlists", pl: id })} />}
          {lib.playlists.length === 0 ? (
            <p className="note">No playlists yet. Make one above.</p>
          ) : (
            <div className="pgrid">
              {lib.playlists.map((p) => (
                <button key={p.id} className="gcard" onClick={() => go({ page: "library", tab: "playlists", pl: p.id })}>
                  <span className="art">
                    <Mosaic tracks={p.tracks} size={176} />
                  </span>
                  <b>{p.name}</b>
                  <small>{plural(p.tracks.length, "song")}</small>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {view.tab === "history" && (
        <>
          <Head kicker="Library" title="History" sub={plural(lib.history.length, "play")}>
            <button className="btn" disabled={!lib.history.length} onClick={clearHistory}>
              <TrashIcon size={17} /> Clear history
            </button>
          </Head>
          {lib.history.length === 0 ? <p className="note">Songs you play will show up here.</p> : <TrackTable tracks={lib.history.slice(0, 200).map((h) => h.t)} when={(i) => ago(lib.history[i].at)} />}
        </>
      )}
    </div>
  );
}

/* ---------- downloads ---------- */

const bytes = (b: number) => (b <= 0 ? "0 MB" : b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1048576))} MB`);

export function DownloadsPage() {
  const off = useOffline();
  const prefs = usePrefs();
  const { play, track: cur } = usePlayer();
  const lib = useLibrary();
  const [busy, setBusy] = useState<string | null>(null);
  const limit = prefs.cacheLimitMB * 1048576;
  const pct = Math.min(100, (off.usage / limit) * 100);
  const tracks = off.list.map((r) => r.track);
  const active = Object.keys(off.progress);

  const saveLiked = async () => {
    const todo = lib.liked.map((x) => x.t).filter((t) => t.remote && !getOffline().list.some((r) => r.id === t.id));
    for (let i = 0; i < todo.length; i++) {
      setBusy(`Saving ${i + 1} of ${todo.length}`);
      await saveForOffline(todo[i]).catch(() => {});
    }
    setBusy(null);
  };

  return (
    <div className="page">
      <Head kicker="Library" title="Downloads" sub={`${plural(off.list.length, "song")}, ${bytes(off.usage)}`}>
        <Actions tracks={tracks} />
        <button className="btn" disabled={!!busy || !lib.liked.length} onClick={saveLiked}>
          <DownloadIcon size={17} /> {busy ?? "Save my liked songs"}
        </button>
      </Head>

      <section className="stats">
        <div className="dstat">
          <small>Storage</small>
          <b>
            {bytes(off.usage)} <em>of {bytes(limit)}</em>
          </b>
          <div className="dmeter">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="dstat drow">
          <span>
            <b>Offline mode</b>
            <small>Only play songs saved on this device</small>
          </span>
          <Switch on={prefs.offlineOnly} onChange={(v) => setPrefs({ offlineOnly: v })} label="Offline mode" />
        </div>
        <div className="dstat drow">
          <span>
            <b>Auto-save</b>
            <small>Keep songs you listen to</small>
          </span>
          <Switch on={prefs.autoSave} onChange={(v) => setPrefs({ autoSave: v })} label="Auto-save" />
        </div>
      </section>

      {off.list.length === 0 && active.length === 0 && <p className="note">{prefs.autoSave ? "Songs you listen to are saved here automatically, so they play without internet." : "Nothing saved yet. Turn on auto-save or save your liked songs."}</p>}

      {off.list.length > 0 && (
        <div className="ttable no-album dl">
          <div className="tt head">
            <span>#</span>
            <span>Title</span>
            <span>Quality</span>
            <span className="r">Size</span>
            <span />
          </div>
          {off.list.map((r, i) => (
            <div key={r.id} className={`tt${cur.id === r.id ? " is-on" : ""}`} onDoubleClick={() => play(r.track, tracks)}>
              <button className="idx" aria-label="Play" onClick={() => play(r.track, tracks)}>
                <b>{i + 1}</b>
                <span>
                  <PlayIcon size={16} />
                </span>
              </button>
              <span className="who">
                <img src={r.track.cover} alt="" />
                <span>
                  <b>{r.track.title}</b>
                  <small>{r.track.artist}</small>
                </span>
              </span>
              <span className="alb">{r.label}</span>
              <span className="r dim">{bytes(r.bytes)}</span>
              <span className="acts">
                <button aria-label="Remove download" onClick={() => removeSaved(r.id)}>
                  <CloseIcon size={17} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      {active.map((id) => (
        <div key={id} className="saving">
          <span>Saving</span>
          <div className="dmeter">
            <i style={{ width: `${(off.progress[id] ?? 0) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
