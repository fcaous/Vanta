import asyncio, json, math, os, re, struct, subprocess, sys, threading, time, wave
from http.server import BaseHTTPRequestHandler, HTTPServer
from playwright.async_api import async_playwright

WAV = "/tmp/e2e.wav"
with wave.open(WAV, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
    w.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 262 * i / 16000))) for i in range(16000 * 30)))
DATA = open(WAV, "rb").read()
RANGES = []

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        rng = self.headers.get("Range")
        if rng:
            RANGES.append(rng)
            m = re.match(r"bytes=(\d+)-(\d*)", rng)
            a = int(m.group(1)); b = int(m.group(2)) if m.group(2) else len(DATA) - 1
            b = min(b, len(DATA) - 1)
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {a}-{b}/{len(DATA)}")
            body = DATA[a:b + 1]
        else:
            self.send_response(200)
            body = DATA
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try: self.wfile.write(body)
        except Exception: pass

srv = HTTPServer(("127.0.0.1", 8899), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()

open("/tmp/ytstub.sh", "w").write("#!/bin/sh\necho http://127.0.0.1:8899/a.wav\n")
os.chmod("/tmp/ytstub.sh", 0o755)
node = subprocess.Popen(["node", "server/resolver/index.mjs"], env={**os.environ, "RESOLVER_KEY": "k", "YTDLP": "/tmp/ytstub.sh", "PORT": "8787"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)

TRACKS = [{"id": "abc12345678", "title": "Resolver Song", "artists": ["Test Artist"], "album": "Test", "duration_ms": 30000, "cover": None}]
LINES = [{"start_ms": 0, "end_ms": 5000, "text": "Proxied lyric line"}, {"start_ms": 5000, "end_ms": 12000, "text": "Another proxied line"}]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 412, "height": 915}, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        async def search(route):
            assert "key=k" in route.request.url
            await route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps(TRACKS))
        async def lyrics(route):
            await route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps(LINES))
        await page.route("http://localhost:8787/search*", search)
        await page.route("http://localhost:8787/lyrics*", lyrics)
        await page.goto("http://localhost:4173/?tab=search&q=resolver&resolver=http://localhost:8787&key=k")
        await page.wait_for_timeout(1600)
        print("results:", await page.eval_on_selector_all(".song-title", "e => e.map(x => x.textContent)"))
        await page.click(".top-result")
        await page.wait_for_timeout(1500)
        await page.click(".mini")
        await page.wait_for_timeout(1500)
        t1 = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        await page.wait_for_timeout(2300)
        t2 = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        print("time:", t1, "->", t2, "| label:", await page.eval_on_selector(".np-quality", "e => e.textContent"))
        await page.click(".np-pill:nth-child(2)")
        await page.wait_for_timeout(1200)
        print("lyric lines:", await page.eval_on_selector_all(".lline", "e => e.length"))
        print("range requests reached source:", len(RANGES) > 0)
        print("page errors:", errs or "none")
        await b.close()

try:
    asyncio.run(main())
finally:
    node.terminate()
    srv.shutdown()
