"""Builds the three ground textures (src/castaway/assets/ground/*.jpg) the ground and its rocks are drawn with. A tile is about 2.7 m.

 - ground_detail.jpg: three measurements in one picture: R sand grains (from the sand photo), G turf seen from above (painted
   here, blade by blade), B rock: light faces, dark breaks
 - ground_relief.jpg: R G the rock's relief (a normal map's x and y), B soft cloudy noise
 - ground_litter.jpg: a real colour picture: the forest floor, dead leaves over dark crumbly earth, twigs and small stones
The sand photo loses everything broader than a few centimetres (big light and dark patches would show the tiling), the rest is
worked out here. Everything wraps round. In the first two, mid grey (0.5) means "no change".
Run (needs numpy and Pillow): python -I scripts/build-ground.py . The output is committed; the game's build does not need this.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "src", "castaway", "assets", "ground")
N = 1024
rng = np.random.default_rng(20261)
f = np.fft.fftfreq(N) * N
R = np.hypot(*np.meshgrid(f, f))


def low(a, sigma):
    """gaussian blur that wraps round (sigma in pixels)"""
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * sigma * R / N) ** 2)))


def noise(f0, f1, power):
    """cloudy noise that wraps round, from f0 to f1 waves across the tile, mean 0 and deviation 1"""
    s = np.fft.fft2(rng.standard_normal((N, N)))
    a = np.where((R >= f0) & (R <= f1), 1 / np.maximum(R, 1) ** power, 0)
    n = np.real(np.fft.ifft2(s * a))
    return (n - n.mean()) / n.std()


def photo(path, sigma, spread):
    """a photo's grain only: brightness without the broad patches, spread evenly round 0.5"""
    a = np.asarray(Image.open(path).convert("L").resize((N, N), Image.LANCZOS), float)
    a = a - low(a, sigma)
    return 0.5 + spread * np.clip(a / a.std(), -3, 3)


def save(name, chans, q):
    a = np.stack([np.clip(c, 0, 1) for c in chans], -1)
    # (every channel at full resolution: they are three pictures, not a colour)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, name), quality=q, subsampling=0, optimize=True)


