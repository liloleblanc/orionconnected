# Gate 3 at Moncton, put back from the 2024 flight.
#
# On 29 September 2025, when GeoNB flew the airport, the gate 3 jet bridge was
# out for rebuilding: the photo shows only a frame and construction vehicles
# where it stands. The 2024 flight has the bridge. This takes the inpainted
# 2025 photo and:
#   1. pastes a strip of the 2024 flight over the rebuild site, colours mapped
#      to 2025, the bridge's hard 2024 shadow turned to the 2025 plum, and the
#      bridge's first arm carried on to the 2025 roof edge;
#   2. fills the baggage carts the 2024 strip brought in, between the bridges,
#      smoothly from the ground round them, with plain apron grain;
#   3. copies plain ground over the other vehicles on the gate 2 and 3 apron,
#      never over a bridge;
#   4. repaints the bridge's shadow band where carts sat half on it.
#
#   python3 gate3-yqm-2025.py clean.png mosaic2024.png gate3-yqm-2025.json out.png
# Needs Pillow. Same inputs give the same pixels.
import sys, json
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageStat
Image.MAX_IMAGE_PIXELS = None

clean_path, y2024_path, spec_path, out_path = sys.argv[1:5]
spec = json.load(open(spec_path))
tup = lambda pts: [tuple(p) for p in pts]


def poly_mask(size, poly, ox, oy, grow=0):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).polygon([(x - ox, y - oy) for x, y in poly], fill=255)
    if grow > 0: m = m.filter(ImageFilter.MaxFilter(2 * grow + 1))
    if grow < 0: m = m.filter(ImageFilter.MinFilter(-2 * grow + 1))
    return m


def pcts(img, mask, ch):
    v = sorted(p[ch] for p, m in zip(img.getdata(), mask.getdata()) if m > 128)
    return [v[int(len(v) * q)] for q in (0.02, 0.25, 0.5, 0.75, 0.98)]


def table(pb, pa):
    # piecewise-linear map taking the 2024 percentiles pb onto the 2025 ones pa
    def f(v):
        if v <= pb[0]: return pa[0] + (v - pb[0]) * (pa[1] - pa[0]) / max(1, pb[1] - pb[0])
        for i in range(4):
            if v <= pb[i + 1]: return pa[i] + (v - pb[i]) * (pa[i + 1] - pa[i]) / max(1, pb[i + 1] - pb[i])
        return pa[4] + (v - pb[4]) * (pa[4] - pa[3]) / max(1, pb[4] - pb[3])
    return [max(0, min(255, int(round(f(v))))) for v in range(256)]


# 1. the 2024 strip
def strip(A, B, s):
    Z = tup(s['poly']); PAD = tup(s['pad']); BR = tup(s['bridge']); ROOT = tup(s['root'])
    BOX = tuple(s['tone_box']); X0, Y0, X1, Y1 = s['window']
    a, b = A.crop(BOX), B.crop(BOX)
    outside = Image.eval(poly_mask(a.size, Z, BOX[0], BOX[1], 6), lambda v: 255 - v)
    g_maps = [table(pcts(b, outside, c), pcts(a, outside, c)) for c in range(3)]
    padm = poly_mask(a.size, PAD, BOX[0], BOX[1], -4)
    padm25 = padm.copy(); d = ImageDraw.Draw(padm25)
    for bx in s['pad_skip_2025']:   # 2025 vehicles on the pad stay out of its colours
        d.rectangle([bx[0] - BOX[0], bx[1] - BOX[1], bx[2] - BOX[0], bx[3] - BOX[1]], fill=0)
    p_maps = [table(pcts(b, padm, c), pcts(a, padm25, c)) for c in range(3)]
    src = B.crop((X0, Y0, X1, Y1)); lum = src.convert('L')
    gs = Image.merge('RGB', [src.getchannel(i).point(g_maps[i]) for i in range(3)])
    ps = Image.merge('RGB', [src.getchannel(i).point(p_maps[i]) for i in range(3)])
    src = Image.composite(ps, gs, poly_mask(src.size, PAD, X0, Y0).filter(ImageFilter.GaussianBlur(1)))
    SH = tuple(s['shadow_2025']); px = src.load(); lp = lum.load()
    bm = poly_mask(src.size, BR, X0, Y0, 2).load()
    for yy in range(src.size[1]):
        for xx in range(src.size[0]):
            L = lp[xx, yy]
            if bm[xx, yy] and L < 95:
                t = max(0.0, min(1.0, (95 - L) / 45.0)); r, g, bb = px[xx, yy]
                px[xx, yy] = tuple(int(round(c * (1 - t) + h * t)) for c, h in zip((r, g, bb), SH))
    src = src.filter(ImageFilter.GaussianBlur(0.7))
    out = A.copy(); base = out.crop((X0, Y0, X1, Y1))
    base.paste(src, (0, 0), poly_mask(src.size, Z, X0, Y0).filter(ImageFilter.GaussianBlur(2.2)))
    rm = poly_mask(base.size, ROOT, X0, Y0, 1).filter(ImageFilter.GaussianBlur(0.8))
    ox, oy = s['root_offset']
    arm = base.crop((ox, oy, base.size[0] + ox, base.size[1] + oy))
    base.paste(arm, (0, 0), rm)
    out.paste(base, (X0, Y0))
    return out


