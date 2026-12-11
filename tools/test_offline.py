import asyncio, os, sys
os.environ["FX"] = "/tmp/fx40"
sys.path.insert(0, "tools")
import fxserver
from playwright.async_api import async_playwright

OUT = "/mnt/user-data/outputs/screenshots"
srv = fxserver.start()
BASE = "http://localhost:4173/"

INIT = """
window.__TAURI_INTERNALS__ = {
  transformCallback: () => 0,
  invoke: async (cmd, args) => {
    const base = 'http://127.0.0.1:8898/';
    if (cmd === 'search') return [{ id: 'aaaaaaaaaaa', title: 'Remote Song One', artists: ['Test Artist'], album: 'Test Album', duration_ms: 40000, cover: null }];
    if (cmd === 'stream_options') return [
      { url: base + 'cbr-128.mp3', codec: 'mp3', container: 'mp3', bitrate_kbps: 128, lossless: false, source: 'youtube' },
      { url: base + 'lossless-44k16.flac', codec: 'flac', container: 'flac', bitrate_kbps: 0, sample_rate: 44100, bit_depth: 16, lossless: true, source: 'test' },
    ];
    if (cmd === 'lyrics') return [];
    return null;
  }
};
"""

async def newpage(b, q, ctx=None, native=True):
    ctx = ctx or await b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = await ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    if native:
        await page.add_init_script(INIT)
    await page.goto(BASE + q)
    await page.wait_for_timeout(1600)
    return ctx, page, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])

        ctx, page, errs = await newpage(b, "?tab=search&q=remote&debug=1")
        await page.click(".top-result")
        await page.wait_for_timeout(1200)
        await page.click(".mini")
        await page.wait_for_timeout(1800)
        await page.click("[aria-label='More']")
        await page.wait_for_timeout(900)
        await page.screenshot(path=f"{OUT}/more-sheet.png")
        await page.click(".act-row:has-text('Save for offline')")
        await page.wait_for_selector(".act-row:has-text('Saved on this device')", timeout=15000)
        sub = await page.inner_text(".act-row:has-text('Saved on this device') small")
        print("1 saved:", sub)
        assert "FLAC 44.1 kHz 16-bit" in sub

        await page.click(".act-row:has-text('Copy link')")
        await page.wait_for_timeout(500)
        keys = await page.evaluate("Object.keys(JSON.parse(localStorage.getItem('vanta.tracks') || '{}'))")
        print("2 link stored for:", keys)
        assert len(keys) == 1 and len(keys[0]) == 9
        short = keys[0]
        await page.click(".sheet-dim")
        await page.wait_for_timeout(700)
        await page.click("[aria-label='Close']")
        await page.wait_for_timeout(900)
        await page.click(".tab:has-text('Downloads')")
        await page.wait_for_timeout(1300)
        await page.screenshot(path=f"{OUT}/downloads.png")
        row = await page.inner_text(".rows.dl .trow-meta")
        print("3 downloads row:", row.replace("\n", " | "))
        assert "Remote Song One" in row and "FLAC 44.1 kHz 16-bit" in row

        reqs = []
        page.on("request", lambda r: reqs.append(r.url) if "127.0.0.1:8898" in r.url else None)
        await page.click("[aria-label='Offline mode']")
        await ctx.set_offline(True)
        await page.wait_for_timeout(400)
        await page.click(".rows.dl .trow-main")
        await page.wait_for_timeout(1500)
        await page.click(".mini")
        await page.wait_for_timeout(1800)
        t1 = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        await page.wait_for_timeout(1800)
        t2 = await page.eval_on_selector(".scrub-time", "e => e.textContent")
        label = await page.inner_text(".np-quality")
        print("4 offline playback:", label, "| time", t1, "->", t2, "| network requests to media server:", len(reqs))
        assert label == "FLAC 44.1 kHz 16-bit" and t1 != t2 and len(reqs) == 0
        await page.click("[aria-label='Close']")
        await page.wait_for_timeout(800)
        await page.click(".tab:has-text('Search')")
        await page.wait_for_timeout(900)
        await page.fill(".field input", "remote")
        await page.wait_for_timeout(900)
        banner = await page.inner_text(".offline-banner")
        titles = await page.eval_on_selector_all(".song-title", "e => e.map(x => x.textContent)")
        print("5 offline search:", banner, titles)
        assert "Offline mode is on" in banner and titles == ["Remote Song One"]
        await page.screenshot(path=f"{OUT}/offline-search.png")
        await ctx.set_offline(False)

        page2 = await ctx.new_page()
        await page2.add_init_script(INIT)
        await page2.goto(BASE + f"?tab=home&s={short}")
        await page2.wait_for_timeout(2500)
        title = await page2.inner_text(".np-title")
        print("6 saved link reopens:", title)
        assert title == "Remote Song One"
        await page2.close()

        await page.click(".tab:has-text('Downloads')")
        await page.wait_for_timeout(900)
        await page.click(".rows.dl .trow-x")
        await page.wait_for_timeout(900)
        left = await page.eval_on_selector_all(".rows.dl .trow", "e => e.length")
        print("7 removed, rows left:", left)
        assert left == 0
        print("errors:", errs or "none")

        ctx2, pg, errs2 = await newpage(b, "?tab=home&debug=1")
        await pg.click(".hero")
        await pg.wait_for_timeout(1500)
        await pg.close()
        ctx3, pg, errs3 = await newpage(b, "?tab=search&q=remote")
        await pg.click(".top-result")
        await pg.wait_for_timeout(1200)
        await pg.click(".mini")
        await pg.wait_for_timeout(1500)
        for _ in range(2):
            await pg.click("[aria-label='Forward 10 seconds']")
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(1500)
        await pg.click("[aria-label='Close']")
        await pg.wait_for_timeout(800)
        await pg.click(".tab:has-text('Downloads')")
        await pg.wait_for_selector(".rows.dl .trow", timeout=15000)
        print("8 saved automatically while listening:", (await pg.inner_text(".rows.dl .trow-meta")).replace("\n", " | "))
        print("errors:", errs3 or "none")

        ctx4, pg, errs4 = await newpage(b, "?tab=home&debug=1", native=False)
        link = await pg.evaluate("window.__vanta.trackLink({ id: 'violet-hour' })")
        short = link.split("s=")[1]
        pg2 = await ctx4.new_page()
        await pg2.goto(BASE + f"?tab=home&s={short}")
        await pg2.wait_for_timeout(2300)
        print("9 demo link:", link, "->", await pg2.inner_text(".np-title"))
        assert await pg2.inner_text(".np-title") == "Violet Hour"

        ctx5, pg, e5 = await newpage(b, "?update=required", native=False)
        h = await pg.inner_text(".gate h1")
        txt = await pg.inner_text(".gate-lead")
        await pg.screenshot(path=f"{OUT}/update-required.png")
        print("10 update gate:", h, "|", txt[:70])
        assert h == "Update required" and "Discord" in txt
        ctx6, pg, e6 = await newpage(b, "?update=soft&tab=home", native=False)
        assert await pg.inner_text(".gate h1") == "Update available"
        await pg.click(".gate .wide-btn.ghost")
        await pg.wait_for_timeout(900)
        print("11 soft update dismissed:", await pg.locator(".gate").count() == 0)
        await b.close()

try:
    asyncio.run(main())
finally:
    srv.shutdown()
