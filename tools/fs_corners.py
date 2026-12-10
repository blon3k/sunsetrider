"""The bonus intro's tyre piles (public/img/fs/tyres_{l,r}.webp) cut into what moves on its own (FreeSpins.svelte animates them):

    uv run --with opencv-python-headless --with numpy python tools/fs_corners.py [preview_dir]

- bolts: each its own layer, drawn BEHIND the pile (the pile's base has them taken out): they never move, only flicker, with a glow behind
  that only ever grows, so nothing's ever uncovered. Ownership by colour inside a rough polygon (bolt orange/yellow and the ink round it).
- flag end: the part of the checkered flag hanging off the pile, a rigid piece turning about the fold it hangs from. It only ever swings
  one way from where it's drawn, the way that takes it further over the tyres, so what it uncovers is air (and the pile's soft shadow),
  which the base fills from round it; along the fold the base keeps the art, under the piece, so no gap opens there.
- dust: the cloud at the pile's foot (and its pebbles), drawn OVER the pile and only ever grown about its foot, so the base keeps it.
- pebbles (the left pile's two over the air): taken out of the base (filled from round them), they bob.
- rim: the front wheel's orange rim and spokes, a mask for a light sweep (it moves nothing).

Writes public/img/fs/corner_{l,r}_<piece>.webp and src/fs-corners.json ({side: {piece: [x, y, w, h], pivots}} in the art's px; FreeSpins
draws the art at half that). Checks that the pieces stacked at rest give the art back."""
import json, sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
FS = ROOT / 'public/img/fs'

SIDES = {
    'l': {
        'bolts': [[(15, 55), (300, 55), (300, 330), (190, 345), (110, 352), (96, 420), (84, 500), (70, 560), (40, 600), (10, 600)],
                  [(735, 975), (1165, 975), (1165, 1160), (905, 1160), (870, 1080), (790, 1060), (760, 1040)]],
        'flag': [(553, 722), (612, 714), (680, 706), (684, 760), (650, 820), (612, 880), (580, 880), (572, 830), (562, 780)],
        'fold': [(553, 722), (680, 706)], 'swing': 1, # (which way's over the tyres: + turns clockwise on screen)
        'dust': [(582, 895), (690, 895), (735, 955), (800, 1010), (885, 1050), (912, 1100), (900, 1165), (585, 1165), (572, 1000)],
        'pebbles': [(680, 920, 13), (711, 948, 20)],
        'rim': (414, 913, 118, 148, -12),
    },
    'r': {
        'bolts': [[(925, 55), (1195, 55), (1195, 300), (1130, 300), (1060, 300), (985, 300), (935, 285)],
                  [(0, 905), (292, 905), (286, 965), (240, 1012), (205, 1060), (165, 1115), (0, 1125)]],
        'flag': [(578, 636), (578, 790), (520, 800), (470, 822), (446, 838), (410, 842), (412, 812), (450, 770), (500, 720), (545, 680)],
        'fold': [(578, 636), (578, 790)], 'swing': 1,
        'dust': [(450, 1030), (560, 1030), (640, 995), (770, 995), (870, 1000), (875, 1080), (850, 1130), (450, 1130)],
        'pebbles': [],
        'rim': (716, 857, 128, 156, -8),
    },
}
SWING = 3.2 # its most (°), FreeSpins' too


def poly(pts, H, W):
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.round(np.array(pts, float) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    return m.astype(np.float32) / 255


def grow(m, r):
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * abs(r) + 1,) * 2)
    return (cv2.dilate if r > 0 else cv2.erode)(m, k)


