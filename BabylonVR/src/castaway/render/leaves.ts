import { Constants, RawTexture, type Scene, type ThinEngine } from "@babylonjs/core";

// The plants' leaf pictures, drawn once at the start and cut out by their alpha: a coconut palm's frond, a strip of grass,
// a sprig for the bushes and a spray for the jungle trees' crowns. Leaves have a midrib, veins, one half in more light than
// the other, and each its own shade. Near white where a plant's own colours tint them.
//
// Layout shared by all but the grass: the picture lies in the square from (0, 0) to (0.94, 0.94); a solid white patch in the
// top right corner (LEAF_SOLID in world/geo.ts) is for the parts of a plant that are not leaf cards (trunks, berries).

const R0 = 0.94;
/** the alpha the materials cut at (vegetation.ts) */
export const LEAF_CUT = 0.42;
let size = 1024;
/** small GPUs: pictures half the size (call before the first is made) */
export function smallLeaves() { size = 512; }
export const leavesAreSmall = () => size <= 512;

function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
function sheet(w: number, h: number) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    return cv.getContext("2d", { willReadFrequently: true })!;
}
type RGB = [number, number, number];
const css = (c: RGB, k = 1) => `rgb(${Math.min(255, Math.round(c[0] * k))},${Math.min(255, Math.round(c[1] * k))},${Math.min(255, Math.round(c[2] * k))})`;

/**
 * The drawing as a texture with mip levels of its own: each level's colours are averaged from the leaves only (no dark or
 * white rims), and its alpha is lifted until as much of it passes the cut as in the full picture. (Plain mip levels average
 * thin leaves away: a frond turned to a few threads ten metres off.)
 */
function leafSheet(scene: Scene, name: string, ctx: CanvasRenderingContext2D, solid: boolean, wrapU = false): RawTexture {
    const W = ctx.canvas.width, H = ctx.canvas.height, img = ctx.getImageData(0, 0, W, H).data;
    let px = new Float32Array(W * H * 4), w = W, h = H, pass = 0;
    const patch = Math.round(W * 0.043);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        // (canvas rows run down, texture rows up)
        const o = (y * W + x) * 4, q = ((H - 1 - y) * W + x) * 4;
        const white = solid && x >= W - patch && y < patch, a = white ? 1 : img[o + 3] / 255;
        for (let c = 0; c < 3; c++) px[q + c] = (white ? 255 : img[o + c]) * a;
        px[q + 3] = a;
        if (a > LEAF_CUT) pass++;
    }
    const share = pass / (W * H), levels: Uint8Array[] = [];
    let mid: RGB = [150, 150, 142];
    for (;;) {
        const n = w * h, out = new Uint8Array(n * 4), hist = new Uint32Array(1025);
        let sr = 0, sg = 0, sb = 0, sa = 0;
        for (let i = 0; i < n; i++) { hist[Math.min(1024, Math.floor(px[i * 4 + 3] * 1024))]++; sr += px[i * 4]; sg += px[i * 4 + 1]; sb += px[i * 4 + 2]; sa += px[i * 4 + 3]; }
        if (levels.length === 0) mid = [sr / sa, sg / sa, sb / sa];
        // (the alpha that `share` of the pixels are above: it becomes the cut)
        let k = 1;
        if (levels.length) { let c = 0, t = 1024; while (t > 1 && c + hist[t] < share * n) c += hist[t--]; k = Math.min(6, Math.max(1, LEAF_CUT / ((t + 0.5) / 1024))); }
        for (let i = 0; i < n; i++) {
            const a = px[i * 4 + 3];
            for (let c = 0; c < 3; c++) out[i * 4 + c] = a > 0.004 ? px[i * 4 + c] / a : mid[c];
            out[i * 4 + 3] = Math.min(255, Math.round(a * k * 255));
        }
        levels.push(out);
        if (w === 1 && h === 1) break;
        const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), nx = new Float32Array(nw * nh * 4), dx = w > 1 ? 1 : 0, dy = h > 1 ? 1 : 0;
        for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) {
            const a = (y * (dy + 1) * w + x * (dx + 1)) * 4 + c;
            nx[(y * nw + x) * 4 + c] = (px[a] + px[a + dx * 4] + px[a + dy * w * 4] + px[a + (dy * w + dx) * 4]) / 4;
        }
        px = nx; w = nw; h = nh;
    }
    const t = RawTexture.CreateRGBATexture(levels[0], W, H, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    const eng = scene.getEngine() as unknown as ThinEngine;
    for (let l = 1; l < levels.length; l++) eng._uploadDataToTextureDirectly(t.getInternalTexture()!, levels[l], 0, l);
    t.name = name;
    t.hasAlpha = true;
    t.anisotropicFilteringLevel = size > 512 ? 4 : 1;
    t.wrapU = wrapU ? Constants.TEXTURE_WRAP_ADDRESSMODE : Constants.TEXTURE_CLAMP_ADDRESSMODE;
    t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    return t;
}

