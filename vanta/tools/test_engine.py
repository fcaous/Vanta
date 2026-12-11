import asyncio, json, os, re, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright

FX = "/tmp/fx"
SEEN = {}

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "range")
        self.send_header("Access-Control-Expose-Headers", "content-length, content-range, accept-ranges")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.send_header("Content-Length", "0"); self.end_headers()
    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        name = os.path.basename(u.path)
        path = os.path.join(FX, name)
        if not os.path.exists(path):
            self.send_response(404); self._cors(); self.send_header("Content-Length", "0"); self.end_headers(); return
        if "flaky" in q:
            k = q["flaky"][0]
            SEEN[k] = SEEN.get(k, 0) + 1
            if SEEN[k] == 1:
                self.send_response(403); self._cors(); self.send_header("Content-Length", "0"); self.end_headers(); return
        data = open(path, "rb").read()
        rng = self.headers.get("Range")
        status = 200; a = 0; b = len(data) - 1
        if rng:
            m = re.match(r"bytes=(\d+)-(\d*)", rng)
            a = int(m.group(1)); b = min(int(m.group(2)) if m.group(2) else len(data) - 1, len(data) - 1)
            status = 206
        body = data[a:b + 1]
        self.send_response(status)
        ctype = {"mp3": "audio/mpeg", "flac": "audio/flac", "wav": "audio/wav", "ogg": "audio/ogg"}.get(name.rsplit(".", 1)[-1], "application/octet-stream")
        self.send_header("Content-Type", ctype); self.send_header("Accept-Ranges", "bytes")
        if status == 206: self.send_header("Content-Range", f"bytes {a}-{b}/{len(data)}")
        self.send_header("Content-Length", str(len(body))); self._cors(); self.end_headers()
        try:
            slow = float(q["slow"][0]) * 1000 if "slow" in q else 0
            if slow:
                for i in range(0, len(body), 1024):
                    self.wfile.write(body[i:i + 1024]); self.wfile.flush(); time.sleep(1024 / slow)
            else:
                self.wfile.write(body)
        except Exception:
            pass

