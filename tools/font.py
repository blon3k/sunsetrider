"""Build the monochrome UI and layered gold display cuts of Sunset Rider.
Run from the project root with uv run --with fonttools --with brotli --with shapely python tools/font.py.
Pass --ttf PATH to also export the installable gold font.
"""
import argparse
from pathlib import Path
import math

from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.basePen import BasePen
from fontTools.svgLib.path import parse_path

from rider_faces import FACES
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.affinity import affine_transform, rotate, scale, translate
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

CAP, MID = 700, 350
T, H = 178, 158          # a stem's width, a bar's height
LEAN = math.tan(math.radians(11))
SOFT = 16                # (corners rounded this much: outer and inner)
GAP = 70                 # side bearings, together
SQ = 3.2                 # the bowls' squareness (2: an ellipse)


def sup(x0, y0, x1, y1, e=SQ, n=128):
    """a superellipse filling the box"""
    cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    pts = []
    for i in range(n):
        o = 2 * math.pi * i / n
        c, s = math.cos(o), math.sin(o)
        pts.append((cx + rx * abs(c) ** (2 / e) * math.copysign(1, c), cy + ry * abs(s) ** (2 / e) * math.copysign(1, s)))
    return Polygon(pts)


def ring(x0, y0, x1, y1, t=T, h=H):
    """a bowl's ring: as thick as a stem at its sides, a bar above and below"""
    return sup(x0, y0, x1, y1).difference(sup(x0 + t, y0 + h, x1 - t, y1 - h, SQ + 0.6))


def bowl(xs, y0, x1, y1):
    """a D's bowl hung on a stem at xs: straight bars out of it, round at the right"""
    return ring(xs - (x1 - xs), y0, x1, y1).intersection(box(xs, y0 - 1, x1 + 1, y1 + 1))


def S(a, b, w=T, ext=400):
    """a straight stroke through a and b, w wide across it, run on past both (the glyph's clipped to its lines after)"""
    (ax, ay), (bx, by) = a, b
    l = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / l, (by - ay) / l
    a2, b2 = (ax - ux * ext, ay - uy * ext), (bx + ux * ext, by + uy * ext)
    return LineString([a2, b2]).buffer(w / 2, cap_style=2)


def P(*pts):
    return Polygon(pts)


B = box
TOP = CAP - H


def mirror(g, w):
    return scale(g, -1, 1, origin=(w / 2, 0))


def turn(g, w):
    return rotate(g, 180, origin=(w / 2, CAP / 2))


