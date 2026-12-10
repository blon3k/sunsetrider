"""The welcome cards' lettering, RiderCard: fat cartoon capitals, as FREE SPINS and the logo are lettered: strokes that swell and pinch, round bowls, heavy
enough to carry a thick outline, leant hard forward like a bike at speed, crisp-cornered as the logo's, each letter set a little crooked, their tops and feet cut on a steep rising slant.
Drawn here, stroke by stroke, with the studio's lettering kit (gomblin's web/tools/font.py: brushes, curves, rings), at Sunset Rider's weight.

    uv run --with fonttools --with brotli --with shapely python tools/font_card.py

Writes src/fonts/rider-card.woff2 (the UI's Rider is tools/font.py's). Capitals only: lower case maps to them. A glyph is strokes (points, and how wide it is at each; curved or straight)
and rings, all in font units (1000 to the em, capitals CAP tall), joined, leant, cut at its top and foot, and its corners softened."""
import math

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.geometry import LineString, Polygon, box
from shapely.affinity import affine_transform, rotate, scale
from shapely.ops import unary_union

CAP, W, NARROW, BOLD = 720, 158, 0.96, 24 # (BOLD: how much fatter than it's drawn, on every side)
LEAN = math.tan(math.radians(13)) # forward, hard, as the logo's letters lean (at speed)
HEAVY = 1.12 # every stroke this much wider than the kit's


def spline(p, n=14):
    out = []
    q = [p[0]] + p + [p[-1]]
    for i in range(1, len(q) - 2):
        for j in range(n):
            t = j / n
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(q[i - 1], q[i], q[i + 1], q[i + 2])))
    return out + [p[-1]]


def brush(p, w, curved):
    """a stroke through p, as wide as w says along it"""
    w = [v * HEAVY for v in (list(w) if isinstance(w, (list, tuple)) else [w] * 2)]
    pts = spline(p) if curved else p
    line = LineString(pts)
    n = max(2, round(line.length / 12)) if curved else 24
    L, R = [], []
    for i in range(n + 1):
        u = i / n
        a, b = line.interpolate(max(0, u - 0.006), normalized=True), line.interpolate(min(1, u + 0.006), normalized=True)
        c, l = line.interpolate(u, normalized=True), math.hypot(b.x - a.x, b.y - a.y) or 1
        k = u * (len(w) - 1)
        j = min(int(k), len(w) - 2)
        r = (w[j] + (w[j + 1] - w[j]) * (k - j)) / 2
        nx, ny = -(b.y - a.y) / l * r, (b.x - a.x) / l * r
        L.append((c.x + nx, c.y + ny))
        R.append((c.x - nx, c.y - ny))
    return unary_union([Polygon([L[i], L[i + 1], R[i + 1], R[i]]).buffer(0.4) for i in range(n)])


def S(a, b, w=W):
    p, q = w if isinstance(w, tuple) else (w, w)
    m = 0.72 * min(p, q)
    return brush([a, b], (1.02 * p, 0.86 * p + 0.06 * q, m, m, 0.8 * q, 1.1 * q), False)


def C(*p, w=W):
    return brush(list(p), [(v - 138) * 1.75 + 100 for v in w], True)


STEM = lambda x, lean=8: S((x - lean, -40), (x + lean, 780), (150, 178))


def oval(x, y, rx, ry, deg=0, e=2.5):
    """a rounded box of an ellipse (e 2: a true one), turned"""
    c, s, pts = math.cos(math.radians(deg)), math.sin(math.radians(deg)), []
    for i in range(96):
        o = 2 * math.pi * i / 96
        u, v = rx * abs(math.cos(o)) ** (2 / e) * math.copysign(1, math.cos(o)), ry * abs(math.sin(o)) ** (2 / e) * math.copysign(1, math.sin(o))
        pts.append((x + u * c - v * s, y + u * s + v * c))
    return Polygon(pts)


