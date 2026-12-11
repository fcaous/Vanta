import { useEffect, useRef, useState } from "react";
import { usePlayer } from "../store/player";
import { usePrefs } from "../lib/prefs";
import { defaultDiscord, isDesktop, loadDiscordConfig, setPresence, type DiscordConfig } from "../lib/discord";

/** Keeps Discord showing the current song. Renders nothing. Mount once, inside PlayerProvider. */
export function DiscordPresence() {
  const { track, playing, getTime } = usePlayer();
  const prefs = usePrefs();
  const [cfg, setCfg] = useState<DiscordConfig>(defaultDiscord);
  const [feature, setFeature] = useState(true);
  const [retry, setRetry] = useState(0);
  const last = useRef<{ key: string; pos: number; at: number } | null>(null);
  const live = useRef({ track, playing, getTime, cfg, feature, on: prefs.discordRpc });
  live.current = { track, playing, getTime, cfg, feature, on: prefs.discordRpc };

  // Admin settings: loaded now and refreshed every 5 minutes, so admin changes apply without an update.
  useEffect(() => {
    if (!isDesktop()) return;
    const load = () =>
      loadDiscordConfig(true)
        .then((r) => {
          setCfg(r.cfg);
          setFeature(r.feature);
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 5 * 60_000);
    return () => clearInterval(id);
  }, []);

  const enabled = feature && prefs.discordRpc && !!cfg.client_id;

  useEffect(() => {
    if (!isDesktop()) return;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const push = async () => {
      const s = live.current;
      const on = s.feature && s.on && !!s.cfg.client_id;
      if (!on) {
        if (last.current) {
          last.current = null;
          await setPresence(null, s.cfg).catch(() => {});
        }
        return;
      }
      const pos = s.getTime();
      try {
        await setPresence({ title: s.track.title, artist: s.track.artist, position: pos, duration: s.track.duration, playing: s.playing }, s.cfg);
        last.current = { key: s.track.id, pos, at: Date.now() };
      } catch {
        // Discord isn't open yet. Try again in 30 seconds.
        retryTimer = setTimeout(() => setRetry((r) => r + 1), 30_000);
      }
    };

    void push();

    // Re-send if the position drifts (a seek), so the elapsed time stays right.
    const drift = setInterval(() => {
      const s = live.current;
      const l = last.current;
      if (!l || !s.playing || l.key !== s.track.id) return;
      const expected = l.pos + (Date.now() - l.at) / 1000;
      if (Math.abs(s.getTime() - expected) > 3) void push();
    }, 15_000);

    return () => {
      clearTimeout(retryTimer);
      clearInterval(drift);
    };
  }, [track.id, playing, enabled, cfg, retry]);

  return null;
}