# ---------------------------------------------------------------- the glyphs: (width, shapes); clipped to 0 … CAP unless deep
def letters():
    G = {}
    w = 600
    G['O'] = (640, [ring(0, 0, 640, CAP)])
    G['0'] = (560, [ring(0, 0, 560, CAP)])
    C = ring(0, 0, 610, CAP).difference(B(330, 250, 700, 450))
    G['C'] = (610, [C])
    G['G'] = (620, [ring(0, 0, 620, CAP).difference(B(320, MID + 40, 700, TOP - 10)), B(320, MID - H / 2 - 10, 620, MID + H / 2 - 10)])
    G['Q'] = (640, [ring(0, 0, 640, CAP), S((380, 260), (600, -60), T * 0.9, 0)])
    G['D'] = (610, [B(0, 0, T, CAP), bowl(0, 0, 610, CAP)])
    G['B'] = (600, [B(0, 0, T, CAP), bowl(0, MID - H / 2, 560, CAP), bowl(0, 0, 600, MID + H / 2)])
    G['P'] = (590, [B(0, 0, T, CAP), bowl(0, MID - H / 2 - 20, 590, CAP)])
    G['R'] = (600, [B(0, 0, T, CAP), bowl(0, MID - H / 2 - 20, 590, CAP), B(600 - T - 10, 0, 600, MID - 30), P((330, MID - H / 2 - 20), (600, MID - H / 2 - 20), (600, MID - 60), (450, MID - H / 2 - 20))])
    G['E'] = (540, [B(0, 0, T, CAP), B(0, TOP, 540, CAP), B(0, MID - H / 2, 480, MID + H / 2), B(0, 0, 540, H)])
    G['F'] = (530, [B(0, 0, T, CAP), B(0, TOP, 530, CAP), B(0, MID - H / 2 - 20, 470, MID + H / 2 - 20)])
    G['H'] = (w, [B(0, 0, T, CAP), B(w - T, 0, w, CAP), B(0, MID - H / 2, w, MID + H / 2)])
    G['I'] = (T, [B(0, 0, T, CAP)])
    G['J'] = (560, [B(560 - T, 260, 560, CAP), ring(0, 0, 560, 520).intersection(B(-1, -1, 561, 300)), B(0, 170, T, 300)])
    G['K'] = (610, [B(0, 0, T, CAP), S((T - 40, 300), (610, CAP + 40), T * 1.05), S((300, 420), (600, -30), T * 1.1)])
    G['L'] = (520, [B(0, 0, T, CAP), B(0, 0, 520, H)])
    G['M'] = (760, [B(0, 0, T, CAP), B(760 - T, 0, 760, CAP), P((0, CAP), (T + 40, CAP), (380, 330), (760 - T - 40, CAP), (760, CAP), (760, CAP - 120), (380 + 75, 130), (380 - 75, 130), (0, CAP - 120))])
    G['N'] = (620, [B(0, 0, T, CAP), B(620 - T, 0, 620, CAP), P((0, CAP), (T + 20, CAP), (620, 120), (620, 0), (620 - T - 20, 0), (0, CAP - 120))])
    G['S'] = (590, [ring(10, MID - H / 2, 580, CAP).difference(B(295, MID + H / 2, 700, TOP - 22)),
                    ring(0, 0, 590, MID + H / 2).difference(B(-100, H + 22, 295, MID - H / 2))])
    G['T'] = (580, [B(0, TOP, 580, CAP), B(290 - T / 2, 0, 290 + T / 2, CAP)])
    G['U'] = (w, [ring(0, 0, w, 600).intersection(B(-1, -1, w + 1, 300)), B(0, 290, T, CAP), B(w - T, 290, w, CAP)])
    V = P((0, CAP), (T + 25, CAP), (310, 215), (620 - T - 25, CAP), (620, CAP), (310 + 105, 0), (310 - 105, 0))
    G['V'] = (620, [V])
    G['A'] = (640, [P((0, 0), (T + 25, 0), (320, CAP - 215), (640 - T - 25, 0), (640, 0), (320 + 105, CAP), (320 - 105, CAP)),
                    B(100, 120, 540, 120 + H * 0.85).intersection(P((0, 0), (320 - 105, CAP), (320 + 105, CAP), (640, 0)))])
    G['W'] = (900, [V, translate(V, 280)])
    G['X'] = (630, [S((60, CAP), (570, 0), T * 1.08), S((570, CAP), (60, 0), T * 1.08)])
    G['Y'] = (630, [S((40, CAP + 40), (315, 330), T * 1.05, 120), S((590, CAP + 40), (315, 330), T * 1.05, 120), B(315 - T / 2, 0, 315 + T / 2, 360)])
    G['Z'] = (580, [B(0, TOP, 580, CAP), B(0, 0, 580, H), P((580 - T * 1.15, TOP + 1), (580, TOP + 1), (T * 1.15, H - 1), (0, H - 1))])
    # signs
    dot = lambda x, y, r=118: sup(x, y, x + r, y + r, 3)
    G['.'] = (130, [dot(6, 0)])
    G[','] = (150, [dot(6, 0), P((6, 60), (124, 60), (70, -150), (0, -150))])
    G[':'] = (130, [dot(6, 0), dot(6, 420)])
    G['!'] = (170, [P((0, CAP), (170, CAP), (130, 190), (40, 190)), dot(26, 0)])
    G['?'] = (500, [ring(0, 270, 500, CAP).difference(B(-100, 260, 190, TOP - 60)), B(190, 190, 190 + T, 300), dot(190 + T / 2 - 59, 0)])
    G['-'] = (330, [B(0, 270, 330, 270 + H * 0.9)])
    G['+'] = (440, [B(0, 280, 440, 280 + H * 0.85), B(220 - T * 0.42, 130, 220 + T * 0.42, 500)])
    G['/'] = (420, [P((0, -40), (150, -40), (420, CAP + 40), (270, CAP + 40))])
    G["'"] = (140, [P((10, CAP), (140, CAP), (110, 460), (30, 460))])
    G['"'] = (300, [P((10, CAP), (140, CAP), (110, 460), (30, 460)), P((170, CAP), (300, CAP), (270, 460), (190, 460))])
    G['%'] = (700, [ring(0, 380, 260, CAP, 85, 85), ring(440, 0, 700, 320, 85, 85), P((60, -20), (200, -20), (640, CAP + 20), (500, CAP + 20))])
    G['$'] = (590, [*G['S'][1], B(295 - 45, -110, 295 + 45, CAP + 110)])
    G['€'] = (640, [ring(40, 0, 640, CAP).difference(B(360, 250, 700, 450)), B(0, 400, 430, 400 + H * 0.7), B(0, 190, 400, 190 + H * 0.7)])
    G['£'] = (580, [ring(80, 260, 560, CAP).intersection(B(79, 450, 561, CAP + 1)).difference(B(330, 440, 600, TOP - 40)), B(80, 0, 80 + T, 560),
                    B(0, 280, 440, 280 + H * 0.75), B(0, 0, 580, H)])
    G['('] = (260, [ring(0, -100, 520, CAP + 100, 150, 150).intersection(B(-1, -101, 260, CAP + 101))])
    G[')'] = (260, [mirror(unary_union(G['('][1]), 260)])
    G['#'] = (600, [B(60, 180, 600, 180 + H * 0.8), B(0, 420, 540, 420 + H * 0.8), P((90, -20), (220, -20), (330, CAP + 20), (200, CAP + 20)), P((330, -20), (460, -20), (570, CAP + 20), (440, CAP + 20))])
    G['&'] = (650, [ring(40, MID - 40, 470, CAP, 160, 140).difference(B(-100, MID - 41, 240, MID + 80)), ring(0, 0, 560, 460).difference(B(330, 200, 700, 470)),
                    S((200, 470), (620, -20), T * 0.95, 0), B(430, 160, 650, 160 + H * 0.8)])
    G['×'] = (460, [S((40, 130), (420, 510), 130, 0), S((40, 510), (420, 130), 130, 0)])
    G['@'] = G['O']   # (not used: something there rather than a box)
    return G


