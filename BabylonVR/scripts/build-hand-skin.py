"""Paints the first-person hands' skin: two pictures laid out by the arms' texture coordinates (scripts/build-hands.py).

  hand_relief: R, G the surface's tilt (a normal map), B how rough it is
  hand_tone:   R blood under the skin (0.5 none, more: redder, less: a blue vein), G shade (0.8 none, creases darker),
               B 0 the back of the hand, 0.5 the palm (pale, on dark skin much paler), 1 a fingernail
The game tints them with the player's own skin colour (src/castaway/render/skin.ts).

Everything is worked out on the arm's real shape in millimetres, from the joints: creases where the fingers bend, wrinkles
over the knuckles, the lines of the palm, tendons and veins on the back, nails, and the net of fine lines all skin has. The
height at each spot is a function of its place in space, so nothing breaks where the picture is cut.
Run (needs numpy, scipy, pillow):
  python -I scripts/build-hands.py --rest rest.npz ; python scripts/build-hand-skin.py rest.npz [picture size, 2048]
"""
import os
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "castaway", "assets", "hands")
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
D = np.load(sys.argv[1])
bone = {n: (D["head"][i], D["tail"][i]) for i, n in enumerate(D["bone"])}
MM = 64.0 / np.linalg.norm(bone["DEF-f_index01R"][0] - bone["DEF-f_pinky01R"][0])  # (the game scales the hand to this too)
pos, nor, tri, uv, W, names = D["pos"] * MM, D["nor"], D["tri"], D["uv"], D["W"], list(D["names"])
bone = {n: (a * MM, b * MM) for n, (a, b) in bone.items()}
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
FINGERS = ["f_index", "f_middle", "f_ring", "f_pinky", "thumb"]

# ---- which spot of the arm each pixel is
P = np.zeros((SIZE, SIZE, 3), np.float32); N = P.copy(); T = P.copy(); B = P.copy()
hit = np.zeros((SIZE, SIZE), bool)
wf = np.zeros((SIZE, SIZE, 5), np.float32)   # how much each finger owns it
VW = np.stack([sum(W[:, names.index(f"DEF-{f}{k}R")] for k in ("01", "02", "03")) for f in FINGERS], 1)
for t in range(len(tri)):
    q = uv[t] * SIZE; q = np.stack([q[:, 0], SIZE - q[:, 1]], 1) - 0.5
    x0, y0 = np.floor(q.min(0)).astype(int); x1, y1 = np.ceil(q.max(0)).astype(int)
    X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
    e1, e2 = q[1] - q[0], q[2] - q[0]; det = e1[0] * e2[1] - e1[1] * e2[0]
    if abs(det) < 1e-9: continue
    dx, dy = X - q[0, 0], Y - q[0, 1]
    b = (dx * e2[1] - dy * e2[0]) / det; c = (dy * e1[0] - dx * e1[1]) / det; a = 1 - b - c
    m = (a > -0.02) & (b > -0.02) & (c > -0.02)
    if not m.any(): continue
    k = np.stack([a[m], b[m], c[m]], 1); I = (Y[m], X[m]); v = tri[t]
    P[I] = k @ pos[v]; N[I] = unit(k @ nor[v]); wf[I] = k @ VW[v]; hit[I] = True
    d1, d2 = pos[v[1]] - pos[v[0]], pos[v[2]] - pos[v[0]]
    T[I] = unit((d1 * e2[1] - d2 * e1[1]) / det); B[I] = unit(-(d2 * e1[0] - d1 * e2[0]) / det)   # (picture rows run down)
at = np.nonzero(hit)
P, N, T, B, wf = P[at].astype(np.float64), N[at], T[at], B[at], wf[at]

