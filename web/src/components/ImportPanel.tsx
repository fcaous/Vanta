import { useRef, useState } from "react";
import { CheckIcon, LinkIcon } from "./Icons";
import { createPlaylist } from "../lib/library";
import { importFromLink, type Progress } from "../lib/importer";

type Phase = { k: "idle" } | { k: "busy"; p: Progress | null } | { k: "done"; id: string; name: string; count: number; missed: string[] } | { k: "error"; msg: string };

/** Paste a Spotify / Apple Music / Deezer / YouTube Music link, get a playlist. Shared by the mobile sheet and the desktop page. */
export function ImportPanel({ onOpen, desktop = false }: { onOpen: (playlistId: string) => void; desktop?: boolean }) {
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const ctl = useRef<AbortController | null>(null);

  const paste = async () => {
    try {
      setUrl((await navigator.clipboard.readText()).trim());
    } catch {}
  };

  const run = async () => {
    const c = new AbortController();
    ctl.current = c;
    setPhase({ k: "busy", p: null });
    try {
      const r = await importFromLink(url, (p) => setPhase({ k: "busy", p }), c.signal);
      if (!r.tracks.length) throw new Error("None of those songs could be found.");
      const id = createPlaylist(r.name, r.tracks);
      setPhase({ k: "done", id, name: r.name, count: r.tracks.length, missed: r.missed });
    } catch (e) {
      setPhase(c.signal.aborted ? { k: "idle" } : { k: "error", msg: e instanceof Error ? e.message : "Import failed" });
    }
  };

  const busy = phase.k === "busy";
  const pct = phase.k === "busy" && phase.p ? Math.round((phase.p.done / Math.max(1, phase.p.total)) * 100) : 0;

  return (
    <div className={`imp${desktop ? " desk" : ""}`}>
      <p className="imp-note">Paste a public playlist or album link from Spotify, Apple Music, Deezer or YouTube Music. Songs are matched one by one, so a few may not be found.</p>
      <div className="imp-row">
        <label className={`imp-field${desktop ? "" : " field glass"}`}>
          <LinkIcon size={19} />
          <input value={url} disabled={busy} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && url.trim() && !busy && run()} placeholder="https://open.spotify.com/playlist/…" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>
        <button className="imp-paste" disabled={busy} onClick={paste}>
          Paste
        </button>
      </div>

      {phase.k === "busy" && (
        <div className="imp-prog" role="status">
          <div className="imp-bar">
            <i style={{ width: `${phase.p ? pct : 8}%` }} />
          </div>
          <small>{phase.p ? `Matched ${phase.p.matched} of ${phase.p.total} songs` : "Reading the link…"}</small>
        </div>
      )}
      {phase.k === "error" && <p className="imp-err">{phase.msg}</p>}
      {phase.k === "done" && (
        <div className="imp-done">
          <b>
            <CheckIcon size={16} /> {phase.name}
          </b>
          <small>
            {phase.count} songs added{phase.missed.length ? `, ${phase.missed.length} not found` : ""}
          </small>
          {phase.missed.length > 0 && (
            <details>
              <summary>Songs not found</summary>
              <ul>
                {phase.missed.slice(0, 60).map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {phase.k === "done" ? (
        <button className="imp-go" onClick={() => onOpen(phase.id)}>
          Open playlist
        </button>
      ) : busy ? (
        <button className="imp-go ghost" onClick={() => ctl.current?.abort()}>
          Cancel
        </button>
      ) : (
        <button className="imp-go" disabled={!url.trim()} onClick={run}>
          Import playlist
        </button>
      )}
    </div>
  );
}