srv = ThreadingHTTPServer(("127.0.0.1", 8898), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()

PAGE_JS = """
(() => {
  const base = 'http://127.0.0.1:8898/';
  const V = window.__vanta;
  window.T = {
    base,
    opt: (file, extra = {}) => Object.assign({ url: base + file, codec: file.endsWith('.flac') ? 'flac' : 'mp3', container: 'x', bitrate_kbps: 0, lossless: false, source: 'test' }, extra),
    make: (resolve) => { const calls = []; const events = []; const e = new V.AudioEngine((t, c) => { calls.push([t.id, c.attempt]); return resolve(t, c); }); ['quality','advance','ended','needNext','error','state'].forEach(k => e.on(k, (...a) => events.push([k, Date.now(), a.length ? (a[0] && a[0].label) || a[0] : null]))); return { e, calls, events }; },
    sleep: (ms) => new Promise(r => setTimeout(r, ms)),
  };
  return true;
})()
"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 412, "height": 915})
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto("http://localhost:4173/?tab=home&debug=1")
        await page.wait_for_timeout(800)
        await page.evaluate(PAGE_JS)
        print("canPlay mp3/flac:", await page.evaluate("[new Audio().canPlayType('audio/mpeg'), new Audio().canPlayType('audio/flac')]"))

        r = await page.evaluate("""async () => {
          const { e, events } = T.make(async () => [T.opt('cbr-128.mp3', { bitrate_kbps: 320 })]);
          e.setQuality('max'); await e.load({ id: 'liar' }); await T.sleep(900);
          const d = e.delivered; e.destroy();
          return { label: d.label, degraded: d.degraded, reason: d.reason, verified: d.verified };
        }""")
        print("1 truthful label:", r)
        assert r["label"] == "MP3 128 kbps" and r["degraded"] and "320" in r["reason"] and r["verified"]

        r = await page.evaluate("""async () => {
          const { e } = T.make(async () => [T.opt('cbr-320.mp3', { bitrate_kbps: 320 }), T.opt('lossless-44k16.flac', { lossless: true, sample_rate: 44100, bit_depth: 16 })]);
          e.setQuality('lossless'); await e.load({ id: 'll' }); await T.sleep(1200);
          const t1 = e.getTime(); await T.sleep(1500); const t2 = e.getTime();
          const out = { label: e.delivered.label, lossless: e.delivered.lossless, state: e.snapshot().state, adv: t2 - t1 };
          e.destroy(); return out;
        }""")
        print("2 lossless playback:", r)
        assert r["label"] == "FLAC 44.1 kHz 16-bit" and r["lossless"] and r["state"] == "playing" and 1.2 < r["adv"] < 1.8

        r = await page.evaluate("""async () => {
          const next = { id: 'B' };
          const { e, events } = T.make(async (t) => t.id === 'A' ? [T.opt('cbr-320.mp3', { bitrate_kbps: 320 })] : [T.opt('lossless-44k16.flac', { lossless: true, sample_rate: 44100, bit_depth: 16 })]);
          e.on('needNext', () => e.preload(next));
          e.setCrossfade(2); e.setQuality('lossless');
          await e.load({ id: 'A' });
          const samples = []; const states = new Set(); const t0 = Date.now();
          let advanced = null; e.on('advance', (id) => { advanced = { id, atA: samples.length ? samples[samples.length - 1].time : null, ms: Date.now() - t0 }; });
          while (Date.now() - t0 < 11000 && !(advanced && Date.now() - t0 > (advanced.ms + 1500))) { const s = e.snapshot(); samples.push(s); states.add(s.state); await T.sleep(80); }
          const during = samples.filter(s => s.fading);
          const power = during.map(s => s.activeVol ** 2 + s.standbyVol ** 2);
          const out = { advanced, fadeSamples: during.length, bothPlaying: during.filter(s => s.standbyPlaying).length, powerMin: Math.min(...power), powerMax: Math.max(...power), states: [...states], endedFired: events.some(x => x[0] === 'ended'), final: e.snapshot() };
          e.destroy(); return out;
        }""")
        print("3 crossfade:", {k: (round(v, 2) if isinstance(v, float) else v) for k, v in r.items() if k != "final"}, "final", {k: r["final"][k] for k in ("active", "state")})
        assert r["advanced"] and r["advanced"]["id"] == "B" and r["fadeSamples"] >= 8 and r["bothPlaying"] >= 6
        assert 0.8 < r["powerMin"] and r["powerMax"] < 1.2 and not r["endedFired"] and "idle" not in r["states"] and "error" not in r["states"]
        assert r["final"]["active"] == "B" and r["final"]["state"] == "playing"

        r = await page.evaluate("""async () => {
          const { e, events } = T.make(async (t) => [T.opt(t.id === 'A' ? 'cbr-320.mp3' : 'lossless-44k16.flac', t.id === 'A' ? { bitrate_kbps: 320 } : { lossless: true, sample_rate: 44100, bit_depth: 16 })]);
          e.on('needNext', () => e.preload({ id: 'B' }));
          e.setCrossfade(0);
          await e.load({ id: 'A' }, { at: 0 });
          const t0 = Date.now(); let adv = null; let aTime = 0; let sawIdle = false;
          e.on('advance', () => { adv = Date.now() - t0; });
          while (Date.now() - t0 < 12000 && !(adv && Date.now() - t0 > adv + 1200)) { const s = e.snapshot(); if (!adv) aTime = s.time; if (s.state === 'idle' || s.state === 'error') sawIdle = true; await T.sleep(40); }
          const f = e.snapshot(); const out = { advAtA: aTime, bTime: f.time, active: f.active, state: f.state, sawIdle, ended: events.some(x => x[0] === 'ended') };
          e.destroy(); return out;
        }""")
        print("4 gapless:", r)
        assert r["active"] == "B" and r["state"] == "playing" and not r["sawIdle"] and not r["ended"] and r["advAtA"] > 7.5 and r["bTime"] > 0.8

        r = await page.evaluate("""async () => {
          const { e, calls } = T.make(async () => [T.opt('cbr-320.mp3?flaky=k1', { bitrate_kbps: 320 })]);
          e.setQuality('max'); await e.load({ id: 'F' }); await T.sleep(1400);
          const out = { calls: calls.length, attempts: calls.map(c => c[1]), state: e.snapshot().state, t: e.getTime() };
          e.destroy(); return out;
        }""")
        print("5 recovers from a failing first request:", r)
        assert r["calls"] >= 2 and r["state"] == "playing" and r["t"] > 0.3

        r = await page.evaluate("""async () => {
          const { e, calls } = T.make(async (t) => [T.opt(t.id + '.mp3'.replace('X',''), {})].map(o => ({ ...o, url: T.base + 'cbr-320.mp3', bitrate_kbps: 320 })));
          await e.preload({ id: 'P' }); const had = e.preloadedId; const before = calls.length;
          await e.load({ id: 'P' }); const after = calls.length;
          const out = { had, resolvedAgain: after - before, active: e.currentId, state: e.snapshot().state };
          e.destroy(); return out;
        }""")
        print("6 preloaded track is used without resolving again:", r)
        assert r["had"] == "P" and r["resolvedAgain"] == 0 and r["active"] == "P" and r["state"] == "playing"

        r = await page.evaluate("""async () => {
          const { e } = T.make(async () => [T.opt('cbr-320.mp3', { bitrate_kbps: 320 })]);
          await e.load({ id: 'S' }); await T.sleep(700);
          e.pause(); const p1 = e.getTime(); await T.sleep(600); const p2 = e.getTime();
          e.seek(5); await T.sleep(200); const sk = e.getTime();
          await e.play(); await T.sleep(800); const pl = e.getTime();
          const out = { pausedDrift: Math.abs(p2 - p1), seek: sk, resumed: pl - sk, state: e.snapshot().state };
          e.destroy(); return out;
        }""")
        print("7 pause, seek, resume:", r)
        assert r["pausedDrift"] < 0.05 and abs(r["seek"] - 5) < 0.4 and r["resumed"] > 0.5 and r["state"] == "playing"

        t0 = time.time()
        r = await page.evaluate("""async () => {
          const { e, events } = T.make(async () => [T.opt('cbr-320.mp3?slow=9', { bitrate_kbps: 320 }), T.opt('cbr-128.mp3', { bitrate_kbps: 128 })]);
          await e.load({ id: 'W' });
          const start = Date.now(); let got = null;
          while (Date.now() - start < 40000) { const q = e.delivered; if (q && q.label === 'MP3 128 kbps') { got = q.label; break; } await T.sleep(200); }
          await T.sleep(1500);
          const out = { got, cap: e.snapshot().cap, state: e.snapshot().state, secs: (Date.now() - start) / 1000, t: e.getTime() };
          e.destroy(); return out;
        }""")
        print("8 stalls on a slow 320 stream, drops to 128:", r)
        assert r["got"] == "MP3 128 kbps" and r["cap"] == "high" and r["state"] in ("playing", "buffering")
        print("page errors:", errs or "none")
        await b.close()

try:
    asyncio.run(main())
finally:
    srv.shutdown()