# ---- noise in space
def noise(p, scale, seed):
    """smooth noise, about -1..1, `scale` mm a bump"""
    G = np.random.default_rng(seed).random((32, 32, 32)); q = p / scale + 100.5; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                o = o + G[(i[:, 0] + a) & 31, (i[:, 1] + b) & 31, (i[:, 2] + c) & 31] * (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
    return (o - 0.5) * 2.6
def seeds(size, seed):
    """points strewn over the skin, about `size` mm apart"""
    q = P[np.random.default_rng(seed).permutation(len(P))]; key = np.floor(q / size).astype(int)
    _, i = np.unique(key[:, 0] * 73856093 ^ key[:, 1] * 19349663 ^ key[:, 2] * 83492791, return_index=True)
    return cKDTree(q[i])
NET, FINE, SPOT = seeds(1.5, 1), seeds(0.75, 2), seeds(5.5, 3)

# ---- the hand's own axes
wrist, elbow = bone["DEF-handR"][0], bone["DEF-forearmR"][0]
mcp = {f: bone[f"DEF-{f}01R"][0] for f in FINGERS}
along = unit(mcp["f_middle"] - wrist); across = mcp["f_index"] - mcp["f_pinky"]; across = unit(across - along * (across @ along))
nail_t = D["nail"].astype(bool)
nails = {}
tri_c, tri_n = pos[tri].mean(1), unit(nor[tri].mean(1))
own = np.argmin(np.linalg.norm(tri_c[:, None] - np.stack([bone[f"DEF-{f}03R"][1] for f in FINGERS])[None], axis=2), 1)
for i, f in enumerate(FINGERS):
    m = nail_t & (own == i)
    nails[f] = (tri_c[m].mean(0), unit(tri_n[m].mean(0)))
back = np.cross(along, across); back = unit(back * np.sign(back @ sum(nails[f][1] for f in FINGERS[:4])))
hand = np.clip(1 - wf.sum(1), 0, 1)
fore_dir = unit(wrist - elbow)

def curve(U, V, pts, warp=0):
    """distance (mm) to a line drawn through points in the palm's plane, and how far along it (0..1)"""
    pts = np.array(pts, float); s = np.linspace(0, len(pts) - 1, (len(pts) - 1) * 6 + 1); i = np.minimum(s.astype(int), len(pts) - 2); f = (s - i)[:, None]
    g = lambda j: pts[np.clip(j, 0, len(pts) - 1)]
    a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
    L = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)
    best = np.full(len(U), 1e9); s_at = np.zeros(len(U))
    x, y = U + warp, V + warp * 0.7
    near = np.nonzero((x > L[:, 0].min() - 9) & (x < L[:, 0].max() + 9) & (y > L[:, 1].min() - 9) & (y < L[:, 1].max() + 9))[0]
    q = np.stack([x[near], y[near]], 1); bn, sn = best[near], s_at[near]
    for k in range(len(L) - 1):
        e = L[k + 1] - L[k]; h = np.clip(((q - L[k]) @ e) / (e @ e), 0, 1); r = np.linalg.norm(q - L[k] - h[:, None] * e, axis=1)
        m = r < bn; bn[m] = r[m]; sn[m] = (k + h[m]) / (len(L) - 1)
    best[near], s_at[near] = bn, sn
    return best, s_at
groove = lambda d, w: np.exp(-(d / w) ** 2)
ends = lambda s, a=0.12, b=0.12: smooth(0, a, s) * smooth(1, 1 - b, s)

PALM = [  # the palm's lines: depth, width, points (mm towards the index side, mm from the wrist)
    (0.55, 0.7, [(-42, 70), (-24, 73), (-6, 79), (8, 88), (15, 97)]),
    (0.55, 0.7, [(37, 74), (20, 70), (0, 62), (-18, 54), (-30, 46)]),
    (0.62, 0.75, [(37, 74), (24, 64), (12, 46), (7, 26), (10, 6)]),
    (0.24, 0.55, [(-2, 12), (1, 34), (0, 56), (3, 76)]),
    (0.3, 0.5, [(28, 52), (20, 44), (14, 38)]), (0.3, 0.5, [(33, 60), (24, 50), (17, 45)]), (0.28, 0.5, [(-34, 60), (-24, 58), (-15, 62)]),
    (0.25, 0.5, [(-36, 34), (-24, 36), (-14, 33)]), (0.25, 0.5, [(24, 30), (16, 33), (8, 33)]), (0.28, 0.5, [(-12, 84), (-9, 74), (-10, 64)]),
    (0.25, 0.5, [(30, 40), (22, 38), (12, 30)]), (0.25, 0.5, [(-30, 22), (-18, 27), (-6, 24)])]
