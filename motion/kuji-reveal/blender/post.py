"""
Kuji Reveal — post-processing for the rendered frames (runs inside Blender's Python: numpy + OpenImageIO).

    blender -b --factory-startup -P blender/post.py -- --in out/frames/desktop --out out/post/desktop \
        --meta out/meta-desktop.json [--frames 1-363]

Per frame: soft bloom, light rays streaming from the opened ticket, a warm lift of the room as the light
grows, a vignette that dissolves toward the end, and a cross-fade into the exact result-screen gradient.
From the end of the push onward, the frame IS the gradient (#faf8f3 → #f6f3ec → #f3efe6), so the site can cut to its UI
without any visible change. Deterministic: no random state.
"""
import sys, os, json
import numpy as np
import OpenImageIO as oiio
from OpenImageIO import ImageBuf, ImageSpec, ImageBufAlgo as IBA

RESULT = [(0.0, (0xfa, 0xf8, 0xf3)), (0.48, (0xf6, 0xf3, 0xec)), (1.0, (0xf3, 0xef, 0xe6))]

def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    d = {'in': '', 'out': '', 'meta': '', 'frames': ''}
    for i in range(0, len(a) - 1, 2): d[a[i].lstrip('-')] = a[i + 1]
    return d

def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def seg(t, a, b): return clamp((t - a) / (b - a))
def smooth(k): return k * k * (3 - 2 * k)
def smoother(k): return k * k * k * (k * (k * 6 - 15) + 10)
def ease_in(k, p): return k ** p

def result_plate(w, h):
    y = (np.arange(h, dtype=np.float32) + 0.5) / h
    out = np.zeros((h, w, 3), np.float32)
    for c in range(3):
        xs = [p for p, _ in RESULT]; vs = [col[c] / 255.0 for _, col in RESULT]
        out[:, :, c] = np.interp(y, xs, vs)[:, None]
    return out

def to_lin(x): return np.power(np.clip(x, 0, 1), 2.2)
def to_srgb(x): return np.power(np.clip(x, 0, 1), 1 / 2.2)

def blur_small(arr, scale, passes=2):
    """Gaussian-ish blur at reduced resolution (OIIO resize + box passes), returned at full size."""
    h, w = arr.shape[:2]
    sw, sh = max(8, w // scale), max(8, h // scale)
    src = ImageBuf(ImageSpec(w, h, 3, oiio.FLOAT)); src.set_pixels(src.roi, arr.astype(np.float32))
    small = IBA.resize(src, roi=oiio.ROI(0, sw, 0, sh, 0, 1, 0, 3))
    k = IBA.make_kernel('gaussian', 9, 9)
    for _ in range(passes): small = IBA.convolve(small, k)
    big = IBA.resize(small, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, 3))
    return big.get_pixels(oiio.FLOAT)

def rays(mask, cx, cy, steps=28, spread=0.045):
    """Radial streaks from (cx, cy) in pixels: accumulate the mask scaled up about the source."""
    h, w = mask.shape[:2]
    sw, sh = w // 4, h // 4
    src = ImageBuf(ImageSpec(w, h, 3, oiio.FLOAT)); src.set_pixels(src.roi, mask.astype(np.float32))
    small = IBA.resize(src, roi=oiio.ROI(0, sw, 0, sh, 0, 1, 0, 3))
    sx, sy = cx / 4.0, cy / 4.0
    acc = np.zeros((sh, sw, 3), np.float32); wsum = 0.0
    for i in range(steps):
        s = 1.0 + i * spread
        # M maps source → destination: translate(-c) · scale(s) · translate(c)
        M = (s, 0, 0, 0, s, 0, sx - s * sx, sy - s * sy, 1)
        wbuf = IBA.warp(small, M, filtername='triangle', wrap='black')
        wgt = (1.0 - i / steps) ** 1.6
        acc += wbuf.get_pixels(oiio.FLOAT) * wgt; wsum += wgt
    acc /= wsum
    out = ImageBuf(ImageSpec(sw, sh, 3, oiio.FLOAT)); out.set_pixels(out.roi, acc)
    out = IBA.convolve(out, IBA.make_kernel('gaussian', 5, 5))
    return IBA.resize(out, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, 3)).get_pixels(oiio.FLOAT)

