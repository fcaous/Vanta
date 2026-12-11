import test from "node:test";
import assert from "node:assert/strict";
import { pickMatch } from "./match";
import type { Track } from "../data/catalog";

const t = (id: string, title: string, artist: string, duration: number): Track => ({ id, title, artist, album: "", cover: "", duration, remote: true });
const w = (title: string, artist: string, secs: number) => ({ title, artists: [artist], album: null, duration_ms: secs * 1000, cover: null });

test("picks the studio version over a live one", () => {
  const hits = [t("a", "Blinding Lights (Live)", "The Weeknd", 260), t("b", "Blinding Lights", "The Weeknd", 200)];
  assert.equal(pickMatch(w("Blinding Lights", "The Weeknd", 200), hits)?.id, "b");
});

test("ignores feat. credits and accents when matching", () => {
  const hits = [t("a", "Señorita", "Shawn Mendes, Camila Cabello", 191)];
  assert.equal(pickMatch(w("Senorita (feat. Camila Cabello)", "Shawn Mendes", 191), hits)?.id, "a");
});

test("returns null when nothing is close", () => {
  const hits = [t("a", "Totally Different", "Someone Else", 100)];
  assert.equal(pickMatch(w("Blinding Lights", "The Weeknd", 200), hits), null);
});
