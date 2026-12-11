import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "./styles.css";
import "./desktop/desk.css";
import "./auth.css";
import { App } from "./App";
import { PlayerProvider } from "./store/player";
import { initTheme } from "./lib/theme";
import { AudioEngine } from "./audio/engine";
import { pickStream } from "./audio/quality";
import { probeUrl } from "./audio/probe";
import * as offline from "./lib/offline";
import { trackLink, shortOf } from "./lib/links";
import { AdminPage } from "./admin/AdminPage";
import { DiscordPresence } from "./desktop/DiscordPresence";

initTheme();

if (new URLSearchParams(location.search).has("debug")) (window as unknown as { __vanta: unknown }).__vanta = { AudioEngine, pickStream, probeUrl, offline, trackLink, shortOf };

if ("__TAURI_INTERNALS__" in window) document.documentElement.classList.add("tauri");

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PlayerProvider>
      {new URLSearchParams(location.search).has("admin") ? (
        <AdminPage />
      ) : (
        <>
          <App />
          <DiscordPresence />
        </>
      )}
    </PlayerProvider>
  </React.StrictMode>,
);
