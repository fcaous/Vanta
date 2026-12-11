import type { LLine } from "./parse";

export type Envelope = { fps: number; flux: Float32Array; energy: Float32Array };

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

export function envelopeFromPCM(x: Float32Array, sampleRate: number, fps = 100): Envelope {
  const N = 1024;
  const hop = Math.max(1, Math.round(sampleRate / fps));
  const frames = Math.max(0, Math.floor((x.length - N) / hop));
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const lo = Math.max(1, Math.floor((200 * N) / sampleRate));
  const hi = Math.min(N / 2 - 1, Math.ceil((4000 * N) / sampleRate));
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  let prev = new Float32Array(hi - lo + 1);
  const cur = new Float32Array(hi - lo + 1);
  const flux = new Float32Array(frames);
  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const o = f * hop;
    for (let i = 0; i < N; i++) {
      re[i] = x[o + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    let fl = 0;
    let en = 0;
    for (let k = lo; k <= hi; k++) {
      const m = Math.log1p(40 * Math.hypot(re[k], im[k]) / N);
      cur[k - lo] = m;
      fl += Math.max(0, m - prev[k - lo]);
      en += m;
    }
    flux[f] = fl;
    energy[f] = en / (hi - lo + 1);
    prev = Float32Array.from(cur);
  }
  const smooth = (a: Float32Array) => {
    const o = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) o[i] = ((a[i - 1] ?? a[i]) + 2 * a[i] + (a[i + 1] ?? a[i])) / 4;
    return o;
  };
  const norm = (a: Float32Array) => {
    const sorted = Float32Array.from(a).sort();
    const top = sorted[Math.floor(sorted.length * 0.98)] || 1;
    return a.map((v) => Math.min(1.5, v / top));
  };
  const lead = Math.round(N / 2 / hop);
  const pad = (a: Float32Array) => {
    const o = new Float32Array(lead + a.length);
    o.set(a, lead);
    return o;
  };
  return { fps, flux: pad(norm(smooth(flux))), energy: pad(norm(smooth(energy))) };
}

export function monoFrom(buf: { numberOfChannels: number; length: number; getChannelData: (c: number) => Float32Array }, factor: number): Float32Array {
  const out = new Float32Array(Math.floor(buf.length / factor));
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let c = 0; c < chans.length; c++) for (let k = 0; k < factor; k++) s += chans[c][i * factor + k];
    out[i] = s / (chans.length * factor);
  }
  return out;
}

const at = (a: Float32Array, fps: number, t: number) => {
  const p = t * fps;
  const i = Math.floor(p);
  if (i < 0 || i >= a.length - 1) return 0;
  const f = p - i;
  return a[i] * (1 - f) + a[i + 1] * f;
};

function blur(a: Float32Array, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 3);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / sigma) ** 2));
  const sum = k.reduce((x, y) => x + y, 0);
  const o = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let v = 0;
    for (let j = -r; j <= r; j++) v += (a[i + j] ?? 0) * k[j + r];
    o[i] = v / sum;
  }
  return o;
}

type Tools = { coarse: Float32Array; tight: Float32Array };
const tools = (env: Envelope): Tools => ({ coarse: blur(env.flux, 0.06 * env.fps), tight: blur(env.flux, 0.035 * env.fps) });

const lineScore = (l: LLine, env: Envelope, tl: Tools, shift: number, startWeight = 3) =>
  l.syl.reduce((a, s) => a + at(tl.coarse, env.fps, s.s + shift), 0) + startWeight * at(tl.tight, env.fps, l.start + shift);

