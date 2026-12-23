"""Builds the two ground textures (src/castaway/assets/ground/*.jpg) the island's ground and its rocks are drawn with.

Three surfaces ride in the colour channels of one tile, so one texture sample gives them all; their colours are the shader's.
 - ground_detail.jpg: R sand grains (from the sand photo), G grass (from the grass photo), B rock: light faces, dark cracks
 - ground_relief.jpg: R G the rock's relief (a normal map's x and y), B soft cloudy noise
The photos lose everything broader than a few centimetres (their big light and dark patches are what showed the tiling), and
the rock is worked out here: broken slabs, cracks and grain. Everything wraps round. Mid grey (0.5) means "no change".
Run (needs numpy and Pillow): python -I scripts/build-ground.py . The output is committed; the game's build does not need this.
"""
import os
import numpy as np
from PIL import Image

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


def slabs(count, warp, amp):
    """broken slabs: distance to the cracks between them, and each slab's own tilted face"""
    y, x = np.mgrid[0:N, 0:N] / N
    x = x + warp * noise(2, 16, 2.2)
    y = y + warp * noise(2, 16, 2.2)
    p = rng.random((count, 2))
    g = rng.standard_normal((count, 2)) * amp
    h0 = rng.random(count)
    d1 = np.full((N, N), 9.0); d2 = d1.copy(); face = np.zeros((N, N)); tone = np.zeros((N, N))
    for i in range(count):
        dx = (x - p[i, 0] + 0.5) % 1 - 0.5
        dy = (y - p[i, 1] + 0.5) % 1 - 0.5
        d = np.hypot(dx, dy * 1.5)
        n = d < d1
        d2 = np.where(n, d1, np.minimum(d2, d))
        d1 = np.where(n, d, d1)
        face = np.where(n, h0[i] * 0.05 + dx * g[i, 0] + dy * g[i, 1], face)
        tone = np.where(n, h0[i], tone)
    return d2 - d1, face, tone


def save(name, chans, q):
    a = np.stack([np.clip(c, 0, 1) for c in chans], -1)
    # (every channel at full resolution: they are three pictures, not a colour)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, name), quality=q, subsampling=0, optimize=True)


os.makedirs(OUT, exist_ok=True)
sand = photo(os.path.join(ROOT, "public", "assets", "island", "sand.jpg"), 14, 0.15)
grass = photo(os.path.join(ROOT, "node_modules", "@dgreenheck", "ez-tree", "src", "app", "public", "grass.jpg"), 18, 0.12)
# (and tufts and clumps of it, a hand to half a metre across)
grass += 0.1 * np.clip(noise(5, 60, 1.3), -2.5, 2.5)

e1, f1, t1 = slabs(26, 0.022, 0.55)
e2, f2, t2 = slabs(150, 0.012, 0.5)
fine, mid = noise(40, 400, 1.0), noise(4, 60, 1.35)
crack1, crack2 = np.exp(-e1 / 0.006), np.exp(-e2 / 0.0035)
height = f1 + 0.5 * f2 + 0.012 * mid + 0.0016 * fine - 0.02 * crack1 - 0.008 * crack2
height = low(height, 0.8)
rock = 0.5 + 0.09 * (t1 - 0.5) + 0.07 * (t2 - 0.5) + 0.05 * mid + 0.055 * fine - 0.34 * crack1 - 0.17 * crack2
rock += 0.9 * (height - low(height, 9)) / 0.02 * 0.06

gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * N / 2
gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * N / 2
k = 0.42 / np.percentile(np.hypot(gx, gy), 97)
cloud = noise(3, 26, 1.5)
save("ground_detail.jpg", [sand, grass, low(rock, 0.5)], 74)
save("ground_relief.jpg", [0.5 + gx * k, 0.5 + gy * k, 0.5 + 0.19 * cloud], 80)
