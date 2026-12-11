import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from "./Icons";
import { usePlayer } from "../store/player";

export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const { track, playing, position, toggle, next, prev } = usePlayer();
  return (
    <div className="mini glass" onClick={onOpen} role="button">
      <img className="cover" src={track.cover} alt="" />
      <div className="mini-meta">
        <div className="mini-title">{track.title}</div>
        <div className="mini-artist">{track.artist}</div>
      </div>
      <div className="mini-ctrl" onClick={(e) => e.stopPropagation()}>
        <button aria-label="Previous" onClick={prev}>
          <PrevIcon size={24} />
        </button>
        <button aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
          {playing ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
        </button>
        <button aria-label="Next" onClick={next}>
          <NextIcon size={24} />
        </button>
      </div>
      <div className="mini-line">
        <i style={{ width: `${(position / (track.duration || 1)) * 100}%` }} />
      </div>
    </div>
  );
}