def ramp(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def sample(a, x, y):
    """a wrapping picture read at (x, y) in pixels, smoothly"""
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - i, y - j
    p = lambda di, dj: a[(j + dj) % N, (i + di) % N]
    return (p(0, 0) * (1 - u) + p(1, 0) * u) * (1 - v) + (p(0, 1) * (1 - u) + p(1, 1) * u) * v


def broken(count, warp, chip, tilt, long):
    """angular broken faces: which piece each spot belongs to, how high and how tilted that piece is, and how near its edge is.
    `long`: how much longer than wide the pieces are (they split along the beds)"""
    y, x = np.mgrid[0:N, 0:N] / N
    x = x + warp * noise(2, 14, 2.0) + chip * noise(9, 160, 1.3)
    y = y + warp * noise(2, 14, 2.0) + chip * noise(9, 160, 1.3)
    p, g, h0 = rng.random((count, 2)), rng.standard_normal((count, 2)) * tilt, rng.random(count)
    d1 = np.full((N, N), 9.0); d2 = d1.copy(); face = np.zeros((N, N)); tone = np.zeros((N, N))
    for i in range(count):
        dx = (x - p[i, 0] + 0.5) % 1 - 0.5
        dy = (y - p[i, 1] + 0.5) % 1 - 0.5
        u, v = np.abs(dx + 0.35 * dy) / long, np.abs(dy - 0.2 * dx)
        d = 0.55 * np.maximum(u, v) + 0.45 * np.hypot(u, v)
        n = d < d1
        d2 = np.where(n, d1, np.minimum(d2, d))
        d1 = np.where(n, d, d1)
        face = np.where(n, h0[i] + dx * g[i, 0] + dy * g[i, 1], face)
        tone = np.where(n, h0[i], tone)
    return face, tone, d2 - d1


def turf():
    """short turf from above: tens of thousands of blades, the lower ones in the dark, the upper ones catching the light"""
    S = 2
    im = Image.new("L", (N * S, N * S), 26)
    d = ImageDraw.Draw(im)
    lie = noise(2, 6, 1.4) * 1.1 + 1.1
    thick = noise(3, 18, 1.0)
    n = 60000
    for i in range(n):
        t = i / n
        x, y = rng.random(2) * N
        k = thick[int(y), int(x)]
        # (thinner in places: the dark between the blades shows there)
        if k < -0.9 and t > 0.6 and rng.random() < 0.5:
            continue
        a = lie[int(y), int(x)] + rng.normal() * 0.75
        L = (16 + 24 * rng.random()) * (0.8 + 0.35 * t)
        bend = rng.normal() * 0.16
        v = 40 + 122 * t + rng.normal() * 24 + 9 * k
        w = (1.5 + 2.0 * rng.random()) * S
        pts = [(x, y)]
        for q in range(3):
            pts.append((pts[-1][0] + np.cos(a + bend * q) * L / 3, pts[-1][1] + np.sin(a + bend * q) * L / 3))
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                if not (-40 < x + ox < N + 40 and -40 < y + oy < N + 40):
                    continue
                for q in range(3):
                    c = int(np.clip(v * (0.62 + 0.24 * q), 8, 250))
                    d.line([((pts[q][0] + ox) * S, (pts[q][1] + oy) * S), ((pts[q + 1][0] + ox) * S, (pts[q + 1][1] + oy) * S)], fill=c, width=max(1, int(w * (1.15 - 0.3 * q))))
    a = np.asarray(im.resize((N, N), Image.LANCZOS), float)
    a = a - 0.75 * low(a, 60)
    return 0.5 + 0.17 * np.clip((a - a.mean()) / a.std(), -2.6, 2.8)


def litter():
    """the forest floor: earth, crumbs, small stones, then dead leaves and twigs in layers, each layer shading the one below"""
    S = 2
    W = N * S
    earth, fine = noise(3, 60, 1.2), noise(60, 420, 0.6)
    v = np.clip(1 + 0.2 * earth + 0.2 * fine, 0.25, 1.9)[..., None]
    im = Image.fromarray(np.clip(np.array([64, 49, 36.0]) * v, 0, 255).astype(np.uint8)).resize((W, W), Image.BICUBIC)
    tones = [(118, 92, 64), (98, 74, 52), (140, 113, 80), (86, 65, 48), (152, 128, 92), (108, 82, 57), (74, 58, 46), (124, 86, 56), (134, 122, 82), (102, 100, 62)]
    rot = lambda p, a, x, y: [(x + u * np.cos(a) - w * np.sin(a), y + u * np.sin(a) + w * np.cos(a)) for u, w in p]
    copies = lambda x, y, r: [(ox, oy) for ox in (-W, 0, W) for oy in (-W, 0, W) if -r < x + ox < W + r and -r < y + oy < W + r]

    def layer(paint, blur, dark):
        """paint(draw, mask draw): the things of one layer, with their soft shadow on what lies below"""
        nonlocal im
        top, sh = im.copy(), Image.new("L", (W, W), 0)
        paint(ImageDraw.Draw(top), ImageDraw.Draw(sh))
        m = np.asarray(sh, float) / 255
        s = np.roll(np.asarray(sh.filter(ImageFilter.GaussianBlur(blur)), float) / 255, (blur, blur), (0, 1))[..., None]
        base = np.asarray(im, float) * (1 - dark * s)
        im = Image.fromarray((base * (1 - m[..., None]) + np.asarray(top, float) * m[..., None]).astype(np.uint8))

    def stones(d, sh):
        for _ in range(420):
            x, y = rng.random(2) * W
            r = (3 + 11 * rng.random() ** 3) * S
            a, q, g = rng.random() * 7, 0.6 + 0.4 * rng.random(), 82 + 58 * rng.random()
            p = [(np.cos(t) * r * (0.82 + 0.25 * rng.random()), np.sin(t) * r * q * (0.82 + 0.25 * rng.random())) for t in np.linspace(0, 6.28, 11)[:-1]]
            for ox, oy in copies(x, y, r):
                d.polygon(rot(p, a, x + ox, y + oy), fill=(int(g), int(g * 0.93), int(g * 0.83)))
                d.polygon([(u - r * 0.12, w - r * 0.14) for u, w in rot([(u * 0.62, w * 0.62) for u, w in p], a, x + ox, y + oy)], fill=(int(g * 1.16), int(g * 1.09), int(g * 0.98)))
                sh.polygon(rot(p, a, x + ox, y + oy), fill=255)

    def leaves(count, size, light):
        def paint(d, sh):
            for _ in range(count):
                x, y = rng.random(2) * W
                L = size * (0.6 + 0.75 * rng.random()) * S
                a, w, curl = rng.random() * 7, L * (0.17 + 0.17 * rng.random()), rng.normal() * 0.2
                c = np.array(tones[int(len(tones) * rng.random() ** 1.15)], float) * light * (0.72 + 0.5 * rng.random())
                t = np.linspace(0, 1, 9)
                half = w * np.sin(np.pi * t ** 0.85) ** 0.8 * (1 + 0.1 * rng.standard_normal(9))
                mid = curl * L * (t - 0.5) ** 2 * 2
                one = [(L * (q - 0.5), m) for q, m in zip(t, mid)]
                up = [(L * (q - 0.5), m - h) for q, m, h in zip(t, mid, half)]
                dn = [(L * (q - 0.5), m + h) for q, m, h in zip(t, mid, half)]
                sg = 1 if np.sin(a) > 0 else -1
                for ox, oy in copies(x, y, L):
                    f = lambda k: tuple(int(np.clip(v, 0, 255)) for v in c * k)
                    # the two halves either side of the rib, one lit and one turned away
                    d.polygon(rot(up + one[::-1], a, x + ox, y + oy), fill=f(1 + 0.15 * sg))
                    d.polygon(rot(dn + one[::-1], a, x + ox, y + oy), fill=f(1 - 0.17 * sg))
                    for q in range(1, 8):
                        for side in (up, dn):
                            d.line(rot([one[q], (side[q][0] + L * 0.07, side[q][1] * 0.92 + mid[q] * 0.08)], a, x + ox, y + oy), fill=f(0.84), width=S)
                    d.line(rot([(-L * 0.62, mid[0])] + one, a, x + ox, y + oy), fill=f(1.32), width=max(2, int(L * 0.018)))
                    sh.polygon(rot(up + dn[::-1], a, x + ox, y + oy), fill=255)
        return paint

    def twigs(count):
        def paint(d, sh):
            for _ in range(count):
                x, y = rng.random(2) * W
                a, L, w, g = rng.random() * 7, (40 + 190 * rng.random() ** 2) * S, (1.6 + 3.4 * rng.random() ** 2) * S, 0.7 + 0.6 * rng.random()
                p, u = [(0.0, 0.0)], 0.0
                for _q in range(5):
                    u += rng.normal() * 0.16
                    p.append((p[-1][0] + np.cos(u) * L / 5, p[-1][1] + np.sin(u) * L / 5))
                b = [p[2], (p[2][0] + L * 0.16, p[2][1] + L * 0.13 * (1 if rng.random() < 0.5 else -1))]
                for ox, oy in copies(x, y, L):
                    for line, k in ((p, 1.0), (b, 0.6)):
                        r = rot(line, a, x + ox, y + oy)
                        d.line(r, fill=(int(86 * g), int(66 * g), int(49 * g)), width=max(2, int(w * k)), joint="curve")
                        d.line([(q[0] - w * 0.2, q[1] - w * 0.2) for q in r], fill=(int(134 * g), int(112 * g), int(88 * g)), width=max(1, int(w * k * 0.35)))
                        sh.line(r, fill=255, width=max(2, int(w * k)), joint="curve")
        return paint

    layer(stones, 5, 0.6)
    layer(leaves(1500, 21, 0.5), 5, 0.5)
    layer(twigs(60), 5, 0.6)
    layer(leaves(620, 33, 0.68), 7, 0.6)
    layer(leaves(330, 40, 0.86), 8, 0.6)
    layer(twigs(36), 6, 0.6)
    layer(leaves(190, 44, 1.0), 9, 0.65)
    a = np.asarray(im.resize((N, N), Image.LANCZOS), float) / 255
    a *= np.clip(1 + 0.1 * noise(30, 400, 0.5) + 0.07 * noise(2, 14, 1.2), 0.6, 1.5)[..., None]
    # (no broad patches, they would show the tiling)
    g = a.mean(-1)
    return a * (g.mean() / low(g, 90))[..., None]


def cliff():
    """weathered, broken rock: long angular pieces split along the beds, each at its own height and tilt, smaller chips on them,
    a few open breaks that come and go, pits and grain"""
    f1, t1, e1 = broken(15, 0.022, 0.0026, 2.2, 2.3)
    f2, t2, e2 = broken(70, 0.012, 0.002, 3.5, 1.9)
    f3, t3, e3 = broken(420, 0.006, 0.0014, 6.0, 1.5)
    mid, fine, worn = noise(5, 80, 1.3), noise(70, 480, 0.7), ramp(noise(2, 8, 1.2), -0.9, 1.0)
    pits = ramp(noise(50, 200, 0.5), 1.3, 2.8) * ramp(noise(2, 9, 1.0), -0.3, 1.0)
    gash = np.exp(-e1 / 0.004) * ramp(noise(2, 9, 1.0), 0.1, 1.2) + 0.5 * np.exp(-e2 / 0.0022) * ramp(noise(3, 12, 1.0), 0.3, 1.4)
    # (some faces are worn smooth, others still fresh and full of chips)
    h = 0.055 * f1 + 0.034 * f2 + (0.004 + 0.014 * worn) * f3 + 0.007 * mid + 0.0011 * fine - 0.02 * gash - 0.005 * pits
    h = 0.5 * low(h, 0.8) + 0.5 * low(h, 2.4)
    hollow = np.clip((h - low(h, 9)) / 0.008, -2.6, 1.6)
    b = 0.55 + 0.13 * (t1 - 0.5) + 0.13 * (t2 - 0.5) + 0.08 * (t3 - 0.5) * worn + 0.045 * mid + 0.05 * fine + 0.075 * hollow - 0.26 * gash - 0.1 * pits
    return h, b


os.makedirs(OUT, exist_ok=True)
sand = photo(os.path.join(ROOT, "src", "assets", "ground", "sand.jpg"), 14, 0.15)
grass = turf()
h, rock = cliff()
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2
# (the ledges' risers are far steeper than the grain: a soft limit keeps both)
g = np.hypot(gx, gy)
k = 0.42 / np.percentile(g, 94)
k = k / np.sqrt(1 + (g * k / 0.4) ** 2)
cloud = noise(3, 26, 1.5)
save("ground_detail.jpg", [sand, grass, low(rock, 0.5)], 74)
save("ground_relief.jpg", [0.5 + gx * k, 0.5 + gy * k, 0.5 + 0.19 * cloud], 80)
fl = litter()
save("ground_litter.jpg", [fl[..., 0], fl[..., 1], fl[..., 2]], 76)
