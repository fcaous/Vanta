import { useEffect, useState } from "react";
import { CheckIcon, MusicIcon, PlusIcon } from "./Icons";
import { Sheet } from "./Sheet";
import type { Track } from "../data/catalog";
import { addToPlaylist, createPlaylist, removeFromPlaylist, useLibrary } from "../lib/library";

export function NewPlaylistSheet({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate?: (name: string) => void }) {
  const [name, setName] = useState("");
  useEffect(() => {
    if (open) setName("");
  }, [open]);
  const submit = () => {
    const n = name.trim();
    if (!n) return;
    onCreate ? onCreate(n) : createPlaylist(n);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="New playlist">
      <label className="field glass sheet-field">
        <MusicIcon />
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="Playlist name" maxLength={60} />
      </label>
      <button className="wide-btn" disabled={!name.trim()} onClick={submit}>
        Create playlist
      </button>
    </Sheet>
  );
}

export function AddToPlaylistSheet({ open, onClose, track }: { open: boolean; onClose: () => void; track: Track }) {
  const lib = useLibrary();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Sheet open={open && !creating} onClose={onClose} title="Add to playlist">
        <button className="pl-row" onClick={() => setCreating(true)}>
          <span className="pl-tile new">
            <PlusIcon size={24} />
          </span>
          <span className="pl-name">New playlist</span>
        </button>
        {lib.playlists.map((p) => {
          const has = p.tracks.some((x) => x.id === track.id);
          return (
            <button key={p.id} className="pl-row" onClick={() => (has ? removeFromPlaylist(p.id, track.id) : addToPlaylist(p.id, track))}>
              <span className="pl-tile">{p.tracks[0] ? <img src={p.tracks[0].cover} alt="" /> : <MusicIcon size={22} />}</span>
              <span className="pl-name">
                {p.name}
                <small>{p.tracks.length} songs</small>
              </span>
              <span className={`pl-check${has ? " on" : ""}`}>{has && <CheckIcon size={16} />}</span>
            </button>
          );
        })}
        {lib.playlists.length === 0 && <p className="q-empty">You haven't made any playlists yet.</p>}
      </Sheet>
      <NewPlaylistSheet
        open={open && creating}
        onClose={() => {
          setCreating(false);
          onClose();
        }}
        onCreate={(n) => createPlaylist(n, [track])}
      />
    </>
  );
}