ring = lambda x, y, rx, ry, w, h, deg=-4: oval(x, y, rx, ry, deg).difference(oval(x + 3, y + 2, w, h, deg + 5, 2.2))
BOWL = C((90, 648), (330, 652), (432, 520), (350, 350), (90, 318), w=(140, 150, 168, 150, 128))
O = ring(305, 360, 290, 376, 152, 262, -7)
CEE = C((530, 548), (440, 628), (300, 640), (165, 540), (118, 360), (160, 170), (290, 80), (430, 92), (540, 190), w=(168, 150, 148, 160, 174, 160, 146, 150, 160))
SIX = [oval(300, 232, 258, 246, -5).difference(oval(306, 226, 118, 138, -6, 2.1)), C((470, 668), (330, 610), (190, 470), (118, 250), w=(150, 160, 168, 166))]
turn = lambda shapes, x, y: [Polygon([(2 * x - a, 2 * y - b) for a, b in g.exterior.coords], [[(2 * x - a, 2 * y - b) for a, b in h.coords] for h in g.interiors]) for s in shapes for g in getattr(s, 'geoms', [s])]

G = {
    'A': [S((92, -50), (300, 800), (150, 176)), S((572, -50), (352, 800), (158, 176)), S((150, 205), (500, 228), (118, 128))],
    'B': [STEM(120), C((90, 650), (310, 655), (398, 535), (300, 408), (90, 385), w=(136, 142, 156, 140, 120)), C((90, 390), (350, 392), (446, 225), (340, 78), (90, 70), w=(120, 140, 170, 146, 138))],
    'C': [CEE],
    'D': [STEM(120), C((90, 646), (300, 640), (460, 520), (482, 350), (430, 170), (290, 80), (90, 74), w=(140, 146, 164, 174, 164, 146, 140))],
    'E': [STEM(120), S((100, 640), (500, 656), (136, 152)), S((100, 362), (430, 380), (118, 130)), S((100, 72), (515, 84), (138, 152))],
    'F': [STEM(120), S((100, 640), (505, 656), (136, 152)), S((100, 338), (440, 356), (118, 132))],
    'G': [CEE, S((320, 318), (592, 330), (118, 128)), S((520, 372), (516, 96), (140, 130))],
    'H': [STEM(120), STEM(492, -3), S((110, 346), (500, 372), (124, 132))],
    'I': [STEM(120)],
    'J': [C((350, 790), (352, 400), (330, 170), (220, 82), (110, 96), (30, 190), w=(176, 166, 160, 148, 140, 150))],
    'K': [STEM(120), S((150, 290), (500, 790), (126, 182)), S((230, 400), (540, -50), (142, 182))],
    'L': [STEM(120), S((100, 74), (488, 86), (138, 156))],
    'M': [S((112, -40), (168, 780), (146, 160)), S((690, -40), (640, 780), (150, 160)), S((165, 770), (405, 190), (170, 120)), S((640, 770), (402, 190), (170, 120))],
    'N': [STEM(120), STEM(512, 3), S((116, 790), (520, -60), (160, 160))],
    'O': [O],
    'P': [STEM(120), BOWL],
    'Q': [O, S((350, 220), (590, -70), (120, 150))],
    'R': [STEM(120), BOWL, S((250, 350), (520, -50), (140, 182))],
    'S': [C((500, 560), (420, 636), (290, 650), (165, 590), (152, 470), (270, 385), (405, 320), (450, 205), (385, 98), (260, 68), (135, 90), (42, 178), w=(164, 146, 144, 152, 156, 160, 164, 158, 150, 144, 146, 164))],
    'T': [S((10, 636), (560, 656), (146, 156)), STEM(290)],
    'U': [C((112, 800), (112, 360), (160, 150), (300, 78), (440, 150), (490, 360), (494, 800), w=(178, 166, 158, 150, 158, 166, 176))],
    'V': [S((70, 790), (300, -60), (186, 136)), S((530, 790), (312, -60), (180, 136))],
    'W': [S((66, 790), (245, -60), (180, 128)), S((430, 700), (262, -60), (150, 124)), S((440, 700), (612, -60), (150, 124)), S((820, 790), (632, -60), (176, 128))],
    'X': [S((66, 790), (530, -60), (184, 168)), S((520, 790), (62, -60), (184, 164))],
    'Y': [S((54, 790), (300, 290), (186, 140)), S((550, 790), (312, 290), (182, 140)), S((300, 400), (294, -50), (150, 146))],
    'Z': [S((46, 636), (500, 652), (140, 152)), S((40, 72), (530, 86), (142, 156)), S((482, 690), (98, 40), (160, 160))],
    '0': [ring(280, 360, 262, 376, 126, 266, -7)],
    '1': [STEM(240), S((40, 500), (280, 700), (110, 150))],
    '2': [C((78, 500), (140, 620), (280, 652), (410, 580), (412, 440), (300, 290), (110, 90), w=(160, 148, 144, 158, 166, 160, 170)), S((50, 72), (510, 86), (142, 156))],
    '3': [C((58, 580), (180, 648), (330, 640), (405, 530), (340, 410), (200, 385), w=(160, 146, 148, 158, 140, 120)), C((200, 390), (370, 372), (440, 220), (350, 88), (210, 64), (40, 140), w=(120, 144, 168, 150, 144, 164))],
    '4': [S((400, 800), (60, 220), (160, 140)), S((20, 214), (570, 232), (126, 138)), STEM(400)],
    '5': [S((110, 636), (500, 654), (140, 152)), S((150, 690), (118, 350), (150, 140)), C((110, 372), (250, 432), (390, 390), (440, 245), (360, 98), (210, 64), (40, 140), w=(120, 136, 152, 168, 152, 144, 164))],
    '6': SIX,
    '7': [S((30, 636), (500, 654), (146, 156)), S((470, 700), (205, -60), (160, 174))],
    '8': [oval(285, 538, 206, 196, -5).difference(oval(288, 540, 86, 96, -6, 2.1)), oval(285, 212, 252, 226, -5).difference(oval(290, 210, 118, 122, -6, 2.1))],
    '9': turn(SIX, 285, 360),
    '!': [brush([(120, 800), (112, 262)], (210, 112), False), oval(114, 92, 92, 92, 6, 2.4)],
    '?': [C((70, 520), (140, 630), (270, 650), (390, 575), (385, 450), (270, 340), (255, 240), w=(160, 148, 144, 156, 160, 146, 136)), oval(252, 88, 88, 88, 6, 2.4)],
    '.': [oval(92, 84, 84, 84, 6, 2.4)],
    ',': [oval(96, 88, 84, 84, 6, 2.4), S((132, 92), (66, -110), (112, 56))],
    ':': [oval(92, 100, 84, 84, 6, 2.4), oval(96, 400, 84, 84, 6, 2.4)],
    "'": [brush([(80, 730), (66, 470)], (150, 70), False)],
    '-': [S((30, 300), (330, 314), (128, 136))],
    '+': [S((30, 340), (430, 354), (124, 130)), S((224, 140), (234, 556), (124, 130))],
    '/': [S((40, -60), (330, 800), (126, 150))],
    '%': [ring(150, 540, 150, 170, 52, 72), ring(560, 180, 150, 170, 52, 72), S((150, -40), (560, 770), (104, 120))],
    '$': [C((500, 540), (420, 606), (290, 620), (175, 566), (164, 466), (270, 385), (405, 322), (448, 222), (385, 128), (260, 98), (135, 118), (42, 196), w=(158, 140, 138, 146, 150, 154, 158, 152, 144, 138, 140, 158)), S((262, -70), (272, 790), (84, 90))],
}
# Sunset Rider's own: money and the like
G['×'] = [S((90, 150), (430, 560), (124, 124)), S((90, 560), (430, 150), (124, 124))]
G['('] = [C((300, 800), (175, 570), (132, 340), (175, 100), (300, -130), w=(136, 156, 166, 156, 136))]
G[')'] = [C((60, 800), (185, 570), (228, 340), (185, 100), (60, -130), w=(136, 156, 166, 156, 136))]
G['"'] = [brush([(80, 730), (66, 470)], (150, 70), False), brush([(270, 730), (256, 470)], (150, 70), False)]
G['€'] = [C((600, 548), (510, 628), (370, 640), (235, 540), (188, 360), (230, 170), (360, 80), (500, 92), (610, 190), w=(160, 146, 144, 154, 166, 154, 142, 146, 156)),
          S((10, 420), (420, 432), (104, 108)), S((10, 262), (390, 274), (104, 108))]
