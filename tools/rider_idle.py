"""The rider's idle (public/img/rider/idle.webp, tools/art.py's) cut into the three pieces his idle moves: his legs (planted), his upper
body (with both arms, the helmet and the belt: it breathes and sways about the waist) and his head (it tilts about the neck, on the body).
Each a rigid piece: nothing in him bends. Run after tools/art.py (which writes art.json anew):

    uv run --with opencv-python-headless --with numpy python tools/rider_idle.py [preview.png]

Writes public/img/rider/idle_{legs,body,head}.webp and their places into public/img/art.json (design px, as the rest). Cuts are in the
picture's px (it's 2 × design): the head's along the middle of the jaw's outline (the neck and the shadow under the chin stay on the
body), the body's along the belt's lower outline, round the glove that holds the helmet and the hand on the hip. A piece behind keeps
the art for REACH px past its cut, under the one in front, so a seam never opens as they move (they move under a px there)."""
import json, sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
IMG = ROOT / 'public/img'
REACH = 12

HEAD = [(375, 268), (392, 280), (410, 290), (430, 294), (450, 292), (470, 285), (490, 274), (507, 262), (522, 254), (565, 246),
        (620, 200), (620, -10), (250, -10), (250, 230), (320, 246), (352, 258)]
BODY = [(-10, 838), (170, 832), (215, 816), (244, 792), (254, 762), (270, 753), (330, 753), (400, 753), (440, 753), (446, 770),
        (470, 796), (505, 802), (540, 806), (575, 801), (600, 790), (800, 790), (800, -10), (-10, -10)]

src = cv2.imread(str(IMG / 'rider/idle.webp'), cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
H, W = src.shape[:2]
rgb, alpha = src[..., 2::-1].copy(), src[..., 3]


def poly(pts):
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.round(np.array(pts, float) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    return m.astype(np.float32) / 255


def feather(m, s=0.8):
    return cv2.GaussianBlur(m, (0, 0), s)


def bleed(rgb, known):
    """every pixel the colour of the nearest known one (so nothing fringes when it's scaled or turned)"""
    _, lab = cv2.distanceTransformWithLabels((~known).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    at = np.zeros((lab.max() + 1, 2), int)
    ys, xs = np.nonzero(known)
    at[lab[ys, xs]] = np.stack([ys, xs], 1)
    src = at[lab]
    return rgb[src[..., 0], src[..., 1]]


def near(m, r):
    """within r px of where m is (m: 0…1)"""
    d = cv2.distanceTransform((m < 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    return np.clip(r + 0.5 - d, 0, 1)


rgb = bleed(rgb, alpha > 0.9)
head = feather(poly(HEAD))
body = feather(poly(BODY)) * (1 - head)
legs = 1 - head - body
# what's behind keeps the art a little way under what's in front of it: the body under the chin (round the neck only), the legs under
# the belt, the glove and the hand
neck = poly([(360, 240), (520, 240), (520, 310), (360, 310)])
body_all = np.maximum(body, head * near(body, REACH) * neck)
legs_all = np.maximum(legs, (body + head) * near(legs, REACH))
LAYERS = {'legs': legs_all, 'body': body_all, 'head': head}

man = json.load(open(IMG / 'art.json'))
bx, by = man['rider/idle']['box'][:2] # (design px; the picture's 2 px each)
full = {}
for name, m in LAYERS.items():
    a = alpha * np.clip(m, 0, 1)
    ys, xs = np.nonzero(a > 0.002)
    x0, y0, x1, y1 = int(max(0, xs.min() - 2)), int(max(0, ys.min() - 2)), int(min(W, xs.max() + 3)), int(min(H, ys.max() + 3))
    out = np.concatenate([rgb[y0:y1, x0:x1, ::-1], a[y0:y1, x0:x1, None]], 2)
    cv2.imwrite(str(IMG / f'rider/idle_{name}.webp'), np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 92])
    man[f'rider/idle_{name}'] = {'box': [round(bx + x0 / 2, 2), round(by + y0 / 2, 2), (x1 - x0) / 2, (y1 - y0) / 2], 'size': [x1 - x0, y1 - y0]}
    full[name] = a
text = json.dumps(man, separators=(',', ':')) # (made whole before the file's opened: a failure mustn't leave it half written)
(IMG / 'art.json').write_text(text)

# the check: the pieces stacked back to front, as they're drawn at rest, give the art back
comp, al = np.zeros((H, W, 3)), np.zeros((H, W))
for name in ('legs', 'body', 'head'):
    a = full[name][..., None]
    comp = comp * (1 - a) + rgb * a
    al = al * (1 - a[..., 0]) + a[..., 0]
solid = alpha > 0.95
off = 100 * ((np.abs(comp - rgb * alpha[..., None]).mean(2) > 24 / 255) & solid).sum() / solid.sum()
print(f'pieces stacked differ from the art on {off:.2f} % of it')
assert off < 0.5

if len(sys.argv) > 1: # the cuts over the art
    view = (rgb * alpha[..., None] + 0.35 * (1 - alpha[..., None])).copy()
    for pts, col in ((HEAD, (1, 0, 1)), (BODY, (0, 1, 0))):
        cs, _ = cv2.findContours((poly(pts) > 0.5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        cv2.drawContours(view, cs, -1, col, 1)
    cv2.imwrite(sys.argv[1], (view[..., ::-1] * 255).astype(np.uint8))
