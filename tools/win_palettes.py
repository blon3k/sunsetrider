"""RiderWins once per palette, that palette the font's default (the first in CPAL): a canvas can't pick a font's palette (CSS's
font-palette is for text in the page only), so BigWin.svelte's count, which draws its digits on a canvas, takes the tier's own font.

    uv run --with fonttools --with brotli python tools/win_palettes.py

Reads src/fonts/sunset-rider-wins.woff2 (tools/win_font.py's); writes src/fonts/sunset-rider-wins-<name>.woff2, one for each palette
after the first (the first, gold, is the font's own default already)."""
from pathlib import Path

from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parents[1] / 'src/fonts'
NAMES = ['blue', 'violet', 'silver', 'rainbow'] # (palettes 1…4: as global.css's --win-*)

for i, name in enumerate(NAMES, 1):
    font = TTFont(FONTS / 'sunset-rider-wins.woff2')
    cpal = font['CPAL']
    cpal.palettes = [cpal.palettes[i]] + [p for j, p in enumerate(cpal.palettes) if j != i]
    for attr in ('paletteTypes', 'paletteLabels'):
        old = getattr(cpal, attr, None)
        if old: setattr(cpal, attr, [old[i]] + [x for j, x in enumerate(old) if j != i])
    family = f'RiderWins {name.title()}'
    for rec in font['name'].names:
        if rec.nameID in (1, 4, 16): rec.string = family
        if rec.nameID == 6: rec.string = family.replace(' ', '-')
    font.flavor = 'woff2'
    out = FONTS / f'sunset-rider-wins-{name}.woff2'
    font.save(out)
    print(out.name, out.stat().st_size, 'bytes')
