"""Dump every <path>'s index, fill and bbox (in the SVG's own units) of an SVG, via Chrome.
  uv run --with playwright python tools/svgboxes.py in.svg out.json"""
import sys, json, asyncio, pathlib
from playwright.async_api import async_playwright

async def main():
    src, out = sys.argv[1], sys.argv[2]
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        pg = await b.new_page()
        await pg.set_content('<html><body style="margin:0">' + pathlib.Path(src).read_text() + '</body></html>')
        boxes = await pg.evaluate('''() => [...document.querySelectorAll('path')].map((e, i) => {
          const r = e.getBBox(); return { i, fill: e.getAttribute('fill'), op: e.getAttribute('opacity') || e.getAttribute('fill-opacity'),
            parent: e.parentElement.id, x: r.x, y: r.y, w: r.width, h: r.height } })''')
        json.dump(boxes, open(out, 'w'))
        print(len(boxes))
        await b.close()
asyncio.run(main())
