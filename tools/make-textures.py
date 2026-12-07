"""Turn the user's cherry/bean photos into aligned 3D textures for src/bean.js.

Run from the template folder:  python tools/make-textures.py
Needs numpy, opencv-python, Pillow.

Bean: every photo is warped row by row onto the outline (and crease) of b01-bean-1, the photo the 3D bean
lands on, so all four maps line up on one mesh. Back photos go onto the mirrored outline (seen from behind).
Cherry: whole + cut photos are warped onto one symmetric outline, used as a surface of revolution.
Writes assets/3d/textures/*.webp (+ *-n.webp normal maps) and src/outlines.json (mesh profiles).
"""
import json, os
import numpy as np, cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
IMG = os.path.join(ROOT, '..', 'images')
OUT = os.path.join(ROOT, 'assets', '3d', 'textures')
os.makedirs(OUT, exist_ok=True)
N_ROWS = 161          # profile samples exported for the meshes


def load(name):
    return np.asarray(Image.open(os.path.join(IMG, name)).convert('RGBA')).astype(np.float32) / 255


def clean_and_bleed(im, erode=3):
    """Drop the coloured fringe on the cutout edge, then push edge colours outward into the empty area."""
    a = (im[..., 3] > 0.5).astype(np.uint8)
    a = cv2.erode(a, np.ones((2 * erode + 1, 2 * erode + 1), np.uint8))
    w = a.astype(np.float32)
    rgb = im[..., :3] * w[..., None]
    filled = w.copy()
    for _ in range(400):
        if filled.min() > 0: break
        s = cv2.blur(rgb, (3, 3)); n = cv2.blur(filled, (3, 3))
        new = (filled == 0) & (n > 0)
        rgb[new] = s[new] / n[new][:, None]
        filled[new] = 1
    return rgb, a.astype(bool)


def rows_lr(mask):
    ys = np.where(mask.any(1))[0]
    top, bot = ys[0], ys[-1]
    L = np.zeros(bot - top + 1); R = np.zeros(bot - top + 1)
    for i, y in enumerate(range(top, bot + 1)):
        xs = np.where(mask[y])[0]
        L[i], R[i] = (xs[0], xs[-1] + 1) if len(xs) else (np.nan, np.nan)
    ok = ~np.isnan(L)
    idx = np.arange(len(L))
    L = np.interp(idx, idx[ok], L[ok]); R = np.interp(idx, idx[ok], R[ok])
    return top, bot + 1, L, R


def crease_path(rgb, mask, kind, band=0.28, step=2):
    """Best continuous path through the crease (gold chaff on roasted, silvery chaff on green)."""
    b = cv2.GaussianBlur(rgb, (0, 0), 3)
    Rc, G, B = b[..., 0], b[..., 1], b[..., 2]
    if kind == 'roast':
        s = G - B
    else:
        mn = np.minimum(np.minimum(Rc, G), B); mx = np.maximum(np.maximum(Rc, G), B)
        s = mn - 0.5 * (mx - mn)
    top, bot, L, R = rows_lr(mask)
    H, W = bot - top, rgb.shape[1]
    sc = np.full((H, W), -1e3, np.float32)
    for i in range(H):
        w = R[i] - L[i]
        lo, hi = int(L[i] + band * w), int(R[i] - band * w)
        if hi - lo < 3:
            m = int((L[i] + R[i]) / 2); lo, hi = m - 1, m + 2
        row = s[top + i, lo:hi]
        sc[i, lo:hi] = (row - row.mean()) / (row.std() + 1e-4)
    acc = sc.copy(); back = np.zeros((H, W), np.int16)
    for i in range(1, H):
        best = np.full(W, -1e9, np.float32); arg = np.zeros(W, np.int16)
        for d in range(-step, step + 1):
            sh = np.roll(acc[i - 1], d)
            if d > 0: sh[:d] = -1e9
            if d < 0: sh[d:] = -1e9
            upd = sh > best; best[upd] = sh[upd]; arg[upd] = d
        acc[i] = sc[i] + best - 0.15 * np.abs(arg)
        back[i] = arg
    x = np.zeros(H, int); x[-1] = int(np.argmax(acc[-1]))
    for i in range(H - 1, 0, -1):
        x[i - 1] = x[i] - back[i, x[i]]
    return cv2.GaussianBlur(x.astype(np.float32).reshape(-1, 1), (1, 31), 6).ravel() + 0.5