VEINS = [  # on the back
    (1.5, [(-22, 80), (-19, 62), (-12, 44), (-14, 26), (-20, 6), (-20, -20)]), (1.4, [(6, 80), (7, 64), (0, 50), (-12, 44)]),
    (1.5, [(24, 76), (20, 58), (22, 40), (28, 20), (27, -4), (22, -30)]), (1.1, [(7, 64), (14, 55), (20, 58)]), (1.0, [(-14, 26), (0, 22), (12, 26), (22, 40)])]

def surface(p, full=False):
    """height (mm) at each spot; with `full` also blood, shade, roughness, palm and nail"""
    n1, n2, n3 = noise(p, 9, 11), noise(p, 3.2, 12), noise(p, 1.3, 13)
    r = p - wrist; U, V = r @ across, r @ along; c = N @ back
    h = 0.10 * n1 + 0.05 * n2
    red = 0.10 * n1 + 0.05 * n2; shade = 0.05 * n1 + 0.035 * n2; rough = 0.50 + 0.03 * n2
    pal = smooth(-0.05, -0.55, c) * hand * (1 - 0.82 * smooth(3, -14, V))      # (the inside of the arm only a little paler)
    crease = np.zeros(len(p)); nail_m = crease.copy(); knuck = crease.copy(); tipK = crease.copy()
    # ---- fingers
    for i, f in enumerate(FINGERS):
        w = wf[:, i]; sel = np.nonzero(w > 0.02)[0]
        q, nn, ww = p[sel], N[sel], w[sel]; th = f == "thumb"; on = smooth(0, 0.6, ww)
        J = [bone[f"DEF-{f}{k}R"][0] for k in ("01", "02", "03")] + [bone[f"DEF-{f}03R"][1]]
        ax = [unit(J[k + 1] - J[k]) for k in range(3)]
        nc, nd = nails[f]; big = 1.22 if th else 1.0 if f != "f_pinky" else 0.84
        dor = [unit(d0 - a * (d0 @ a)) for a, d0 in zip(ax, [nd if th else back, nd if th else back * 0.5 + nd * 0.5, nd])]
        jit = n3[sel] * 0.22 + n2[sel] * 0.35
        hh = np.zeros(len(q)); rr = hh.copy(); kk = hh.copy(); cc = hh.copy()
        cen = np.stack([(q - J[k]) @ ax[k] for k in range(3)], 1); seg = np.where(cen[:, 2] > 0, 2, np.where(cen[:, 1] > 0, 1, 0))
        pal_f = smooth(0.1, -0.45, (nn * np.stack(dor)[seg]).sum(1))
        for k in (1, 2):
            a = unit(ax[k - 1] + ax[k]); d0 = unit(dor[k - 1] + dor[k]); side = np.cross(a, d0); x = (q - J[k]) @ a; y = (q - J[k]) @ side; dd = nn @ d0
            # wrinkles over the knuckle: bent round it like ripples, uneven, a few run into each other
            big_k = (1.0 if k == 1 else 0.62) * big; env = groove(x, 6.8 * big_k) * smooth(0.12, 0.7, dd)
            wx = x * (1 + 0.16 * (y / 7) ** 2) + jit * 1.3
            for x0, dep in ((-6.0, 0.2), (-4.4, 0.3), (-2.9, 0.42), (-1.3, 0.5), (0.2, 0.5), (1.8, 0.46), (3.3, 0.34), (4.9, 0.24), (6.3, 0.15)):
                g = groove(wx - x0 * big_k - 0.4 * np.sin(y * 0.55 + x0 * 3), 0.42) * env * dep * big_k ** 0.6 * (0.75 + 0.4 * np.sin(y * 0.8 + x0 * 5)); hh -= g; cc += g * 0.7
            hh += 0.28 * env; kk = np.maximum(kk, env)
            # the creases inside, where it folds
            pm = smooth(0.15, -0.35, dd)
            for x0, dep in (((-1.2, 0.75), (1.3, 0.65)) if k == 1 or th else ((0.0, 0.7), (1.9, 0.25))):
                g = groove(x - x0 * big + jit * 0.6 - 0.035 * y * y, 0.62) * pm * dep; hh -= g; cc += g
        # (and where the finger meets the palm)
        x = (q - J[0]) @ ax[0]; L0 = np.linalg.norm(J[1] - J[0]); pm = smooth(0.1, -0.4, nn @ dor[0])
        for x0, dep in (((0.04, 0.3),) if th else ((0.50, 0.7), (0.57, 0.45))):
            g = groove(x - x0 * L0 + jit * 0.6, 0.7) * pm * dep; hh -= g; cc += g
        tip = smooth(0, 1, cen[:, 2] / np.linalg.norm(J[3] - J[2])); rr += 0.42 * tip + 0.3 * kk
        # ---- the nail
        a = unit(ax[2] - nd * (ax[2] @ nd)); side = np.cross(a, nd); x = (q - nc) @ a + 0.9; y = (q - nc) @ side; dd = nn @ nd
        Lx, Ly = (7.4, 6.1) if th else (5.9 * big, 5.0 * big)
        e = (np.abs(x / Lx) ** 2.6 + np.abs(y / Ly) ** 3.0) ** (1 / 2.8)    # 1 at the rim
        rim = (e - 1) * Ly; nm = smooth(0.2, -0.2, rim) * smooth(0.0, 0.25, dd); fold = smooth(0.0, 0.25, dd)
        hh = hh * (1 - nm) + nm * (0.16 + 0.022 * np.sin(y * 5.2 + 0.6 * np.sin(y * 1.7)))
        hh -= 0.42 * groove(rim, 0.34) * fold; hh += 0.34 * groove(rim - 1.1, 0.8) * fold * smooth(4, -2, x) * (1 - nm)
        cc = cc * (1 - nm) + groove(rim - 0.1, 0.3) * fold * 0.6
        h[sel] = h[sel] * (1 - ww * nm) + hh * on; crease[sel] += cc * on; red[sel] += rr * ww
        pal[sel] = np.maximum(pal[sel], pal_f * ww); knuck[sel] = np.maximum(knuck[sel], kk * ww); tipK[sel] = np.maximum(tipK[sel], tip * ww)
        nail_m[sel] = np.maximum(nail_m[sel], nm)
        if full:
            moon = nm * smooth(0.15, -0.15, np.hypot((x + Lx * 1.02) / (Lx * 0.52), y / (Ly * 0.72)) - 1); free = nm * smooth(Lx * 0.56, Lx * 0.64, x + 0.02 * y * y)
            red[sel] = red[sel] * (1 - nm) + nm * (0.34 * (1 - free) * (1 - 0.7 * moon) - 0.1 * free); shade[sel] = shade[sel] * (1 - nm) + nm * (0.02 + 0.13 * moon + 0.2 * free); rough[sel] = rough[sel] * (1 - nm) + nm * (0.27 + 0.1 * free)
    # ---- the hand
    warp = 1.1 * n1 + 0.4 * n2; flat = smooth(-0.1, -0.6, c) * smooth(0.05, 0.5, hand)
    for dep, wid, pts in PALM:
        d, s = curve(U, V, pts, warp); g = groove(d, wid) * ends(s) * dep * flat * (0.8 + 0.35 * n2); h -= g; crease += g
        h += 0.18 * dep * groove(d - 2.0, 1.6) * flat
    for v0, dep in ((-1, 0.55), (-8, 0.42), (3.5, 0.2)):       # (the lines round the wrist)
        g = groove(V - v0 - 0.0035 * U * U + warp * 0.9, 0.7) * smooth(0.1, -0.35, c) * dep; h -= g; crease += g
    top = smooth(0.1, 0.65, c) * smooth(0.1, 0.7, hand)
    for f in FINGERS[:4]:     # the tendons, fanning out from the wrist to the knuckles
        m = mcp[f] - wrist; e = np.array([m @ across, m @ along]); o = np.array([e[0] * 0.18, 4.0])
        d, s = curve(U, V, [o, o * 0.55 + e * 0.45, e], 0.5 * n1); h += 0.62 * groove(d, 2.5) * smooth(0.12, 0.5, s) * smooth(1.0, 0.86, s) * top
        # and the knuckle itself: loose skin in short creases over it
        kx, ky = V - e[1], U - e[0]; env = groove(np.hypot(kx, ky), 8.5) * top; h += 0.5 * env; knuck = np.maximum(knuck, env * 0.8)
        for x0 in (-6.5, -4.4, -2.5, -0.6, 1.3, 3.2, 5.0):
            g = groove(kx - x0 + 0.02 * ky * ky + 1.5 * n2 + 0.6 * n3, 0.5) * env * 0.24; h -= g; crease += g * 0.7
    vein = np.zeros(len(p))
    for wid, pts in VEINS:
        d, s = curve(U, V, pts, 2.4 * n1); vein = np.maximum(vein, groove(d, wid * 1.15) * ends(s, 0.15, 0.2) * smooth(0.0, 0.5, c) * hand)
    # ---- the forearm: a few long veins
    fa = r @ fore_dir; fx = r - fa[:, None] * fore_dir; ang = np.arctan2(fx @ across, fx @ back)
    for a0, wob in ((2.3, 0.3), (-2.6, 0.25), (3.0, 0.2), (0.7, 0.3)):
        da = np.angle(np.exp(1j * (ang - a0 - wob * np.sin(fa * 0.035 + a0 * 3) - 0.05 * n1))) * 26
        vein = np.maximum(vein, 0.7 * groove(da, 1.7) * smooth(-14, -40, fa))
    h += 0.3 * vein
    # ---- the net of fine lines, coarser on the back, faint in the palm, none on the nails
    skin = 1 - nail_m; amt = (1 - 0.62 * pal) * skin
    d = NET.query(p, k=2, workers=-1)[0]; g = np.exp(-(d[:, 1] - d[:, 0]) / 0.17); h -= 0.055 * g * amt; net = g * amt
    d = FINE.query(p, k=2, workers=-1)[0]; h -= 0.022 * np.exp(-(d[:, 1] - d[:, 0]) / 0.12) * skin
    h += 0.02 * n3 * skin
    if not full: return h
    red += (0.10 * noise(p, 4.5, 14) + 0.05 * noise(p, 22, 15)) * skin
    d, k = SPOT.query(p, workers=-1); pick = (k * 2654435761 % 997) / 997
    hair = groove(d, 0.22) * (pick < 0.6) * smooth(-0.1, 0.5, c) * smooth(8, -25, V) * 0.35        # (follicles on the arm)
    freck = groove(d, 0.55 + 0.5 * pick) * (pick > 0.95) * smooth(0.0, 0.5, c) * skin * 0.16
    red += 0.34 * knuck * skin + 0.16 * pal * (0.6 + 0.6 * noise(p, 6, 16)) + 0.45 * np.clip(crease, 0, 1) + 0.9 * freck - 0.2 * vein * skin
    shade += -0.34 * np.clip(crease, 0, 1.2) - 0.05 * net - 0.10 * knuck * skin - hair - freck - 0.035 * vein
    rough += 0.07 * knuck + 0.05 * net - 0.05 * tipK * pal - 0.04 * pal
    return h, red, shade, np.clip(rough, 0.2, 0.8), pal * skin, nail_m

