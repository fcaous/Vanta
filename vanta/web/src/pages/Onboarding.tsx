import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Backdrop } from "../components/Backdrop";
import { CheckIcon, ChevronLeftIcon, SearchIcon } from "../components/Icons";
import { coverUrl } from "../data/catalog";
import * as engine from "../lib/engine";
import type { Discovery, Taste } from "../lib/taste";
import mark from "../assets/brand/vanta-mark.png";

const ease = [0.22, 1, 0.36, 1] as const;

const liveArtists = [
  "Taylor Swift",
  "Drake",
  "The Weeknd",
  "Bad Bunny",
  "Billie Eilish",
  "Kendrick Lamar",
  "Dua Lipa",
  "Travis Scott",
  "Ariana Grande",
  "Bruno Mars",
  "Post Malone",
  "SZA",
  "Olivia Rodrigo",
  "Harry Styles",
  "Frank Ocean",
  "Daft Punk",
  "Arctic Monkeys",
  "Fleetwood Mac",
  "Linkin Park",
  "Rammstein",
  "Fairuz",
  "Amr Diab",
  "Eminem",
  "Rihanna",
];

const genres = [
  "Pop",
  "Hip-hop",
  "R&B",
  "Rock",
  "Indie",
  "Electronic",
  "Lo-fi",
  "Jazz",
  "Classical",
  "Metal",
  "Country",
  "Latin",
  "K-pop",
  "Afrobeats",
  "Arabic",
  "Phonk",
  "Soundtrack",
  "Reggae",
];

const moods = [
  { id: "Focus", cover: "glass-ocean" },
  { id: "Workout", cover: "ember-road" },
  { id: "Late night", cover: "night-bus" },
  { id: "Commute", cover: "honey-tape" },
  { id: "Party", cover: "pink-noise" },
  { id: "Relax", cover: "low-tide" },
  { id: "Heartbreak", cover: "velvet-static" },
  { id: "Dreamy", cover: "violet-hour" },
];

const languages = ["English", "Arabic", "Spanish", "French", "German", "Finnish", "Korean", "Japanese", "Hindi", "Turkish", "Portuguese", "Russian"];

const modes: { id: Discovery; title: string; sub: string }[] = [
  { id: "familiar", title: "Familiar favorites", sub: "Mostly songs and artists I already know" },
  { id: "mix", title: "A healthy mix", sub: "Favorites with some new finds" },
  { id: "new", title: "Mostly new", sub: "Surprise me with things I haven't heard" },
];

const steps = [
  { title: "Who do you listen to?", sub: "Pick at least 3. Everything else gets tuned around them." },
  { title: "What do you like to hear?", sub: "Choose any genres you enjoy." },
  { title: "When do you listen?", sub: "Pick the moments you want music for." },
  { title: "Almost there", sub: "A couple of last things about how you listen." },
];

const hue = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

function Avatar({ name, src }: { name: string; src?: string }) {
  const h = hue(name);
  return (
    <span className="artist-av" style={{ background: `linear-gradient(145deg, hsl(${h} 72% 58%), hsl(${(h + 45) % 360} 66% 32%))` }}>
      {src ? <img src={src} alt="" /> : <b>{name.slice(0, 1).toUpperCase()}</b>}
    </span>
  );
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <motion.button className="opt" aria-pressed={on} whileTap={{ scale: 0.94 }} onClick={onClick}>
      <AnimatePresence initial={false}>
        {on && (
          <motion.span
            className="opt-check"
            initial={{ width: 0, opacity: 0, marginRight: 0 }}
            animate={{ width: 18, opacity: 1, marginRight: 6 }}
            exit={{ width: 0, opacity: 0, marginRight: 0 }}
            transition={{ duration: 0.25, ease }}
          >
            <CheckIcon size={18} />
          </motion.span>
        )}
      </AnimatePresence>
      {label}
    </motion.button>
  );
}

