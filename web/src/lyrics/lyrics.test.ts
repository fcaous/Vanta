import test from "node:test";
import assert from "node:assert/strict";
import { syllabify } from "./syllables";
import { estimateSyllables } from "./timing";
import { buildLines, parseEnhancedLrc } from "./parse";

const s = (w: string) => syllabify(w).join("-");

test("syllabify common lyric words", () => {
  const cases: Record<string, string> = {
    love: "love",
    heart: "heart",
    you: "you",
    tonight: "to-night",
    forever: "for-ev-er",
    beautiful: "beau-ti-ful",
    rolling: "rol-ling",
    breathless: "breath-less",
    remind: "re-mind",
    almost: "al-most",
    table: "ta-ble",
    little: "lit-tle",
    people: "peo-ple",
    nation: "na-tion",
    yesterday: "yes-ter-day",
    tears: "tears",
    gonna: "gon-na",
    "you're": "you're",
    "don't": "don't",
    "I'm": "I'm",
    "we'll": "we'll",
    slowed: "slowed",
    hours: "hours",
    "hold,": "hold,",
    "(rolling": "(rol-ling",
    "deep)": "deep)",
    everything: "ev-ery-thing",
    window: "win-dow",
    morning: "mor-ning",
    water: "wa-ter",
    quiet: "qui-et",
    "世界": "世-界",
  };
  for (const [w, want] of Object.entries(cases)) assert.equal(s(w), want, w);
});

test("syllables rejoin to the original word", () => {
  for (const w of ["Hello,", "(whispering)", "don't", "O'clock", "rock'n'roll", "extraordinary", "A", "—"]) {
    assert.equal(syllabify(w).join(""), w);
  }
});

test("estimate fills window, stays ordered, last syllable lengthened", () => {
  const syl = estimateSyllables("Only that the night is wide and warm", 80, 90);
  assert.equal(syl.map((x) => x.t).join("").trim(), "Only that the night is wide and warm");
  assert.ok(syl[0].s >= 80 && syl[syl.length - 1].e <= 90.001);
  for (let i = 1; i < syl.length; i++) assert.ok(syl[i].s >= syl[i - 1].e - 1e-9);
  const dur = syl.map((x) => x.e - x.s);
  const night = syl.findIndex((x) => x.t.startsWith("night"));
  const the = syl.findIndex((x) => x.t.startsWith("the"));
  assert.ok(dur[night] > dur[the], "content word longer than function word");
});

test("short lines in long gaps do not stretch across the gap", () => {
  const syl = estimateSyllables("Hey you", 10, 40);
  assert.ok(syl[syl.length - 1].e < 14);
});

test("background vocals split into their own rows", () => {
  const lines = buildLines([
    { start: 0, end: 8, text: "Tears are gonna fall, (rolling in the deep)" },
    { start: 8, end: 12, text: "(You're gonna wish you never had met me)" },
  ]);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].bg, false);
  assert.equal(lines[1].bg, true);
  assert.equal(lines[1].text, "(rolling in the deep)");
  assert.equal(lines[2].bg, true);
  assert.ok(lines[1].start >= 0 && lines[1].end <= 8.001);
});

test("enhanced LRC gives real per-syllable timing", () => {
  const raw = "[00:10.00]<00:10.00>Hel<00:10.40>lo <00:11.00>world\n[00:14.00]<00:14.00>Next";
  const lines = parseEnhancedLrc(raw, 20)!;
  assert.equal(lines.length, 2);
  const syl = lines[0].syl!;
  assert.equal(syl[0].t, "Hel");
  assert.equal(syl[0].s, 10);
  assert.ok(Math.abs(syl[0].e - 10.4) < 1e-9);
  assert.equal(lines[0].text, "Hello world");
  assert.equal(parseEnhancedLrc("[00:01.00]plain", 5), null);
});

import { envelopeFromPCM, refine } from "./refine";

function synth(sr: number, total: number, onsets: { t: number; d: number }[]) {
  const x = new Float32Array(Math.floor(total * sr));
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  for (let i = 0; i < x.length; i++) x[i] = rnd() * 0.004;
  for (const { t, d } of onsets) {
    const f0 = 170 + 40 * Math.abs(Math.sin(t * 3));
    for (let i = Math.floor(t * sr); i < Math.min(x.length, Math.floor((t + d) * sr)); i++) {
      const u = i / sr - t;
      const env = Math.min(1, u / 0.012) * Math.exp(-u * 3.2);
      let v = 0;
      for (let h = 1; h <= 12; h++) v += Math.sin(2 * Math.PI * f0 * h * (i / sr)) / (1 + h * 0.35);
      x[i] += v * env * 0.12;
    }
  }
  return x;
}

test("audio refinement beats the pure text estimate and fixes a sync offset", () => {
  const sr = 16000;
  const text = ["Fold the day up, set it by the door", "Say my name like it's a quiet song", "Every minute stretches out like water"];
  const truthLines: { start: number; end: number; syl: number[] }[] = [];
  const onsets: { t: number; d: number }[] = [];
  let t0 = 2;
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (const line of text) {
    const n = buildLines([{ start: 0, end: 8, text: line }])[0].syl.length;
    const starts: number[] = [];
    let t = t0;
    for (let i = 0; i < n; i++) {
      starts.push(t);
      const d = 0.24 + rnd() * 0.14;
      onsets.push({ t, d });
      t += d;
    }
    truthLines.push({ start: t0, end: t + 0.1, syl: starts });
    t0 = t + 1.2;
  }
  const x = synth(sr, t0 + 1, onsets);
  const env = envelopeFromPCM(x, sr);
  const lrcShift = 0.3;
  const raw = truthLines.map((l, i) => ({ start: l.start + lrcShift, end: l.end + lrcShift, text: text[i] }));
  const est = buildLines(raw);
  const err = (lines: ReturnType<typeof buildLines>) => {
    let sum = 0;
    let c = 0;
    lines.forEach((l, i) => l.syl.forEach((s, k) => {
      sum += Math.abs(s.s - truthLines[i].syl[k]);
      c++;
    }));
    return sum / c;
  };
  const before = err(est);
  const out = refine(est, env);
  const after = err(out.lines);
  console.log(`sync error before ${(before * 1000).toFixed(0)} ms, after ${(after * 1000).toFixed(0)} ms, offset found ${out.offset}`);
  assert.ok(Math.abs(out.offset + lrcShift) < 0.06, `offset ${out.offset}`);
  assert.ok(after < before * 0.5, `before ${before.toFixed(3)} after ${after.toFixed(3)}`);
  assert.ok(after < 0.09, `after ${after.toFixed(3)}`);
});

