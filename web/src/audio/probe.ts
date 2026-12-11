export type Probed = {
  container: string;
  codec: string;
  sample_rate?: number;
  bit_depth?: number;
  channels?: number;
  bitrate_kbps?: number;
  vbr?: boolean;
  lossless: boolean;
  duration?: number;
};

const ascii = (b: Uint8Array, at: number, s: string) => {
  for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
  return true;
};
const find = (b: Uint8Array, s: string, from = 0, to = b.length) => {
  for (let i = from; i + s.length <= Math.min(to, b.length); i++) if (ascii(b, i, s)) return i;
  return -1;
};
const u32le = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SR: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

function mp3(b: Uint8Array, start: number, fileSize?: number): Probed | null {
  for (let i = start; i < Math.min(b.length - 4, start + 8192); i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const ver = (b[i + 1] >> 3) & 3;
    const layer = (b[i + 1] >> 1) & 3;
    const bi = (b[i + 2] >> 4) & 15;
    const si = (b[i + 2] >> 2) & 3;
    if (ver === 1 || layer !== 1 || bi === 0 || bi === 15 || si === 3) continue;
    const mpeg1 = ver === 3;
    const kbps = (mpeg1 ? BR1 : BR2)[bi];
    const sr = SR[ver][si];
    const pad = (b[i + 2] >> 1) & 1;
    const frame = Math.floor(((mpeg1 ? 144 : 72) * kbps * 1000) / sr) + pad;
    if (i + frame + 2 < b.length && !(b[i + frame] === 0xff && (b[i + frame + 1] & 0xe0) === 0xe0)) {
      if (!ascii(b, i + 36, "Xing") && !ascii(b, i + 36, "Info") && !ascii(b, i + 21, "Xing") && !ascii(b, i + 21, "Info")) continue;
    }
    const mono = ((b[i + 3] >> 6) & 3) === 3;
    const side = mpeg1 ? (mono ? 17 : 32) : mono ? 9 : 17;
    const crc = ((b[i + 1] & 1) === 0 ? 2 : 0);
    const x = i + 4 + crc + side;
    let vbr = false;
    let bitrate = kbps;
    if (ascii(b, x, "Xing") || ascii(b, x, "Info")) {
      vbr = ascii(b, x, "Xing");
      const flags = u32be(b, x + 4);
      if (vbr && flags & 3) {
        const frames = u32be(b, x + 8);
        const bytes = u32be(b, x + 12);
        const dur = (frames * (mpeg1 ? 1152 : 576)) / sr;
        if (dur > 0 && bytes > 0) bitrate = Math.round((bytes * 8) / dur / 1000);
      }
    } else if (ascii(b, i + 36, "VBRI")) {
      vbr = true;
    }
    const channels = mono ? 1 : 2;
    return { container: "mp3", codec: "mp3", sample_rate: sr, channels, bitrate_kbps: bitrate, vbr, lossless: false, duration: fileSize && !vbr ? (fileSize * 8) / (kbps * 1000) : undefined };
  }
  return null;
}

export function probeBytes(b: Uint8Array, fileSize?: number): Probed | null {
  let o = 0;
  if (ascii(b, 0, "ID3") && b.length > 10) {
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    o = 10 + size + (b[5] & 0x10 ? 10 : 0);
  }
  if (ascii(b, o, "fLaC") && b.length >= o + 8 + 34) {
    const d = o + 8;
    const sr = (b[d + 10] << 12) | (b[d + 11] << 4) | (b[d + 12] >> 4);
    const ch = ((b[d + 12] >> 1) & 7) + 1;
    const bps = (((b[d + 12] & 1) << 4) | (b[d + 13] >> 4)) + 1;
    const total = (b[d + 13] & 15) * 2 ** 32 + u32be(b, d + 14);
    return { container: "flac", codec: "flac", sample_rate: sr, bit_depth: bps, channels: ch, lossless: true, duration: sr && total ? total / sr : undefined };
  }
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE")) {
    let p = 12;
    while (p + 8 < b.length) {
      const size = u32le(b, p + 4);
      if (ascii(b, p, "fmt ")) {
        return { container: "wav", codec: "wav", channels: u16le(b, p + 10), sample_rate: u32le(b, p + 12), bit_depth: u16le(b, p + 22), lossless: true };
      }
      p += 8 + size + (size & 1);
    }
    return null;
  }
  if (ascii(b, 0, "OggS")) {
    const head = find(b, "OpusHead", 0, 512);
    if (head >= 0) return { container: "ogg", codec: "opus", channels: b[head + 9], sample_rate: 48000, lossless: false };
    const v = find(b, "\x01vorbis", 0, 512);
    if (v >= 0) {
      const nominal = (u32le(b, v + 16) | 0) / 1000;
      return { container: "ogg", codec: "vorbis", channels: b[v + 11], sample_rate: u32le(b, v + 12), bitrate_kbps: nominal > 0 ? Math.round(nominal) : undefined, vbr: true, lossless: false };
    }
    if (find(b, "\x7fFLAC", 0, 512) >= 0) return { container: "ogg", codec: "flac", lossless: true };
    return null;
  }
  if (ascii(b, 4, "ftyp")) {
    const lim = Math.min(b.length, 1 << 16);
    if (find(b, "alac", 0, lim) >= 0) return { container: "mp4", codec: "alac", lossless: true };
    if (find(b, "mp4a", 0, lim) >= 0) return { container: "mp4", codec: "aac", lossless: false };
    return null;
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    if (find(b, "A_OPUS", 0, 4096) >= 0) return { container: "webm", codec: "opus", sample_rate: 48000, lossless: false };
    if (find(b, "A_VORBIS", 0, 4096) >= 0) return { container: "webm", codec: "vorbis", lossless: false };
    return null;
  }
  return mp3(b, o, fileSize);
}

async function readHead(r: Response, n: number): Promise<Uint8Array> {
  if (!r.body) return new Uint8Array((await r.arrayBuffer()).slice(0, n));
  const reader = r.body.getReader();
  const out = new Uint8Array(n);
  let got = 0;
  while (got < n) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    const take = Math.min(value.length, n - got);
    out.set(value.subarray(0, take), got);
    got += take;
  }
  reader.cancel().catch(() => {});
  return out.subarray(0, got);
}

export async function probeUrl(url: string): Promise<Probed | null> {
  try {
    const r = await fetch(url, { headers: { Range: "bytes=0-65535" } });
    if (!r.ok) return null;
    const buf = await readHead(r, 65536);
    const total = Number(r.headers.get("content-range")?.split("/")[1]) || Number(r.headers.get("content-length")) || undefined;
    return probeBytes(buf, total);
  } catch {
    return null;
  }
}
