import { invoke } from "@tauri-apps/api/core";
import { supabase } from "./supabase";

export const DISCORD_INVITE = "https://discord.gg/sE6uwXRwGX";

/** Mirrors the `discord_rpc` row in app_config. Edited in the admin panel. */
export type DiscordConfig = {
  enabled: boolean;
  client_id: string;
  button_label: string;
  button_url: string;
  large_image: string;
  large_text: string;
};

export const defaultDiscord: DiscordConfig = {
  enabled: true,
  client_id: "",
  button_label: "Join Discord",
  button_url: DISCORD_INVITE,
  large_image: "vanta",
  large_text: "Vanta",
};

export const isDesktop = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let cache: { cfg: DiscordConfig; at: number } | null = null;

/** Reads the admin's Discord settings. Falls back to defaults when offline or unset. */
export async function loadDiscordConfig(force = false): Promise<{ cfg: DiscordConfig; feature: boolean }> {
  if (!force && cache && Date.now() - cache.at < 5 * 60_000) return { cfg: cache.cfg, feature: cache.cfg.enabled };
  let cfg: DiscordConfig = { ...defaultDiscord };
  if (supabase) {
    const { data } = await supabase.from("app_config").select("value").eq("key", "discord_rpc").maybeSingle();
    if (data?.value && typeof data.value === "object") cfg = { ...cfg, ...(data.value as Partial<DiscordConfig>) };
  }
  cache = { cfg, at: Date.now() };
  return { cfg, feature: cfg.enabled };
}

export type Now = { title: string; artist: string; position: number; duration: number; playing: boolean };

/** Sends the current song to the local Discord client. `null` clears it. Rejects if Discord isn't running. */
export async function setPresence(now: Now | null, cfg: DiscordConfig): Promise<void> {
  if (!isDesktop()) return;
  const payload = now
    ? {
        client_id: cfg.client_id,
        title: now.title,
        artist: now.artist,
        position_s: now.position,
        duration_s: now.duration,
        playing: now.playing,
        button_label: cfg.button_label,
        button_url: cfg.button_url,
        large_image: cfg.large_image,
        large_text: cfg.large_text,
      }
    : null;
  await invoke("discord_set", { payload });
}

export const openInvite = (url = DISCORD_INVITE) => {
  if (isDesktop()) void invoke("open_url", { url }).catch(() => {});
  else window.open(url, "_blank", "noopener");
};