function sustained(x: Float32Array, sr: number, from: number, to: number) {
  for (let i = Math.floor(from * sr); i < Math.min(x.length, Math.floor(to * sr)); i++) {
    const t = i / sr;
    x[i] += 0.1 * (Math.sin(2 * Math.PI * 220 * t) + 0.7 * Math.sin(2 * Math.PI * 330 * t) + 0.5 * Math.sin(2 * Math.PI * 440 * t) + 0.35 * Math.sin(2 * Math.PI * 880 * t));
  }
}

function songFrom(text: string[], sr: number, shifts: number[], outro: number) {
  const truth: { start: number; end: number; syl: number[] }[] = [];
  const onsets: { t: number; d: number }[] = [];
  let t0 = 2;
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (const line of text) {
    const n = buildLines([{ start: 0, end: 8, text: line }])[0].syl.length;
    const starts: number[] = [];
    let t = t0;
    for (let i = 0; i < n; i++) {
      starts.push(t);
      const d = 0.24 + rnd() * 0.14;
      onsets.push({ t, d });
      t += d;
    }
    truth.push({ start: t0, end: t, syl: starts });
    t0 = t + 1.4;
  }
  const total = t0 + outro;
  const x = synth(sr, total, onsets);
  if (outro > 0) sustained(x, sr, t0 - 1.2, total);
  const raw = truth.map((l, i) => ({ start: l.start + shifts[i], end: i + 1 < truth.length ? truth[i + 1].start + shifts[i + 1] : total, text: text[i] }));
  return { truth, x, raw, total };
}

test("a 20 second instrumental outro does not stretch the last line", () => {
  const sr = 16000;
  const text = ["Fold the day up, set it by the door", "Say my name like it's a quiet song", "Until then nothing has to end"];
  const song = songFrom(text, sr, [0, 0, 0], 20);
  const env = envelopeFromPCM(song.x, sr);
  const est = buildLines(song.raw);
  const out = refine(est, env);
  const last = out.lines[out.lines.length - 1];
  const sylLast = last.syl[last.syl.length - 1];
  assert.ok(sylLast.e - sylLast.s <= 2.51, `last syllable held ${(sylLast.e - sylLast.s).toFixed(2)} s`);
  assert.ok(last.end - song.truth[2].syl[song.truth[2].syl.length - 1] <= 2.6, `line end ${last.end}`);
  const estLast = est[est.length - 1].syl.slice(-1)[0];
  assert.ok(estLast.e - estLast.s <= 2.51);
});

test("lines that are each late or early by different amounts are pulled back", () => {
  const sr = 16000;
  const text = ["Fold the day up, set it by the door", "Say my name like it's a quiet song", "Every minute stretches out like water", "Hold the evening a little while"];
  const song = songFrom(text, sr, [0.35, -0.3, 0.2, -0.45], 0);
  const env = envelopeFromPCM(song.x, sr);
  const est = buildLines(song.raw);
  const out = refine(est, env);
  const err = (lines: ReturnType<typeof buildLines>) => {
    let sum = 0;
    let c = 0;
    lines.forEach((l, i) => l.syl.forEach((s, k) => {
      sum += Math.abs(s.s - song.truth[i].syl[k]);
      c++;
    }));
    return sum / c;
  };
  const before = err(est);
  const after = err(out.lines);
  console.log(`per-line sync error before ${(before * 1000).toFixed(0)} ms, after ${(after * 1000).toFixed(0)} ms`);
  assert.ok(after < before * 0.5 && after < 0.12, `before ${before.toFixed(3)} after ${after.toFixed(3)}`);
});

import { fromCharSpans } from "./chars";

test("worker character times become exact syllable times", () => {
  const ch = (w: string, t0: number, step: number): [string, number, number][] => [...w].map((c, i) => [c, +(t0 + i * step).toFixed(3), +(t0 + (i + 1) * step).toFixed(3)]);
  const line = fromCharSpans({
    start: 10,
    end: 11.4,
    text: "Tonight, hold me",
    words: [
      { w: "Tonight,", s: 10, e: 10.7, chars: ch("tonight", 10, 0.1) },
      { w: "hold", s: 10.8, e: 11.1, chars: ch("hold", 10.8, 0.075) },
      { w: "me", s: 11.1, e: 11.4, chars: ch("me", 11.1, 0.15) },
    ],
  });
  assert.deepEqual(line.syl!.map((s) => s.t), ["To", "night, ", "hold ", "me "]);
  assert.equal(line.syl![0].s, 10);
  assert.ok(Math.abs(line.syl![0].e - 10.2) < 1e-9);
  assert.ok(Math.abs(line.syl![1].s - 10.2) < 1e-9);
  assert.ok(Math.abs(line.syl![1].e - 10.7) < 1e-9);
  assert.equal(line.start, 10);
  assert.ok(Math.abs(line.end - 11.4) < 1e-9);
});