def warp(rgb, src_knots, top, bot, dst_knots, size):
    """Warp a photo so that, row by row, its knots (left edge [, crease], right edge) land on dst_knots.
    src_knots/dst_knots: lists of arrays. src in source pixels per source row; dst normalised 0..1 per output row."""
    Wo, Ho = size
    mx = np.zeros((Ho, Wo), np.float32); my = np.zeros((Ho, Wo), np.float32)
    u = (np.arange(Wo) + 0.5) / Wo
    for yo in range(Ho):
        v = (yo + 0.5) / Ho
        fs = v * (bot - top) - 0.5                       # fractional source row index
        i0 = int(np.clip(np.floor(fs), 0, bot - top - 1)); i1 = min(i0 + 1, bot - top - 1); t = np.clip(fs - i0, 0, 1)
        s = [k[i0] * (1 - t) + k[i1] * t for k in src_knots]
        jo = min(int(v * len(dst_knots[0])), len(dst_knots[0]) - 1)
        d = [k[jo] for k in dst_knots]
        # piecewise-linear with linear extrapolation beyond the outer knots
        xs = np.interp(u, d, s)
        lo = u < d[0]; hi = u > d[-1]
        sl0 = (s[1] - s[0]) / max(d[1] - d[0], 1e-4); sl1 = (s[-1] - s[-2]) / max(d[-1] - d[-2], 1e-4)
        xs[lo] = s[0] + (u[lo] - d[0]) * sl0
        xs[hi] = s[-1] + (u[hi] - d[-1]) * sl1
        mx[yo] = xs - 0.5
        my[yo] = top + fs
    return cv2.remap(rgb, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def normal_map(rgb, strength=6.0, sigma=14):
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    h = lum - cv2.GaussianBlur(lum, (0, 0), sigma)           # keep the fine relief, drop the photo's big shading
    h = cv2.GaussianBlur(h, (0, 0), 0.8)
    dx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) / 8
    dy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) / 8
    # tangent space: +x = +u (right), +y = +v (up, i.e. image rows go down)
    n = np.dstack([-dx * strength, dy * strength, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def save(name, rgb, q=88):
    arr = (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(arr, 'RGB').save(os.path.join(OUT, name + '.webp'), quality=q, method=6)


def sample(arr, n, smooth=0):
    """Resample a per-row profile to n rows, optionally smoothed first (sigma in source rows), so the
    mesh has no pixel stair-steps that would show up as stripes in glossy reflections."""
    a = np.asarray(arr, np.float32)
    if smooth:
        pad = int(smooth * 4)
        a = cv2.GaussianBlur(np.pad(a, pad, mode='edge').reshape(-1, 1), (1, pad * 2 + 1), smooth).ravel()[pad:-pad]
    return np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a)


# ---------------- bean ----------------
ref = load('b01-bean-1.png')
ref_rgb, ref_mask = clean_and_bleed(ref)
top, bot, L, R = rows_lr(ref_mask)
x0, x1 = int(L.min()), int(R.max())
frameW, frameH = x1 - x0, bot - top
C = crease_path(ref[..., :3], ref_mask, 'roast')
Ln, Rn, Cn = (L - x0) / frameW, (R - x0) / frameW, (C - x0) / frameW     # canonical outline, 0..1 of frame
TEX_H = 1024
TEX_W = int(round(TEX_H * frameW / frameH))
front_dst = [Ln, Cn, Rn]
back_dst = [1 - Rn, 1 - Ln]

beans = [
    ('bean-roast-front', 'b01-bean-1.png', 'roast', True),
    ('bean-green-front', 'b11-bean-green-front.png', 'green', True),
    ('bean-roast-back', 'b13-bean-roasted-back.png', None, False),
    ('bean-green-back', 'b12-bean-green-back.png', None, False),
]
for out, src, kind, front in beans:
    im = ref if src == 'b01-bean-1.png' else load(src)
    rgb, mask = (ref_rgb, ref_mask) if im is ref else clean_and_bleed(im)
    t, b, l, r = rows_lr(mask)
    if front:
        c = crease_path(im[..., :3], mask, kind)
        res = warp(rgb, [l, c, r], t, b, front_dst, (TEX_W, TEX_H))
    else:
        res = warp(rgb, [l, r], t, b, back_dst, (TEX_W, TEX_H))
    save(out, res)
    save(out + '-n', normal_map(res), q=92)
    print('wrote', out, res.shape)

# ---------------- cherry ----------------
def lab_stats(rgb, mask):
    lab = cv2.cvtColor(np.clip(rgb, 0, 1).astype(np.float32), cv2.COLOR_RGB2LAB)
    px = lab[mask]
    return px.mean(0), px.std(0)


def match_colours(rgb, src_mask, ref_rgb, ref_mask, amount=1.0):
    """Shift rgb's colours (measured inside src_mask) to the reference's mean/spread in Lab."""
    m1, s1 = lab_stats(rgb, src_mask)
    m2, s2 = lab_stats(ref_rgb, ref_mask)
    lab = cv2.cvtColor(np.clip(rgb, 0, 1).astype(np.float32), cv2.COLOR_RGB2LAB)
    out = (lab - m1) * (s2 / (s1 + 1e-4)) + m2
    out = lab + (out - lab) * amount
    return np.clip(cv2.cvtColor(out.astype(np.float32), cv2.COLOR_LAB2RGB), 0, 1)


# The 3D cherry starts exactly on one cherry of the branch photo (b06), seen navel-on. Its navel end ("cap")
# is that very cherry, cut out of the photo; the rest of the skin (b14) is shifted to the same colours.
BRANCH = load('b06-coffee-cherry-branch.png')
CAP_C, CAP_R = (645, 588), 52                      # the cherry in the 1254px branch photo (see config fromCherry)
yy, xx = np.mgrid[0:BRANCH.shape[0], 0:BRANCH.shape[1]]
cap_mask = (xx - CAP_C[0]) ** 2 + (yy - CAP_C[1]) ** 2 < (CAP_R * 0.8) ** 2
FRONT = os.path.join(IMG, 'b16-coffee-cherry-front.png')
if os.path.exists(FRONT):
    # a sharp, navel-on photo of one cherry: crop it to its round outline and give it the branch cherry's colours
    fr = load('b16-coffee-cherry-front.png')
    fr_rgb, fr_mask = clean_and_bleed(fr)
    ys, xs = np.where(fr_mask)
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    r = max(xs.max() - xs.min(), ys.max() - ys.min()) / 2
    x0, y0 = int(round(cx - r)), int(round(cy - r))
    crop = fr_rgb[max(0, y0):y0 + int(2 * r), max(0, x0):x0 + int(2 * r)]
    yy2, xx2 = np.mgrid[0:crop.shape[0], 0:crop.shape[1]]
    inner = (xx2 - crop.shape[1] / 2) ** 2 + (yy2 - crop.shape[0] / 2) ** 2 < (min(crop.shape[:2]) * 0.4) ** 2
    cap = match_colours(crop, inner, BRANCH[..., :3], cap_mask, amount=0.85)
    cap = cv2.resize(cap, (1024, 1024), interpolation=cv2.INTER_AREA)
    # turn it to the branch cherry's pose: its navel sits off-centre (right and down), toward the camera
    NAVEL = np.array([0.29, -0.38, 0.0]); NAVEL[2] = np.sqrt(1 - NAVEL[0] ** 2 - NAVEL[1] ** 2)
    z = np.array([0.0, 0.0, 1.0]); axis = np.cross(z, NAVEL); sa = np.linalg.norm(axis); ca = z @ NAVEL
    k = axis / sa; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    Rm = np.eye(3) + sa * K + (1 - ca) * K @ K                       # rotates the photo's front (navel) onto NAVEL
    n = 1024; g = (np.arange(n) + 0.5) / n * 2 - 1
    X, Y = np.meshgrid(g, -g)                                         # view: x right, y up
    Z = np.sqrt(np.clip(1 - X ** 2 - Y ** 2, 0, 1))
    P = np.stack([X, Y, Z], -1) @ Rm                                  # = R^T p: back into the photo's frame
    mapx = ((P[..., 0] + 1) / 2 * n - 0.5).astype(np.float32)
    mapy = ((-P[..., 1] + 1) / 2 * n - 0.5).astype(np.float32)
    cap = cv2.remap(cap.astype(np.float32), mapx, mapy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    print('cherry cap: sharp front photo b16, turned to the branch cherry pose')
else:
    # fall back to the branch photo's own cherry (exact, but only ~100px across)
    cap_crop = BRANCH[CAP_C[1] - CAP_R:CAP_C[1] + CAP_R, CAP_C[0] - CAP_R:CAP_C[0] + CAP_R, :3]
    cap = cv2.resize(cap_crop, (512, 512), interpolation=cv2.INTER_LANCZOS4)
    cap = np.clip(cap + (cap - cv2.GaussianBlur(cap, (0, 0), 2.0)) * 0.6, 0, 1)    # gentle sharpen after upscaling
    print('cherry cap: from the branch photo (add images/b16-coffee-cherry-front.png for a sharp one)')
save('cherry-cap', cap, q=92)

ch = load('b14-coffee-cherry.png')
ch_rgb, ch_mask = clean_and_bleed(ch)
ct, cb, cl, cr = rows_lr(ch_mask)
cw = cr - cl
half = cw / 2
cframeW = int(np.ceil(half.max() * 2)); cframeH = cb - ct
HW = half / cframeW                                      # symmetric half-width, 0..0.5 of frame
CH_H = 1024
CH_W = int(round(CH_H * cframeW / cframeH))
sym = [0.5 - HW, 0.5 + HW]
skin = warp(ch_rgb, [cl, cr], ct, cb, sym, (CH_W, CH_H))
skin_mask = np.zeros(skin.shape[:2], bool)
skin_mask[int(CH_H * 0.15):int(CH_H * 0.95), int(CH_W * 0.15):int(CH_W * 0.85)] = True   # skin only, no navel
skin = match_colours(skin, skin_mask, BRANCH[..., :3], cap_mask)


def remove_glare(rgb, sigma=22, keep=0.25):
    """Take the photo's own broad, soft highlights out (the 3D lights add moving ones), keeping the fine texture."""
    lab = cv2.cvtColor(np.clip(rgb, 0, 1).astype(np.float32), cv2.COLOR_RGB2LAB)
    L = lab[..., 0]
    low = cv2.GaussianBlur(L, (0, 0), sigma)
    med = np.median(low)
    excess = np.maximum(0, low - med)
    lab[..., 0] = L - excess * (1 - keep)
    boost = 1 + np.clip(excess / 25, 0, 1) * 0.6               # glare also washed the colour out: put it back
    lab[..., 1] *= boost; lab[..., 2] *= boost
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB), 0, 1)


skin = remove_glare(skin)
save('cherry-skin', skin)
save('cherry-skin-n', normal_map(skin, strength=3.0), q=92)
cut = load('b15-coffee-cherry-half.png')
cut_rgb, cut_mask = clean_and_bleed(cut)
t, b, l, r = rows_lr(cut_mask)
cut_res = warp(cut_rgb, [l, r], t, b, sym, (CH_W, CH_H))
save('cherry-cut', cut_res)
save('cherry-cut-n', normal_map(cut_res, strength=4.0), q=92)
print('wrote cherry', CH_W, CH_H)

profiles = {
    'bean': {
        'aspect': frameW / frameH,                       # width / length of the b01 bean
        'left': [round(float(x), 5) for x in sample(Ln, N_ROWS, 2)],
        'right': [round(float(x), 5) for x in sample(Rn, N_ROWS, 2)],
        'crease': [round(float(x), 5) for x in sample(Cn, N_ROWS, 4)],
    },
    'cherry': {
        'aspect': cframeW / cframeH,
        'half': [round(float(x), 5) for x in sample(HW, N_ROWS, 8)],
    },
}
with open(os.path.join(ROOT, 'src', 'outlines.json'), 'w') as f:
    json.dump(profiles, f)
print('wrote src/outlines.json')
