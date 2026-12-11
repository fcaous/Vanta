import { useEffect, useRef, useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  DownloadIcon,
  GridIcon,
  HeartIcon,
  HomeIcon,
  ListIcon,
  LyricsIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  SearchIcon,
  SlidersIcon,
} from "../components/Icons";
import { toggleLike, useLibrary } from "../lib/library";
import { cycleRepeat, repeatLabel, useRepeat } from "../lib/repeat";
import type { Taste } from "../lib/taste";
import mark from "../assets/brand/vanta-mark.png";
import { usePlayer } from "../store/player";
import { WinControls } from "./Chrome";
import { SettingsPage } from "./SettingsPage";
import type { User } from "../lib/auth";
import { ChartsPage, DownloadsPage, fmt, HomePage, LibraryPage, NewPage, SearchPage, type Go, type View } from "./pages";

function Side({ view, go, name }: { view: View; go: Go; name: string }) {
  const lib = useLibrary();
  const at = (p: View["page"], tab?: string) => view.page === p && (!tab || (view.page === "library" && view.tab === tab && !view.pl));
  const Item = ({ on, icon, label, count, onClick }: { on: boolean; icon: React.ReactNode; label: string; count?: number; onClick: () => void }) => (
    <button className="si" aria-current={on ? "page" : undefined} onClick={onClick}>
      {icon}
      <span>{label}</span>
      {count ? <em>{count}</em> : null}
    </button>
  );
  return (
    <aside className="side">
      <div className="logo" data-tauri-drag-region>
        <img src={mark} alt="Vanta" />
      </div>
      <Item on={at("home")} icon={<HomeIcon size={19} filled={at("home")} />} label="Home" onClick={() => go({ page: "home" })} />
      <Item on={at("new")} icon={<GridIcon size={19} />} label="New" onClick={() => go({ page: "new" })} />
      <Item on={at("charts")} icon={<ListIcon size={19} />} label="Top charts" onClick={() => go({ page: "charts" })} />

      <h4>Your library</h4>
      <Item on={at("library", "liked")} icon={<HeartIcon size={19} />} label="Liked songs" count={lib.liked.length} onClick={() => go({ page: "library", tab: "liked" })} />
      <Item on={at("library", "history")} icon={<ListIcon size={19} />} label="History" onClick={() => go({ page: "library", tab: "history" })} />
      <Item on={at("downloads")} icon={<DownloadIcon size={19} />} label="Downloads" onClick={() => go({ page: "downloads" })} />

      <h4>
        Playlists
        <button aria-label="New playlist" onClick={() => go({ page: "library", tab: "playlists" })}>
          <PlusIcon size={15} />
        </button>
      </h4>
      <div className="plist">
        {lib.playlists.length === 0 && <p>No playlists yet</p>}
        {lib.playlists.map((p) => (
          <button key={p.id} className="si compact" aria-current={view.page === "library" && view.pl === p.id ? "page" : undefined} onClick={() => go({ page: "library", tab: "playlists", pl: p.id })}>
            <span>{p.name}</span>
          </button>
        ))}
      </div>

      <button className="me" aria-current={view.page === "settings" ? "page" : undefined} onClick={() => go({ page: "settings" })}>
        <i>{name.slice(0, 1).toUpperCase()}</i>
        <span>{name}</span>
        <SlidersIcon size={17} />
      </button>
    </aside>
  );
}

function Top({ q, setQ, back, fwd, canBack, canFwd, box }: { q: string; setQ: (s: string) => void; back: () => void; fwd: () => void; canBack: boolean; canFwd: boolean; box: React.RefObject<HTMLInputElement> }) {
  return (
    <header className="dtop" data-tauri-drag-region>
      <button className="sq" aria-label="Back" disabled={!canBack} onClick={back}>
        <ChevronLeftIcon size={19} />
      </button>
      <button className="sq" aria-label="Forward" disabled={!canFwd} onClick={fwd}>
        <ChevronRightIcon size={19} />
      </button>
      <label className="find">
        <SearchIcon size={18} />
        <input ref={box} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search songs, artists   ( / )" spellCheck={false} />
        {q && (
          <button aria-label="Clear" onClick={() => setQ("")}>
            <CloseIcon size={15} />
          </button>
        )}
      </label>
      <div className="fill" data-tauri-drag-region />
      <WinControls />
    </header>
  );
}

const Speaker = ({ level }: { level: number }) => (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none" />
    {level > 0 && <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />}
    {level > 0.5 && <path d="M18 6.8a7.4 7.4 0 0 1 0 10.4" />}
    {level === 0 && <path d="M16 9.5l4 5m0-5l-4 5" />}
  </svg>
);

