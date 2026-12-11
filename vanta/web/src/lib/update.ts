import { supabase } from "./supabase";

export const APP_BUILD = Number((import.meta.env.VITE_APP_BUILD as string | undefined) ?? 1);
export const APP_VERSION = "0.1.0";

export type Platform = "android" | "windows" | "linux" | "macos" | "ios" | "web";
export type Level = "none" | "soft" | "required";
export type UpdateInfo = { level: Level; version?: string; notes?: string; discord?: string; build: number; latest?: number };

export function platform(): Platform {
  const native = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (!native) return "web";
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad/i.test(ua)) return "ios";
  if (/Windows/i.test(ua)) return "windows";
  if (/Mac/i.test(ua)) return "macos";
  return "linux";
}

export function decide(build: number, min?: number | null, latest?: number | null): Level {
  if (min && build < min) return "required";
  if (latest && build < latest) return "soft";
  return "none";
}

const num = (v: unknown) => {
  const n = Number(typeof v === "string" ? v.replace(/"/g, "") : v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export async function checkUpdate(): Promise<UpdateInfo> {
  const q = new URLSearchParams(location.search).get("update");
  const discord = (import.meta.env.VITE_DISCORD_URL as string | undefined) || undefined;
  if (q === "required" || q === "soft") return { level: q, build: APP_BUILD, latest: APP_BUILD + 1, version: "0.2.0", notes: "Faster lyrics sync, lossless playback and offline mode.", discord };
  const plat = platform();
  if (plat === "web" || !supabase) return { level: "none", build: APP_BUILD };
  const { data } = await supabase.from("app_config").select("key,value").in("key", [`min_build_${plat}`, `latest_build_${plat}`, "discord_url"]);
  const get = (k: string) => data?.find((r) => r.key === k)?.value;
  const min = num(get(`min_build_${plat}`));
  const latest = num(get(`latest_build_${plat}`));
  const link = (get("discord_url") as string | undefined)?.replace(/"/g, "") || discord;
  const level = decide(APP_BUILD, min, latest);
  let version: string | undefined;
  let notes: string | undefined;
  if (level !== "none") {
    const rel = await supabase.from("app_releases").select("version,notes").eq("platform", plat).order("build", { ascending: false }).limit(1).maybeSingle();
    version = rel.data?.version;
    notes = rel.data?.notes ?? undefined;
  }
  return { level, build: APP_BUILD, latest: latest ?? undefined, version, notes, discord: link };
}
