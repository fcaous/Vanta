import type { ResolveFn } from "../audio/engine";
import { netClass, pickStream, type QualityId, type StreamOption } from "../audio/quality";
import { defaultFetch, upgradeOptions } from "../audio/sources";
import type { Track } from "../data/catalog";
import * as bridge from "./engine";
import * as offline from "./offline";
import { getPrefs } from "./prefs";

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

function wantsMore(q: QualityId, opts: StreamOption[]) {
  const pick = pickStream(opts, q, netClass());
  if (!pick) return true;
  if (pick.tier.id === "lossless") return !pick.option.lossless;
  if (pick.tier.id === "max") return !pick.option.lossless && (pick.option.bitrate_kbps || 0) < 300;
  return false;
}

export async function onlineOptions(track: { id: string; title?: string; artist?: string; duration?: number }, quality: QualityId): Promise<StreamOption[]> {
  // Ask the extra sources at the same time as the main one, so a slow extra source never delays playback.
  const extra = track.title
    ? withTimeout(
        upgradeOptions({ title: track.title, artist: track.artist ?? "", duration: track.duration }, defaultFetch, getPrefs().jamendoId || undefined),
        2500,
      ).catch(() => [] as StreamOption[])
    : Promise.resolve([] as StreamOption[]);
  const main = withTimeout(bridge.streamOptions(track.id), 75000);
  const opts = await main;
  if (!wantsMore(quality, opts)) return opts;
  return [...opts, ...(await extra)];
}

export const resolveStreams: ResolveFn = async (track, { quality }) => {
  const saved = await offline.optionFor(track.id);
  if (saved) return [saved];
  if (getPrefs().offlineOnly || (typeof navigator !== "undefined" && navigator.onLine === false)) throw new Error("This song is not saved for offline listening");
  return onlineOptions(track, quality);
};

export async function saveForOffline(track: Track) {
  const q = getPrefs().quality;
  const opts = await onlineOptions({ id: track.id, title: track.title, artist: track.artist, duration: track.duration }, q === "auto" ? "lossless" : q);
  const pick = pickStream(opts, q === "auto" ? "lossless" : q, "good");
  if (!pick) throw new Error("No stream found");
  return offline.saveTrack(track, pick.option);
}
