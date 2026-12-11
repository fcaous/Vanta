import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { probeBytes } from "./probe";
import { describe, netClass, normGain, pickStream, resolveAuto, tierBelow, type StreamOption } from "./quality";

const fx = (n: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

test("FLAC header gives real sample rate and bit depth", () => {
  const a = probeBytes(fx("lossless-44k16.flac"))!;
  assert.deepEqual([a.codec, a.sample_rate, a.bit_depth, a.channels, a.lossless], ["flac", 44100, 16, 2, true]);
  assert.ok(Math.abs(a.duration! - 1) < 0.01);
  const b = probeBytes(fx("lossless-96k24.flac"))!;
  assert.deepEqual([b.sample_rate, b.bit_depth], [96000, 24]);
  assert.equal(describe({ ...b, bitrate_kbps: 0 }), "FLAC 96 kHz 24-bit");
  assert.equal(describe({ ...a, bitrate_kbps: 0 }), "FLAC 44.1 kHz 16-bit");
});

test("MP3 bitrate is read from the file, not trusted from a label", () => {
  const hi = probeBytes(fx("cbr-320.mp3"))!;
  const lo = probeBytes(fx("cbr-128.mp3"))!;
  assert.equal(hi.codec, "mp3");
  assert.equal(hi.bitrate_kbps, 320);
  assert.equal(lo.bitrate_kbps, 128);
  assert.equal(hi.sample_rate, 44100);
  assert.equal(describe({ ...hi, lossless: false, bit_depth: null }), "MP3 320 kbps");
});

test("ID3 tags are skipped before reading the stream header", () => {
  const body = fx("cbr-320.mp3");
  const tag = new Uint8Array(10 + 300);
  tag.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 2, 0x2c]);
  const out = new Uint8Array(tag.length + body.length);
  out.set(tag);
  out.set(body, tag.length);
  assert.equal(probeBytes(out)!.bitrate_kbps, 320);
});

test("WAV, Vorbis and Opus are recognised", () => {
  const w = probeBytes(fx("plain-44k16.wav"))!;
  assert.deepEqual([w.codec, w.sample_rate, w.bit_depth, w.lossless], ["wav", 44100, 16, true]);
  const v = probeBytes(fx("vorbis.ogg"))!;
  assert.deepEqual([v.codec, v.sample_rate, v.lossless], ["vorbis", 44100, false]);
  const o = probeBytes(fx("opus.opus"))!;
  assert.deepEqual([o.codec, o.lossless], ["opus", false]);
});

test("MP4 containers are told apart as AAC or ALAC", () => {
  const box = (name: string) => {
    const b = new Uint8Array(64);
    b.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
    b.set([...name].map((c) => c.charCodeAt(0)), 40);
    return b;
  };
  assert.deepEqual([probeBytes(box("alac"))!.codec, probeBytes(box("alac"))!.lossless], ["alac", true]);
  assert.equal(probeBytes(box("mp4a"))!.codec, "aac");
  assert.equal(probeBytes(new Uint8Array(64)), null);
});

const o = (codec: string, kbps: number, extra: Partial<StreamOption> = {}): StreamOption => ({
  url: `u-${codec}-${kbps}`,
  codec,
  container: "x",
  bitrate_kbps: kbps,
  lossless: false,
  source: "t",
  ...extra,
});

const youtube = [o("aac", 129), o("opus", 135), o("opus", 160), o("opus", 50)];
const rich = [...youtube, o("mp3", 320, { source: "audius" }), o("flac", 0, { lossless: true, sample_rate: 44100, bit_depth: 16, source: "jamendo" })];

test("quality tiers choose the best stream under each ceiling", () => {
  assert.equal(pickStream(youtube, "saver")!.option.bitrate_kbps, 50);
  assert.equal(pickStream(youtube, "normal")!.option.bitrate_kbps, 160);
  assert.equal(pickStream(rich, "high")!.option.bitrate_kbps, 160);
  assert.equal(pickStream(rich, "max")!.option.bitrate_kbps, 320);
  assert.equal(pickStream(rich, "lossless")!.option.codec, "flac");
});

