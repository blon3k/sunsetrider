"""Builds the game's pictures (public/img) from the Figma exports in art/ (RIDER, NIQSP5C3DNxhmavEIZqSEv).

  uv run --with playwright --with opencv-python-headless --with numpy python tools/art.py

SVGs are rendered with the installed Chrome (tools/svg.py: Figma's PNG export of a frame bakes its white fill in, its SVG
doesn't), cached in art/render. Everything's placed in Figma's 1920 × 1080 px ("design px"); public/img/art.json says where
each picture goes (x, y, w, h in design px) and the scene draws it there, at whatever resolution the picture has.
"""
import asyncio, json, pathlib, sys
import cv2, numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
ART, CACHE, OUT = ROOT / 'art', ROOT / 'art/render', ROOT / 'public/img'
sys.path.insert(0, str(ROOT / 'tools'))
CACHE.mkdir(exist_ok=True)
OUT.mkdir(exist_ok=True)
MAN = {}

# ---------------------------------------------------------------- rendering svgs (cached)
async def _render(jobs):
    from playwright.async_api import async_playwright
    from svg import size
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        for src, k, out in jobs:
            w, h = size(pathlib.Path(src).read_text())
            pg = await b.new_page(viewport={'width': int(-(-w // 1)), 'height': int(-(-h // 1))}, device_scale_factor=k)
            await pg.goto(pathlib.Path(src).resolve().as_uri())
            await pg.wait_for_load_state('load')
            await pg.screenshot(path=str(out), omit_background=True, clip={'x': 0, 'y': 0, 'width': w, 'height': h})
            await pg.close()
            print('rendered', out.name)
        await b.close()

def svgs(jobs):
    """{name: (svg path, scale)} → {name: RGBA float image}, rendering what's not cached"""
    todo = []
    for name, (src, k) in jobs.items():
        out = CACHE / f'{name}@{k:g}.png'
        if not out.exists() or out.stat().st_mtime < (ROOT / src).stat().st_mtime: todo.append((str(ROOT / src), k, out))
    if todo: asyncio.run(_render(todo))
    return {name: read(CACHE / f'{name}@{k:g}.png') for name, (src, k) in jobs.items()}

def read(path):
    im = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if im.shape[2] == 3: im = np.dstack([im, np.full(im.shape[:2], 255, np.uint8)])
    return im.astype(np.float32) / 255

# ---------------------------------------------------------------- image helpers (straight alpha, BGRA float)
def pre(im): return np.concatenate([im[..., :3] * im[..., 3:], im[..., 3:]], 2)
def unpre(p): a = p[..., 3:]; return np.concatenate([np.where(a > 1e-4, p[..., :3] / np.maximum(a, 1e-4), 0), a], 2)
def resize(im, w, h):  # in premultiplied space, so edges don't darken
    interp = cv2.INTER_AREA if w < im.shape[1] else cv2.INTER_CUBIC
    return np.clip(unpre(cv2.resize(pre(im), (int(w), int(h)), interpolation=interp)), 0, 1)

def bleed(im):  # colour under the see-through edge: nearest solid pixel's, so scaled and turned it never fringes
    known = im[..., 3] > 0.5
    if known.all() or not known.any(): return im
    _, lab = cv2.distanceTransformWithLabels((~known).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    at = np.zeros((lab.max() + 1, 2), int); ys, xs = np.nonzero(known); at[lab[ys, xs]] = np.stack([ys, xs], 1)
    src = at[lab]; out = im.copy(); out[..., :3] = im[src[..., 0], src[..., 1], :3]; return out

def trim(im, pad=2):
    """crop to what's there (+ pad); returns the crop and its offset"""
    ys, xs = np.nonzero(im[..., 3] > 0.003)
    x0, y0 = max(0, xs.min() - pad), max(0, ys.min() - pad)
    x1, y1 = min(im.shape[1], xs.max() + 1 + pad), min(im.shape[0], ys.max() + 1 + pad)
    return im[y0:y1, x0:x1], x0, y0

def save(name, im, box=None, q=95, **extra):
    """public/img/<name>.webp; box: where it goes, design px [x, y, w, h]"""
    path = OUT / f'{name}.webp'
    path.parent.mkdir(parents=True, exist_ok=True)
    im = bleed(im)
    u8 = np.clip(im * 255 + 0.5, 0, 255).astype(np.uint8)
    cv2.imwrite(str(path), u8, [cv2.IMWRITE_WEBP_QUALITY, q if q < 100 else 101])
    MAN[name] = {'box': [round(float(v), 2) for v in box] if box else None, 'size': [im.shape[1], im.shape[0]], **extra}

def placed(name, im, scale, x, y, pad=2, q=95, **extra):
    """an image rendered at `scale` px per design px, whose (0, 0) is at design (x, y): trimmed and saved with its box"""
    c, ox, oy = trim(im, pad)
    save(name, c, [x + ox / scale, y + oy / scale, c.shape[1] / scale, c.shape[0] / scale], q, **extra)

def unwhite(im):
    """a Figma PNG export of a frame (white fill baked in): the white round the art taken out, its edge unblended"""
    rgb = im[..., :3]
    white = (rgb.min(2) > 0.985).astype(np.uint8)
    n, lab = cv2.connectedComponents(white)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    near = cv2.dilate(bg.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    a = np.where(bg, 0.0, 1.0)
    # the art's rim mixed with white: alpha from how far below white it is (its outline is dark)
    dark = 1 - rgb.min(2)
    rim = near & ~bg
    a = np.where(rim, np.clip(dark / 0.75, 0, 1), a)
    out = im.copy(); out[..., 3] = a
    out[..., :3] = np.where(rim[..., None] & (a[..., None] > 0.02), np.clip((rgb - (1 - a[..., None])) / np.maximum(a[..., None], 0.02), 0, 1), rgb)
    return out

def uncanvas(im, g=68 / 255, rim=3):
    """a Figma PNG export on its #444 canvas, the art's edge any colour (the tiles' rims are red, gold…): the grey round it taken out,
    and the rim's few px, mixed with it, unblended against the art's own colour just inside"""
    rgb = im[..., :3]
    flat = np.abs(rgb - g).max(2) < 0.03
    n, lab = cv2.connectedComponents(flat.astype(np.uint8))
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    near = (cv2.dilate(bg.astype(np.uint8), np.ones((2 * rim + 1, 2 * rim + 1), np.uint8)) > 0) & ~bg
    solid = ~bg & ~near
    _, idx = cv2.distanceTransformWithLabels((~solid).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(solid); at = np.zeros((idx.max() + 1, 2), int); at[idx[ys, xs]] = np.stack([ys, xs], 1)
    f = rgb[at[idx][..., 0], at[idx][..., 1]]  # the art's colour just inside
    d = f - g
    a = np.clip(((rgb - g) * d).sum(2) / np.maximum((d * d).sum(2), 1e-4), 0, 1)
    alpha = np.where(bg, 0.0, np.where(near, a, 1.0))
    out = im.copy(); out[..., 3] = alpha
    out[..., :3] = np.where(near[..., None], f, rgb)
    return out

def ungrey(im, g=68 / 255):
    """Figma frames on its #444 canvas: the art's outline is white, so the grey round it unblends against that"""
    rgb = im[..., :3]
    a = np.clip((rgb.mean(2) - g) / (1 - g), 0, 1)
    flat = np.abs(rgb - g).max(2) < 0.02
    n, lab = cv2.connectedComponents(flat.astype(np.uint8))
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    near = cv2.dilate(bg.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    alpha = np.where(bg, 0, np.where(near, a, 1.0))
    out = im.copy(); out[..., 3] = alpha
    out[..., :3] = np.where(near[..., None], np.clip((rgb - g * (1 - alpha[..., None])) / np.maximum(alpha[..., None], 0.02), 0, 1), rgb)
    return out

S = 2  # the big full-screen pictures: 3840 × 2160 (sharp up to a 4K screen)
BUSHES = json.load(open(ART / 'layers/bushes.json')) # (tools/bg_split.py: the bushes on the floor, out of the land, each its own piece)

# ================================================================ main screen
R = svgs({
    'land': ('art/layers/land.svg', S), 'rock': ('art/layers/rock.svg', S), 'rays': ('art/figma/main/rays.svg', 1),
    **{f'cloud_{k}': (f'art/layers/cloud_{k}.svg', S) for k in range(4)},
    **{k: (f'art/layers/{k}.svg', 2) for k in ['tuft_l1', 'tuft_l2', 'tuft_r1', 'tuft_r2']},
    **{k: (f'art/layers/{k}.svg', S) for k in BUSHES},
    'frame': ('art/figma/main/frame.svg', 2), 'drift': ('art/figma/main/drift.svg', 2), 'shadow_frame': ('art/figma/main/shadow_frame.svg', 1),
    'rider': ('art/figma/main/rider.svg', 2), 'tense': ('art/figma/extra/rider_tense.svg', 1), 'cheer': ('art/figma/extra/rider_cheer.svg', 1),
})
land = R['land']
def ground_fill(land):
    """the ground behind the bushes (they're pieces of their own now): Codex's repaint of each crop with the bushes' footprints
    magenta (generated_images/bushes, made from this render), lined up on the art round them, its shade matched at the seam,
    pasted only inside the footprints with a soft edge"""
    G = ART.parent / 'generated_images/bushes'
    if not (G / 'crops.json').exists(): return land
    hole = np.load(G / 'hole.npy'); out = land.copy()
    for n, (x0, y0, x1, y1) in json.load(open(G / 'crops.json')).items():
        gen = cv2.imread(str(G / f'{n}_out.png')).astype(np.float32) / 255 # (BGR, as the build's pictures are)
        gen = cv2.resize(gen, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
        art, h = land[y0:y1, x0:x1, :3], hole[y0:y1, x0:x1]
        # line it up: an affine fitted (ECC) on what it should have left alone
        g8, a8 = (cv2.cvtColor(v, cv2.COLOR_BGR2GRAY) for v in (gen, np.ascontiguousarray(art)))
        warp = np.eye(2, 3, dtype=np.float32)
        try:
            _, warp = cv2.findTransformECC(a8, g8, warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), (~h).astype(np.uint8), 5)
        except cv2.error: pass
        gen = cv2.warpAffine(gen, warp, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT)
        ring = (cv2.dilate(h.astype(np.uint8), np.ones((17, 17), np.uint8)) > 0) & ~h
        gen = np.clip(gen + (art[ring].mean(0) - gen[ring].mean(0)), 0, 1)
        m = cv2.GaussianBlur(cv2.dilate(h.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(np.float32), (0, 0), 2.5)[..., None]
        out[y0:y1, x0:x1, :3] = art * (1 - m) + gen * m
    return out
land = ground_fill(land)
save('bg/land', land[..., :], [0, 0, 1920, 1080], q=94)
for k in range(4): placed(f'bg/cloud_{k}', R[f'cloud_{k}'], S, 0, 0)
placed('bg/rock', R['rock'], S, 0, 466)
for k in BUSHES: placed(f'bg/{k}', R[k], S, 0, 0)
for k in ['tuft_l1', 'tuft_l2', 'tuft_r1', 'tuft_r2']: placed(f'bg/{k}', R[k], 2, 0, 466)
# the rays (path2208, overlay at 25 %): white, centred on its hub, turned in code
r = R['rays']; r[..., :3] = 1
save('bg/rays', resize(r, 768, 770), [976 - 524.5, 434 - 526.2, 1049, 1052.4], q=80)
# the board frame: Figma has it mirrored (its node at 1525,143 is flipped), matched on the screenshot at 432,143
placed('main/frame', R['frame'][:, ::-1], 2, 432, 143)
placed('main/drift', R['drift'], 2, 862, 377)
placed('main/shadow_frame', R['shadow_frame'], 1, 467 - (R['shadow_frame'].shape[1] - 1053) / 2, 770 - (R['shadow_frame'].shape[0] - 80) / 2)
plat = read(ART / 'figma/main/platform_raw1.png')
save('main/platform', resize(plat, 1562, 780), [1271, 861, 781, 390])

# the rider: idle (Figma's), and the poses the other art gives him (tense: anticipation; cheer: a big win). All three are drawn
# at one size (head, goggles and buckle measure the same: 1 px of the poses' art = 1 px of the idle's at 2x); they stand where
# his idle does: the boots' soles on the idle's, centred on them. His legs bend in them, so he's shorter: the scene swaps
# poses mid-jump
idle = R['rider']
placed('rider/idle', idle, 2, 1372, 164)
def boots(im):
    a = im[..., 3] > 0.5; ys, xs = np.nonzero(a); bot = ys.max(); m = ys > bot - 0.08 * (bot - ys.min())
    return xs[m].mean(), bot
def outline(im, r=6.0):
    """the idle's ink round a pose that hasn't one: pure black, r px (the idle's, measured: 6 px at 2x), round its silhouette, under it"""
    p = int(r) + 3
    im = np.pad(im, ((p, p), (p, p), (0, 0)))
    a = im[..., 3]
    d = cv2.distanceTransform((a <= 0.5).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    s = np.clip(r + 0.5 - d, 0, 1) * (1 - a)
    out = im.copy()
    out[..., 3] = a + s
    out[..., :3] = im[..., :3] * (a / np.maximum(a + s, 1e-6))[..., None]  # (over black)
    return out
bx0, by0 = boots(idle)
for pose in ['tense', 'cheer']:
    im = outline(R[pose])
    bx, by = boots(im)
    placed(f'rider/{pose}', im, 2, 1372 + (bx0 - bx) / 2, 164 + (by0 - by) / 2)

# ================================================================ symbols: the tiles (Figma 147 × 133) and what's on them
SYM = ART / 'figma/sym'
TILE = {'gas': 'tile_gas', 'helmet': 'tile_helmet', 'tire': 'tile_tire', 'trophy': 'tile_trophy', 'fs': 'tile_fs', 'fs_epic': 'tile_fs_epic'}
for k, f in TILE.items():
    save(f'sym/{f}', uncanvas(read(SYM / f'{f}.png')), [0, 0, 147, 133])  # 3x (Figma's #444 canvas in its corners taken out)
I = svgs({'gas': ('art/figma/sym/gas_icon.svg', 3), 'fs': ('art/figma/sym/fs_icon.svg', 3), 'fs_epic': ('art/figma/sym/fs_epic_icon.svg', 3),
          **{l: (f'art/figma/sym/{l}.svg', 3) for l in ['K', 'Q', 'J', '10']}})
def icon(name, im, x, y, w, h, cover=False):
    """the icon's picture into its Figma box (in the tile), at 3x; cover: cropped to fill it (object-cover)"""
    H, W = im.shape[:2]
    k = max(w * 3 / W, h * 3 / H) if cover else min(w * 3 / W, h * 3 / H)
    big = resize(im, W * k, H * k)
    ox, oy = x + (w - W * k / 3) / 2, y + (h - H * k / 3) / 2
    placed(f'sym/{name}', big, 3, ox, oy)
gas_hi = read(SYM / 'gas_r5.png')
icon('gas', gas_hi, -2, -3, 151.5, 139)
icon('helmet', read(SYM / 'helmet_icon_r1.png'), 6, -8, 143, 143)
icon('tire', read(SYM / 'tire_icon_r1.png'), 18, 9, 115, 115)
icon('trophy', read(SYM / 'trophy_icon_r1.png'), 8, 9, 135, 115, cover=True)
icon('fs', I['fs'], 14, 4, 120, 120)
icon('fs_epic', I['fs_epic'], 16, 6, 120, 120)
icon('A', read(SYM / 'A_r2.png'), 19, 12, 110, 110)
for l in ['K', 'Q', 'J', '10']: placed(f'sym/{l}', I[l], 3, 19, 12)

# the wild multiplier's digits (the designer's glossy ones, sunsetrider's wild/d*.webp) and the gold number font (259:5)
D = svgs({'digits': ('art/figma/extra/digits.svg', 1)})['digits']
a = (D[..., 3] > 0.2).astype(np.uint8)
n, lab, st, cen = cv2.connectedComponentsWithStats(cv2.dilate(a, np.ones((3, 3), np.uint8)))
blobs = sorted([i for i in range(1, n) if st[i, 4] > 150], key=lambda i: (st[i, 1] > 400, st[i, 0]))
names = list('0123456789') + ['x', 'comma', 'dot', 'plus', 'minus']
glyphs, top_row = {}, [i for i in blobs if st[i, 1] <= 400]
base = max(st[i, 1] + st[i, 3] for i in top_row)                   # the digits' baseline
for nm, i in zip(names, blobs):
    x, y, w, h = st[i, :4]
    g = D[max(0, y - 3):y + h + 3, max(0, x - 3):x + w + 3].copy()
    g[..., 3] *= lab[max(0, y - 3):y + h + 3, max(0, x - 3):x + w + 3] == i   # only this glyph (they lean into each other's boxes)
    save(f'font/{nm}', g, None, q=92, at=[int(x - 3), int(y - 3 - base)])
    glyphs[nm] = {'w': int(w), 'h': int(h), 'x': int(x), 'y': int(y - base)}
MAN['font/meta'] = {'box': None, 'glyphs': glyphs, 'cap': int(max(st[i, 3] for i in top_row))}

# S U N T E (Figma 119:2224, on the #444 canvas at 3x): the letters the bike collects
sec = read(ART / 'figma/letters/section.png')
for l, (x, y, w, h) in {'S': (97, 172, 160, 156), 'U': (257, 179, 154, 144), 'N': (441, 180, 156, 143), 'T': (609, 169, 178, 168), 'E': (806, 172, 164, 150)}.items():
    X, Y = round((x + 36) * 3), round((y + 36) * 3)   # (the section's frame sits 36 px into the export)
    crop = ungrey(sec[Y - 30:Y + h * 3 + 30, X - 30:X + w * 3 + 30])
    c, ox, oy = trim(crop)
    save(f'letters/{l}', c, [0, 0, c.shape[1] / 3, c.shape[0] / 3])

# the bike, from above (Figma BIKE: BODY 69:276 at 678,229, TIRE (the front: fork, bars, lamp) 69:15 at 730,159)
B = svgs({'body': ('art/figma/sym/bike_body.svg', 0.8), 'front': ('art/figma/sym/bike_tire.svg', 0.8)})
placed('bike/body', B['body'], 0.8, 678, 229)
placed('bike/front', B['front'], 0.8, 730, 159)

# ================================================================ the bonus screen (32:307)
# the emblem's dial, empty: Figma's has an 8 drawn in (its paths 4-29: outline, fill, shading), but the screen sets the spins' own number in it.
# And the emblem in layers, to move apart (path 0 is the whole emblem's black outline; the rest, by where each path is and its colour):
# the bolts out at the sides, the flags (with their poles' tops) above, the core (the dial's ring, the wheels, the plate) over both
def _emblem():
    import re, math
    src = (ART / 'figma/bonus/emblem.svg').read_text()
    paths = list(re.finditer(r'<path[^>]*/>', src))
    assert len(paths) == 452, 'emblem.svg changed: check which of its paths are the 8'
    def kind(i, p):
        if i == 0: return 'sil'
        n = list(map(float, re.findall(r'-?\d+\.?\d*(?:e-?\d+)?', re.search(r' d="([^"]*)"', p).group(1))))
        cx, cy = (min(n[0::2]) + max(n[0::2])) / 2, (min(n[1::2]) + max(n[1::2])) / 2
        rgb = [int(re.search(r'fill="#(\w+)"', p).group(1)[k:k + 2], 16) for k in (0, 2, 4)]
        if math.hypot(cx - 357, cy - 405) < 172 or cy > 470 or abs(cx - 357) < 45: return 'core'
        if cy < 365: return 'flags'
        import colorsys
        h, sat, _ = colorsys.rgb_to_hsv(*[c / 255 for c in rgb])
        return 'core' if (h < 0.05 or h > 0.9) and sat < 0.55 and cy > 450 else 'bolts'   # (the wheels' greyish-brown treads poke out among the bolts)
    kinds = [kind(i, m.group(0)) for i, m in enumerate(paths)]
    def write(name, keep):
        out, last = [], 0
        for i, m in enumerate(paths):
            out.append(src[last:m.start()]); last = m.end()
            if keep(i): out.append(m.group(0))
        out.append(src[last:]); text = ''.join(out); f = CACHE / f'emblem_{name}.svg'
        if not f.exists() or f.read_text() != text: f.write_text(text)
    no8 = lambda i: not 4 <= i < 30
    write('dial', no8)
    for k in ['sil', 'bolts', 'flags', 'core']: write(k, lambda i, k=k: no8(i) and kinds[i] == k)
_emblem()
BO = svgs({'wood': ('art/figma/bonus/frame.svg', 2), 'rider': ('art/figma/bonus/rider.svg', 2), 'emblem': ('art/render/emblem_dial.svg', 2),
           'title': ('art/figma/bonus/title.svg', 2), 'tyres_l': ('art/figma/bonus/tyres_l.svg', 2), 'tyres_r': ('art/figma/bonus/tyres_r.svg', 2)})
placed('bonus/frame', BO['wood'], 2, 402, 123)
placed('bonus/rider', BO['rider'], 2, 1438, 270)
save('bonus/platform', resize(plat, 1390, 694), [1356, 878, 695, 347])
# the emblem's layers, each the whole emblem's size (they stack in its box): the outline under each part, split by which part is nearest
EM = svgs({k: (f'art/render/emblem_{k}.svg', 2) for k in ['sil', 'bolts', 'flags', 'core']})
_, ex, ey = trim(BO['emblem']); eh, ew = trim(BO['emblem'])[0].shape[:2]
near = np.stack([cv2.distanceTransform((EM[k][..., 3] < 0.5).astype(np.uint8), cv2.DIST_L2, 5) for k in ['bolts', 'flags', 'core']])
near[2] -= 1.5   # (on a tie, the core's)
owner = near.argmin(0)
for i, k in enumerate(['bolts', 'flags', 'core']):
    sil = EM['sil'].copy(); sil[..., 3] *= owner == i
    a = EM[k][..., 3:]; im = np.concatenate([EM[k][..., :3] * a + sil[..., :3] * sil[..., 3:] * (1 - a), a + sil[..., 3:] * (1 - a)], 2)
    if k != 'flags':
        save(f'fs/emblem_{k}', unpre(im)[ey:ey + eh, ex:ex + ew], [626 + ex / 2, 9 + ey / 2, ew / 2, eh / 2])
        continue
    # the flags apart, so their cloth can wave: each one's pole (a band along it, with its outline, and its knob) stays put, the cloth goes
    # (emblem.svg units, ×2 in the render: the knob, the pole's foot)
    POLES = {'l': ((241, 122), (304, 250)), 'r': ((477, 122), (410, 250))}
    flags = unpre(im)
    for side, (top, foot) in POLES.items():
        pole = np.zeros(flags.shape[:2], np.uint8)
        cv2.line(pole, (top[0] * 2, top[1] * 2), (foot[0] * 2, foot[1] * 2 + 30), 255, 2 * 23 * 2)
        cv2.circle(pole, (top[0] * 2 - 4, top[1] * 2 - 6), 32 * 2, 255, -1)
        half = np.zeros(flags.shape[:2], np.float32); half[:, :714] = side == 'l'; half[:, 714:] = side == 'r'
        p = cv2.GaussianBlur(pole, (5, 5), 0).astype(np.float32) / 255 * half
        for part, m in (('pole', p), ('cloth', half * (1 - p))):
            out = flags.copy(); out[..., 3] *= m
            placed(f'fs/flag_{side}_{part}', out, 2, 626, 9)
for k, (x, y) in {'title': (678, 344), 'tyres_l': (-29, 493), 'tyres_r': (1341, 518)}.items(): placed(f'fs/{k}', BO[k], 2, x, y)
# the bonus board: #19070a, its wood's cracks (PATTERN WOOD 32:2698: one picture, four times, turned, at 25 %)
crack = read(ART / 'figma/bonus/wood_r1.png')
K = 2
bw, bh = 904, 547
board = np.zeros((bh * K, bw * K, 4), np.float32); board[..., :3] = np.array([0x0a, 0x07, 0x19]) / 255; board[..., 3] = 1
for (x, y, w, h, deg, top, hh) in [(1092.08, 459.23, 338.794, 330.915, -14.6, 7.74, 92.26), (736.65, 530.3, 338.794, 281.755, -0.92, 9.09, 108.36),
                                   (937, 116, 338.794, 330.915, -59.5, 7.74, 92.26), (436.15, 151.07, 434.621, 424.514, -14.6, 7.74, 92.26)]:
    # its box (w × h, the picture filling w and hh % of h from top %), turned about the box's middle; the outer box (x, y) holds it turned
    rad = np.radians(deg); W2 = abs(w * np.cos(rad)) + abs(h * np.sin(rad)); H2 = abs(w * np.sin(rad)) + abs(h * np.cos(rad))
    cx, cy = x + W2 / 2 - 527, y + H2 / 2 - 235
    pic = resize(crack, w * K, h * hh / 100 * K)
    canvas = np.zeros((int(h * K), int(w * K), 4), np.float32)
    o = int(h * top / 100 * K); ph = min(pic.shape[0], canvas.shape[0] - o); canvas[o:o + ph] = pic[:ph]
    M = cv2.getRotationMatrix2D((w * K / 2, h * K / 2), -deg, 1); M[:, 2] += (cx * K - w * K / 2, cy * K - h * K / 2)
    p = cv2.warpAffine(pre(canvas), M, (bw * K, bh * K), flags=cv2.INTER_LINEAR)
    al = p[..., 3:] * 0.25
    board[..., :3] = board[..., :3] * (1 - al) + (p[..., :3] / np.maximum(p[..., 3:], 1e-4)) * al
save('bonus/board', board, [527, 235, bw, bh], q=88)

# ================================================================ the welcome (4:1693): HTML, its pictures straight
W = ART / 'figma/welcome'
WR = svgs({'logo': ('art/figma/welcome/logo.svg', 2), 'stone_fs': ('art/figma/welcome/stone_fs.svg', 2), 'flag': ('art/figma/welcome/flag_ride.svg', 2),
           'bike': ('art/figma/welcome/bike.svg', 2), 'fs_emblem': ('art/figma/bonus/fs_emblem.svg', 2)})
def straight(name, im, q=90): save(name, im, None, q)
straight('welcome/logo', WR['logo'])
straight('welcome/stone_fs', WR['stone_fs'])
def stone_clean():
    """max and ride's stone, without the description Figma baked into it (Sora: the page sets it in our own font): Codex's repaint
    (generated_images/welcome/stone_out.png) lined up on the art, taken only over the words' band, feathered"""
    st = read(W / 'stone_ride.png'); H, Wd = st.shape[:2]
    gen = cv2.resize(read(ART.parent / 'generated_images/welcome/stone_out.png'), (Wd, H), interpolation=cv2.INTER_AREA)
    band = np.zeros((H, Wd), np.float32); band[770:940, 150:830] = 1
    warp = np.eye(2, 3, dtype=np.float32)
    try:
        g8, a8 = (cv2.cvtColor(np.ascontiguousarray(v[..., :3]), cv2.COLOR_BGR2GRAY) for v in (gen, st))
        _, warp = cv2.findTransformECC(a8, g8, warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), (1 - band).astype(np.uint8), 5)
    except cv2.error: pass
    gen = cv2.warpAffine(gen, warp, (Wd, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT)
    m = cv2.GaussianBlur(band, (0, 0), 8)[..., None]
    out = st.copy(); out[..., :3] = st[..., :3] * (1 - m) + gen[..., :3] * m
    return out
def keyed(path):
    """a Codex picture on flat magenta: the magenta keyed out (no spill), trimmed"""
    im = read(path); bgr = im[..., :3]
    k = np.minimum(bgr[..., 0], bgr[..., 2]) - bgr[..., 1]                 # (BGR: magenta is blue and red, no green)
    a = 1 - np.clip((k - 0.3) / 0.4, 0, 1)
    rgb = bgr.copy(); soft = a < 0.98                                         # despill the soft edge: no pink fringe
    rgb[..., 0] = np.where(soft, np.minimum(rgb[..., 0], rgb[..., 1]), rgb[..., 0])
    rgb[..., 2] = np.where(soft, np.minimum(rgb[..., 2], np.maximum(rgb[..., 1] * 1.6, 0.4)), rgb[..., 2])
    out = np.dstack([rgb, a]); ys, xs = np.nonzero(a > 0.02)
    return out[max(0, ys.min() - 4):ys.max() + 5, max(0, xs.min() - 4):xs.max() + 5]
straight('welcome/stone', unwhite(stone_clean()))   # (max and ride's are the same stone)
# the max win, in the designer's glossy 3D gold (max_r1 said 67,000x: Codex redrew it with the game's cap, 25,069x)
mx = keyed(ART.parent / 'generated_images/welcome/max_out.png')
straight('welcome/maxwin', resize(mx, 1000, round(1000 * mx.shape[0] / mx.shape[1])))
straight('welcome/flag', WR['flag'])
straight('welcome/bike', WR['bike'])
straight('welcome/fs', WR['fs_emblem'])
straight('welcome/epic', resize(read(W / 'fs_r5.png'), 414, 378))
straight('welcome/rays', resize(r, 768, 770), q=80)

# win screens' glows (Ellipse 85: the tier's colour, blurred 125, plus-lighter at 10 %): small, they're soft
G = svgs({k: (f'art/figma/win/glow_{k}.svg', 0.25) for k in ['small', 'big', 'super', 'epic']} | {'max1': ('art/figma/win/glow_max1.svg', 0.25), 'max2': ('art/figma/win/glow_max2.svg', 0.25)})
for k, im in G.items(): straight(f'win/glow_{k}', im, q=85)

json.dump(MAN, open(OUT / 'art.json', 'w'), separators=(',', ':'))
# (then tools/rider_idle.py: it cuts the rider's idle into the pieces his idle moves, and adds them here)
print(len(MAN), 'pictures;', sum(f.stat().st_size for f in OUT.rglob('*.webp')) // 1024, 'KB')
