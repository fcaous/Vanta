import { syllabify } from "./syllables";
import type { RawLine } from "./parse";
import type { Syl } from "./timing";

export type CharLine = {
  start: number;
  end: number;
  text: string;
  words: { w: string; s: number; e: number; chars: [string, number, number][] }[];
  confidence?: number;
};

const normalized = (s: string) => s.toLowerCase().replace(/[^a-z']/g, "");

export function fromCharSpans(line: CharLine): RawLine {
  const syl: Syl[] = [];
  for (const word of line.words) {
    const parts = syllabify(word.w);
    let k = 0;
    parts.forEach((p, i) => {
      const n = normalized(p).length;
      const take = word.chars.slice(k, k + n);
      k += n;
      const last = i === parts.length - 1;
      if (!take.length) {
        const prev = syl[syl.length - 1];
        if (prev && !prev.t.endsWith(" ")) prev.t += p + (last ? " " : "");
        else syl.push({ t: p + (last ? " " : ""), s: word.s, e: word.e });
        return;
      }
      syl.push({ t: p + (last ? " " : ""), s: take[0][1], e: take[take.length - 1][2] });
    });
  }
  for (let i = 0; i < syl.length - 1; i++) if (syl[i].e > syl[i + 1].s && syl[i + 1].s > syl[i].s) syl[i].e = syl[i + 1].s;
  const s0 = syl.length ? syl[0].s : line.start;
  const e0 = syl.length ? syl[syl.length - 1].e : line.end;
  return { start: s0, end: e0, text: line.text, syl };
}
