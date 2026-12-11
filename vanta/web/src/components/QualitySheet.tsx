import { CheckIcon } from "./Icons";
import { Sheet } from "./Sheet";
import { tiers, type QualityId } from "../audio/quality";
import { setPrefs, usePrefs } from "../lib/prefs";
import { usePlayer } from "../store/player";

export const demoLabel = (q: QualityId) =>
  ({ auto: "FLAC 44.1 kHz 16-bit", lossless: "FLAC 44.1 kHz 16-bit", max: "MP3 320 kbps", high: "AAC 256 kbps", normal: "Opus 160 kbps", saver: "Opus 96 kbps" })[q] + " (demo)";

export function QualitySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs = usePrefs();
  const { delivered, track, status } = usePlayer();
  const now = status === "loading" ? "Loading" : (delivered?.label ?? demoLabel(prefs.quality));
  const rows: { id: QualityId; label: string; sub: string }[] = [
    { id: "auto", label: "Auto", sub: "Best your connection can handle, lowers itself if it stutters" },
    ...[...tiers].reverse().map((t) => ({ id: t.id as QualityId, label: t.label, sub: t.sub })),
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Audio quality" tall>
      <div className="q-now-card">
        <small>{track.remote ? "Playing now" : "Demo song"}</small>
        <b>{now}</b>
        {delivered?.verified && <span className="q-badge">Checked from the file</span>}
        {delivered?.degraded && delivered.reason && <p className="q-warn">{delivered.reason}</p>}
      </div>
      <div className="q-list2">
        {rows.map((r) => (
          <button key={r.id} className="q-opt" aria-pressed={prefs.quality === r.id} onClick={() => setPrefs({ quality: r.id })}>
            <span className="q-opt-text">
              <b>{r.label}</b>
              <small>{r.sub}</small>
            </span>
            <span className="q-opt-mark">{prefs.quality === r.id && <CheckIcon size={16} />}</span>
          </button>
        ))}
      </div>
      <p className="sheet-note">All qualities are free. Some sources cannot deliver the top tiers, so the player always shows what you are really getting.</p>
    </Sheet>
  );
}
