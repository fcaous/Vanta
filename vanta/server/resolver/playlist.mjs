import { browsePlaylist } from "./innertube.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";
const MAX = 300;

// Share links that only redirect. We follow them once and then check where they landed.
const SHORT = new Set(["spotify.link", "spotify.app.link", "link.deezer.com", "deezer.page.link", "music.youtube.com", "youtu.be"]);
const decode = (s) =>
  String(s ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\u00a0/g, " ")
    .trim();

/** Work out which service a link is from. Pure, no network. */
export function parseLink(raw) {
  const s = String(raw ?? "").trim();
  const uri = s.match(/^spotify:(playlist|album):(\w+)$/);
  if (uri) return { source: "spotify", type: uri[1], id: uri[2] };
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const h = u.hostname.replace(/^www\./, "");
  if (h === "open.spotify.com") {
    const m = u.pathname.match(/\/(playlist|album)\/(\w+)/);
    return m ? { source: "spotify", type: m[1], id: m[2] } : null;
  }
  if (h === "deezer.com" || h.endsWith(".deezer.com")) {
    const m = u.pathname.match(/\/(playlist|album)\/(\d+)/);
    return m ? { source: "deezer", type: m[1], id: m[2] } : null;
  }
  if (h === "music.apple.com") {
    const m = u.pathname.match(/\/(playlist|album)\/[^/]+\/([\w.-]+)/);
    return m && !u.searchParams.has("i") ? { source: "apple", type: m[1], id: m[2], url: `https://music.apple.com${u.pathname}` } : null;
  }
  if (h === "youtube.com" || h === "m.youtube.com" || h === "music.youtube.com" || h === "youtu.be") {
    const list = u.searchParams.get("list");
    return list && /^[\w-]{10,}$/.test(list) ? { source: "youtube", type: "playlist", id: list } : null;
  }
  return null;
}

export const isShort = (raw) => {
  try {
    const h = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, "");
    return SHORT.has(h) && !parseLink(raw);
  } catch {
    return false;
  }
};

const get = (url, accept = "text/html") =>
  fetch(url, { redirect: "follow", headers: { "user-agent": UA, accept, "accept-language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(15000) });

const findObj = (v, key) => {
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = findObj(x, key);
      if (r) return r;
    }
  } else if (v && typeof v === "object") {
    if (Array.isArray(v[key])) return v;
    for (const x of Object.values(v)) {
      const r = findObj(x, key);
      if (r) return r;
    }
  }
  return null;
};

const scripts = (html, re) => [...html.matchAll(re)].map((m) => m[1]);
const meta = (html, prop) => decode(html.match(new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]*)"`, "i"))?.[1] ?? "");

const clock = (iso) => {
  const m = String(iso ?? "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  return m ? Math.round((Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 1000) : 0;
};

const want = (title, artist, duration_ms = 0) => ({ title: decode(title), artists: [decode(artist)], album: null, duration_ms: duration_ms || 0, cover: null });
const clean = (list) => {
  const seen = new Set();
  return list.filter((t) => t.title && !seen.has(`${t.title}|${t.artists[0]}`) && seen.add(`${t.title}|${t.artists[0]}`)).slice(0, MAX);
};

/** Spotify's public embed page carries the track list in its __NEXT_DATA__ JSON (first 100 songs). */
export function spotifyFromHtml(html) {
  const raw = scripts(html, /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/g)[0];
  if (!raw) return null;
  const entity = findObj(JSON.parse(raw), "trackList");
  if (!entity) return null;
  return {
    name: decode(entity.name ?? entity.title ?? "Spotify playlist"),
    tracks: clean(entity.trackList.map((t) => want(t.title, t.subtitle, t.duration))),
  };
}

/** Apple Music pages describe songs in JSON-LD, and in a bigger serialized blob as a fallback. */
export function appleFromHtml(html) {
  const found = [];
  let name = "";
  for (const raw of scripts(html, /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let j;
    try {
      j = JSON.parse(raw);
    } catch {
      continue;
    }
    const o = findObj(j, "track");
    if (!o) continue;
    name = name || o.name || "";
    for (const t of o.track) {
      const a = t.byArtist;
      const artist = Array.isArray(a) ? a.map((x) => x.name).join(", ") : (a?.name ?? t.artist ?? o.byArtist?.name ?? "");
      found.push(want(t.name, artist, clock(t.duration)));
    }
  }
  if (!found.length) {
    const raw = scripts(html, /<script id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/g)[0];
    if (raw) {
      const walk = (v) => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") {
          if (typeof v.title === "string" && typeof v.artistName === "string") found.push(want(v.title, v.artistName, typeof v.duration === "number" ? v.duration : 0));
          Object.values(v).forEach(walk);
        }
      };
      walk(JSON.parse(raw));
    }
  }
  if (!found.length) return null;
  const og = meta(html, "og:title").replace(/\s+on Apple Music$/i, "").replace(/\s+by\s+.+$/i, "");
  return { name: decode(name) || og || "Apple Music playlist", tracks: clean(found) };
}

async function spotify({ type, id }) {
  const r = await get(`https://open.spotify.com/embed/${type}/${id}`);
  if (!r.ok) throw new Error(`Spotify answered ${r.status}. Is the playlist public?`);
  const out = spotifyFromHtml(await r.text());
  if (!out) throw new Error("Could not read that Spotify page. Is the playlist public?");
  return out;
}

async function apple({ url }) {
  const r = await get(url);
  if (!r.ok) throw new Error(`Apple Music answered ${r.status}. Is the playlist public?`);
  const out = appleFromHtml(await r.text());
  if (!out) throw new Error("Could not read that Apple Music page.");
  return out;
}

async function deezer({ type, id }) {
  const head = await (await get(`https://api.deezer.com/${type}/${id}`, "application/json")).json();
  if (head.error) throw new Error("Deezer could not find that link. Is it public?");
  const body = await (await get(`https://api.deezer.com/${type}/${id}/tracks?limit=${MAX}`, "application/json")).json();
  return {
    name: head.title ?? "Deezer playlist",
    tracks: clean((body.data ?? []).map((t) => ({ ...want(t.title, t.artist?.name ?? "", (t.duration ?? 0) * 1000), album: t.album?.title ?? null }))),
  };
}

/** Everything the client needs to build a playlist from a pasted link. */
export async function importLink(raw) {
  let p = parseLink(raw);
  if (!p && isShort(raw)) {
    const r = await get(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    p = parseLink(r.url);
  }
  if (!p)
    throw new Error("That link is not supported. Use a public playlist or album link from Spotify, Apple Music, Deezer or YouTube Music.");
  if (p.source === "youtube") {
    const r = await browsePlaylist(p.id);
    return { name: r.name, source: "youtube", playable: true, tracks: r.tracks.slice(0, MAX).map((t) => ({ ...t, id: t.id })) };
  }
  const r = await { spotify, apple, deezer }[p.source](p);
  if (!r.tracks.length) throw new Error("That playlist looks empty.");
  return { name: r.name, source: p.source, playable: false, tracks: r.tracks };
}