/** one broad leaf from its foot at (x, y), pointing along `ang` (0: up): two halves, a midrib, side veins, a paler rim */
function broadLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, wid: number, col: RGB, shade: number, veins = true) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const half = (sg: number) => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(sg * wid * 0.95, -len * 0.16, sg * wid * 0.95, -len * 0.62, 0, -len);
        ctx.closePath();
    };
    for (const sg of [1, -1]) {
        const g = ctx.createLinearGradient(0, 0, sg * wid * 0.75, -len * 0.5);
        const k = shade * (sg > 0 ? 1.08 : 0.84);
        g.addColorStop(0, css(col, k * 0.82)); g.addColorStop(0.55, css(col, k)); g.addColorStop(1, css(col, k * 1.1));
        ctx.fillStyle = g;
        half(sg); ctx.fill();
        if (veins && len > 26) {
            ctx.save(); half(sg); ctx.clip();
            ctx.strokeStyle = `rgba(0,0,0,${0.13 / Math.max(0.6, shade)})`;
            ctx.lineWidth = Math.max(0.7, len * 0.012);
            ctx.beginPath();
            for (let i = 1; i < 8; i++) { const yy = -len * (i / 8.6); ctx.moveTo(0, yy); ctx.quadraticCurveTo(sg * wid * 0.4, yy - len * 0.06, sg * wid * 0.85, yy - len * 0.17); }
            ctx.stroke();
            ctx.restore();
        }
    }
    ctx.strokeStyle = css([Math.min(255, col[0] * 1.12), Math.min(255, col[1] * 1.08), col[2]], Math.min(1.25, shade * 1.22));
    ctx.lineWidth = Math.max(0.8, len * 0.022);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.93); ctx.stroke();
    ctx.restore();
}

let LEAVES: RawTexture | null = null;
/** The bushes' leaf cards: a branching sprig, its stem at the bottom middle, small leaves in pairs along each twig. */
export function leafTexture(scene: Scene): RawTexture {
    if (LEAVES && LEAVES.getScene() === scene) return LEAVES;
    const S = size, R = S * R0, ctx = sheet(S, S), rnd = rng(7), x0 = R / 2, y0 = S - 2;
    const tone = (): RGB => { const w = rnd(); return [205 + 40 * w, 222 + 14 * w, 178 - 34 * w]; };
    const twig = (x: number, y: number, a: number, len: number, shade: number, n: number) => {
        const ex = x + Math.sin(a) * len, ey = y - Math.cos(a) * len;
        ctx.strokeStyle = css([150, 128, 92], shade); ctx.lineWidth = S * 0.0065; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
        for (let i = 0; i < n; i++) {
            const k = (i + 0.6) / n, px = x + (ex - x) * k, py = y + (ey - y) * k, l = R * (0.135 - 0.045 * k) * (0.85 + rnd() * 0.3);
            for (const sg of [-1, 1]) broadLeaf(ctx, px, py, a + sg * (0.65 + rnd() * 0.5), l, l * 0.34, tone(), shade * (0.8 + rnd() * 0.3));
        }
        broadLeaf(ctx, ex, ey, a + (rnd() - 0.5) * 0.3, R * 0.1, R * 0.033, tone(), shade * 1.08);
    };
    // (the ones behind first, in their shade)
    for (let i = 0; i < 9; i++) { const a = (rnd() - 0.5) * 1.7, k = 0.12 + rnd() * 0.45; twig(x0 + Math.sin(a) * R * k * 0.6, y0 - R * k, a * 1.25, R * (0.22 + rnd() * 0.12), 0.5 + rnd() * 0.12, 4); }
    for (let i = 0; i < 10; i++) { const a = (i / 9 - 0.5) * 1.55 + (rnd() - 0.5) * 0.2, k = 0.03 + (i % 3) * 0.17; twig(x0 + Math.sin(a) * R * k, y0 - Math.cos(a) * R * k, a * 1.15, R * (0.33 + rnd() * 0.1), 0.78 + rnd() * 0.2, 5); }
    return (LEAVES = leafSheet(scene, "bushLeaves", ctx, true));
}

