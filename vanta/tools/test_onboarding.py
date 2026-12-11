import asyncio
from playwright.async_api import async_playwright

OUT = "/mnt/user-data/outputs/screenshots"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto("http://localhost:4173/?onboarding=1")
        await page.wait_for_timeout(1500)
        await page.screenshot(path=f"{OUT}/onb-1-empty.png")
        label0 = await page.inner_text(".onb-next")
        arts = await page.query_selector_all(".artist")
        for a in arts[1:4]:
            await a.click()
            await page.wait_for_timeout(120)
        await page.wait_for_timeout(500)
        label1 = await page.inner_text(".onb-next")
        await page.screenshot(path=f"{OUT}/onb-1-picked.png")
        await page.click(".onb-next")
        await page.wait_for_timeout(900)
        for t in ["Indie", "Electronic", "Lo-fi", "Jazz"]:
            await page.click(f".opt:has-text('{t}')")
            await page.wait_for_timeout(100)
        await page.wait_for_timeout(500)
        await page.screenshot(path=f"{OUT}/onb-2-genres.png")
        await page.click(".onb-next")
        await page.wait_for_timeout(900)
        for t in ["Focus", "Late night", "Relax"]:
            await page.click(f".mood:has-text('{t}')")
            await page.wait_for_timeout(100)
        await page.wait_for_timeout(500)
        await page.screenshot(path=f"{OUT}/onb-3-moods.png")
        await page.click(".onb-next")
        await page.wait_for_timeout(900)
        await page.click(".opt:has-text('Arabic')")
        await page.click(".mode:has-text('Mostly new')")
        await page.wait_for_timeout(500)
        await page.screenshot(path=f"{OUT}/onb-4-you.png")
        await page.click(".onb-next")
        await page.wait_for_timeout(1000)
        await page.screenshot(path=f"{OUT}/onb-5-finish.png")
        await page.wait_for_timeout(2600)
        heads = await page.eval_on_selector_all(".section-head h2", "els => els.map(e => e.textContent)")
        print("labels:", label0, "->", label1)
        print("home sections:", heads)
        print("errors:", errs or "none")
        await b.close()

asyncio.run(main())
