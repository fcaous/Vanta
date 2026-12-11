import { useState, type ReactNode } from "react";
import { DownloadIcon, LinkIcon, PlusIcon, CheckIcon, TrashIcon } from "./Icons";
import { Sheet } from "./Sheet";
import type { Track } from "../data/catalog";
import { remove, useOffline } from "../lib/offline";
import { rememberTrack, trackLink } from "../lib/links";
import { saveForOffline } from "../lib/streams";

function Act({ icon, title, sub, onClick, disabled }: { icon: ReactNode; title: string; sub?: string; onClick?: () => void; disabled?: boolean }) {
  return (
    <button className="act-row" onClick={onClick} disabled={disabled}>
      <span className="set-ico">{icon}</span>
      <span className="set-text">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
    </button>
  );
}

export function MoreSheet({ open, onClose, track, onAddToPlaylist }: { open: boolean; onClose: () => void; track: Track; onAddToPlaylist: () => void }) {
  const off = useOffline();
  const saved = off.list.find((r) => r.id === track.id);
  const progress = off.progress[track.id];
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");

  const copy = async () => {
    const link = trackLink(track);
    if (track.remote) await rememberTrack(track);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = link;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const save = async () => {
    setErr("");
    try {
      await saveForOffline(track);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save this song");
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={track.title}>
      {track.remote ? (
        saved ? (
          <Act icon={<TrashIcon size={21} />} title="Saved on this device" sub={`${saved.label}. Tap to remove`} onClick={() => remove(track.id)} />
        ) : (
          <Act
            icon={<DownloadIcon size={21} />}
            title={progress === undefined ? "Save for offline" : `Saving ${Math.round(progress * 100)}%`}
            sub="Listen without internet, at the best quality available"
            onClick={save}
            disabled={progress !== undefined}
          />
        )
      ) : (
        <Act icon={<DownloadIcon size={21} />} title="Save for offline" sub="Demo songs can't be saved" disabled />
      )}
      {err && <p className="q-warn">{err}</p>}
      <Act icon={copied ? <CheckIcon size={21} /> : <LinkIcon size={21} />} title={copied ? "Link copied" : "Copy link"} sub="The same link works every time" onClick={copy} />
      <Act icon={<PlusIcon size={21} />} title="Add to playlist" onClick={() => { onClose(); onAddToPlaylist(); }} />
    </Sheet>
  );
}