G['£'] = [C((480, 570), (420, 650), (300, 660), (205, 590), (195, 450), (225, 300), (205, 140), (120, 40), w=(150, 140, 140, 150, 162, 162, 152, 142)),
          S((40, 62), (530, 74), (140, 150)), S((50, 330), (410, 342), (112, 118))]
DEEP = set("Q,$()") # these go below the line


def cut(name, shapes):
    g = scale(unary_union([s.buffer(0) for s in shapes]), NARROW, 1, origin=(0, 0))
    k = (sum(map(ord, name)) * 37) % 100 / 100 - 0.5 # each its own tilt
    x0, _, x1, _ = g.bounds
    h = 30 * k + 58 # (their tops and feet cut on a steep slant up to the right, as the logo's: each a bit its own way)
    top, foot = CAP + (14 if name in 'COQGS0689$' else 0), -14 if name in 'COQGSUJ03568$' else 0
    if name in DEEP:
        foot, h = -124, 0
    if name in '()':
        top, foot, h = CAP + 110, -140, 0
    g = g.intersection(Polygon([(x0 - 9, foot - 0.4 * h), (x1 + 9, foot + 0.4 * h), (x1 + 9, top + h), (x0 - 9, top - h)]))
    # each set a little crooked, all leant forward (about its foot's middle, so it stays on the line)
    g = rotate(g, -2.6 * k, origin=((x0 + x1) / 2, 0))
    g = affine_transform(g, [1, LEAN, 0, 1, 0, 0])
    # corners: softened, in and out, rounder than the kit's (a fat cartoon letter has no sharp corner)
    # (crisp, as the logo's: the outer corners stay sharp, the inner ones only just eased)
    g = g.buffer(BOLD, join_style=2, mitre_limit=3).buffer(-3).buffer(3 + 7).buffer(-7).simplify(0.9)
    return g if g.geom_type == 'MultiPolygon' else type('M', (), {'geoms': [g], 'bounds': g.bounds})()