DEEP = set(',$/()Q#')    # (these go past the baseline or the cap height)


def cut(ch, w, shapes):
    g = unary_union([s.buffer(0) for s in shapes])
    # (strokes run on past their ends: each glyph's cut to its own width, and its lines)
    if ch not in DEEP:
        g = g.intersection(B(0, 0, w, CAP))
    elif ch in '$()#/':
        g = g.intersection(B(0, -130, w, CAP + 130))
    else:
        g = g.intersection(B(0, -170, w, CAP))
    g = affine_transform(g, [1, LEAN, 0, 1, 0, 0])
    g = g.buffer(-SOFT, join_style=1).buffer(SOFT * 2, join_style=1).buffer(-SOFT, join_style=1).simplify(0.8)
    return g


class OutlinePen(BasePen):
    """Sample quadratic artwork into contours for clipping the enamel facets."""
    def __init__(self):
        super().__init__(None)
        self.shape = Polygon()

    def _moveTo(self, p):
        self.points = [p]

    def _lineTo(self, p):
        self.points.append(p)

    def _qCurveToOne(self, control, end):
        start = self.points[-1]
        steps = max(3, math.ceil((math.dist(start, control) + math.dist(control, end)) / 3))
        for i in range(1, steps + 1):
            t = i / steps
            self.points.append(tuple((1-t)**2*a + 2*(1-t)*t*b + t*t*c for a,b,c in zip(start, control, end)))

    def _closePath(self):
        self.shape = self.shape.symmetric_difference(Polygon(self.points).buffer(0))


def outline(path):
    pen = OutlinePen()
    parse_path(path, pen)
    return pen.shape


def polygons(shape):
    if shape.is_empty:
        return
    if shape.geom_type == 'Polygon':
        yield shape
    elif hasattr(shape, 'geoms'):
        for part in shape.geoms:
            yield from polygons(part)


def extrude(face, dx, dy):
    """Sweep both the outside edges and the counters down to the back face."""
    pieces = [face, translate(face, dx, dy)]
    for p in polygons(face):
        for ring in [p.exterior, *p.interiors]:
            for (x,y), (u,v) in zip(ring.coords, list(ring.coords)[1:]):
                pieces.append(P((x,y), (u,v), (u+dx,v+dy), (x+dx,y+dy)))
    return unary_union(pieces)


# Burnt orange sidewall, tangerine light, copper shadow, red lip, face and reflected light.
PALETTE = ['da5809', 'ff8b0a', 'bd3708', '981e08', 'ffdc12', 'ffb510', 'fff9ad', 'fffef4']
AMBER = outline('M-100 -100 H200 V-6 L96 5 Q69 31 43 33 Q16 44 -10 67 L-100 100 Z')
CREST = outline('M-100 -100 H200 V24 L98 15 Q60 -4 33 8 Q14 14 -5 29 L-100 80 Z')
REFLECTION = outline('M4 71 L31 49 L27 71 L41 81 L70 77 L90 54 L96 68 L84 88 L48 96 L15 92 Z')


