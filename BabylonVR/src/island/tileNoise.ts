import { Constants, RawTexture, type Scene, Texture } from "@babylonjs/core";

// Small repeating noise pictures, worked out once at the start: the sea's fine ripples and foam and the clouds read them
// instead of working noise out for every pixel of every frame (dozens of hashes a pixel). Their mip levels also smooth the
// detail away with distance, so far water and far clouds do not sparkle.

function rng(seed: number) {
    let s = seed;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** repeating gradient-free value noise with smooth cells: `cells` across, added into `out` (n x n) times `amp` */
function addValue(out: Float32Array, n: number, cells: number, amp: number, rnd: () => number) {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = rnd() * 2 - 1;
    const i0 = new Int32Array(n), i1 = new Int32Array(n), w = new Float32Array(n);
    for (let x = 0; x < n; x++) {
        const f = (x / n) * cells, i = Math.floor(f), t = f - i;
        i0[x] = i % cells; i1[x] = (i + 1) % cells; w[x] = t * t * t * (t * (t * 6 - 15) + 10);
    }
    for (let y = 0; y < n; y++) {
        const a = i0[y] * cells, b = i1[y] * cells, v = w[y];
        for (let x = 0; x < n; x++) {
            const p = i0[x], q = i1[x], u = w[x];
            const top = g[a + p] + (g[a + q] - g[a + p]) * u, bot = g[b + p] + (g[b + q] - g[b + p]) * u;
            out[y * n + x] += amp * (top + (bot - top) * v);
        }
    }
}

/** repeating cell noise: distance to the nearest point (F1) and to the second nearest (F2), in cells */
function cellular(n: number, cells: number, rnd: () => number, bend = 0): { f1: Float32Array; f2: Float32Array } {
    const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
    for (let i = 0; i < px.length; i++) { px[i] = rnd(); py[i] = rnd(); }
    const f1 = new Float32Array(n * n), f2 = new Float32Array(n * n);
    // (`bend`: the cells pulled about by a slower noise, so their edges curve)
    const wx = new Float32Array(n * n), wy = new Float32Array(n * n);
    if (bend) { addValue(wx, n, cells, bend, rnd); addValue(wx, n, cells * 2, bend * 0.4, rnd); addValue(wy, n, cells, bend, rnd); addValue(wy, n, cells * 2, bend * 0.4, rnd); }
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const fy = (y / n) * cells + wy[y * n + x] + cells, cy = Math.floor(fy);
            const fx = (x / n) * cells + wx[y * n + x] + cells, cx = Math.floor(fx);
            let a = 9, b = 9;
            for (let j = -1; j <= 1; j++) {
                const gy = (cy + j + cells) % cells;
                for (let i = -1; i <= 1; i++) {
                    const k = gy * cells + ((cx + i + cells) % cells);
                    const dx = cx + i + px[k] - fx, dy = cy + j + py[k] - fy, d = dx * dx + dy * dy;
                    if (d < a) { b = a; a = d; } else if (d < b) b = d;
                }
            }
            f1[y * n + x] = Math.sqrt(a); f2[y * n + x] = Math.sqrt(b);
        }
    }
    return { f1, f2 };
}