export function Onboarding({ name, onDone, onSkip }: { name: string; onDone: (t: Taste) => void; onSkip: () => void }) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [artists, setArtists] = useState<string[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const [g, setG] = useState<string[]>([]);
  const [m, setM] = useState<string[]>([]);
  const [l, setL] = useState<string[]>(["English"]);
  const [discovery, setDiscovery] = useState<Discovery>("mix");
  const [q, setQ] = useState("");
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [finishing, setFinishing] = useState<Taste | null>(null);

  const suggested = useMemo(() => {
    return liveArtists;
  }, []);

  const demoCover = (_n: string): string | undefined => undefined;

  useEffect(() => {
    if (!engine.live) return;
    let alive = true;
    const queue = [...liveArtists];
    const worker = async () => {
      while (alive && queue.length) {
        const n = queue.shift()!;
        try {
          const r = await engine.search(n);
          if (alive && r[0]?.cover) setCovers((c) => ({ ...c, [n]: r[0].cover }));
        } catch {}
      }
    };
    Promise.all([worker(), worker(), worker()]);
    return () => {
      alive = false;
    };
  }, []);

  const all = [...extra, ...suggested];
  const needle = q.trim().toLowerCase();
  const shown = needle ? all.filter((n) => n.toLowerCase().includes(needle)) : all;
  const canAdd = needle.length >= 2 && !all.some((n) => n.toLowerCase() === needle);

  const flip = <T,>(list: T[], v: T, set: (x: T[]) => void) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const need = step === 0 ? Math.max(0, 3 - artists.length) : step === 1 ? (g.length ? 0 : 1) : 0;
  const label = step === 3 ? "Finish" : need > 0 ? (step === 0 ? `Pick ${need} more` : "Pick at least 1") : "Continue";

  const go = (d: number) => {
    setDir(d);
    setStep((s) => s + d);
  };

  const next = () => {
    if (need > 0) return;
    if (step < 3) return go(1);
    const t: Taste = { artists, genres: g, moods: m, languages: l, discovery, at: Date.now() };
    setFinishing(t);
    setTimeout(() => onDone(t), 1900);
  };

  return (
    <motion.div className="onb" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, ease }}>
      <Backdrop />

      <header className="onb-top">
        <div className="onb-bars">
          {steps.map((_, i) => (
            <span key={i} className={i <= step ? "on" : ""}>
              <i />
            </span>
          ))}
        </div>
        <button className="onb-skip" onClick={onSkip}>
          Skip
        </button>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={step}
          className="onb-step"
          initial={{ opacity: 0, x: 36 * dir }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -36 * dir }}
          transition={{ duration: 0.36, ease }}
        >
          <h1 className="onb-title">{steps[step].title}</h1>
          <p className="onb-sub">{steps[step].sub}</p>

          {step === 0 && (
            <>
              <label className="field glass onb-field">
                <SearchIcon />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for an artist" autoCapitalize="words" autoCorrect="off" />
              </label>
              <div className="onb-scroll">
                {canAdd && (
                  <button
                    className="onb-add glass"
                    onClick={() => {
                      const n = q.trim();
                      setExtra((e) => [n, ...e]);
                      setArtists((a) => [...a, n]);
                      setQ("");
                    }}
                  >
                    Add “{q.trim()}”
                  </button>
                )}
                <div className="artists">
                  {shown.map((n) => {
                    const on = artists.includes(n);
                    return (
                      <motion.button key={n} className="artist" aria-pressed={on} whileTap={{ scale: 0.93 }} onClick={() => flip(artists, n, setArtists)}>
                        <span className="artist-ring">
                          <Avatar name={n} src={covers[n] ?? demoCover(n)} />
                          <AnimatePresence>
                            {on && (
                              <motion.span
                                className="artist-badge"
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                exit={{ scale: 0 }}
                                transition={{ type: "spring", stiffness: 520, damping: 24 }}
                              >
                                <CheckIcon size={16} />
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </span>
                        <span className="artist-name">{n}</span>
                      </motion.button>
                    );
                  })}
                </div>
                {shown.length === 0 && !canAdd && <p className="empty">No artists match. Keep typing to add your own.</p>}
              </div>
            </>
          )}

          {step === 1 && (
            <div className="onb-scroll">
              <div className="opts">
                {genres.map((x) => (
                  <Toggle key={x} label={x} on={g.includes(x)} onClick={() => flip(g, x, setG)} />
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="onb-scroll">
              <div className="moods">
                {moods.map((x) => {
                  const on = m.includes(x.id);
                  return (
                    <motion.button key={x.id} className="mood" aria-pressed={on} whileTap={{ scale: 0.95 }} onClick={() => flip(m, x.id, setM)}>
                      <img src={coverUrl(x.cover)} alt="" />
                      <span>{x.id}</span>
                      <AnimatePresence>
                        {on && (
                          <motion.i
                            className="mood-badge"
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            exit={{ scale: 0 }}
                            transition={{ type: "spring", stiffness: 520, damping: 24 }}
                          >
                            <CheckIcon size={16} />
                          </motion.i>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="onb-scroll">
              <h3 className="onb-h3">Languages you listen in</h3>
              <div className="opts">
                {languages.map((x) => (
                  <Toggle key={x} label={x} on={l.includes(x)} onClick={() => flip(l, x, setL)} />
                ))}
              </div>
              <h3 className="onb-h3">How adventurous are you?</h3>
              <div className="modes">
                {modes.map((x) => (
                  <motion.button key={x.id} className="mode glass" aria-pressed={discovery === x.id} whileTap={{ scale: 0.97 }} onClick={() => setDiscovery(x.id)}>
                    <span className="mode-radio">{discovery === x.id && <motion.i layoutId="mode-dot" transition={{ type: "spring", stiffness: 500, damping: 34 }} />}</span>
                    <span>
                      <b>{x.title}</b>
                      <small>{x.sub}</small>
                    </span>
                  </motion.button>
                ))}
              </div>
            </div>
          )}
        </motion.section>
      </AnimatePresence>

      <div className="onb-bar">
        {step > 0 && (
          <motion.button className="round glass" aria-label="Back" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} onClick={() => go(-1)}>
            <ChevronLeftIcon />
          </motion.button>
        )}
        <motion.button className="onb-next" disabled={need > 0} whileTap={{ scale: 0.97 }} onClick={next}>
          {label}
        </motion.button>
      </div>

      <AnimatePresence>
        {finishing && (
          <motion.div className="onb-finish" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease }}>
            <motion.img
              className="onb-mark"
              src={mark}
              alt=""
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: [0.9, 1.06, 1], opacity: 1 }}
              transition={{ duration: 1.1, ease }}
            />
            <motion.h2 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.6, ease }}>
              Tuning Vanta to you, {name}
            </motion.h2>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6, duration: 0.6 }}>
              {finishing.artists.slice(0, 3).join(", ")}
              {finishing.artists.length > 3 ? " and more" : ""}
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
