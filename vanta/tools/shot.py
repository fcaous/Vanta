import sys, asyncio
from playwright.async_api import async_playwright

async def main(name, query="", scrolls=(0,)):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        logs = []
        page.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: logs.append(f"pageerror: {e}"))
        await page.goto(f"http://localhost:4173/{query}", wait_until="networkidle")
        await page.wait_for_timeout(2200)
        for i, s in enumerate(scrolls):
            await page.evaluate("(s)=>{const el=document.querySelector('.screen'); if(el) el.scrollTop=s}", s)
            await page.wait_for_timeout(600)
            await page.screenshot(path=f"/mnt/user-data/outputs/screenshots/{name}-{i+1}.png")
        print("\n".join(logs) or "no console errors")
        await b.close()

name = sys.argv[1]
query = sys.argv[2] if len(sys.argv) > 2 else ""
scrolls = tuple(int(x) for x in sys.argv[3].split(",")) if len(sys.argv) > 3 else (0,)
asyncio.run(main(name, query, scrolls))