def bleed(rgb, known):
    _, lab = cv2.distanceTransformWithLabels((~known).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    at = np.zeros((lab.max() + 1, 2), int)
    ys, xs = np.nonzero(known)
    at[lab[ys, xs]] = np.stack([ys, xs], 1)
    s = at[lab]
    return rgb[s[..., 0], s[..., 1]]


def fill(rgb, a, hole, unknown=None):
    """what's under a hole (air, the soft shadow, a little of what's round it), from round it (never from what's in `unknown`, which
    takes in the hole): premultiplied, so it fades with the air"""
    k = (np.maximum(hole, unknown if unknown is not None else 0) > 0.02).astype(np.uint8) * 255
    h = (hole > 0.02).astype(np.uint8) * 255
    pre = (np.concatenate([rgb * a[..., None], a[..., None]], 2) * 255 + 0.5).astype(np.uint8)
    out = np.dstack([cv2.inpaint(np.ascontiguousarray(pre[..., i]), k, 7, cv2.INPAINT_TELEA) for i in range(4)]).astype(np.float32) / 255
    na = out[..., 3]
    nrgb = np.clip(out[..., :3] / np.maximum(na, 1e-3)[..., None], 0, 1)
    return np.where(h[..., None] > 0, nrgb, rgb), np.where(h > 0, na, a)


def side(s, cfg, preview):
    src = cv2.imread(str(FS / f'tyres_{s}.webp'), cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
    H, W = src.shape[:2]
    rgb, A = bleed(src[..., 2::-1].copy(), src[..., 3] > 0.9), src[..., 3]
    hsv = cv2.cvtColor((rgb * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    hue, sat, val = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
    ink = (val < 0.3).astype(np.float32)
    P = lambda pts: poly(pts, H, W)
    out, boxes = {}, {}

    # bolts: their bright orange/yellow, and the ink within 5 px of it
    bolt_col = ((sat > 0.6) & (val > 0.35) & (hue > 3) & (hue < 60)).astype(np.float32)
    lit = ((val > 0.6) & (hue > 15) & (hue < 65)).astype(np.float32) # (its pale highlight streaks)
    bolts = []
    for pts in cfg['bolts']:
        reg = P(pts)
        own = grow(bolt_col * (reg > 0.5), 1)
        own = np.maximum(own, lit * grow(own, 4))
        own = np.maximum(own, ink * grow(own, 6))
        # the largest blob of it (stray specks of other things go back)
        n, lab, st, _ = cv2.connectedComponentsWithStats((own > 0.5).astype(np.uint8))
        if n > 1: own = own * grow((lab == 1 + np.argmax(st[1:, 4])).astype(np.float32), 2)
        bolts.append(cv2.GaussianBlur(own * reg, (0, 0), 0.7))
    bolt = np.clip(sum(bolts), 0, 1)

    # the flag's end, about the middle of its fold
    flag = cv2.GaussianBlur(P(cfg['flag']), (0, 0), 0.8)
    (fx0, fy0), (fx1, fy1) = cfg['fold']
    pivot = ((fx0 + fx1) / 2, (fy0 + fy1) / 2)
    # dust: its pale puffs and their warm outlines, inside its region
    reg = P(cfg['dust'])
    pale = ((val > 0.6) & (sat < 0.75) & (hue > 15) & (hue < 50)).astype(np.float32)
    dust = cv2.GaussianBlur(np.maximum(pale, (val > 0.5) * (hue > 20) * (hue < 50) * grow(pale, 4)) * (reg > 0.5), (0, 0), 0.7)
    dust = grow(dust, 1) * reg
    pebbles = [cv2.GaussianBlur(P([(x + r * np.cos(t), y + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 40)]), (0, 0), 0.7) for x, y, r in cfg['pebbles']]

    # the base: the art without the bolts (they're behind it) and without what moves over air (filled from round it)
    a = A * (1 - bolt)
    hole = np.zeros((H, W), np.float32)
    # the flag end's hole: only where turning it uncovers (not along the fold, nor where it's over the tyres)
    d_fold = np.abs((fx1 - fx0) * (np.arange(H)[:, None] - fy0) - (fy1 - fy0) * (np.arange(W)[None] - fx0)) / np.hypot(fx1 - fx0, fy1 - fy0)
    hole = np.maximum(hole, (flag > 0.5) * (d_fold > 14))
    for p in pebbles: hole = np.maximum(hole, grow(p, 3))
    brgb, ba = fill(rgb, a, grow(hole, 2), grow((flag > 0.02).astype(np.float32), 3))
    # (inside the flag's own hole, keep the art where the flag lies on the tyres: the piece covers it, and only uncovers air)
    out['base'] = (brgb, ba)
    out['flag'] = (rgb, A * flag)
    out['dust'] = (rgb, A * dust)
    for i, p in enumerate(pebbles): out[f'pebble{i}'] = (rgb, A * p)
    for i, b in enumerate(bolts): out[f'bolt{i}'] = (rgb, A * b)
    # the rim: its orange in an ellipse, for the sweep's mask
    cx, cy, rx, ry, rot = cfg['rim']
    ell = np.zeros((H, W), np.uint8)
    cv2.ellipse(ell, (cx, cy), (rx, ry), rot, 0, 360, 255, -1, cv2.LINE_AA)
    rim = (ell / 255.0) * ((sat > 0.5) & (val > 0.55) & (hue > 15) & (hue < 50))
    out['rim'] = (np.ones_like(rgb), A * cv2.GaussianBlur(rim.astype(np.float32), (0, 0), 0.8))

    man = {}
    for name, (c, al) in out.items():
        ys, xs = np.nonzero(al > 0.003)
        x0, y0, x1, y1 = int(max(0, xs.min() - 2)), int(max(0, ys.min() - 2)), int(min(W, xs.max() + 3)), int(min(H, ys.max() + 3))
        img = np.concatenate([c[y0:y1, x0:x1, ::-1], al[y0:y1, x0:x1, None]], 2)
        cv2.imwrite(str(FS / f'corner_{s}_{name}.webp'), np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])
        man[name] = [x0, y0, x1 - x0, y1 - y0]
    man['size'] = [W, H]
    man['pivot'] = [round(pivot[0], 1), round(pivot[1], 1)]
    man['swing'] = cfg['swing'] * SWING
    man['dustFoot'] = [round(float(np.nonzero(dust.max(0) > 0.5)[0].mean()), 1), float(np.nonzero(dust.max(1) > 0.5)[0].max())]
    man['pebbles'] = [[x, y] for x, y, _ in cfg['pebbles']]

    # the check: at rest, bolts, base, flag end, pebbles, dust give the art back
    comp, ca = np.zeros((H, W, 3)), np.zeros((H, W))
    for name in [f'bolt{i}' for i in range(len(bolts))] + ['base', 'flag'] + [f'pebble{i}' for i in range(len(pebbles))] + ['dust']:
        c, al = out[name]
        comp = comp * (1 - al[..., None]) + c * al[..., None]
        ca = ca * (1 - al) + al
    solid = A > 0.95
    off = 100 * ((np.abs(comp - rgb * A[..., None]).mean(2) > 24 / 255) & solid).sum() / solid.sum()
    print(f'{s}: pieces stacked differ from the art on {off:.2f} %')
    assert off < 0.5, off

    if preview:
        view = (rgb * A[..., None] + 0.3 * (1 - A[..., None]))
        tint = {'bolt': (0.2, 0.4, 1), 'flag': (1, 0, 1), 'dust': (0, 1, 1), 'pebble': (1, 1, 0), 'rim': (0, 1, 0)}
        for name, (c, al) in out.items():
            k = next((v for key, v in tint.items() if name.startswith(key)), None)
            if k is None: continue
            view = view * (1 - 0.45 * al[..., None]) + 0.45 * al[..., None] * np.array(k)
        bview = brgb * ba[..., None] + 0.3 * (1 - ba[..., None])
        cv2.imwrite(str(Path(preview) / f'corner_{s}.png'), (np.concatenate([view, bview], 1)[..., ::-1] * 255).astype(np.uint8))
    return man


man = {s: side(s, cfg, sys.argv[1] if len(sys.argv) > 1 else None) for s, cfg in SIDES.items()}
(ROOT / 'src/fs-corners.json').write_text(json.dumps(man, separators=(',', ':')))