function make(scene: Scene, name: string, data: Uint8Array, n: number, aniso: number) {
    const t = RawTexture.CreateRGBATexture(data, n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    t.name = name;
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = aniso;
    t.gammaSpace = false;
    return t;
}
/** spread a picture's values evenly over 0..1 (so a threshold is a share: 0.7 leaves 70% below it) */
function equalize(a: Float32Array) {
    let lo = Infinity, hi = -Infinity;
    for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const B = 2048, k = (B - 1) / (hi - lo || 1), h = new Float32Array(B + 1);
    for (const v of a) h[Math.floor((v - lo) * k) + 1]++;
    for (let i = 1; i <= B; i++) h[i] += h[i - 1];
    for (let i = 0; i < a.length; i++) { const f = (a[i] - lo) * k, j = Math.floor(f); a[i] = (h[j] + (h[j + 1] - h[j]) * (f - j)) / a.length; }
}
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/**
 * Water detail, repeating. RG: the slope of small wind ripples (0.5 = flat), B: foam lace (the web of bubbles, 1 on its
 * threads), A: slow patchy noise that breaks things up.
 */
export function waterDetailTexture(scene: Scene, n: number, aniso: number): RawTexture {
    const rnd = rng(4021), h = new Float32Array(n * n);
    // ripples: many small sine waves running mostly one way (whole numbers of waves across, so the picture repeats)
    const TAB = 1024, sin = new Float32Array(TAB), cos = new Float32Array(TAB);
    for (let i = 0; i < TAB; i++) { sin[i] = Math.sin((i / TAB) * Math.PI * 2); cos[i] = Math.cos((i / TAB) * Math.PI * 2); }
    const sx = new Float32Array(n * n), sz = new Float32Array(n * n), step = TAB / n;
    for (let w = 0; w < 64; w++) {
        const k = 3 + Math.pow(rnd(), 1.3) * (n / 9), a = -1.6 + (rnd() + rnd() - 1) * 2.2;
        const kx = Math.round(Math.cos(a) * k), kz = Math.round(Math.sin(a) * k), kk = Math.hypot(kx, kz);
        if (kk < 1) continue;
        const slope = 0.15 / Math.pow(kk, 0.2), ux = (kx / kk) * slope, uz = (kz / kk) * slope, ph = Math.floor(rnd() * TAB);
        for (let y = 0; y < n; y++) {
            const row = kz * y * step + ph + TAB * 64 * n;
            for (let x = 0; x < n; x++) {
                const c = cos[(row + kx * x * step) & (TAB - 1)];
                sx[y * n + x] += ux * c; sz[y * n + x] += uz * c;
            }
        }
    }
    addValue(h, n, 4, 0.5, rnd); addValue(h, n, 9, 0.3, rnd); addValue(h, n, 21, 0.2, rnd);
    const big = cellular(n, 8, rnd, 0.55), small = cellular(n, 21, rnd, 0.5);
    const data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
        data[i * 4] = byte(0.5 + sx[i] * 0.5); data[i * 4 + 1] = byte(0.5 + sz[i] * 0.5);
        // (the threads between bubbles: where the nearest and the second nearest point are equally far)
        const e1 = 1 - Math.min(1, (big.f2[i] - big.f1[i]) * 2.1), e2 = 1 - Math.min(1, (small.f2[i] - small.f1[i]) * 2.2);
        data[i * 4 + 2] = byte(Math.min(1, 0.55 * e1 * Math.sqrt(e1) + 0.6 * e2 * e2 * (0.25 + 0.75 * e1)));
        data[i * 4 + 3] = byte(0.5 + h[i] * 0.75);
    }
    return make(scene, "waterDetail", data, n, aniso);
}

let CAUSTICS: RawTexture | null = null;
/**
 * Sunlight on the sea floor, repeating: a small choppy patch of water worked out as a height map, a grid of sun rays bent
 * by its slopes and counted where they land, which gives the bright web real water throws. One number per pixel (0..1).
 */
export function causticTexture(scene: Scene, lean = false): RawTexture {
    if (CAUSTICS && CAUSTICS.getScene() === scene) return CAUSTICS;
    const n = 256, R = 3, m = n * R, rnd = rng(733), acc = new Float32Array(n * n);
    const waves: number[][] = [];
    for (let w = 0; w < 22; w++) {
        const k = 2 + Math.floor(Math.pow(rnd(), 1.4) * 7), a = rnd() * Math.PI * 2, kx = Math.round(Math.cos(a) * k), kz = Math.round(Math.sin(a) * k), kk = Math.hypot(kx, kz);
        if (kk) waves.push([kx, kz, 1 / Math.pow(kk, 1.35) / kk, rnd() * Math.PI * 2]);
    }
    // (sine tables along each axis: cos(a + b) from the two)
    const T = waves.map(([kx, kz, s, ph]) => {
        const c = new Float32Array(m * 4);
        for (let i = 0; i < m; i++) { const p = (i / m) * Math.PI * 2; c[i * 4] = Math.cos(kx * p + ph); c[i * 4 + 1] = Math.sin(kx * p + ph); c[i * 4 + 2] = Math.cos(kz * p); c[i * 4 + 3] = Math.sin(kz * p); }
        return { c, gx: kx * s, gz: kz * s };
    });
    const F = n * 0.034;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
        let gx = 0, gz = 0;
        for (const t of T) { const v = t.c[x * 4] * t.c[y * 4 + 2] - t.c[x * 4 + 1] * t.c[y * 4 + 3]; gx += t.gx * v; gz += t.gz * v; }
        const px = x / R + gx * F + n * 4, pz = y / R + gz * F + n * 4, ix = Math.floor(px), iz = Math.floor(pz), fx = px - ix, fz = pz - iz;
        const a = (iz % n) * n, b = ((iz + 1) % n) * n, c = ix % n, d = (ix + 1) % n;
        acc[a + c] += (1 - fx) * (1 - fz); acc[a + d] += fx * (1 - fz); acc[b + c] += (1 - fx) * fz; acc[b + d] += fx * fz;
    }
    const data = new Uint8Array(n * n * 4);
    const at = (i: number) => byte(Math.min(1, acc[i] / (R * R) / 5));
    // (R: the web. G: the web and itself turned a quarter laid over each other, bright where both are: what the two sliding
    //  sheets come to, for phones and headsets, which read it once)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x, v = at(i);
        data[i * 4] = data[i * 4 + 2] = v; data[i * 4 + 1] = Math.min(v, at(((n - x + 91) % n) * n + ((y + 37) % n))); data[i * 4 + 3] = 255;
    }
    return (CAUSTICS = make(scene, "caustics", data, n, lean ? 1 : 4));
}