h, red, shade, rough, pal, nail_m = surface(P, True)
EPS = 0.2
n = unit(np.stack([(h - surface(P + T * EPS)) / EPS, (h - surface(P + B * EPS)) / EPS, np.ones(len(h))], 1))
def save(name, cols, fill):
    im = np.zeros((SIZE, SIZE, 3), np.float32); im[at] = np.stack(cols, 1)
    far, idx = distance_transform_edt(~hit, return_indices=True); im = im[idx[0], idx[1]]      # (no dark rims)
    im[far > 14] = fill
    im = np.clip(im * 255 + 0.5, 0, 255).astype(np.uint8)
    for s, tag in ((SIZE, ""), (SIZE // 2, "_s")):
        f = os.path.join(OUT, f"{name}{tag}.webp"); Image.fromarray(im).resize((s, s), Image.LANCZOS).save(f, quality=86, method=4); print(name + tag, os.path.getsize(f))
save("hand_relief", [n[:, 0] * 0.5 + 0.5, n[:, 1] * 0.5 + 0.5, rough], (0.5, 0.5, 0.5))
save("hand_tone", [np.clip(0.5 + 0.5 * red, 0, 1), np.clip((1 + shade) * 0.8, 0, 1), 0.5 * pal + nail_m], (0.5, 0.8, 0))
