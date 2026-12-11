import { CloseIcon, MinusIcon } from "../components/Icons";
import * as engine from "../lib/engine";

const win = async (fn: "minimize" | "toggleMaximize" | "close") => {
  if (!engine.native) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow()[fn]();
};

export function WinControls() {
  if (!engine.native) return null;
  return (
    <div className="wc">
      <button aria-label="Minimize" onClick={() => win("minimize")}>
        <MinusIcon size={17} />
      </button>
      <button aria-label="Maximize" onClick={() => win("toggleMaximize")}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
          <rect x="4" y="4" width="16" height="16" rx="2" />
        </svg>
      </button>
      <button aria-label="Close" className="x" onClick={() => win("close")}>
        <CloseIcon size={17} />
      </button>
    </div>
  );
}

/** Drag strip with window buttons, for full-window screens that have no top bar (sign in, setup). */
export function Chrome() {
  if (!engine.native) return null;
  return (
    <div className="chrome" data-tauri-drag-region>
      <WinControls />
    </div>
  );
}
