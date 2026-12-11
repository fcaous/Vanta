import asyncio
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        await page.goto("file:///mnt/user-data/outputs/vanta-app.html")
        await page.wait_for_timeout(1500)
        await page.fill("input[type=email]", "test@vanta.app")
        await page.fill("input[type=password]", "password123")
        await page.click(".login-btn")
        await page.wait_for_timeout(1800)
        await page.screenshot(path="/mnt/user-data/outputs/screenshots/artifact-onboarding.png")
        await page.click(".onb-skip")
        await page.wait_for_timeout(1800)
        await page.screenshot(path="/mnt/user-data/outputs/screenshots/artifact-home.png")
        await page.click(".hero")
        await page.wait_for_timeout(1600)
        await page.screenshot(path="/mnt/user-data/outputs/screenshots/artifact-player.png")
        await page.click(".np-pill:nth-child(2)")
        await page.wait_for_timeout(1400)
        await page.screenshot(path="/mnt/user-data/outputs/screenshots/artifact-lyrics.png")
        print(errs or "no errors")
        await b.close()

asyncio.run(main())
