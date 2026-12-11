import { syllabify } from "./syllables";

export type Syl = { t: string; s: number; e: number };

const FUNCTION_WORDS = new Set(
  "a an the of to in on at by for from and or but so if as is am are was were be it its i me my you your he she we they them us his her our their this that these those with up out do did not no oh uh ah yeah ooh".split(" "),
);

const LONG_VOWELS = /(ee|ea|oo|ai|ay|oa|ou|ow|ie|igh|eigh|ue|ew|oi|oy|au|aw)/i;

const NATURAL_PER_WEIGHT = 0.27;
const MIN_SYL = 0.07;

type Piece = { text: string; w: number; wordEnd: boolean; pause: number };

function stressIndex(parts: string[], word: string): number {
  const n = parts.length;
  if (n === 1) return 0;
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (/(tion|sion|cian|ic|ity|ify|ical|ial|ian|eous|ious)$/.test(w)) return Math.max(0, n - 2);
  if (/^(re|be|de|in|un|con|pre|ex|a|to)/.test(w) && n === 2 && !/^(re|un)(ad|ally)/.test(w)) return 1;
  return 0;
}

function pieces(text: string): Piece[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: Piece[] = [];
  for (const word of words) {
    const parts = syllabify(word);
    const letters = word.replace(/[^A-Za-z]/g, "");
    const content = parts.length > 1 || !FUNCTION_WORDS.has(letters.toLowerCase());
    const stress = stressIndex(parts, word);
    const pause = /[.!?]["')]*$/.test(word) ? 0.6 : /[;:\u2014\u2013]$/.test(word) ? 0.45 : /,["')]*$/.test(word) ? 0.3 : 0;
    parts.forEach((p, i) => {
      const len = p.replace(/[^A-Za-z]/g, "").length;
      let w = 1 + Math.max(-0.2, Math.min(0.5, (len - 3) * 0.07));
      if (parts.length === 1 && !content) w *= 0.62;
      if (parts.length > 1) w *= i === stress ? 1.3 : 0.85;
      if (LONG_VOWELS.test(p)) w *= 1.12;
      out.push({ text: p, w, wordEnd: i === parts.length - 1, pause: i === parts.length - 1 ? pause : 0 });
    });
  }
  return out;
}

export function estimateSyllables(text: string, start: number, end: number): Syl[] {
  const ps = pieces(text);
  if (!ps.length) return [];
  ps[ps.length - 1].w *= 1.5;
  ps[ps.length - 1].pause = 0;
  const weight = ps.reduce((a, p) => a + p.w + p.pause * 0.6, 0);
  const window = Math.max(0.2, end - start);
  const natural = weight * NATURAL_PER_WEIGHT;
  const sung = window <= natural * 1.4 ? window : Math.min(window * 0.92, natural * 1.4);
  const unit = sung / weight;
  const out: Syl[] = [];
  let t = start;
  for (const p of ps) {
    const d = Math.max(MIN_SYL, p.w * unit);
    out.push({ t: p.text + (p.wordEnd ? " " : ""), s: t, e: t + d });
    t += d + p.pause * 0.6 * unit;
  }
  const lastSyl = out[out.length - 1];
  if (lastSyl.e - lastSyl.s > 2.5) lastSyl.e = lastSyl.s + 2.5;
  const over = out[out.length - 1].e - (start + sung);
  if (over > 0.001) {
    const k = (sung - (out[0].e - out[0].s) * 0) / (out[out.length - 1].e - start);
    for (const s of out) {
      s.s = start + (s.s - start) * k;
      s.e = start + (s.e - start) * k;
    }
  }
  return out;
}

export function splitChunk(text: string, start: number, end: number): Syl[] {
  const parts = syllabify(text.trim());
  const weights = parts.map((p) => Math.max(0.6, p.replace(/[^A-Za-z]/g, "").length * 0.35 + 0.6));
  const total = weights.reduce((a, b) => a + b, 0);
  let t = start;
  return parts.map((p, i) => {
    const d = ((end - start) * weights[i]) / total;
    const s: Syl = { t: p + (i === parts.length - 1 ? " " : ""), s: t, e: t + d };
    t += d;
    return s;
  });
}