test("when the source cannot deliver the tier the result says so", () => {
  const max = pickStream(youtube, "max")!;
  assert.equal(max.option.bitrate_kbps, 160);
  assert.equal(max.degraded, true);
  assert.match(max.reason!, /160 kbps/);
  const ll = pickStream(youtube, "lossless")!;
  assert.equal(ll.degraded, true);
  assert.equal(ll.option.bitrate_kbps, 160);
  assert.match(ll.reason!, /lossless/i);
  assert.equal(pickStream(rich, "lossless")!.degraded, false);
});

test("auto follows the network and a stall cap", () => {
  assert.equal(resolveAuto("good"), "lossless");
  assert.equal(resolveAuto("cell"), "high");
  assert.equal(resolveAuto("poor"), "normal");
  assert.equal(resolveAuto("saver"), "saver");
  assert.equal(resolveAuto("good", "normal"), "normal");
  assert.equal(pickStream(rich, "auto", "cell")!.option.bitrate_kbps, 160);
  assert.equal(pickStream(rich, "auto", "good")!.option.codec, "flac");
  assert.equal(pickStream(rich, "auto", "good", "max")!.option.bitrate_kbps, 320);
  assert.equal(tierBelow("lossless"), "max");
  assert.equal(tierBelow("saver"), null);
  assert.equal(netClass(), "good");
});

test("loudness normalisation only turns loud songs down", () => {
  assert.ok(Math.abs(normGain(6) - 0.501) < 0.01);
  assert.equal(normGain(-4), 1);
  assert.equal(normGain(null), 1);
});

test("streams with unknown bitrate still play", () => {
  const p = pickStream([o("unknown", 0)], "high")!;
  assert.equal(p.option.url, "u-unknown-0");
  assert.equal(pickStream([], "high"), null);
});

import { audiusSearch, jamendoSearch, sameSong, upgradeOptions, type Fetcher } from "./sources";

const fake = (routes: Record<string, unknown>): Fetcher => async (url) => {
  const hit = Object.entries(routes).find(([k]) => url.startsWith(k));
  return { ok: !!hit, json: async () => hit?.[1] };
};

test("songs are matched by title, artist and length, not by luck", () => {
  const yt = { title: "Slow Hours (Official Audio)", artist: "Mira Vale", duration: 214 };
  assert.equal(sameSong(yt, { title: "Slow Hours", artist: "Mira Vale", duration: 213 }), true);
  assert.equal(sameSong(yt, { title: "Slow Hours (Remastered)", artist: "mira vale & friends", duration: 215 }), true);
  assert.equal(sameSong(yt, { title: "Slow Hours", artist: "Someone Else", duration: 214 }), false);
  assert.equal(sameSong(yt, { title: "Slow Hours Live Session Extended", artist: "Mira Vale", duration: 214 }), false);
  assert.equal(sameSong(yt, { title: "Slow Hours", artist: "Mira Vale", duration: 260 }), false);
});

test("open catalogs give 320 kbps and lossless options", async () => {
  const f = fake({
    "https://api.audius.co": { data: ["https://a.example"] },
    "https://a.example/v1/tracks/search": { data: [{ id: "x1", title: "Slow Hours", duration: 214, user: { name: "Mira Vale" } }, { id: "x2", title: "Other", duration: 200, user: { name: "Zed" } }] },
    "https://api.jamendo.com": { results: [{ id: "9", name: "Slow Hours", artist_name: "Mira Vale", duration: 214, audio: "https://j.example/a.mp3", audiodownload: "https://j.example/a.flac", audiodownload_allowed: true }] },
  });
  const a = await audiusSearch("Mira Vale Slow Hours", f);
  assert.equal(a.length, 2);
  assert.equal(a[0].options[0].url, "https://a.example/v1/tracks/x1/stream?app_name=Vanta");
  const j = await jamendoSearch("q", "KEY", f);
  assert.deepEqual(j[0].options.map((o) => o.codec), ["mp3", "flac"]);
  assert.equal(j[0].options[1].lossless, true);
  const up = await upgradeOptions({ title: "Slow Hours", artist: "Mira Vale", duration: 214 }, f, "KEY");
  assert.deepEqual(up.map((o) => o.source).sort(), ["audius", "jamendo", "jamendo"]);
  assert.equal(pickStream([...youtube, ...up], "lossless")!.option.codec, "flac");
  assert.equal(pickStream([...youtube, ...up], "max")!.option.bitrate_kbps, 320);
});
