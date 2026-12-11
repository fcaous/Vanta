import asyncio, json, os, sys
os.environ["FX"] = "/tmp/fx40"
sys.path.insert(0, "tools")
import fxserver
from playwright.async_api import async_playwright

OUT = "/mnt/user-data/outputs/screenshots"
srv = fxserver.start()

INIT = """
window.__TAURI_INTERNALS__ = {
  transformCallback: () => 0,
  invoke: async (cmd, args) => {
    const base = 'http://127.0.0.1:8898/';
    if (cmd === 'search') return [{ id: 'aaaaaaaaaaa', title: 'Remote Song One', artists: ['Test Artist'], album: 'Test Album', duration_ms: 40000, cover: null }];
    if (cmd === 'stream_options') return [
      { url: base + 'cbr-128.mp3', codec: 'mp3', container: 'mp3', bitrate_kbps: 128, lossless: false, source: 'youtube' },
      { url: base + 'cbr-320.mp3', codec: 'mp3', container: 'mp3', bitrate_kbps: 320, lossless: false, source: 'youtube' },
      { url: base + 'lossless-44k16.flac', codec: 'flac', container: 'flac', bitrate_kbps: 0, sample_rate: 44100, bit_depth: 16, lossless: true, source: 'test' },
    ];
    if (cmd === 'lyrics') return [{ start_ms: 0, end_ms: 4000, text: 'First synced line' }, { start_ms: 4000, end_ms: 8000, text: 'Second synced line' }];
    return null;
  }
};
"""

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
        await page.click(".top-result")
        await page.wait_for_timeout(1500)
        await page.click(".mini")
        await page.wait_for_timeout(2500)
        label = await page.inner_text(".np-quality")
        t1 = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        await page.wait_for_timeout(1500)
        t2 = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        print("auto:", label, "| time", t1, "->", t2)
        assert label == "FLAC 44.1 kHz 16-bit"
        await page.click(".np-quality")
        await page.wait_for_timeout(900)
        await page.screenshot(path=f"{OUT}/quality-sheet.png")
        card = await page.inner_text(".q-now-card")
        print("card:", card.replace("\n", " | "))
        assert "FLAC 44.1 kHz 16-bit" in card and "Checked from the file" in card

        await page.click(".q-opt:has-text('Very high')")
        await page.wait_for_timeout(3000)
        label = await page.inner_text(".np-quality")
        print("very high:", label)
        assert label == "MP3 320 kbps"

        await page.click(".q-opt:has-text('Data saver')")
        await page.wait_for_timeout(3000)
        label = await page.inner_text(".np-quality")
        print("data saver:", label)
        assert label == "MP3 128 kbps"
        await page.click(".q-opt:has-text('Lossless')")
        await page.wait_for_timeout(3000)
        label = await page.inner_text(".np-quality")
        print("back to lossless:", label)
        assert label == "FLAC 44.1 kHz 16-bit"
        print("errors:", errs or "none")
        await b.close()

try:
    asyncio.run(main())
finally:
    srv.shutdown()
