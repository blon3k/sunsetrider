"""Split the vectorised desert (Figma BG 104:7750) into layers that move on their own:
  land.svg    everything but the clouds, the shine and the overlay (those are drawn in code)
  cloud_N.svg each cloud bank (overlapping cloud paths, grouped)
and the foreground rocks' grass tufts out of ROCK (rock.svg). Paths are picked by their box (tools/svgboxes.py) and colour.
  python3 tools/bg_split.py   (then tools/svg.py renders them)"""
import json, re, colorsys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'art/layers'
SRC = (ROOT / 'art/figma/extra/bg_clean.svg').read_text()
B = json.load(open(ROOT / 'art/layers/bgboxes.json'))

def hsv(f):
    r, g, b = [int(f[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return colorsys.rgb_to_hsv(r, g, b)

def is_cliff(x):  # the mesas' lit faces at the sides share the clouds' colours
    cx, cy = x['x'] + x['w'] / 2, x['y'] + x['h'] / 2
    return (cx < 330 and cy > 85) or (cx > 1750 and cy > 55)

def is_cloud(x):  # drawn after the purple sky (833), wholly in the sky band, light, and not a cliff
    return x['i'] > 833 and x['y'] + x['h'] <= 335 and hsv(x['fill'])[2] > 0.68 and not is_cliff(x)

clouds = [x for x in B if is_cloud(x)]
# cloud banks, by where each path's middle is: they overlap into one sheet, so they're cut across it
EDGES = [0, 560, 1000, 1450, 1921]
banks = [{x['i'] for x in clouds if a <= x['x'] + x['w'] / 2 < b} for a, b in zip(EDGES, EDGES[1:])]
cloud_ix = set().union(*banks)
def strip_extras(s):
    s = s.replace('<rect width="1920" height="1080" fill="white"/>', '', 1)                 # the frame's white fill (not the clip's)
    s = re.sub(r'<rect id="FOREGROUND OVERLAY"[^>]*/>', '', s)
    s = re.sub(r'<g id="SHINE_SUN"[^>]*>.*?</g>', '', s, flags=re.S)
    return s

def write(keep, out, src=SRC):
    n = -1
    def rep(m):
        nonlocal n
        n += 1
        return m.group(0) if keep(n) else ''
    (OUT / out).write_text(strip_extras(re.sub(r'<path[^>]*/>', rep, src)))

write(lambda i: i not in cloud_ix, 'land.svg')
meta = []
for k, bank in enumerate(banks):
    write(lambda i, b=bank: i in b, f'cloud_{k}.svg')
    xs = [x for x in clouds if x['i'] in bank]
    meta.append([min(x['x'] for x in xs), min(x['y'] for x in xs), max(x['x'] + x['w'] for x in xs), max(x['y'] + x['h'] for x in xs), len(bank)])
json.dump(meta, open(OUT / 'clouds.json', 'w'))
print(len(banks), 'banks:', [m[4] for m in meta])

# ---- the foreground rocks' grass tufts (ROCK 2:2008, at 0,466): each tuft its own piece, swaying from its root
RB = json.load(open(ROOT / 'art/layers/rockboxes.json'))
RSRC = (ROOT / 'art/figma/main/rock.svg').read_text()
TUFTS = {'tuft_l1': (0, 430, 85, 535), 'tuft_l2': (0, 570, 70, 628), 'tuft_r1': (1865, 428, 1920, 506), 'tuft_r2': (1786, 558, 1852, 607)}
def grassy(x):
    h, s, v = hsv(x['fill'])
    return 0.07 < h < 0.2
tuft_of = {}
for x in RB:
    for k, (a, b, c, d) in TUFTS.items():
        if grassy(x) and x['x'] >= a and x['y'] >= b and x['x'] + x['w'] <= c and x['y'] + x['h'] <= d: tuft_of[x['i']] = k
write(lambda i: i not in tuft_of, 'rock.svg', RSRC)
for k in TUFTS: write(lambda i, k=k: tuft_of.get(i) == k, f'{k}.svg', RSRC)
print('tufts', {k: sum(v == k for v in tuft_of.values()) for k in TUFTS})

# ---- the bushes on the desert floor: each its own piece, out of the land, so it can bend in the wind. A bush is the paths wholly
# inside its box (design px) in the bushes' own browns and ochres (the floor round them is reds); the land under them is whole
BUSHES = {'b1': (0, 500, 62, 558), 'b2': (55, 485, 98, 522), 'b3': (205, 520, 272, 572), 'b4': (268, 560, 358, 628), 'b5': (368, 548, 408, 582),
          'b6': (432, 555, 497, 597), 'b7': (548, 556, 612, 603), 'b8': (0, 612, 102, 722), 'b9': (150, 780, 205, 812), 'b10': (222, 800, 242, 822),
          'b11': (1305, 555, 1378, 607), 'b12': (1502, 555, 1598, 618), 'b13': (1598, 556, 1658, 598), 'b14': (1772, 510, 1872, 582),
          'b15': (1822, 612, 1920, 722), 'b16': (1835, 810, 1885, 842)}
LEAF = {'#35201C', '#3A1A1D', '#4B2A24', '#513126', '#5D3424', '#613522', '#783C1F', '#854216', '#984814', '#A4500E', '#B55413', '#BF5819',
        '#F6711A', '#FC7726', '#FC8D3E'}
def inside(x, a, b, c, d, m=3):  # how much of the path's box is in the bush's (grown m)
    w = max(0, min(x['x'] + x['w'], c + m) - max(x['x'], a - m)); h = max(0, min(x['y'] + x['h'], d + m) - max(x['y'], b - m))
    return w * h / max(1e-6, x['w'] * x['h'])
bush_of = {}
for x in B:
    for k, (a, b, c, d) in BUSHES.items():
        # its leaves; and the shapes it's drawn on (its shadow side, its lit rim: any colour), when they're the bush's own size
        if x['i'] > 0 and x['i'] not in cloud_ix and (x['fill'] in LEAF and inside(x, a, b, c, d) == 1 or inside(x, a, b, c, d) > 0.8 and x['w'] * x['h'] < 0.6 * (c - a) * (d - b)):
            bush_of[x['i']] = k
write(lambda i: i not in cloud_ix and i not in bush_of, 'land.svg')
for k in BUSHES: write(lambda i, k=k: bush_of.get(i) == k, f'{k}.svg')
json.dump(BUSHES, open(OUT / 'bushes.json', 'w'))
print('bushes', {k: sum(v == k for v in bush_of.values()) for k in BUSHES})