def facets(ch, face, reflection):
    x, y, right, bottom = face.bounds
    w, h = right-x, bottom-y
    def fit(mask):
        return translate(scale(mask, w/100, h/100, origin=(0,0)), x, y)
    depth = min(12, h * 0.13)
    side = extrude(face, 1.8 * depth/12, depth)
    sunward = fit(P((-60,-20),(40,-20),(87,75),(38,120),(-60,120)))
    shadow = fit(P((120,0),(130,125),(51,125),(87,82)))
    crest = fit(CREST)
    amber = fit(AMBER)
    if ch == '1':
        crest = outline('M-5 -3 H62 Q31 7 19 21 Q10 31 7 39 L-5 25 Z')
        amber = outline('M-5 -5 H68 L62 6 Q39 34 22 47 L-5 55 Z')
    elif ch == '6':
        crest = outline('M-5 -4 H85 L65 3 Q34 15 10 34 L-5 49 Z')
        amber = outline('M-5 -5 H90 L79 18 Q75 12 57 16 L42 29 L3 55 Z')
    return [
        (0, side), (1, side.intersection(sunward)), (2, side.intersection(shadow)),
        (3, extrude(face, 0.5, depth * 0.34)), (4, face),
        (5, face.intersection(amber)),
        (6, face.buffer(-min(2.0, h * 0.04)).intersection(reflection if reflection is not None else fit(REFLECTION))),
        (7, face.intersection(crest)),
    ]


def ttglyph(shape):
    pen = TTGlyphPen(None)
    for polygon in polygons(shape.simplify(0.10, preserve_topology=True)):
        for i, ring in enumerate([polygon.exterior, *polygon.interiors]):
            points = [(round(x), round(y)) for x, y in ring.coords[:-1]]
            if len(set(points)) < 3:
                continue
            if ring.is_ccw == (i == 0):
                points.reverse()
            pen.moveTo(points[0])
            for point in points[1:]:
                pen.lineTo(point)
            pen.closePath()
    return pen.glyph()


def build(gold, ttf=None):
    empty = TTGlyphPen(None).glyph()
    glyphs = {'.notdef': empty, 'space': empty}
    advances = {'.notdef': (500,0), 'space': (235,0)}
    cmap = {32: 'space', 160: 'space'}
    layers = {}
    faces = {ch: (affine_transform(cut(ch, w, shapes), [1/7,0,0,-1/7,0,100]), None)
             for ch, (w, shapes) in letters().items() if ch not in FACES and ch != '@'}
    faces.update({ch: (outline(face), outline(glint)) for ch, (face, glint) in FACES.items()})
    for ch, (face, glint) in faces.items():
        name = f'u{ord(ch):04X}'
        # The multiplication sign is the same welded X as the suffix, at its optical size.
        if ch == '×':
            continue
        art = facets(ch, face, glint) if gold else []
        shapes = [(name, face)] + [(f'{name}.{k}', ink) for k, ink in art if not ink.is_empty]
        x0, _, x1, _ = face.bounds
        for char in (ch, ch.lower()) if ch.isupper() else (ch,):
            small = char != ch
            size = (0.72 if ch == 'X' else 0.84) if small else 1
            base = f'u{ord(char):04X}'
            advance = round(((x1-x0)*7 + 54) * size)
            cmap[ord(char)] = base
            if char == 'x':
                cmap[ord('×')] = base
            for key, shape in shapes:
                key = key.replace(name, base, 1)
                ink = affine_transform(shape, [7*size, 0, 0, -7*size, (25-x0*7)*size, CAP*size])
                glyphs[key] = ttglyph(ink)
                advances[key] = (advance, round(ink.bounds[0]))
            if gold:
                layers[base] = [(f'{base}.{k}', k) for k, ink in art if not ink.is_empty]

    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(advances)
    fb.setupHorizontalHeader(ascent=850, descent=-200)
    family = 'Sunset Rider Gold' if gold else 'Sunset Rider'
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular', 'fullName': family,
                       'psName': family.replace(' ', ''), 'uniqueFontIdentifier': family + ' 1.0'})
    fb.setupOS2(sTypoAscender=850, sTypoDescender=-200, usWinAscent=940, usWinDescent=300,
                sCapHeight=CAP, sxHeight=588)
    fb.setupPost()
    if gold:
        fb.font['COLR'] = buildCOLR(layers, version=0)
        fb.font['CPAL'] = buildCPAL([[tuple(int(rgb[i:i+2],16)/255 for i in (0,2,4)) + (1,) for rgb in PALETTE]])
    if ttf:
        fb.save(ttf)
    fb.font.flavor = 'woff2'
    fb.save(Path(__file__).resolve().parents[1] / 'src/fonts' / ('sunset-rider-gold.woff2' if gold else 'rider.woff2'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ttf', help='also write the installable gold TrueType font here')
    args = parser.parse_args()
    build(False)
    build(True, args.ttf)
