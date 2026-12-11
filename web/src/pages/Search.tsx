import { useEffect, useMemo, useState } from "react";
import { motion, type Variants } from "motion/react";
import { ArrowUpLeftIcon, CloseIcon, EllipsisVerticalIcon, HistoryIcon, PlayIcon, SearchIcon } from "../components/Icons";
import { coverUrl, type Track } from "../data/catalog";
import { usePlayer } from "../store/player";
import * as engine from "../lib/engine";
import { useOffline } from "../lib/offline";
import { usePrefs } from "../lib/prefs";

const filters = ["All", "Songs", "Artists", "Albums", "Playlists"] as const;
type Filter = (typeof filters)[number];

const genres = [
  { title: "Chill", cover: "slow-hours" },
  { title: "Focus", cover: "glass-ocean" },
  { title: "Late night", cover: "night-bus" },
  { title: "Workout", cover: "ember-road" },
  { title: "Throwback", cover: "honey-tape" },
  { title: "Indie", cover: "green-room" },
  { title: "Heartbreak", cover: "velvet-static" },
  { title: "Dreamy", cover: "violet-hour" },
];

const recents = ["top songs", "new music friday", "lofi beats", "workout hits"];

const rise: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] } },
};
const stage: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function score(t: Track, q: string) {
  const title = t.title.toLowerCase();
  const artist = t.artist.toLowerCase();
  const album = t.album.toLowerCase();
  if (title === q) return 100;
  if (title.startsWith(q)) return 80;
  if (title.includes(q)) return 60;
  if (artist.startsWith(q)) return 50;
  if (artist.includes(q)) return 40;
  if (album.includes(q)) return 30;
  return 0;
}