let CROWN: RawTexture | null = null;
/** The jungle trees' leaf cards: a spray of small leaves on forking twigs, open and ragged, dark ones underneath, lit ones on top. */
export function crownTexture(scene: Scene): RawTexture {
    if (CROWN && CROWN.getScene() === scene) return CROWN;
    const S = size, R = S * R0, cx = R / 2, cy = S - R / 2, ctx = sheet(S, S), rnd = rng(11);
    const tone = (): RGB => { const w = rnd() * rnd(); return [204 + 46 * w, 222 + 10 * w, 172 - 40 * w]; };
    /** a twig with leaves both ways along it, one at its end; `fork`: side twigs on it, shorter */
    const twig = (x: number, y: number, ang: number, len: number, shade: number, fork: number) => {
        const bend = (rnd() - 0.5) * 0.5, n = Math.max(3, Math.round(len / (R * 0.03)));
        let px = x, py = y, a = ang;
        for (let i = 0; i < n; i++) {
            const k = (i + 0.5) / n, nx = px + Math.sin(a) * len / n, ny = py - Math.cos(a) * len / n;
            ctx.strokeStyle = css([128, 110, 80], shade * 0.9); ctx.lineWidth = S * (0.0014 + 0.0026 * (1 - k)) * (fork ? 1.3 : 1);
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
            if (fork && i > 0 && i % 2 === 1) twig(nx, ny, a + (i % 4 === 1 ? 1 : -1) * (0.55 + rnd() * 0.45), len * (0.52 - 0.28 * k) * (0.8 + rnd() * 0.4), shade * (0.86 + rnd() * 0.2), fork - 1);
            const l = R * (0.056 - 0.014 * k) * (0.75 + rnd() * 0.5);
            for (const sg of [-1, 1]) if (rnd() < 0.93) broadLeaf(ctx, nx, ny, a + sg * (0.6 + rnd() * 0.65), l, l * (0.27 + rnd() * 0.08), tone(), shade * (0.74 + rnd() * 0.36));
            px = nx; py = ny; a += bend / n;
        }
        broadLeaf(ctx, px, py, a + (rnd() - 0.5) * 0.4, R * 0.05, R * 0.0155, tone(), shade * 1.06);
    };
    // a little shade in the middle, then the twigs over it, each pass lighter: with sky between them all the way in
    for (let i = 0; i < 34; i++) {
        const a = i * 2.39996, k = Math.sqrt((i + 0.5) / 34) * R * 0.13, l = R * (0.045 + rnd() * 0.025);
        broadLeaf(ctx, cx + Math.sin(a) * k, cy - Math.cos(a) * k, a + (rnd() - 0.5) * 4, l, l * 0.33, tone(), 0.42 + rnd() * 0.22, false);
    }
    const reach = [0.49, 0.36, 0.5, 0.3, 0.46, 0.5, 0.33];
    for (let i = 0; i < 7; i++) { const a = i * 0.8976 + 0.3 + (rnd() - 0.5) * 0.36; twig(cx + Math.sin(a) * R * 0.03, cy - Math.cos(a) * R * 0.03, a, R * reach[i] * 0.88, 0.62 + rnd() * 0.16, 1); }
    for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.75 + rnd() * 0.4; twig(cx + Math.sin(a) * R * 0.03, cy - Math.cos(a) * R * 0.03, a, R * (0.25 + rnd() * 0.13), 0.84 + rnd() * 0.2, 1); }
    return (CROWN = leafSheet(scene, "crownLeaves", ctx, true));
}

const BARK: (RawTexture | null)[] = [null, null];
/**
 * Bark, repeating both ways: r and g how steeply it slopes sideways and upwards, b how high it stands (the bottoms of the cracks 0),
 * a broad blotches for lichen, moss and weathering. `jungle`: long plates with cracks winding between them, else a palm's ring
 * scars with short cracks running up through them. Read by render/foliage.ts.
 */