def process(img, t, meta, plate, timing):
    h, w = img.shape[:2]
    peel, detach, push, white = (timing[k] for k in ('peel','detach','push','white'))
    leak = smooth(seg(t, peel + 0.14, detach))
    climax = ease_in(seg(t, push, white), 1.5)
    fade = smoother(seg(t, white - 0.48, white))
    lin = to_lin(img)
    yy, xx = np.ogrid[0:h, 0:w]
    yy, xx = yy.astype(np.float32), xx.astype(np.float32)
    # Short, warm light leaks at the two physical openings. Positions come from the scene camera.
    rise = timing['rise']
    launch = smooth(seg(t, rise - 0.19, rise + 0.035)) * (1 - smooth(seg(t, rise + 0.035, rise + 0.41)))
    lift = smooth(seg(t, peel + 0.09, peel + 0.36)) * (1 - smooth(seg(t, detach - 0.61, detach)))
    if launch or lift:
        u, v = meta['slit'] if launch else meta['fold']
        dx, dy = (xx - u*w) / min(h,w), (yy - v*h) / min(h,w)
        distance = dx*dx + dy*dy
        core = np.exp(-distance / 0.00072)
        haze = np.exp(-distance / 0.028)
        line = np.exp(-dx*dx / 0.032 - dy*dy / 0.000075)
        flare = (0.46*launch + 0.7*lift) * (0.9*core + 0.42*haze + 0.28*line)
        lin += flare[:, :, None] * np.array([1, 0.69, 0.42], np.float32)
    # bloom
    lum = lin.mean(axis=2, keepdims=True)
    bright = np.clip(lin - 0.74, 0, None) * (lum > 0.68)
    if bright.max() > 0:
        b1 = blur_small(bright, 8); b2 = blur_small(bright, 24, 3)
        lin = lin + (0.38 + 0.72 * leak + 0.85 * climax) * (0.6 * b1 + 0.8 * b2)
    # light rays from the opened ticket (only once it is open)
    if leak > 0:
        cx, cy = meta['center'][0] * w, meta['center'][1] * h
        src = np.clip(lin - 0.72, 0, None) * np.array([1.0, 0.92, 0.80], np.float32)
        r = rays(src, cx, cy)
        lin = lin + (0.55 * leak + 1.6 * climax) * r
    # room warms and lifts toward the result cream as the light takes over
    warm = smooth(seg(t, peel + 0.42, white))
    cream = to_lin(plate)
    lin = lin * (1 - 0.5 * warm * climax) + cream * (0.5 * warm * climax) + cream * 0.25 * climax
    # vignette that dissolves into the even result plate
    rr = ((xx / w - 0.5) ** 2 + (yy / h - 0.5) ** 2) * 2.0
    lin = lin * (1 - 0.32 * rr[:, :, None] * (1 - warm))
    # Compress highlights smoothly and tint their peak toward the result colour.
    # Hard clipping here would turn the whole screen pure white before fading back to cream.
    ceiling = 1.0 + (cream - 1.0) * smooth(seg(t, push, white - 0.12))
    span = ceiling - 0.78
    excess = np.maximum(lin - 0.78, 0)
    out = to_srgb(np.minimum(lin, 0.78) + span * (1 - np.exp(-excess / span)))
    out = out * (1 - fade) + plate * fade
    return out

def main():
    a = args()
    files = sorted(f for f in os.listdir(a['in']) if f.endswith('.png'))
    with open(a['meta']) as fh: data = json.load(fh)
    timing = data['timeline']
    meta = {m['f']: m for m in data['frames']}
    want = None
    if a['frames']:
        want = set()
        for part in a['frames'].split(','):
            if '-' in part:
                x, y = part.split('-'); want |= set(range(int(x), int(y) + 1))
            else: want.add(int(part))
    os.makedirs(a['out'], exist_ok=True)
    plate = None
    for fn in files:
        f = int(fn[:4])
        if want and f not in want: continue
        t = (f - 1) / data['fps']
        buf = ImageBuf(os.path.join(a['in'], fn))
        img = buf.get_pixels(oiio.FLOAT)[:, :, :3]
        h, w = img.shape[:2]
        if plate is None: plate = result_plate(w, h)
        out = plate if t >= timing['white'] else process(img, t, meta[f], plate, timing)
        # 8-bit with ordered dither so the cream gradient never bands
        q = np.clip(out * 255.0 + (((np.indices((h, w)).sum(axis=0) % 2) - 0.5) * 0.5)[:, :, None], 0, 255)
        q = np.round(q).astype(np.uint8)
        ob = ImageBuf(ImageSpec(w, h, 3, oiio.UINT8)); ob.set_pixels(ob.roi, q)
        ob.write(os.path.join(a['out'], fn))
        print('POST', f, flush=True)

main()
