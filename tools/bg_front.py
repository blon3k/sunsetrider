"""The cacti, cut out of the land so they can sway (each its own piece; the land under them the vector's own ground, the cactus taken
out of it), then our land's front: everything of public/img/bg/land.webp that stands in front of the sky (the mesas, the cliffs, the horizon's glow),
the sky cut away, so sunsetrider's Spine clouds (public/spine/desert, backdrop.js) drift behind the mountains: the land, the clouds, then
this over them. Only its top (to FOOT: the clouds never come lower) is kept.

The sky's paths, from the vector (art/figma/extra/bg_clean.svg; their boxes in art/layers/bgboxes.json): the base fill (0), the purple
band (833), the sun (1727), and after the band whatever's not a cliff and either ends above y 330 (the sky's streaks) or ends above y 385
in the sky's light oranges and yellows (its glow). The rest is rendered as an alpha mask and laid on the land as built (bushes out).

    uv run --with playwright --with opencv-python-headless --with numpy python tools/bg_front.py   (after tools/art.py)"""
import colorsys, json, re, subprocess, sys, tempfile
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
IMG = ROOT / 'public/img'
FOOT = 560 # design px
SRC = (ROOT / 'art/figma/extra/bg_clean.svg').read_text()
B = {x['i']: x for x in json.load(open(ROOT / 'art/layers/bgboxes.json'))}
# a stray arc of the sun's outline, left over the horizon (design px): cleared
STRAY = [(1030, 318, 1100, 392)]


def hsv(f):
    return colorsys.rgb_to_hsv(*[int(f[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def is_cliff(x): # (as bg_split's: the lit faces of the mesas at the sides)
    cx, cy = x['x'] + x['w'] / 2, x['y'] + x['h'] / 2
    return (cx < 330 and cy > 85) or (cx > 1750 and cy > 55)


def sky(x):
    if x['i'] in (0, 833, 1727): return True
    if x['i'] < 833 or is_cliff(x): return False
    h, s, v = hsv(x['fill'])
    bottom = x['y'] + x['h']
    return bottom <= 330 or (bottom <= 385 and 0.02 < h < 0.17 and v > 0.85)


SKY = {i for i, x in B.items() if sky(x)}
# the cacti: each the run of paths it's drawn as (its dark silhouette first), and the point it stands on (design px)
CACTI = {'cactus_0': (range(1519, 1543), (191, 566)), 'cactus_1': (range(1, 19), (418, 586)), 'cactus_2': (range(1316, 1326), (1681, 587))}
ALL_CACTI = {i for r, _ in CACTI.values() for i in r}


def svg_of(keep):
    """SRC with only the paths keep(i) says, its frame's fills and the code-drawn overlays out"""
    n = -1
    def rep(m):
        nonlocal n
        n += 1
        return m.group(0) if keep(n) else ''
    s = re.sub(r'<path[^>]*/>', rep, SRC)
    s = s.replace('<rect width="1920" height="1080" fill="white"/>', '', 1)
    s = re.sub(r'<rect id="FOREGROUND OVERLAY"[^>]*/>', '', s)
    return re.sub(r'<g id="SHINE_SUN"[^>]*>.*?</g>', '', s, flags=re.S)


land = cv2.imread(str(IMG / 'bg/land.webp'), cv2.IMREAD_UNCHANGED)
H, W = land.shape[:2]
S = W / 1920
if land.shape[2] == 3: land = np.dstack([land, np.full((H, W), 255, np.uint8)])
jobs = {'front': svg_of(lambda i: i not in SKY), 'bare': svg_of(lambda i: i not in ALL_CACTI), 'full': svg_of(lambda i: True)}
for k, (r, _) in CACTI.items():
    jobs[k] = svg_of(lambda i, r=r: i in r)
    jobs[f'{k}_over'] = svg_of(lambda i, r=r: i > r[-1] and i not in SKY) # (what's drawn after it, over it)
with tempfile.TemporaryDirectory() as tmp:
    args = []
    for k, v in jobs.items():
        (Path(tmp) / f'{k}.svg').write_text(v)
        args += [f'{tmp}/{k}.svg', f'{tmp}/{k}.png']
    subprocess.run([sys.executable, str(ROOT / 'tools/svg.py'), str(S), *args], check=True, stdout=subprocess.DEVNULL)
    def rgba(f):
        im = cv2.imread(f, cv2.IMREAD_UNCHANGED)
        return im if im.shape[2] == 4 else np.dstack([im, np.full(im.shape[:2], 255, np.uint8)]) # (an opaque render comes back without alpha)
    R = {k: cv2.resize(rgba(f'{tmp}/{k}.png'), (W, H), interpolation=cv2.INTER_AREA) for k in jobs}

# each cactus: its paths' coverage less what's drawn over it, in the land's own colours; the land under it, the vector without it
man = json.load(open(IMG / 'art.json'))
under = np.zeros((H, W), np.float32)
for k, (r, foot) in CACTI.items():
    a = (R[k][..., 3] / 255.0) * (1 - R[f'{k}_over'][..., 3] / 255.0)
    under = np.maximum(under, a)
    ys, xs = np.nonzero(a > 0.01)
    x0, y0, x1, y1 = xs.min() - 2, ys.min() - 2, xs.max() + 3, ys.max() + 3
    piece = R['full'][y0:y1, x0:x1].copy() # (the vector's: the land as built has them out, after a first run)
    piece[..., 3] = (piece[..., 3] * a[y0:y1, x0:x1]).astype(np.uint8)
    cv2.imwrite(str(IMG / f'bg/{k}.webp'), piece, [cv2.IMWRITE_WEBP_QUALITY, 92])
    man[f'bg/{k}'] = {'box': [round(x0 / S, 2), round(y0 / S, 2), (x1 - x0) / S, (y1 - y0) / S], 'size': [int(x1 - x0), int(y1 - y0)], 'foot': list(foot)}
grow = cv2.GaussianBlur(cv2.dilate((under > 0.01).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1.2)[..., None]
bare = R['bare'].astype(np.float32)
land = (land.astype(np.float32) * (1 - grow) + bare * grow).astype(np.uint8)
cv2.imwrite(str(IMG / 'bg/land.webp'), land, [cv2.IMWRITE_WEBP_QUALITY, 94])
mask = R['front'][..., 3]
for x0, y0, x1, y1 in STRAY: mask[int(y0 * S):int(y1 * S), int(x0 * S):int(x1 * S)] = 0
out = land.copy()
if out.shape[2] == 3: out = np.dstack([out, np.full((H, W), 255, np.uint8)])
out[..., 3] = (out[..., 3].astype(np.float32) * mask / 255).astype(np.uint8)
out = out[:int(FOOT * S)]
cv2.imwrite(str(IMG / 'bg/front.webp'), out, [cv2.IMWRITE_WEBP_QUALITY, 92])
man['bg/front'] = {'box': [0, 0, 1920, FOOT], 'size': [W, int(FOOT * S)]}
text = json.dumps(man, separators=(',', ':'))
(IMG / 'art.json').write_text(text)
print('bg/front', out.shape, f'{len(SKY)} sky paths')
