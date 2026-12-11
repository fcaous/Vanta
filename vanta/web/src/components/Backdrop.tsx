import { AnimatePresence, motion } from "motion/react";
import { usePlayer } from "../store/player";
import { useBg } from "../lib/theme";

export function Backdrop({ vivid = false }: { vivid?: boolean }) {
  const { track } = usePlayer();
  const bg = useBg();
  const mode = vivid ? "cover" : bg;

  if (mode === "mono") {
    return (
      <div className="backdrop mono" aria-hidden>
        <i className="mono-sheen" />
      </div>
    );
  }

  if (mode === "theme") {
    return <div className="backdrop theme" aria-hidden />;
  }

  return (
    <div className={`backdrop${vivid ? " vivid" : ""}`} aria-hidden>
      <AnimatePresence initial={false}>
        <motion.img
          key={track.id}
          className="backdrop-img"
          src={track.cover}
          alt=""
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
        />
      </AnimatePresence>
      <div className="backdrop-wash" />
    </div>
  );
}
