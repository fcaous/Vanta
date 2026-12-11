import { motion } from "motion/react";
import { Backdrop } from "./Backdrop";
import mark from "../assets/brand/vanta-mark.png";
import { APP_BUILD, APP_VERSION, type UpdateInfo } from "../lib/update";

export function UpdateGate({ info, onLater }: { info: UpdateInfo; onLater?: () => void }) {
  const required = info.level === "required";
  return (
    <motion.div className="gate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
      <Backdrop />
      <div className="gate-body">
        <img className="gate-mark" src={mark} alt="" />
        <h1>{required ? "Update required" : "Update available"}</h1>
        <p className="gate-lead">
          {required
            ? "This version of Vanta is out of date and can't be used any more. Download the newest version from our Discord server to keep listening."
            : "A newer version of Vanta is ready. Download it from our Discord server to get the latest fixes and features."}
        </p>
        {info.notes && <p className="gate-notes">{info.notes}</p>}
        {info.discord ? (
          <a className="wide-btn gate-btn" href={info.discord} target="_blank" rel="noopener noreferrer">
            Open Discord
          </a>
        ) : (
          <p className="gate-hint">Open the Vanta Discord server and look in the downloads channel.</p>
        )}
        {!required && onLater && (
          <button className="wide-btn ghost" onClick={onLater}>
            Later
          </button>
        )}
        <small className="gate-ver">
          You have version {APP_VERSION} (build {APP_BUILD}){info.version ? `. Latest is ${info.version}.` : "."}
        </small>
      </div>
    </motion.div>
  );
}
