import asyncio, base64, io, json, math, struct, wave
from playwright.async_api import async_playwright

def wav_uri():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
        w.writeframes(b"".join(struct.pack("<h", int(9000 * math.sin(2 * math.pi * 330 * i / 16000))) for i in range(16000 * 20)))
    return "data:audio/wav;base64," + base64.b64encode(buf.getvalue()).decode()

COVER = "data:image/svg+xml;utf8," + "%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cdefs%3E%3ClinearGradient id='g'%3E%3Cstop offset='0' stop-color='%2322d3c5'/%3E%3Cstop offset='1' stop-color='%231d4ed8'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='200' height='200' fill='url(%23g)'/%3E%3C/svg%3E"

INIT = """
window.__calls = [];
window.__TAURI_INTERNALS__ = {
  transformCallback: () => 0,
  invoke: async (cmd, args) => {
    window.__calls.push(cmd);
    if (cmd === 'search') return [
      { id: 'aaaaaaaaaaa', title: 'Remote Song One', artists: ['Test Artist'], album: 'Test Album', duration_ms: 20000, cover: %s },
      { id: 'bbbbbbbbbbb', title: 'Remote Song Two', artists: ['Test Artist'], album: null, duration_ms: 20000, cover: %s }
    ];
    if (cmd === 'stream_url') return %s;
    if (cmd === 'lyrics') return [
      { start_ms: 0, end_ms: 4000, text: 'First synced line' },
      { start_ms: 4000, end_ms: 9000, text: 'Second synced line' }
    ];
    return null;
  }
};
""" % (json.dumps(COVER), json.dumps(COVER), json.dumps(wav_uri()))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.add_init_script(INIT)
        await page.goto("http://localhost:4173/?tab=search&q=remote")
        await page.wait_for_timeout(1800)
        titles = await page.eval_on_selector_all(".song-title", "els => els.map(e => e.textContent)")
        print("results:", titles)
        await page.click(".top-result")
        await page.wait_for_timeout(1500)
        t1 = await page.eval_on_selector(".mini-title", "e => e.textContent")
        await page.click(".mini")
        await page.wait_for_timeout(1800)
        a = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        await page.wait_for_timeout(2200)
        b2 = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        q = await page.eval_on_selector(".np-quality", "e => e.textContent")
        print("playing:", t1, "| time", a, "->", b2, "| label:", q)
        await page.click(".np-pill:nth-child(2)")
        await page.wait_for_timeout(1500)
        await page.screenshot(path="/mnt/user-data/outputs/screenshots/native-lyrics.png")
        print("calls:", await page.evaluate("window.__calls"))
        print("errors:", errs or "none")
        await b.close()

asyncio.run(main())