export function bestOffset(lines: LLine[], env: Envelope, range = 1, step = 0.02, tl: Tools = tools(env)) {
  const main = lines.filter((l) => !l.bg);
  if (main.reduce((a, l) => a + l.syl.length, 0) < 8) return { offset: 0, gain: 0 };
  const score = (shift: number) => main.reduce((a, l) => a + lineScore(l, env, tl, shift), 0);
  const base = score(0);
  const table: { s: number; v: number }[] = [];
  for (let s = -range; s <= range + 1e-9; s += step) table.push({ s, v: score(s) - Math.abs(s) * 0.5 });
  const top = Math.max(...table.map((x) => x.v));
  const near = table.filter((x) => x.v >= top * 0.97).sort((a, b) => Math.abs(a.s) - Math.abs(b.s))[0];
  return { offset: Math.round(near.s * 1000) / 1000, gain: base > 0 ? (near.v - base) / base : 0 };
}

export function shiftLines(lines: LLine[], by: number): LLine[] {
  return lines.map((l) => shiftLine(l, by));
}

function shiftLine(l: LLine, by: number): LLine {
  return { ...l, start: l.start + by, end: l.end + by, syl: l.syl.map((s) => ({ ...s, s: s.s + by, e: s.e + by })) };
}

function phraseOnset(l: LLine, env: Envelope): number | null {
  const first = l.syl[0].s;
  const cand = peaks(env, first - 0.8, first + 0.8).filter((p) => p.v >= 0.45);
  let best: { t: number; v: number } | null = null;
  let bestV = 0;
  for (const p of cand) {
    const before = mean(env.energy, p.t - 0.35, p.t - 0.06, env.fps);
    const after = mean(env.energy, p.t + 0.02, p.t + 0.3, env.fps);
    if (after < 0.15 || before > after * 0.55) continue;
    const v = p.v - Math.abs(p.t - first) * 0.35;
    if (v > bestV) {
      bestV = v;
      best = p;
    }
  }
  return best ? best.t : null;
}

const mean = (a: Float32Array, from: number, to: number, fps: number) => {
  const i0 = Math.max(0, Math.floor(from * fps));
  const i1 = Math.min(a.length - 1, Math.ceil(to * fps));
  let s = 0;
  let c = 0;
  for (let i = i0; i <= i1; i++) {
    s += a[i];
    c++;
  }
  return c ? s / c : 0;
};

function localShift(l: LLine, env: Envelope, tl: Tools): LLine {
  if (l.bg || l.syl.length < 3) return l;
  const onset = phraseOnset(l, env);
  if (onset !== null) {
    const d = onset - l.syl[0].s;
    return Math.abs(d) >= 0.03 ? shiftLine(l, d) : l;
  }
  const w = Math.max(4, l.syl.length * 0.9);
  const base = lineScore(l, env, tl, 0, w);
  let best = 0;
  let bestV = base;
  for (let s = -0.6; s <= 0.6 + 1e-9; s += 0.02) {
    const v = lineScore(l, env, tl, s, w) - Math.abs(s) * 0.25;
    if (v > bestV) {
      bestV = v;
      best = s;
    }
  }
  return Math.abs(best) >= 0.06 && base > 0 && bestV > base * 1.08 ? shiftLine(l, best) : l;
}

function peaks(env: Envelope, from: number, to: number) {
  const a = Math.max(1, Math.floor(from * env.fps));
  const b = Math.min(env.flux.length - 2, Math.ceil(to * env.fps));
  const out: { t: number; v: number }[] = [];
  for (let i = a; i <= b; i++) {
    const v = env.flux[i];
    if (v >= env.flux[i - 1] && v > env.flux[i + 1] && v > 0.12) out.push({ t: i / env.fps, v: Math.min(1, v) });
  }
  return out;
}

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)] ?? 0.3;
};

export const MAX_HOLD = 2.5;

export function holdLimit(syl: { s: number; e: number }[]): number {
  const d = median(syl.slice(0, -1).map((x) => x.e - x.s));
  return Math.min(MAX_HOLD, Math.max(0.5, d * 2.4));
}

