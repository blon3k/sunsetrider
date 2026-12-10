"""Render Figma's SVG exports to transparent PNGs with the installed Chrome (Playwright, channel=chrome: no browser
download). Figma's PNG export of a FRAME bakes the frame's white fill in; its SVG export doesn't, so frames are rendered
from SVG here.

  uv run --with playwright python tools/svg.py SCALE in.svg out.png [in.svg out.png ...]
"""
import sys, asyncio, re, pathlib
from playwright.async_api import async_playwright


def size(svg):
    head = svg[:2000]
    w = float(re.search(r'width="([\d.]+)"', head).group(1))
    h = float(re.search(r'height="([\d.]+)"', head).group(1))
    return w, h


async def main():
    k = float(sys.argv[1])
    jobs = list(zip(sys.argv[2::2], sys.argv[3::2]))
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        for src, out in jobs:
            svg = pathlib.Path(src).read_text()
            w, h = size(svg)
            W, H = max(1, round(w * k)), max(1, round(h * k))
            pg = await b.new_page(viewport={'width': int(-(-w // 1)), 'height': int(-(-h // 1))}, device_scale_factor=k)
            await pg.goto(pathlib.Path(src).resolve().as_uri())
            await pg.wait_for_load_state('load')
            await pg.screenshot(path=out, omit_background=True, clip={'x': 0, 'y': 0, 'width': w, 'height': h})
            await pg.close()
            print(out, W, H)
        await b.close()

if __name__ == "__main__": asyncio.run(main())
