export type StreamOption = {
  url: string;
  codec: string;
  container: string;
  bitrate_kbps: number;
  sample_rate?: number | null;
  bit_depth?: number | null;
  lossless: boolean;
  loudness_db?: number | null;
  expires_at?: number | null;
  content_length?: number | null;
  source: string;
};

export type QualityId = "auto" | "saver" | "normal" | "high" | "max" | "lossless";
export type TierId = Exclude<QualityId, "auto">;
export type Tier = { id: TierId; label: string; sub: string; kbps: number };
export type NetClass = "saver" | "poor" | "cell" | "good";

export const tiers: Tier[] = [
  { id: "saver", label: "Data saver", sub: "Up to 96 kbps", kbps: 96 },
  { id: "normal", label: "Normal", sub: "Up to 160 kbps", kbps: 160 },
  { id: "high", label: "High", sub: "Up to 256 kbps", kbps: 256 },
  { id: "max", label: "Very high", sub: "320 kbps", kbps: 320 },
  { id: "lossless", label: "Lossless", sub: "FLAC and original quality", kbps: Infinity },
];

const order = tiers.map((t) => t.id);
const tierOf = (id: TierId) => tiers[order.indexOf(id)];

export function netClass(): NetClass {
  const c = (typeof navigator !== "undefined" ? (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string; type?: string; downlink?: number } }).connection : undefined) ?? null;
  if (!c) return "good";
  if (c.saveData) return "saver";
  if (c.effectiveType === "slow-2g" || c.effectiveType === "2g" || c.effectiveType === "3g") return "poor";
  if (c.type === "cellular") return "cell";
  if (typeof c.downlink === "number" && c.downlink > 0 && c.downlink < 1.5) return "poor";
  return "good";
}

export function resolveAuto(net: NetClass, cap?: TierId): TierId {
  const base: TierId = net === "good" ? "lossless" : net === "cell" ? "high" : net === "poor" ? "normal" : "saver";
  if (!cap) return base;
  return order[Math.min(order.indexOf(base), order.indexOf(cap))];
}

export function tierBelow(id: TierId): TierId | null {
  const i = order.indexOf(id);
  return i > 0 ? order[i - 1] : null;
}

export function tierForKbps(kbps: number, lossless: boolean): TierId {
  if (lossless) return "lossless";
  if (kbps <= 100) return "saver";
  if (kbps <= 165) return "normal";
  if (kbps <= 260) return "high";
  return "max";
}

const codecRank: Record<string, number> = { flac: 7, alac: 7, wav: 6, opus: 5, aac: 4, vorbis: 3, mp3: 2 };
const rank = (o: StreamOption) => codecRank[o.codec] ?? 1;
const kbps = (o: StreamOption) => o.bitrate_kbps || 0;

export type Picked = { option: StreamOption; tier: Tier; degraded: boolean; reason?: string };

export function pickStream(options: StreamOption[], want: QualityId, net: NetClass = "good", cap?: TierId): Picked | null {
  const usable = options.filter((o) => !!o.url);
  if (!usable.length) return null;
  const tier = tierOf(want === "auto" ? resolveAuto(net, cap) : want);
  const lossy = usable.filter((o) => !o.lossless);
  const bestLossy = [...lossy].sort((a, b) => kbps(b) - kbps(a) || rank(b) - rank(a))[0];

  if (tier.id === "lossless") {
    const ll = usable
      .filter((o) => o.lossless)
      .sort((a, b) => (b.sample_rate ?? 0) - (a.sample_rate ?? 0) || (b.bit_depth ?? 0) - (a.bit_depth ?? 0) || rank(b) - rank(a));
    if (ll.length) return { option: ll[0], tier, degraded: false };
    const o = bestLossy ?? usable[0];
    return { option: o, tier, degraded: want !== "auto", reason: "No lossless version of this song was found" };
  }

  const pool = lossy.length ? lossy : usable;
  const within = pool.filter((o) => kbps(o) > 0 && kbps(o) <= tier.kbps * 1.06);
  if (within.length) {
    const o = [...within].sort((a, b) => kbps(b) - kbps(a) || rank(b) - rank(a))[0];
    const top = Math.max(...pool.map(kbps));
    const short = want !== "auto" && top < tier.kbps * 0.85 && (tier.id === "high" || tier.id === "max");
    return { option: o, tier, degraded: short, reason: short ? `This source tops out at ${top} kbps` : undefined };
  }
  const unknown = pool.filter((o) => kbps(o) === 0);
  if (unknown.length && unknown.length === pool.length) return { option: unknown[0], tier, degraded: false };
  const lowest = [...pool].filter((o) => kbps(o) > 0).sort((a, b) => kbps(a) - kbps(b))[0] ?? pool[0];
  return { option: lowest, tier, degraded: false };
}

const codecName: Record<string, string> = { flac: "FLAC", alac: "ALAC", wav: "WAV", opus: "Opus", aac: "AAC", mp3: "MP3", vorbis: "Vorbis" };

export function describe(o: Pick<StreamOption, "codec" | "bitrate_kbps" | "sample_rate" | "bit_depth" | "lossless"> & { vbr?: boolean }): string {
  const name = codecName[o.codec] ?? "Audio";
  if (o.lossless) {
    const sr = o.sample_rate ? `${+(o.sample_rate / 1000).toFixed(1)} kHz` : "";
    const bits = o.bit_depth ? `${o.bit_depth}-bit` : "";
    return [name, sr, bits].filter(Boolean).join(" ");
  }
  if (!o.bitrate_kbps) return name;
  return `${name} ${o.vbr ? "~" : ""}${o.bitrate_kbps} kbps`;
}

export const normGain = (loudnessDb?: number | null) => (typeof loudnessDb === "number" && isFinite(loudnessDb) ? Math.min(1, 10 ** (-loudnessDb / 20)) : 1);
