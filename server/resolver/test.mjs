import test from "node:test";
import assert from "node:assert/strict";
import { collect, parseClock } from "./innertube.mjs";
import { parseLrc } from "./lrc.mjs";
import { toOptions } from "./formats.mjs";

test("clock", () => {
  assert.equal(parseClock("3:45"), 225000);
  assert.equal(parseClock("1:02:03"), 3723000);
  assert.equal(parseClock("Mira Vale"), null);
});

test("song row", () => {
  const dot = { text: " \u2022 " };
  const v = {
    contents: [
      {
        musicResponsiveListItemRenderer: {
          playlistItemData: { videoId: "abc12345678" },
          thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: "a" }, { url: "b" }] } } },
          flexColumns: [
            { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: "Slow Hours" }] } } },
            { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: "Song" }, dot, { text: "Mira Vale" }, dot, { text: "Slow Hours" }, dot, { text: "3:34" }] } } },
          ],
        },
      },
      { musicResponsiveListItemRenderer: { flexColumns: [] } },
    ],
  };
  const out = collect(v);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { id: "abc12345678", title: "Slow Hours", artists: ["Mira Vale"], album: "Slow Hours", duration_ms: 214000, cover: "b" });
});

test("lrc", () => {
  const l = parseLrc("[00:01.50] First\n[00:05.00] Second\n[00:09.25]\n[01:00.00] Last", 70000);
  assert.equal(l.length, 3);
  assert.deepEqual(l[0], { start_ms: 1500, text: "First", end_ms: 5000 });
  assert.equal(l[2].end_ms, 68000);
});

test("yt-dlp formats become quality options", () => {
  const o = toOptions({
    loudness: 2.1,
    formats: [
      { format_id: "18", acodec: "mp4a.40.2", vcodec: "avc1", abr: 96 },
      { format_id: "140", acodec: "mp4a.40.2", vcodec: "none", abr: 129.5, asr: 44100, ext: "m4a" },
      { format_id: "251", acodec: "opus", vcodec: "none", abr: 135.2, asr: 48000, ext: "webm" },
      { format_id: "sb0", acodec: "none", vcodec: "none" },
    ],
  });
  assert.equal(o.length, 2);
  assert.deepEqual(o[0], { itag: "251", codec: "opus", container: "webm", bitrate_kbps: 135, sample_rate: 48000, lossless: false, loudness_db: 2.1 });
  assert.equal(o[1].container, "mp4");
});

import { appleFromHtml, parseLink, spotifyFromHtml } from "./playlist.mjs";

test("links from each service are recognised", () => {
  assert.deepEqual(parseLink("https://open.spotify.com/intl-de/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc"), { source: "spotify", type: "playlist", id: "37i9dQZF1DXcBWIGoYBM5M" });
  assert.deepEqual(parseLink("spotify:album:4aawyAB9vmqN3uQ7FjRGTy"), { source: "spotify", type: "album", id: "4aawyAB9vmqN3uQ7FjRGTy" });
  assert.equal(parseLink("https://www.deezer.com/en/playlist/908622995").id, "908622995");
  assert.equal(parseLink("https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb").source, "apple");
  assert.equal(parseLink("https://music.apple.com/us/album/x/123?i=456"), null);
  assert.equal(parseLink("https://music.youtube.com/playlist?list=PLabcdefghijk123&si=x").id, "PLabcdefghijk123");
  assert.equal(parseLink("https://example.com/playlist/1"), null);
});

test("spotify embed json becomes a track list", () => {
  const data = { props: { pageProps: { state: { data: { entity: { name: "Road trip", trackList: [{ title: "Song A", subtitle: "Artist\u00a0One", duration: 201000 }, { title: "Song A", subtitle: "Artist\u00a0One", duration: 201000 }, { title: "Song B", subtitle: "Two", duration: 180000 }] } } } } } };
  const r = spotifyFromHtml(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`);
  assert.equal(r.name, "Road trip");
  assert.equal(r.tracks.length, 2);
  assert.deepEqual([r.tracks[0].title, r.tracks[0].artists[0], r.tracks[0].duration_ms], ["Song A", "Artist One", 201000]);
});

test("apple music json-ld becomes a track list", () => {
  const ld = { "@type": "MusicPlaylist", name: "Chill", track: [{ "@type": "MusicRecording", name: "Slow Hours", duration: "PT3M45S", byArtist: [{ name: "Mira Vale" }] }] };
  const r = appleFromHtml(`<script name="schema:music-playlist" type="application/ld+json">${JSON.stringify(ld)}</script>`);
  assert.equal(r.name, "Chill");
  assert.deepEqual([r.tracks[0].title, r.tracks[0].artists[0], r.tracks[0].duration_ms], ["Slow Hours", "Mira Vale", 225000]);
});