# 2. smooth fill (Laplace) plus apron grain; protected shapes never painted and never bleed in
def smooth(img, s, protect):
    holes = [h['box'] for h in s['boxes']]; G = s['grain']; M = 8
    x0 = min(h[0] for h in holes) - M; y0 = min(h[1] for h in holes) - M
    x1 = max(h[2] for h in holes) + M; y1 = max(h[3] for h in holes) + M
    win = img.crop((x0, y0, x1, y1))
    hole = Image.new('L', win.size, 0); hd = ImageDraw.Draw(hole)
    for h in holes: hd.rectangle([h[0] - 2 - x0, h[1] - 2 - y0, h[2] + 1 - x0, h[3] + 1 - y0], fill=255)
    prot = Image.new('L', win.size, 0); pd = ImageDraw.Draw(prot)
    for poly in protect: pd.polygon([(x - x0, y - y0) for x, y in poly], fill=255)
    prot = prot.filter(ImageFilter.MaxFilter(3))
    hole = ImageChops.subtract(hole, prot)
    known = ImageChops.invert(ImageChops.add(hole, prot))
    ring = ImageChops.subtract(hole.filter(ImageFilter.MaxFilter(7)), hole); ring = ImageChops.subtract(ring, prot)
    mean = tuple(int(v) for v in ImageStat.Stat(win, ring).mean)
    base = Image.new('RGB', win.size, mean); base.paste(win, (0, 0), known)
    cur = base.copy()
    for _ in range(300):
        cur = cur.filter(ImageFilter.GaussianBlur(1.5))
        cur.paste(base, (0, 0), known)
    gs = img.crop(tuple(G)); gb = gs.filter(ImageFilter.GaussianBlur(3)); gw, gh = gs.size
    hp = Image.new('RGB', win.size)
    for ty in range(0, win.size[1], gh):
        for tx in range(0, win.size[0], gw):
            hp.paste(ImageChops.subtract(gs, gb, 1, 128), (tx, ty))
    filled = ImageChops.add(cur, hp, 1, -128)
    m = ImageChops.subtract(hole.filter(ImageFilter.GaussianBlur(0.8)), prot)
    win.paste(filled, (0, 0), m)
    img.paste(win, (x0, y0))


# 3. clones of plain ground, feathered, minus the protected shapes
def clones(img, s, protect):
    F = s['feather']
    for fx in s['fixes']:
        x0, y0, x1, y1 = fx['box']; dx, dy = fx['offset']
        box = (x0 - F, y0 - F, x1 + F, y1 + F)
        patch = img.crop((box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy))
        m = Image.new('L', patch.size, 0)
        ImageDraw.Draw(m).rectangle([F, F, patch.size[0] - F - 1, patch.size[1] - F - 1], fill=255)
        m = m.filter(ImageFilter.GaussianBlur(F * 0.6))
        e = (box[0] - 2, box[1] - 2, box[2] + 2, box[3] + 2)
        pm = Image.new('L', (e[2] - e[0], e[3] - e[1]), 0); pd = ImageDraw.Draw(pm)
        for poly in protect: pd.polygon([(x - e[0], y - e[1]) for x, y in poly], fill=255)
        keep = pm.filter(ImageFilter.MaxFilter(3)).crop((2, 2, 2 + patch.size[0], 2 + patch.size[1]))
        img.paste(patch, (box[0], box[1]), ImageChops.subtract(m, keep))


# 4. the bridge's shadow band where carts sat on it
def band(img, s):
    px = img.load(); LO, HI, Y0, Y1, END = s['lo'], s['hi'], s['y0'], s['y1'], s['end']
    lum = lambda c: sum(c) / 3
    cart = lambda c: lum(c) > 112 or c[2] > c[0] + 4
    pts = [(x, y) for y in range(Y0, Y1 + 1) for x in range(y + LO, y + HI + 1) if x + y >= END]
    dark = sorted(px[p] for p in pts if lum(px[p]) < 105)
    plum = tuple(sorted(c[i] for c in dark)[len(dark) // 2] for i in range(3))
    done = []
    for p in pts:
        if cart(px[p]): px[p] = plum; done.append(p)
    for y in range(Y0, Y1 + 1):
        xs = [x for x in range(y + HI + 1, y + HI + 12) if x + y >= END]
        if not any(cart(px[x, y]) or lum(px[x, y]) < 135 and x - y > HI + 3 for x in xs): continue
        near = [px[x, y] for x in range(y + HI + 13, y + HI + 17)]
        ap = tuple(sum(c[i] for c in near) // 4 for i in range(3))
        for x in xs:
            px[x, y] = tuple((plum[i] + ap[i]) // 2 for i in range(3)) if x - y == HI + 1 else ap
            done.append((x, y))
    box = (Y0 + LO - 3, Y0 - 3, Y1 + HI + 16, Y1 + 3)
    sp = img.crop(box).filter(ImageFilter.GaussianBlur(0.5)).load()
    for (x, y) in done: px[x, y] = sp[x - box[0], y - box[1]]


A = Image.open(clean_path).convert('RGB'); B = Image.open(y2024_path).convert('RGB')
protect = [tup(p) for p in spec['protect']]
img = strip(A, B, spec['strip'])
smooth(img, spec['smooth'], protect)
clones(img, spec['clones'], protect)
band(img, spec['shadow_band'])
img.save(out_path)
print('saved', out_path)
