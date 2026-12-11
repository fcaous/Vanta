const MUSIC = {
  name: "WEB_REMIX",
  version: "1.20250310.01.00",
  id: 67,
  ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0",
};

const SONGS = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D";

export function parseClock(s) {
  const parts = String(s).trim().split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.reduce((a, p) => a * 60 + Number(p), 0) * 1000;
}

const runs = (r, col) =>
  (r.flexColumns?.[col]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []).map((x) => x.text).filter((t) => typeof t === "string");

export function item(r) {
  const id =
    r.playlistItemData?.videoId ??
    r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
  const title = runs(r, 0)[0];
  if (!id || !title) return null;
  let meta = runs(r, 1).filter((s) => s.trim() !== "\u2022");
  if (meta[0] === "Song" || meta[0] === "Video") meta = meta.slice(1);
  const dur = meta.length ? parseClock(meta[meta.length - 1]) : null;
  if (dur) meta = meta.slice(0, -1);
  const thumbs = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [];
  return {
    id,
    title,
    artists: [meta[0] ?? ""],
    album: meta[1] ?? null,
    duration_ms: dur ?? 0,
    cover: thumbs.length ? thumbs[thumbs.length - 1].url : null,
  };
}

export function collect(v, out = []) {
  if (Array.isArray(v)) {
    for (const x of v) collect(x, out);
  } else if (v && typeof v === "object") {
    if (v.musicResponsiveListItemRenderer) {
      const t = item(v.musicResponsiveListItemRenderer);
      if (t) out.push(t);
    }
    for (const x of Object.values(v)) collect(x, out);
  }
  return out;
}

export async function search(query) {
  const res = await fetch("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": MUSIC.ua,
      origin: "https://music.youtube.com",
      referer: "https://music.youtube.com/",
      "x-youtube-client-name": String(MUSIC.id),
      "x-youtube-client-version": MUSIC.version,
    },
    body: JSON.stringify({
      context: { client: { clientName: MUSIC.name, clientVersion: MUSIC.version, hl: "en", gl: "US" } },
      query,
      params: SONGS,
    }),
  });
  if (!res.ok) throw new Error(`search ${res.status}`);
  const seen = new Set();
  return collect(await res.json()).filter((t) => !seen.has(t.id) && seen.add(t.id));
}

const header = (v) => v?.header?.musicResponsiveHeaderRenderer ?? v?.header?.musicDetailHeaderRenderer ?? v?.header?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicResponsiveHeaderRenderer ?? null;

// A public YouTube / YouTube Music playlist. These come back as real, playable tracks (first page only).
export async function browsePlaylist(listId) {
  const res = await fetch("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": MUSIC.ua,
      origin: "https://music.youtube.com",
      referer: "https://music.youtube.com/",
      "x-youtube-client-name": String(MUSIC.id),
      "x-youtube-client-version": MUSIC.version,
    },
    body: JSON.stringify({
      context: { client: { clientName: MUSIC.name, clientVersion: MUSIC.version, hl: "en", gl: "US" } },
      browseId: listId.startsWith("VL") ? listId : `VL${listId}`,
    }),
  });
  if (!res.ok) throw new Error(`playlist ${res.status}`);
  const v = await res.json();
  const seen = new Set();
  return {
    name: header(v)?.title?.runs?.[0]?.text ?? "Imported playlist",
    tracks: collect(v).filter((t) => !seen.has(t.id) && seen.add(t.id)),
  };
}