export function Search({ initialQuery = "" }: { initialQuery?: string }) {
  const { play } = usePlayer();
  const prefs = usePrefs();
  const saved = useOffline();
  const offlineMode = prefs.offlineOnly || (typeof navigator !== "undefined" && navigator.onLine === false);
  const [q, setQ] = useState(initialQuery);
  const [filter, setFilter] = useState<Filter>("All");
  const query = q.trim().toLowerCase();

  const [remote, setRemote] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!engine.live || offlineMode) return;
    if (!query) {
      setRemote([]);
      setFailed(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const id = setTimeout(() => {
      engine
        .search(query)
        .then((r) => alive && (setRemote(r), setFailed(false)))
        .catch(() => alive && setFailed(true))
        .finally(() => alive && setLoading(false));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [query, offlineMode]);

  const pool = useMemo(() => (offlineMode ? saved.list.map((r) => r.track) : []), [offlineMode, saved.list]);

  const local = useMemo(
    () =>
      pool
        .map((t) => ({ t, s: score(t, query) }))
        .filter((r) => r.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((r) => r.t),
    [query, pool],
  );
  const results = engine.live && !offlineMode ? remote : local;

  const suggestions = useMemo(() => {
    if (!query) return [];
    const base = results.slice(0, 2).map((t) => `${t.title} ${t.artist}`.toLowerCase());
    return [...base, `${query} slowed`, `${query} lyrics`].slice(0, 3);
  }, [query, results]);

  const top = results[0];
  const artists = [...new Map(results.map((t) => [t.artist, t])).values()];
  const albums = [...new Map(results.map((t) => [t.album, t])).values()];

  return (
    <motion.div className="screen" variants={stage} initial="hidden" animate="show">
      <motion.h1 className="page-title" variants={rise}>
        Search
      </motion.h1>

      {offlineMode && (
        <motion.p className="offline-banner" variants={rise}>
          Offline mode is on. Showing saved songs only.
        </motion.p>
      )}

      <motion.label className="field glass" variants={rise}>
        <SearchIcon />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Songs, artists, albums"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
        />
        {q && (
          <button className="field-clear" aria-label="Clear" onClick={() => setQ("")}>
            <CloseIcon />
          </button>
        )}
      </motion.label>

      <motion.div className="chips" variants={rise}>
        {filters.map((f) => (
          <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </motion.div>

      {!query && (
        <>
          <motion.section className="section tight" variants={rise}>
            <div className="section-head">
              <h2>Recent searches</h2>
              <button>Clear</button>
            </div>
            <div className="sugg">
              {recents.map((r) => (
                <button key={r} className="sugg-row" onClick={() => setQ(r)}>
                  <HistoryIcon />
                  <span>{r}</span>
                  <ArrowUpLeftIcon />
                </button>
              ))}
            </div>
          </motion.section>

          <motion.section className="section" variants={rise}>
            <div className="section-head">
              <h2>Browse all</h2>
            </div>
            <div className="genres">
              {genres.map((g) => (
                <button key={g.title} className="genre" onClick={() => setQ(g.title)}>
                  <img src={coverUrl(g.cover)} alt="" />
                  <span>{g.title}</span>
                </button>
              ))}
            </div>
          </motion.section>
        </>
      )}

      {query && (
        <>
          <motion.div className="sugg" variants={rise}>
            {suggestions.map((s) => (
              <button key={s} className="sugg-row" onClick={() => setQ(s)}>
                <SearchIcon />
                <span>{s}</span>
                <ArrowUpLeftIcon />
              </button>
            ))}
          </motion.div>

          {(filter === "All" || filter === "Songs") && top && (
            <>
              {filter === "All" && (
                <motion.section className="section tight" variants={rise}>
                  <div className="section-head">
                    <h2>Top result</h2>
                  </div>
                  <button className="top-result glass" onClick={() => play(top, results)}>
                    <img className="cover" src={top.cover} alt="" />
                    <div className="tr-meta">
                      <div className="tr-title">{top.title}</div>
                      <div className="tr-sub">
                        <span className="tag">Song</span>
                        <span>{top.artist}</span>
                      </div>
                    </div>
                    <span className="play-btn accent-btn" aria-hidden>
                      <PlayIcon />
                    </span>
                  </button>
                </motion.section>
              )}

              <motion.section className="section tight" variants={rise}>
                <div className="section-head">
                  <h2>Songs</h2>
                  {filter === "All" && results.length > 4 && <button>See all</button>}
                </div>
                <div className="songs">
                  {results.slice(0, filter === "All" ? 5 : 20).map((t) => (
                    <button key={t.id} className="song" onClick={() => play(t, results)}>
                      <img className="cover" src={t.cover} alt="" />
                      <div className="song-meta">
                        <div className="song-title">{t.title}</div>
                        <div className="song-artist">{t.artist}</div>
                      </div>
                      <span className="song-time">{fmt(t.duration)}</span>
                      <EllipsisVerticalIcon />
                    </button>
                  ))}
                </div>
              </motion.section>
            </>
          )}

          {filter === "Artists" && (
            <motion.div className="songs" variants={rise}>
              {artists.map((t) => (
                <button key={t.artist} className="song" onClick={() => play(t, results)}>
                  <img className="cover round-img" src={t.cover} alt="" />
                  <div className="song-meta">
                    <div className="song-title">{t.artist}</div>
                    <div className="song-artist">Artist</div>
                  </div>
                </button>
              ))}
            </motion.div>
          )}

          {filter === "Albums" && (
            <motion.div className="songs" variants={rise}>
              {albums.map((t) => (
                <button key={t.album} className="song" onClick={() => play(t, results)}>
                  <img className="cover" src={t.cover} alt="" />
                  <div className="song-meta">
                    <div className="song-title">{t.album}</div>
                    <div className="song-artist">{t.artist}</div>
                  </div>
                </button>
              ))}
            </motion.div>
          )}

          {(filter === "Playlists" || (results.length === 0 && !loading)) && (
            <motion.p className="empty" variants={rise}>
              {failed
                ? "Couldn't reach the music service. Check your connection and try again."
                : results.length === 0
                  ? `Nothing found for "${q.trim()}". Check the spelling or try another word.`
                  : "No playlists match yet."}
            </motion.p>
          )}
          {loading && results.length === 0 && <p className="empty">Searching</p>}
        </>
      )}
    </motion.div>
  );
}