export function barkTexture(scene: Scene, jungle: boolean): RawTexture {
    const k = jungle ? 1 : 0, had = BARK[k];
    if (had && had.getScene() === scene) return had;
    const S = size > 512 ? 512 : 256, H = new Float32Array(S * S), blot = new Float32Array(S * S), px = new Uint8Array(S * S * 4);
    const hash = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
    const ease = (t: number) => t * t * (3 - 2 * t), step = (a: number, b: number, x: number) => ease(Math.max(0, Math.min(1, (x - a) / (b - a))));
    // (both repeat after `nx` by `ny` cells)
    const noise = (u: number, v: number, nx: number, ny: number, s: number) => {
        const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), a = ease(x - i), b = ease(y - j), i0 = ((i % nx) + nx) % nx, j0 = ((j % ny) + ny) % ny, i1 = (i0 + 1) % nx, j1 = (j0 + 1) % ny;
        return (hash(i0, j0, s) * (1 - a) + hash(i1, j0, s) * a) * (1 - b) + (hash(i0, j1, s) * (1 - a) + hash(i1, j1, s) * a) * b;
    };
    const cracks = (u: number, v: number, nx: number, ny: number, s: number) => {
        const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y);
        let d1 = 9, d2 = 9;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
            const ci = (((i + a) % nx) + nx) % nx, cj = (((j + b) % ny) + ny) % ny, dx = i + a + hash(ci, cj, s) - x, dy = j + b + hash(ci, cj, s + 5) - y, d = Math.sqrt(dx * dx + dy * dy);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
        return d2 - d1;
    };
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const u = i / S, v = j / S, o = j * S + i;
        blot[o] = 0.5 * noise(u, v, 4, 4, 1) + 0.3 * noise(u, v, 9, 9, 2) + 0.2 * noise(u, v, 26, 26, 3);
        const grain = noise(u, v, 88, 22, 4), pore = noise(u, v, 60, 60, 6);
        if (jungle) {
            // (long narrow plates: the big cracks deep in some places and closed in others, finer ones over each plate, then the fibres)
            const wu = u + 0.05 * (noise(u, v, 5, 6, 7) - 0.5) + 0.022 * (noise(u, v, 18, 26, 8) - 0.5) + 0.008 * (noise(u, v, 60, 60, 17) - 0.5), wv = v + 0.07 * (noise(u, v, 9, 7, 9) - 0.5);
            const open = step(0.2, 0.75, noise(u, v, 7, 5, 18)), big = 1 - (0.35 + 0.65 * open) * (1 - step(0.0, 0.1 + 0.17 * noise(u, v, 11, 8, 19), cracks(wu, wv, 22, 4, 10)));
            const small = step(0.0, 0.4, cracks(wu + 0.31, wv, 52, 15, 12)), flake = noise(u, v, 24, 40, 20);
            H[o] = big * (0.34 + 0.28 * small + 0.16 * noise(u, v, 13, 9, 13) + 0.12 * flake) + 0.15 * grain * (0.3 + 0.7 * big) + 0.07 * pore;
        } else {
            const y = v * 10 + 0.7 * (noise(u, v, 5, 5, 14) - 0.5) + 0.16 * (noise(u, v, 24, 20, 15) - 0.5), f = y - Math.floor(y), row = ((Math.floor(y) % 10) + 10) % 10;
            // each scar a lip standing out over a groove, its band sloping back under the next; cracks up through some bands
            const lip = step(0.0, 0.1, f) * (1 - 0.55 * step(0.12, 0.95, f)), crack = 1 - 0.34 * step(0.6, 0.95, noise(u, v, 74, 12, 16 + row)) * step(0.1, 0.3, f);
            H[o] = (0.25 + 0.6 * lip) * crack + 0.12 * grain + 0.06 * pore;
        }
    }
    // (heights in metres over texels in metres: jungle 1.5 by 1.6 m a picture, palm 1.6 by 1.25)
    const deep = jungle ? 0.028 : 0.013, du = (jungle ? 1.5 : 1.6) / S, dv = (jungle ? 1.6 : 1.25) / S;
    const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const o = j * S + i, gx = (H[j * S + ((i + 1) % S)] - H[j * S + ((i + S - 1) % S)]) * deep / (2 * du), gy = (H[((j + 1) % S) * S + i] - H[((j + S - 1) % S) * S + i]) * deep / (2 * dv);
        px[o * 4] = byte(0.5 + gx * 0.25); px[o * 4 + 1] = byte(0.5 + gy * 0.25); px[o * 4 + 2] = byte(H[o]); px[o * 4 + 3] = byte(blot[o]);
    }
    const t = RawTexture.CreateRGBATexture(px, S, S, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    t.name = jungle ? "barkJungle" : "barkPalm";
    t.wrapU = t.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = size > 512 ? 8 : 1;
    return (BARK[k] = t);
}

let FROND: RawTexture | null = null;
/**
 * A coconut palm's frond seen flat: u along its spine (foot at 0, tip at 0.94), v across it (the spine at 0.47): some
 * sixty long, narrow, folded leaflets a side, close together, slanting further forwards towards the tip, a few of them
 * torn or browned at the ends.
 */