export function refineLine(line: LLine, env: Envelope, radius = 0.25, sigma = 0.12): LLine {
  const n = line.syl.length;
  if (n < 2) return line;
  const reach = (i: number) => Math.min(1, radius + 0.07 * i);
  const cands = line.syl.map((s, i) => [{ t: s.s, v: 0 }, ...peaks(env, s.s - reach(i), s.s + reach(i))]);
  const node = (i: number, c: { t: number; v: number }) => {
    const sd = i === 0 ? sigma : 0.6;
    return ((c.t - line.syl[i].s) / sd) ** 2 * 0.5 - c.v * 1.6;
  };
  const trans = (i: number, d: number) => {
    const e = line.syl[i].s - line.syl[i - 1].s;
    return ((d - e) / Math.max(0.1, 0.4 * e)) ** 2 * 0.5;
  };
  const strong = peaks(env, line.syl[0].s - 0.5, line.syl[n - 1].s + 1).filter((p) => p.v >= 0.45).map((p) => p.t);
  const skipped = (a: number, b: number) => strong.filter((t) => t > a + 0.09 && t < b - 0.09).length;
  const best: number[][] = [];
  const from: number[][] = [];
  for (let i = 0; i < n; i++) {
    best.push([]);
    from.push([]);
    cands[i].forEach((c, j) => {
      if (i === 0) {
        best[i][j] = node(i, c);
        from[i][j] = -1;
        return;
      }
      let bv = Infinity;
      let bk = -1;
      cands[i - 1].forEach((p, k) => {
        if (c.t < p.t + 0.06) return;
        const v = best[i - 1][k] + trans(i, c.t - p.t) + node(i, c) + skipped(p.t, c.t) * 0.9;
        if (v < bv) {
          bv = v;
          bk = k;
        }
      });
      best[i][j] = bv;
      from[i][j] = bk;
    });
  }
  let j = best[n - 1].reduce((bi, v, k, a) => (v < a[bi] ? k : bi), 0);
  if (!isFinite(best[n - 1][j])) return line;
  const starts = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    starts[i] = cands[i][j].t;
    j = from[i][j];
    if (j < 0 && i > 0) return line;
  }
  const syl = line.syl.map((s, i) => {
    const gap = i + 1 < n ? Math.max(0, line.syl[i + 1].s - s.e) : 0;
    const e = i + 1 < n ? Math.max(starts[i] + 0.05, starts[i + 1] - gap) : s.e;
    return { ...s, s: starts[i], e };
  });
  const last = syl[n - 1];
  let end = Math.min(line.end, last.s + holdLimit(syl), last.e > last.s ? Math.max(last.e, last.s + 0.2) : line.end);
  end = Math.max(end, last.s + 0.12);
  const a = Math.floor((last.s + 0.1) * env.fps);
  const b = Math.min(env.energy.length - 1, Math.ceil(end * env.fps));
  let peak = 0;
  for (let i = Math.floor(line.start * env.fps); i <= b; i++) peak = Math.max(peak, env.energy[i] ?? 0);
  for (let i = a; i <= b; i++) {
    if (env.energy[i] < peak * 0.3) {
      end = Math.min(end, Math.max(last.s + 0.12, i / env.fps));
      break;
    }
  }
  last.e = end;
  return { ...line, start: Math.min(line.start, syl[0].s), end, syl };
}

export function refine(lines: LLine[], env: Envelope): { lines: LLine[]; offset: number } {
  const tl = tools(env);
  const { offset, gain } = bestOffset(lines, env, 1, 0.02, tl);
  const applied = Math.abs(offset) >= 0.06 && gain > 0.06 ? offset : 0;
  const shifted = applied ? shiftLines(lines, applied) : lines;
  let prev = -Infinity;
  const out = shifted.map((l) => {
    let cand = refineLine(localShift(l, env, tl), env);
    if (!l.bg && cand.syl[0].s < prev) cand = refineLine(l, env);
    if (!l.bg) prev = cand.syl[0].s;
    return cand;
  });
  return { lines: out, offset: applied };
}
