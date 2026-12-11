import { estimateSyllables, splitChunk, type Syl } from "./timing";

export type RawLine = { start: number; end: number; text: string; syl?: Syl[] };
export type LLine = { start: number; end: number; text: string; syl: Syl[]; bg: boolean };

const trimEnd = (s: Syl[]): Syl[] => {
  if (s.length) s[s.length - 1] = { ...s[s.length - 1], t: s[s.length - 1].t.trimEnd() };
  return s;
};

function splitBackground(text: string): { text: string; bg: boolean }[] {
  const parts = text.split(/(\([^)]*\))/).map((p) => p.trim()).filter(Boolean);
  return parts.map((p) => ({ text: p, bg: /^\(.*\)$/.test(p) }));
}

export function buildLines(raw: RawLine[]): LLine[] {
  const out: LLine[] = [];
  for (const r of raw) {
    if (r.syl && r.syl.length) {
      out.push({ start: r.start, end: r.end, text: r.text, syl: trimEnd(r.syl.map((s) => ({ ...s }))), bg: /^\(.*\)$/.test(r.text.trim()) });
      continue;
    }
    const segs = splitBackground(r.text);
    if (!segs.length) continue;
    const dur = r.end - r.start;
    const weights = segs.map((s) => Math.max(1, s.text.replace(/[^A-Za-z]/g, "").length));
    const total = weights.reduce((a, b) => a + b, 0);
    let t = r.start;
    segs.forEach((seg, i) => {
      const d = (dur * weights[i]) / total;
      const hasMain = segs.some((x) => !x.bg);
      const bgOverlap = seg.bg && hasMain && segs.length > 1;
      const s = bgOverlap ? Math.max(r.start, t - d * 0.15) : t;
      const e = bgOverlap ? Math.max(s + 0.4, t + d) : t + d;
      out.push({ start: s, end: e, text: seg.text, syl: trimEnd(estimateSyllables(seg.text, s, e)), bg: seg.bg });
      t += d;
    });
  }
  return out.sort((a, b) => a.start - b.start || Number(a.bg) - Number(b.bg));
}

const clock = (m: string, s: string) => Number(m) * 60 + Number(s);

export function parseEnhancedLrc(raw: string, total: number): RawLine[] | null {
  if (!/<\d+:\d+(\.\d+)?>/.test(raw)) return null;
  const lines: { start: number; body: string }[] = [];
  for (const l of raw.split("\n")) {
    const m = l.trim().match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
    if (m && m[3].trim()) lines.push({ start: clock(m[1], m[2]), body: m[3] });
  }
  lines.sort((a, b) => a.start - b.start);
  return lines.map((ln, i) => {
    const end = i + 1 < lines.length ? lines[i + 1].start : Math.min(Math.max(total, ln.start + 4), ln.start + 8);
    const tags = [...ln.body.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)];
    if (!tags.length) return { start: ln.start, end, text: ln.body.trim() };
    const syl: Syl[] = [];
    tags.forEach((m, k) => {
      const s = clock(m[1], m[2]);
      const e = k + 1 < tags.length ? clock(tags[k + 1][1], tags[k + 1][2]) : Math.min(end, s + 0.8);
      const chunk = m[3];
      if (!chunk.trim()) return;
      const parts = splitChunk(chunk, s, Math.max(s + 0.05, e));
      if (/\s$/.test(chunk)) parts[parts.length - 1].t = parts[parts.length - 1].t.trimEnd() + " ";
      else parts[parts.length - 1].t = parts[parts.length - 1].t.trimEnd();
      syl.push(...parts);
    });
    return { start: ln.start, end, text: syl.map((s) => s.t).join("").trim(), syl };
  });
}
