"""Build the five win palettes from the board's finished gold numerals.

Run with the same Python dependencies as tools/font.py.
"""
from pathlib import Path

from fontTools import subset
from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.ttLib import TTFont
from shapely.geometry import Polygon, box

from font import ttglyph


FONT_DIR = Path(__file__).resolve().parents[1] / 'src/fonts'
BANDS = 64
# Sidewall, lit edge, shadow edge, lip, face base, facet, reflection, crest.
# The second row in each palette is the face gradient from crown to baseline.
PALETTES = [
    (['da5809', 'ff8b0a', 'bd3708', '981e08', 'ffb510', 'ffac24aa', 'fff9ad', 'fffef4'],
     ['ffe73f', 'ffdc12', 'ffb510']),
    (['1054ac', '229dfa', '0b408b', '08316a', '176de2', '197aeaaa', 'aef2ff', 'f4fdff'],
     ['56d8ff', '0eacff', '176de2']),
    (['6019a4', 'b35bf5', '461674', '331054', '8023df', '8c29daaa', 'f4bbff', 'fdf3ff'],
     ['d97aff', 'ae46ff', '8023df']),
    (['616b9a', 'a3b2e2', '414d79', '303956', 'a7b3df', '9daadaaa', 'f0f7ff', 'ffffff'],
     ['f7f8ff', 'd4ddff', 'a7b3df']),
    (['593487', 'a86ec7', '39336c', '28244e', '19ead4', '46267838', 'ffffff80', 'fff6ff'],
     ['aa3fff', 'fc48c4', 'ff6859', 'ffdf42', '6ce94e', '19ead4']),
]


def rgba(value):
    value = value.ljust(8, 'f')
    return tuple(int(value[i:i + 2], 16) / 255 for i in range(0, 8, 2))


def palette(inks, stops):
    colors = [rgba(v) for v in inks]
    stops = [rgba(v) for v in stops]
    for band in range(BANDS):
        pos = band * (len(stops) - 1) / (BANDS - 1)
        i = min(int(pos), len(stops) - 2)
        colors.append(tuple(a + (b - a) * (pos - i) for a, b in zip(stops[i], stops[i + 1])))
    return colors


def face_outline(glyph, glyf):
    coords, ends, _ = glyph.getCoordinates(glyf)
    shape, start = Polygon(), 0
    for end in ends:
        shape = shape.symmetric_difference(Polygon(coords[start:end + 1]))
        start = end + 1
    return shape


def build():
    font = TTFont(FONT_DIR / 'sunset-rider-gold.woff2', recalcTimestamp=False)
    keep = subset.Subsetter()
    keep.populate(text='0123456789.,SUNTEX') # (the digits, SUNSET's letters (the ones the bike collects), and the God Ride's X for a miss)
    keep.subset(font)
    glyf = font['glyf']
    layers = {}
    for base, original in font['COLR'].ColorLayers.items():
        layers[base] = []
        for layer in original:
            layers[base].append((layer.name, layer.colorID))
            if layer.colorID != 4:
                continue
            face = face_outline(glyf[layer.name], glyf)
            left, bottom, right, top = face.bounds
            dy = (top - bottom) / BANDS
            for i in range(BANDS):
                # Slight overlap keeps the solid face continuous at antialiased band edges.
                strip = face.intersection(box(left, top - (i + 2) * dy, right, top - i * dy))
                if strip.area == 0:
                    continue
                name = f'{base}.band{i}'
                glyph = ttglyph(strip)
                glyf[name] = glyph
                glyph.recalcBounds(glyf)
                font['hmtx'][name] = (font['hmtx'][base][0], glyph.xMin)
                layers[base].append((name, 8 + i))

    font.setGlyphOrder(glyf.glyphOrder)
    font['COLR'] = buildCOLR(layers, version=0)
    font['CPAL'] = buildCPAL([palette(*p) for p in PALETTES])
    for record in font['name'].names:
        if record.nameID in (1, 3, 4, 6):
            name = 'SunsetRiderWins' if record.nameID == 6 else 'Sunset Rider Wins'
            record.string = name.encode(record.getEncoding())
    font.save(FONT_DIR / 'sunset-rider-wins.woff2')


if __name__ == '__main__':
    build()
