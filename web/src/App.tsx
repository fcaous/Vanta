import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Backdrop } from "./components/Backdrop";
import { MiniPlayer } from "./components/MiniPlayer";
import { TabBar, type Tab } from "./components/TabBar";
import { Home } from "./pages/Home";
import { Search } from "./pages/Search";
import { NowPlaying, type NPMode } from "./pages/NowPlaying";
import { Login } from "./pages/Login";
import { ChooseUsername } from "./pages/Username";
import { Onboarding } from "./pages/Onboarding";
import { DownloadsPage } from "./pages/Downloads";
import { Chrome } from "./desktop/Chrome";
import { Shell } from "./desktop/Shell";
import { Stage } from "./desktop/Stage";
import { UpdateGate } from "./components/UpdateGate";
import { checkUpdate, type UpdateInfo } from "./lib/update";
import { readLinkParam, resolveShort } from "./lib/links";
import { usePlayer } from "./store/player";
import { LibraryPage } from "./pages/Library";
import { Settings } from "./pages/Settings";
import { setLibraryUser } from "./lib/library";
import { currentUser, onAuth, signOut, type User } from "./lib/auth";
import { loadTaste, saveTaste, type Taste } from "./lib/taste";
import { demoMode } from "./lib/supabase";

const params = new URLSearchParams(location.search);
const initialTab = (params.get("tab") as Tab) || "home";
const initialQuery = params.get("q") || "";
const forceOnboarding = params.has("onboarding");
const skipAuth = demoMode && !params.has("login") && (params.has("tab") || params.has("player") || params.has("q") || forceOnboarding);
const playerParam = params.get("player");
const initialPlayer: NPMode | null = playerParam === "lyrics" ? "lyrics" : playerParam ? "cover" : null;
const initialQueue = playerParam === "queue";

function useWide() {
  const q = "(min-width: 900px)";
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setWide(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return wide;
}

export function App() {
  const wide = useWide();
  const player = usePlayer();
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [later, setLater] = useState(false);
  const linked = useRef(false);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [mode, setMode] = useState<NPMode | null>(initialPlayer);
  const open = mode !== null;
  const [user, setUser] = useState<User | null>(skipAuth ? { id: "demo", email: "", name: "Aous" } : null);
  const [ready, setReady] = useState(skipAuth || demoMode);
  const [settingsOpen, setSettingsOpen] = useState(params.has("settings"));
  const [taste, setTaste] = useState<Taste | null>(
    skipAuth && !forceOnboarding ? { artists: [], genres: [], moods: [], languages: [], discovery: "mix", at: 0 } : null,
  );
  const [tasteReady, setTasteReady] = useState(skipAuth);

  useEffect(() => {
    if (!user || skipAuth) return;
    setTasteReady(false);
    loadTaste(user.id)
      .then(setTaste)
      .catch(() => setTaste(null))
      .finally(() => setTasteReady(true));
  }, [user?.id]);

  useEffect(() => {
    setLibraryUser(user?.id ?? null);
  }, [user?.id]);

  const finish = (t: Taste) => {
    setTaste(t);
    if (user && !skipAuth) saveTaste(user.id, t).catch(() => {});
  };

  useEffect(() => {
    if (skipAuth || demoMode) return;
    currentUser().then((u) => {
      setUser(u);
      setReady(true);
    });
    return onAuth(setUser);
  }, []);

  useEffect(() => {
    checkUpdate().then(setUpdate).catch(() => {});
    const id = setInterval(() => checkUpdate().then(setUpdate).catch(() => {}), 30 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!user || !taste || linked.current) return;
    const short = readLinkParam();
    if (!short) return;
    linked.current = true;
    resolveShort(short).then((t) => {
      if (!t) return;
      player.play(t, [t]);
      setMode("cover");
    });
  }, [user, taste, player]);

  const cls = wide ? "app desktop" : "app";

  if (update?.level === "required") return <div className={cls}><UpdateGate info={update} /></div>;
  if (!ready) return <div className={cls} />;
  if (!user)
    return (
      <div className={cls}>
        <Backdrop />
        <Chrome />
        <Login onDone={setUser} />
      </div>
    );

  if (user.username === null && !skipAuth)
    return (
      <div className={cls}>
        <Backdrop />
        <Chrome />
        <ChooseUsername user={user} onDone={(username) => setUser({ ...user, username })} />
      </div>
    );

  if (!tasteReady) return <div className={cls} />;
  if (!taste)
    return (
      <div className={cls}>
        <Chrome />
        <Onboarding
          name={user.name}
          onDone={finish}
          onSkip={() => finish({ artists: [], genres: [], moods: [], languages: [], discovery: "mix", at: Date.now() })}
        />
      </div>
    );

  return (
    <div className={cls}>
      {wide ? (
        <Shell
          user={user}
          taste={taste}
          onStage={(m) => setMode(m)}
          startOnSettings={params.has("settings")}
          onRedoTaste={() => setTaste(null)}
          onSignOut={() => {
            setTaste(null);
            signOut().finally(() => setUser(null));
          }}
        />
      ) : (
        <>
          <Backdrop />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              className="view"
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.99 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            >
              {tab === "home" && <Home name={user.name} taste={taste} onOpenPlayer={() => setMode("cover")} onOpenSettings={() => setSettingsOpen(true)} />}
              {tab === "search" && <Search initialQuery={initialQuery} />}
              {tab === "library" && <LibraryPage />}
              {tab === "downloads" && <DownloadsPage />}
            </motion.div>
          </AnimatePresence>
          <motion.div className="dock-fade" animate={{ opacity: open ? 0 : 1 }} />
          <motion.div className="dock" animate={{ y: open ? 190 : 0, opacity: open ? 0 : 1 }} transition={{ type: "spring", stiffness: 260, damping: 32 }}>
            <MiniPlayer onOpen={() => setMode("cover")} />
            <TabBar active={tab} onChange={setTab} />
          </motion.div>
        </>
      )}
      <AnimatePresence>
        {update?.level === "soft" && !later && !localStorage.getItem(`vanta.update.${update.latest}`) && (
          <UpdateGate info={update} onLater={() => { try { localStorage.setItem(`vanta.update.${update.latest}`, "1"); } catch {} setLater(true); }} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {settingsOpen && !wide && (
          <Settings
            user={user}
            onClose={() => setSettingsOpen(false)}
            onOpenDownloads={() => {
              setSettingsOpen(false);
              setTab("downloads");
            }}
            onRedoTaste={() => {
              setSettingsOpen(false);
              setTaste(null);
            }}
            onSignOut={() => {
              setSettingsOpen(false);
              setTaste(null);
              signOut().finally(() => setUser(null));
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {mode && (wide ? <Stage mode={mode} onMode={setMode} onClose={() => setMode(null)} /> : <NowPlaying mode={mode} onMode={setMode} onClose={() => setMode(null)} initialQueue={initialQueue} />)}
      </AnimatePresence>
    </div>
  );
}