def main():
    glyphs, adv, cmap = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph()}, {'.notdef': (500, 0), 'space': (230, 0)}, {32: 'space', 160: 'space'}
    for ch, shapes in G.items():
        g, name = cut(ch, shapes), f'u{ord(ch):04X}'
        pen, dx = TTGlyphPen(None), 30 - g.bounds[0] - 0.5 * LEAN * CAP * 0.3
        for p in g.geoms:
            for i, r in enumerate([p.exterior, *p.interiors]):
                pts = [(round(x + dx), round(y)) for x, y in r.coords[:-1]]
                if (r.is_ccw) == (i == 0): # out: clockwise; in: the other way
                    pts.reverse()
                pen.moveTo(pts[0])
                for q in pts[1:]:
                    pen.lineTo(q)
                pen.closePath()
        glyphs[name] = pen.glyph()
        adv[name] = (round(g.bounds[2] - g.bounds[0] + 60 - LEAN * CAP * 0.3), round(30 - 0.5 * LEAN * CAP * 0.3))
        cmap[ord(ch)] = name
        if ch.isalpha():
            cmap[ord(ch.lower())] = name
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(adv)
    fb.setupHorizontalHeader(ascent=820, descent=-180)
    fb.setupNameTable({'familyName': 'RiderCard', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=820, sTypoDescender=-180, usWinAscent=860, usWinDescent=200, sCapHeight=CAP)
    fb.setupPost()
    fb.font.flavor = 'woff2'
    fb.save('src/fonts/rider-card.woff2')
    missing = set('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!,.') - set(G)
    assert not missing, missing
    print(len(G), 'glyphs')


if __name__ == '__main__':
    main()