/**
 * Clouds, repeating. R: heaped billows (what makes a cloud's shape), G: fine billows (its cauliflower edges), B: big slow
 * banks (where clouds crowd together), A: wispy streaks (high cirrus).
 */
export function cloudTexture(scene: Scene, n: number): RawTexture {
    const rnd = rng(977), r = new Float32Array(n * n), b = new Float32Array(n * n), s = new Float32Array(n * n);
    addValue(r, n, 6, 0.5, rnd); addValue(r, n, 13, 0.24, rnd); addValue(r, n, 27, 0.1, rnd);
    addValue(b, n, 3, 0.6, rnd); addValue(b, n, 7, 0.35, rnd); addValue(b, n, 15, 0.15, rnd);
    addValue(s, n, 5, 0.4, rnd); addValue(s, n, 11, 0.3, rnd); addValue(s, n, 24, 0.2, rnd); addValue(s, n, 50, 0.1, rnd);
    const c1 = cellular(n, 9, rnd).f1, c2 = cellular(n, 19, rnd).f1, c3 = cellular(n, 40, rnd).f1;
    const data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) r[i] += 1.1 * (0.6 * (1 - c1[i]) + 0.28 * (1 - c2[i]) + 0.12 * (1 - c3[i]));
    equalize(r); equalize(b);
    for (let i = 0; i < n * n; i++) {
        data[i * 4] = byte(r[i]);
        data[i * 4 + 1] = byte(0.62 * (1 - c2[i]) + 0.42 * (1 - c3[i]));
        data[i * 4 + 2] = byte(b[i]);
        data[i * 4 + 3] = byte(0.5 + s[i] * 0.8);
    }
    return make(scene, "cloudNoise", data, n, 4);
}

/**
 * The colours of a low sun over the sky (`d`: the direction looked in, `sun`: the sun's compass direction, `k`: how much):
 * gold and orange low down towards the sun, with its glow in the haze, rose above, violet away from it, dusk blue overhead.
 */
export const DUSK_GLSL = `
vec4 duskSky(vec3 d, vec2 sun, float k) {
    float y = max(d.y, 0.0), ts = dot(normalize(d.xz + vec2(1e-5)), sun) * 0.5 + 0.5, s2 = ts * ts, s4 = s2 * s2;
    vec3 lowC = mix(vec3(0.40, 0.27, 0.36), vec3(1.2, 0.50, 0.14), s4);
    vec3 midC = mix(vec3(0.24, 0.22, 0.40), vec3(0.86, 0.36, 0.24), s2 * ts);
    vec3 topC = mix(vec3(0.07, 0.12, 0.31), vec3(0.20, 0.20, 0.44), s2);
    vec3 c = mix(mix(lowC, midC, smoothstep(0.0, 0.2, y)), topC, smoothstep(0.12, 0.6, y));
    float g = max(dot(normalize(vec3(d.x, d.y * 1.6, d.z)), vec3(sun.x, 0.0, sun.y)), 0.0), g4 = g * g * g * g, g16 = g4 * g4 * g4 * g4;
    c += vec3(1.3, 0.62, 0.16) * (g16 * 0.4 + g16 * g16 * g16 * g16 * 0.7);
    return vec4(c, k * mix(0.98, 0.9, smoothstep(0.1, 0.95, y)));
}`;