function Bar({ onStage }: { onStage: (m: "lyrics" | "cover") => void }) {
  const { track, playing, position, toggle, next, prev, seek, volume, setVolume, status, error } = usePlayer();
  const repeat = useRepeat();
  const lib = useLibrary();
  const idle = track.id === "none";
  const liked = lib.liked.some((x) => x.t.id === track.id);
  const dur = track.duration || 0;
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? position;
  const pct = dur ? Math.min(100, (shown / dur) * 100) : 0;
  const commit = () => {
    if (drag !== null) seek(drag);
    setDrag(null);
  };
  const last = useRef(1);
  const sub = status === "error" ? error || "Couldn't load this song" : status === "loading" && !idle ? "Loading…" : track.artist;
  return (
    <footer className="bar">
      <input
        className="line"
        type="range"
        aria-label="Seek"
        min={0}
        max={dur || 1}
        step={0.1}
        value={Math.min(shown, dur || 1)}
        disabled={idle}
        style={{ ["--p" as string]: `${pct}%` }}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <div className="now">
        <button className="cv" disabled={idle} onClick={() => onStage("cover")} aria-label="Open player">
          <img src={track.cover} alt="" />
        </button>
        <span className="meta">
          <b>{track.title}</b>
          <small className={status === "error" ? "bad" : ""} title={status === "error" ? error : undefined}>
            {sub}
          </small>
        </span>
        {!idle && (
          <button className={`ic${liked ? " is-on" : ""}`} aria-label="Like" onClick={() => toggleLike(track)}>
            <HeartIcon size={19} filled={liked} />
          </button>
        )}
      </div>
      <div className="mid">
        <button className="ic" aria-label="Previous" disabled={idle} onClick={prev}>
          <PrevIcon size={21} />
        </button>
        <button className="pp" aria-label={playing ? "Pause" : "Play"} disabled={idle} onClick={toggle}>
          {playing ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
        </button>
        <button className="ic" aria-label="Next" disabled={idle} onClick={next}>
          <NextIcon size={21} />
        </button>
        <button className={`ic${repeat !== "off" ? " is-on" : ""}`} aria-label={repeatLabel(repeat)} aria-pressed={repeat !== "off"} title={repeatLabel(repeat)} disabled={idle} onClick={cycleRepeat}>
          {repeat === "one" ? <RepeatOneIcon size={20} /> : <RepeatIcon size={20} />}
        </button>
        <span className="time">
          {fmt(shown)} / {fmt(dur)}
        </span>
      </div>
      <div className="dend">
        <button className="ic" aria-label="Lyrics" disabled={idle} onClick={() => onStage("lyrics")}>
          <LyricsIcon size={20} />
        </button>
        <button className="ic" aria-label="Queue" disabled={idle} onClick={() => onStage("cover")}>
          <QueueIcon size={20} />
        </button>
        <button
          className="ic"
          aria-label="Mute"
          onClick={() => {
            if (volume > 0) {
              last.current = volume;
              setVolume(0);
            } else setVolume(last.current || 1);
          }}
        >
          <Speaker level={volume} />
        </button>
        <input className="vol" type="range" aria-label="Volume" min={0} max={1} step={0.01} value={volume} style={{ ["--p" as string]: `${volume * 100}%` }} onChange={(e) => setVolume(Number(e.target.value))} />
      </div>
    </footer>
  );
}

export function Shell({ user, taste, onStage, onSignOut, onRedoTaste, startOnSettings }: { user: User; taste: Taste | null; onStage: (m: "lyrics" | "cover") => void; onSignOut: () => void; onRedoTaste: () => void; startOnSettings?: boolean }) {
  const name = user.name;
  const { toggle, seek, getTime } = usePlayer();
  const [stack, setStack] = useState<View[]>([startOnSettings ? { page: "settings" } : { page: "home" }]);
  const [at, setAt] = useState(0);
  const [q, setQLocal] = useState("");
  const box = useRef<HTMLInputElement>(null);
  const view = stack[at];

  const go: Go = (v) => {
    const next = [...stack.slice(0, at + 1), v];
    setStack(next);
    setAt(next.length - 1);
  };
  const setQ = (s: string) => {
    setQLocal(s);
    if (view.page === "search") {
      const next = [...stack];
      next[at] = { page: "search", q: s };
      setStack(next);
    } else if (s) go({ page: "search", q: s });
  };
  useEffect(() => {
    if (view.page === "search") setQLocal(view.q);
  }, [view]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range";
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        box.current?.focus();
      } else if (e.key === " " && t.tagName !== "BUTTON") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight" && t.tagName !== "INPUT") seek(getTime() + 5);
      else if (e.key === "ArrowLeft" && t.tagName !== "INPUT") seek(Math.max(0, getTime() - 5));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggle, seek, getTime]);

  return (
    <div className="dk">
      <Side view={view} go={go} name={name} />
      <main className="main">
        <Top q={q} setQ={setQ} back={() => setAt((a) => Math.max(0, a - 1))} fwd={() => setAt((a) => Math.min(stack.length - 1, a + 1))} canBack={at > 0} canFwd={at < stack.length - 1} box={box} />
        <div className="scroll" key={view.page + (view.page === "library" ? view.tab : "")}>
          {view.page === "home" && <HomePage name={name} taste={taste} go={go} />}
          {view.page === "new" && <NewPage />}
          {view.page === "charts" && <ChartsPage />}
          {view.page === "search" && <SearchPage q={view.q} />}
          {view.page === "library" && <LibraryPage view={view} go={go} />}
          {view.page === "downloads" && <DownloadsPage />}
          {view.page === "settings" && <SettingsPage user={user} onSignOut={onSignOut} onRedoTaste={onRedoTaste} onDownloads={() => go({ page: "downloads" })} />}
        </div>
      </main>
      <Bar onStage={onStage} />
    </div>
  );
}
