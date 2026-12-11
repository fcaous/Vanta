import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { search } from "./innertube.mjs";
import { fetchLyrics } from "./lrc.mjs";
import { importLink } from "./playlist.mjs";
import { toOptions } from "./formats.mjs";

const run = promisify(execFile);
const KEY = process.env.RESOLVER_KEY;
const PORT = Number(process.env.PORT || 8787);
const YTDLP = process.env.YTDLP || "yt-dlp";

if (!KEY) {
  console.error("Set RESOLVER_KEY to any secret string");
  process.exit(1);
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "range, content-type",
  "access-control-expose-headers": "content-length, content-range, accept-ranges",
};

const cache = new Map();

async function resolve(id, itag) {
  const k = `${id}:${itag ?? "best"}`;
  const hit = cache.get(k);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { stdout } = await run(YTDLP, ["-f", itag ?? "bestaudio", "-g", "--no-playlist", `https://music.youtube.com/watch?v=${id}`], {
    timeout: 30000,
  });
  const url = stdout.trim().split("\n")[0];
  cache.set(k, { url, exp: Date.now() + 5 * 60 * 1000 });
  return url;
}

async function options(id) {
  const { stdout } = await run(YTDLP, ["-J", "--no-playlist", `https://music.youtube.com/watch?v=${id}`], { timeout: 40000, maxBuffer: 64 * 1024 * 1024 });
  return toOptions(JSON.parse(stdout));
}

const json = (res, status, body) => {
  res.writeHead(status, { ...cors, "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

async function stream(req, res, id, itag) {
  const url = await resolve(id, itag);
  const headers = {};
  if (req.headers.range) headers.range = req.headers.range;
  const up = await fetch(url, { headers });
  const out = { ...cors, "content-type": up.headers.get("content-type") ?? "audio/mp4", "accept-ranges": "bytes" };
  for (const h of ["content-length", "content-range"]) {
    const v = up.headers.get(h);
    if (v) out[h] = v;
  }
  res.writeHead(up.status, out);
  if (!up.body) return res.end();
  const reader = up.body.getReader();
  req.on("close", () => reader.cancel().catch(() => {}));
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!res.write(value)) await new Promise((r) => res.once("drain", r));
  }
  res.end();
}

createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  if (u.pathname === "/health") return json(res, 200, { ok: true });
  if (u.searchParams.get("key") !== KEY) return json(res, 401, { error: "bad key" });
  try {
    if (u.pathname === "/search") return json(res, 200, await search(u.searchParams.get("q") ?? ""));
    if (u.pathname === "/lyrics") {
      return json(
        res,
        200,
        await fetchLyrics({
          title: u.searchParams.get("title") ?? "",
          artist: u.searchParams.get("artist") ?? "",
          duration: u.searchParams.get("duration") ?? "0",
        }),
      );
    }
    if (u.pathname === "/playlist") return json(res, 200, await importLink(u.searchParams.get("url") ?? ""));
    const o = u.pathname.match(/^\/options\/([\w-]{11})$/);
    if (o) return json(res, 200, await options(o[1]));
    const m = u.pathname.match(/^\/stream\/([\w-]{11})$/);
    if (m) {
      const itag = u.searchParams.get("itag");
      if (itag && !/^[\w.-]{1,24}$/.test(itag)) return json(res, 400, { error: "bad itag" });
      return await stream(req, res, m[1], itag);
    }
    json(res, 404, { error: "not found" });
  } catch (e) {
    if (!res.headersSent) json(res, 502, { error: String(e.message ?? e) });
    else res.end();
  }
}).listen(PORT, "0.0.0.0", () => console.log(`Vanta resolver listening on :${PORT}`));