export function frondTexture(scene: Scene): RawTexture {
    if (FROND && FROND.getScene() === scene) return FROND;
    const S = size, R = S * R0, ctx = sheet(S, S), rnd = rng(23), mid = S - R / 2, half = R / 2;
    const n = 58;
    for (let i = 0; i < n; i++) for (const sg of [-1, 1]) {
        const k = (i + 0.5 + (sg > 0 ? 0.25 : -0.25)) / n, x = R * (0.045 + 0.915 * k);
        // (how far out each reaches: short at the foot, longest a third of the way along, short again at the tip)
        const reach = half * Math.min(1, 0.42 + 2.6 * k) * Math.pow(Math.max(0, 1 - Math.pow(k, 2.6)), 0.75) * (0.93 + rnd() * 0.09);
        const slant = 0.62 + 0.75 * k * k + (rnd() - 0.5) * 0.1, len = Math.min(reach / Math.cos(slant * 0.75), (R - x) / Math.max(0.15, Math.sin(slant)) * 0.995 + R * 0.01);
        const wid = R * 0.0086 * (1 - 0.35 * k), w = rnd(), shade = 0.72 + rnd() * 0.3;
        const col: RGB = [198 + 40 * w, 222 + 10 * w, 160 - 26 * w];
        ctx.save();
        ctx.translate(x, mid + sg * R * 0.002);
        ctx.scale(1, sg);
        ctx.rotate(Math.PI / 2 - slant);
        // (along +x now; curving a little towards the frond's tip)
        const bow = -len * (0.05 + rnd() * 0.05), g = ctx.createLinearGradient(0, 0, len, 0), brown = rnd() < 0.3 ? 0.86 + rnd() * 0.08 : 0.985;
        g.addColorStop(0, css(col, shade * 0.62)); g.addColorStop(0.16, css(col, shade * 0.95)); g.addColorStop(0.7, css(col, shade * 1.05));
        g.addColorStop(brown - 0.05, css(col, shade)); g.addColorStop(brown, css([206, 178, 118], shade * 0.95)); g.addColorStop(1, css([176, 140, 90], shade * 0.9));
        for (const up of [-1, 1]) {
            // the two halves of the fold: one in the light, one in the shade
            ctx.fillStyle = g; ctx.globalAlpha = 1;
            ctx.beginPath(); ctx.moveTo(0, 0);
            ctx.bezierCurveTo(len * 0.12, up * wid * 1.25, len * 0.62, bow + up * wid * 1.05, len, bow * 1.4);
            ctx.bezierCurveTo(len * 0.62, bow * 0.95, len * 0.2, bow * 0.2, 0, 0);
            ctx.fill();
            if (up > 0) { ctx.fillStyle = "rgba(0,0,0,0.26)"; ctx.fill(); }
        }
        ctx.restore();
    }
    // the spine: thick and pale at the foot, green and thin at the tip
    const g = ctx.createLinearGradient(0, 0, R, 0);
    g.addColorStop(0, "rgb(214,196,128)"); g.addColorStop(0.5, "rgb(208,214,140)"); g.addColorStop(1, "rgb(196,216,140)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, mid - R * 0.014); ctx.lineTo(R * 0.985, mid - R * 0.0022); ctx.lineTo(R * 0.985, mid + R * 0.0022); ctx.lineTo(0, mid + R * 0.014); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath(); ctx.moveTo(0, mid + R * 0.004); ctx.lineTo(R * 0.985, mid + R * 0.0006); ctx.lineTo(R * 0.985, mid + R * 0.0022); ctx.lineTo(0, mid + R * 0.014); ctx.fill();
    return (FROND = leafSheet(scene, "palmFrond", ctx, true));
}

let BIGLEAF: RawTexture | null = null;
/** The face of a big leaf, foot at the bottom, tip at the top (its outline is the mesh's own): a pale rib, side veins curving
 *  out to the edge, the skin between them quilted, a little uneven in colour and dry at the rim. */
export function bigLeafTexture(scene: Scene): RawTexture {
    if (BIGLEAF && BIGLEAF.getScene() === scene) return BIGLEAF;
    const S = Math.min(256, size), ctx = sheet(S, S), rnd = rng(77);
    ctx.fillStyle = "rgb(176,186,150)"; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) {
        const x = rnd() * S, y = rnd() * S, r = S * (0.03 + 0.1 * rnd()), g = ctx.createRadialGradient(x, y, 0, x, y, r), up = rnd() < 0.5;
        g.addColorStop(0, up ? "rgba(214,220,160,0.22)" : "rgba(120,140,112,0.22)"); g.addColorStop(1, "rgba(160,170,140,0)");
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const n = 9;
    for (const sg of [-1, 1]) for (let i = 0; i < n; i++) {
        const y = S * (0.92 - 0.86 * ((i + (sg > 0 ? 0.35 : 0)) / n)), vein = (dy: number) => { ctx.beginPath(); ctx.moveTo(S / 2, y + dy); ctx.quadraticCurveTo(S / 2 + sg * S * 0.28, y + dy - S * 0.03, S / 2 + sg * S * 0.5, y + dy - S * (0.13 + 0.05 * rnd())); ctx.stroke(); };
        // the hollow either side of a vein, then the vein, standing proud and pale
        ctx.strokeStyle = "rgba(70,86,64,0.32)"; ctx.lineWidth = S * 0.034; vein(S * 0.02);
        ctx.strokeStyle = "rgba(236,240,196,0.7)"; ctx.lineWidth = S * 0.008; vein(0);
    }
    ctx.strokeStyle = "rgba(70,86,64,0.35)"; ctx.lineWidth = S * 0.045; ctx.beginPath(); ctx.moveTo(S / 2, S); ctx.lineTo(S / 2, 0); ctx.stroke();
    ctx.strokeStyle = "rgb(240,242,204)"; ctx.lineWidth = S * 0.018; ctx.beginPath(); ctx.moveTo(S / 2, S); ctx.lineTo(S / 2, 0); ctx.stroke();
    for (const [x, d] of [[0, 1], [S, -1]]) { const g = ctx.createLinearGradient(x, 0, x + d * S * 0.07, 0); g.addColorStop(0, "rgba(190,150,84,0.55)"); g.addColorStop(1, "rgba(190,150,84,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); }
    return (BIGLEAF = leafSheet(scene, "bigLeaf", ctx, true));
}

let GRASS: RawTexture | null = null;
/** A strip of grass, repeating sideways, twice as wide as tall: fine arching blades, dark at the foot, some of them dry. */
export function grassTexture(scene: Scene): RawTexture {
    if (GRASS && GRASS.getScene() === scene) return GRASS;
    const W = size, H = size / 2, ctx = sheet(W, H), rnd = rng(41);
    const greens: RGB[] = [[104, 128, 52], [120, 140, 58], [88, 116, 48], [134, 146, 66], [98, 124, 60]], straw: RGB = [186, 172, 112];
    const N = 190;
    for (let i = 0; i < N; i++) {
        const back = i < N * 0.45, x = rnd() * W, t = rnd(), h = H * (back ? 0.4 + 0.5 * t : 0.28 + 0.7 * t * t), lean = (rnd() - 0.5) * h * (0.5 + 0.7 * rnd()), w = W * (0.0023 + 0.0021 * rnd()) * (0.75 + 0.4 * h / H);
        const fy = rnd(), dry = rnd() < 0.13, c = dry ? straw : greens[Math.floor(rnd() * 5)], shade = (back ? 0.74 : 0.95) + rnd() * 0.25;
        // (wrapped round the strip's ends, so it repeats without a seam)
        for (const ox of [-W, 0, W]) {
            const x0 = x + ox, x1 = x0 + lean * 0.25, x2 = x0 + lean;
            if (Math.max(x0, x2) + w < 0 || Math.min(x0, x2) - w > W) continue;
            const y1 = H - h * 0.62, y2 = H - h * (1 - 0.12 * Math.abs(lean) / h), foot = H + 1 - H * 0.1 * fy;
            const g = ctx.createLinearGradient(0, H, 0, H - h);
            g.addColorStop(0, css([96, 104, 52], 0.8)); g.addColorStop(0.2, css(c, shade * 0.78)); g.addColorStop(0.75, css(c, shade)); g.addColorStop(1, css(dry ? straw : [c[0] * 1.2, c[1] * 1.1, c[2] * 1.1], shade * 1.08));
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.moveTo(x0, foot); ctx.bezierCurveTo(x0 - w * 1.5, foot - h * 0.25, x1 - w, y1, x2, y2); ctx.bezierCurveTo(x1 + w, y1, x0 + w * 1.5, foot - h * 0.25, x0, foot); ctx.fill();
            // the blade's fold
            ctx.strokeStyle = "rgba(0,0,0,0.16)"; ctx.lineWidth = Math.max(0.6, w * 0.5);
            ctx.beginPath(); ctx.moveTo(x0, foot); ctx.quadraticCurveTo(x1 + w * 0.4, y1, x2, y2); ctx.stroke();
        }
    }
    return (GRASS = leafSheet(scene, "grassBlades", ctx, false, true));
}

let SEA: RawTexture | null = null;
/** where each picture lies in seaPlantTexture: left, bottom, width, height (texture coordinates, foot at the bottom) */
export const SEA_UV = {
    kelp: [0.005, 0.01, 0.15, 0.98], grass: [0.18, 0.005, 0.4, 0.47], weed: [0.18, 0.515, 0.4, 0.475], fan: [0.61, 0.005, 0.385, 0.47], moss: [0.61, 0.515, 0.385, 0.475],
} as const;
/**
 * What grows under the sea, on one sheet: a blade of kelp (ruffled, wrinkled, lighter down the middle), a strip of seagrass,
 * a bushy brown weed, a sea fan's fine net and a feathery red weed. Pale, tinted by each plant's own colour.
 */
export function seaPlantTexture(scene: Scene): RawTexture {
    if (SEA && SEA.getScene() === scene) return SEA;
    const S = size, ctx = sheet(S, S), rnd = rng(97);
    const box = (r: readonly number[]) => ({ x: r[0] * S, y: (1 - r[1]) * S, w: r[2] * S, h: r[3] * S });     // (y: its foot, going up is minus)
    const clip = (r: readonly number[], f: () => void) => { const b = box(r); ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y - b.h, b.w, b.h); ctx.clip(); f(); ctx.restore(); };
    clip(SEA_UV.kelp, () => {
        const b = box(SEA_UV.kelp), cx = b.x + b.w / 2, N = 120;
        const half = (t: number, sg: number) => b.w * 0.46 * Math.min(1, Math.pow(t * 7, 0.7)) * Math.pow(Math.max(0, 1 - Math.pow(t, 3.2)), 0.7) * (0.9 + 0.1 * Math.sin(t * 74 + sg * 1.3) + 0.05 * Math.sin(t * 171 + sg));
        const g = ctx.createLinearGradient(0, b.y, 0, b.y - b.h);
        g.addColorStop(0, "rgb(206,190,140)"); g.addColorStop(0.5, "rgb(222,204,140)"); g.addColorStop(1, "rgb(236,214,150)");
        ctx.beginPath();
        for (let i = 0; i <= N; i++) ctx.lineTo(cx - half(i / N, -1), b.y - b.h * i / N);
        for (let i = N; i >= 0; i--) ctx.lineTo(cx + half(i / N, 1), b.y - b.h * i / N);
        ctx.closePath(); ctx.fillStyle = g; ctx.fill(); ctx.clip();
        // wrinkles running out to the ruffled edge, blotches, the thicker middle
        for (let i = 0; i < 260; i++) {
            const t = rnd(), sg = rnd() < 0.5 ? -1 : 1, y = b.y - b.h * t, w = half(t, sg), dark = rnd() < 0.55;
            ctx.strokeStyle = dark ? `rgba(70,50,14,${0.1 + rnd() * 0.16})` : `rgba(255,244,196,${0.08 + rnd() * 0.16})`; ctx.lineWidth = S * (0.0012 + rnd() * 0.003);
            ctx.beginPath(); ctx.moveTo(cx + sg * w * (0.1 + rnd() * 0.3), y); ctx.quadraticCurveTo(cx + sg * w * 0.7, y - S * 0.004, cx + sg * w * 1.05, y - S * (0.012 + rnd() * 0.016)); ctx.stroke();
        }
        for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(84,58,22,${0.06 + rnd() * 0.12})`; ctx.beginPath(); ctx.ellipse(cx + (rnd() - 0.5) * b.w * 0.7, b.y - b.h * rnd(), S * (0.004 + rnd() * 0.01), S * (0.006 + rnd() * 0.016), 0, 0, 7); ctx.fill(); }
        const m = ctx.createLinearGradient(cx - b.w * 0.5, 0, cx + b.w * 0.5, 0);
        m.addColorStop(0, "rgba(60,40,10,0.3)"); m.addColorStop(0.42, "rgba(0,0,0,0)"); m.addColorStop(0.5, "rgba(255,240,190,0.35)"); m.addColorStop(0.58, "rgba(0,0,0,0)"); m.addColorStop(1, "rgba(60,40,10,0.3)");
        ctx.fillStyle = m; ctx.fillRect(b.x, b.y - b.h, b.w, b.h);
    });
    clip(SEA_UV.grass, () => {
        const b = box(SEA_UV.grass);
        for (let i = 0; i < 58; i++) {
            const back = i < 26, x = b.x + b.w * (0.06 + 0.88 * rnd()), mid = 1 - Math.pow(Math.abs((x - b.x) / b.w - 0.5) * 2, 2) * 0.55, h = b.h * mid * (back ? 0.45 + rnd() * 0.51 : 0.28 + rnd() * 0.55), lean = (rnd() - 0.5) * b.w * 0.34, w = S * (0.0032 + rnd() * 0.0022), k = (back ? 0.62 : 0.92) + rnd() * 0.16;
            const ex = Math.min(b.x + b.w * 0.97, Math.max(b.x + b.w * 0.03, x + lean)), g = ctx.createLinearGradient(0, b.y, 0, b.y - h), old = rnd() < 0.4;
            g.addColorStop(0, css([150, 160, 104], k * 0.7)); g.addColorStop(0.35, css([196, 214, 134], k)); g.addColorStop(0.82, css([204, 220, 140], k * 1.06)); g.addColorStop(1, css(old ? [170, 134, 86] : [196, 206, 128], k));
            ctx.strokeStyle = g; ctx.lineWidth = w; ctx.lineCap = "round";
            ctx.beginPath(); ctx.moveTo(x, b.y + 2); ctx.bezierCurveTo(x, b.y - h * 0.4, x + (ex - x) * 0.3, b.y - h * 0.75, ex, b.y - h); ctx.stroke();
            ctx.strokeStyle = `rgba(40,54,20,${0.22})`; ctx.lineWidth = w * 0.3;
            ctx.beginPath(); ctx.moveTo(x + w * 0.2, b.y + 2); ctx.bezierCurveTo(x + w * 0.2, b.y - h * 0.4, x + (ex - x) * 0.3 + w * 0.2, b.y - h * 0.75, ex, b.y - h); ctx.stroke();
        }
    });
    // the two weeds: twigs that fork and fork again; the brown one with little flat blades, the red one hair-fine
    const weed = (r: readonly number[], fine: boolean) => clip(r, () => {
        const b = box(r), grow = (x: number, y: number, a: number, len: number, w: number, k: number, d: number) => {
            const n = 5; let px = x, py = y, an = a;
            for (let i = 0; i < n; i++) {
                an += (rnd() - 0.5) * 0.28 - an * 0.05;
                const nx = px + Math.sin(an) * len / n, ny = py - Math.cos(an) * len / n;
                ctx.strokeStyle = css(fine ? [226, 196, 190] : [206, 184, 132], k * (0.7 + 0.3 * (i / n))); ctx.lineWidth = w * (1 - 0.1 * i); ctx.lineCap = "round";
                ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
                if (!fine) for (const sg of [-1, 1]) if (rnd() < 0.8) broadLeaf(ctx, nx, ny, an + sg * (0.5 + rnd() * 0.5), b.h * (0.07 + rnd() * 0.05), b.h * 0.017, [226, 202, 140], k * (0.8 + rnd() * 0.3), false);
                if (d > 0) grow(nx, ny, an + (i % 2 ? 1 : -1) * (0.45 + rnd() * 0.4), len * (0.5 - 0.05 * i), w * 0.62, k * (0.9 + rnd() * 0.18), d - 1);
                px = nx; py = ny;
            }
        };
        const n = fine ? 9 : 8;
        for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5, f = i % 2; grow(b.x + b.w * (0.5 + t * 0.12), b.y, t * 1.15, b.h * (0.36 + 0.26 * rnd() - Math.abs(t) * 0.16), S * (fine ? 0.0034 : 0.0042), f ? 1 : 0.7, fine ? 3 : 2); }
    });
    weed(SEA_UV.weed, false); weed(SEA_UV.moss, true);
    clip(SEA_UV.fan, () => {
        // a sea fan: ribs fanning out of one foot and forking all the way, cross threads between them making a net
        const b = box(SEA_UV.fan), fx = b.x + b.w / 2, fy = b.y - b.h * 0.02, R = b.h * 0.93;
        const pt = (a: number, r: number) => [fx + Math.sin(a) * r * 0.42 * b.w / b.h * 2 * 0.9, fy - Math.cos(a * 0.72) * r] as const;
        const edge = (a: number) => R * (0.93 - 0.2 * Math.pow(Math.abs(a) / 1.25, 2) + 0.05 * Math.sin(a * 11) + 0.03 * Math.sin(a * 23 + 1));
        ctx.lineCap = "round";
        ctx.lineWidth = S * 0.0012;
        for (let i = 0; i < 560; i++) {
            const a = (rnd() - 0.5) * 2.4, r = Math.sqrt(rnd()) * edge(a); if (r < R * 0.12) continue;
            const q = pt(a, r), e = pt(a + (rnd() < 0.5 ? -1 : 1) * 0.045 * R / Math.max(r, R * 0.2) * 0.8, r + R * (0.005 + rnd() * 0.022));
            ctx.strokeStyle = css([226, 218, 214], 0.72 + rnd() * 0.26); ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(e[0], e[1]); ctx.stroke();
        }
        const rib = (a: number, r: number, spread: number, w: number, d: number) => {
            let ca = a, cr = r;
            while (cr < edge(ca)) {
                const st = R * 0.028, na = ca + (rnd() - 0.5) * 0.05, p = pt(ca, cr), q = pt(na, cr + st);
                ctx.strokeStyle = css([238, 230, 226], 0.86 + rnd() * 0.12); ctx.lineWidth = Math.max(S * 0.0013, w * (1 - 0.75 * cr / R));
                ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
                ca = na; cr += st;
                if (d > 0 && rnd() < 0.17 && cr > R * 0.08) { const s = (rnd() < 0.5 ? -1 : 1) * spread * (0.7 + rnd() * 0.5); rib(Math.max(-1.24, Math.min(1.24, ca + s)), cr, spread * 0.7, w * 0.75, d - 1); }
            }
        };
        for (let i = 0; i < 15; i++) rib((i - 7) * 0.165, R * (0.03 + 0.012 * (i % 3)), 0.1, S * (0.0058 - 0.0004 * Math.abs(i - 7)), 3);
    });
    return (SEA = leafSheet(scene, "seaPlants", ctx, false));
}
