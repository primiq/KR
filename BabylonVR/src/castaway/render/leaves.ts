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
    // the shade underneath, then the twigs over it, each pass a little lighter
    for (let i = 0; i < 130; i++) {
        const a = i * 2.39996, k = Math.sqrt((i + 0.5) / 130) * R * 0.2, l = R * (0.045 + rnd() * 0.025);
        broadLeaf(ctx, cx + Math.sin(a) * k, cy - Math.cos(a) * k, a + (rnd() - 0.5) * 4, l, l * 0.33, tone(), 0.3 + rnd() * 0.22, false);
    }
    const reach = [0.47, 0.3, 0.5, 0.24, 0.42, 0.5, 0.27, 0.46, 0.33];
    for (let i = 0; i < 9; i++) { const a = i * 0.698 + 0.3 + (rnd() - 0.5) * 0.3; twig(cx + Math.sin(a) * R * 0.04, cy - Math.cos(a) * R * 0.04, a, R * reach[i] * 0.86, 0.55 + rnd() * 0.14, 1); }
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + rnd() * 0.5; twig(cx + Math.sin(a) * R * 0.05, cy - Math.cos(a) * R * 0.05, a, R * (0.22 + rnd() * 0.13), 0.78 + rnd() * 0.2, 1); }
    return (CROWN = leafSheet(scene, "crownLeaves", ctx, true));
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
