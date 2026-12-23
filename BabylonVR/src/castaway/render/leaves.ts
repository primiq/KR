import { Constants, DynamicTexture, RawTexture, type Scene, Texture } from "@babylonjs/core";

let LEAVES: DynamicTexture | null = null;

/**
 * The bushes' leaf cards: a sprig of leaves drawn once into a texture (pale, so each card's own green tints it), cut out
 * by its alpha. Its stem is at the bottom middle of the square from (0, 0) to (0.94, 0.94); a solid white patch in the top
 * right corner (LEAF_SOLID in world/geo.ts) is for the parts of a bush that are not cards.
 */
export function leafTexture(scene: Scene): DynamicTexture {
    if (LEAVES) return LEAVES;
    const S = 512, R = S * 0.94;
    const t = new DynamicTexture("bushLeaves", S, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    const ctx = t.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, S, S);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // canvas y runs down; the sprite's bottom (v = 0) is the canvas bottom
    const x0 = R / 2, y0 = S - 2;
    const leaf = (x: number, y: number, ang: number, len: number, wid: number, shade: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        const g = ctx.createLinearGradient(0, 0, 0, -len);
        const a = Math.round(255 * shade), b = Math.round(255 * Math.min(1, shade + 0.18));
        g.addColorStop(0, `rgb(${a},${a},${a})`);
        g.addColorStop(1, `rgb(${b},${b},${b})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.75, 0, -len);
        ctx.bezierCurveTo(-wid * 0.8, -len * 0.75, -wid, -len * 0.25, 0, 0);
        ctx.fill();
        // the midrib and a darker edge on one side, so the leaf has some form
        ctx.strokeStyle = `rgba(0,0,0,0.22)`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -len * 0.92); ctx.stroke();
        ctx.fillStyle = "rgba(0,0,0,0.12)";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-wid, -len * 0.25, -wid * 0.8, -len * 0.75, 0, -len);
        ctx.lineTo(0, 0);
        ctx.fill();
        ctx.restore();
    };
    // a few stems fanning up from the bottom, leaves alternating along them
    for (let s = 0; s < 3; s++) {
        const sa = (s - 1) * 0.42 + (rnd() - 0.5) * 0.15, sl = R * (0.78 + rnd() * 0.12);
        const ex = x0 + Math.sin(sa) * sl, ey = y0 - Math.cos(sa) * sl;
        ctx.strokeStyle = "rgb(150,140,110)";
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(ex, ey); ctx.stroke();
        const n = 7;
        for (let i = 1; i <= n; i++) {
            const k = i / (n + 0.6), px = x0 + (ex - x0) * k, py = y0 + (ey - y0) * k;
            const side = i % 2 ? 1 : -1, len = R * (0.2 + 0.08 * (1 - k)) * (0.85 + rnd() * 0.3);
            leaf(px, py, sa + side * (0.75 + rnd() * 0.35), len, len * 0.36, 0.72 + rnd() * 0.22);
        }
        leaf(ex, ey, sa + (rnd() - 0.5) * 0.3, R * 0.2, R * 0.07, 0.85);
    }
    // the solid patch
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(S - 22, 0, 22, 22);
    t.hasAlpha = true;
    t.update(true);
    LEAVES = t;
    return t;
}

let CROWN: RawTexture | null = null;

/**
 * The jungle trees' leaf cards: a whole ragged spray of broad leaves (dark ones deep inside, lighter ones on top, tips
 * standing out all round), pale so each card's own green tints it. The same layout as leafTexture: the spray in the
 * square from (0, 0) to (0.94, 0.94), a solid white patch in the top right corner for the trunk and the crown's core.
 * The see-through pixels hold a mid leaf shade, not black, so the smaller mip levels have no dark rims.
 */
export function crownTexture(scene: Scene): RawTexture {
    if (CROWN) return CROWN;
    const S = 512, R = S * 0.94, cx = R / 2, cy = S - R / 2;
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const ctx = cv.getContext("2d")!;
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const leaf = (x: number, y: number, ang: number, len: number, wid: number, shade: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        const half = (sg: number, k: number) => {
            const v = Math.round(255 * Math.min(1, shade * k));
            ctx.fillStyle = `rgb(${v},${v},${Math.round(v * 0.94)})`;
            ctx.beginPath();
            ctx.moveTo(0, len * 0.06);
            ctx.bezierCurveTo(sg * wid * 1.15, -len * 0.18, sg * wid * 0.85, -len * 0.7, 0, -len);
            ctx.closePath();
            ctx.fill();
        };
        half(1, 1.07); half(-1, 0.88);
        ctx.restore();
    };
    // the shade inside: a solid middle (the crown's core shows this part, world/plants.ts CORE_UV) under dark leaves lying every way
    ctx.fillStyle = "rgb(84,84,78)";
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.3, 0, 7); ctx.fill();
    for (let i = 0; i < 70; i++) {
        const a = i * 2.39996, k = Math.sqrt((i + 0.5) / 70) * R * 0.36, l = R * (0.13 + rnd() * 0.06);
        leaf(cx + Math.sin(a) * k, cy - Math.cos(a) * k, a + (rnd() - 0.5) * 4, l, l * 0.3, 0.36 + rnd() * 0.2);
    }
    // twigs over it, each with its leaves in pairs along it and one at the tip: the outer ones pointing out, at odd angles
    const twig = (x: number, y: number, ang: number, len: number, shade: number) => {
        for (let i = 0; i < 4; i++) {
            const k = i / 4, px = x + Math.sin(ang) * len * k, py = y - Math.cos(ang) * len * k, l = R * (0.135 - 0.02 * k) * (0.85 + rnd() * 0.3);
            for (const sg of [-1, 1]) leaf(px, py, ang + sg * (0.75 + rnd() * 0.4), l, l * 0.29, shade * (0.84 + rnd() * 0.2));
        }
        leaf(x + Math.sin(ang) * len, y - Math.cos(ang) * len, ang + (rnd() - 0.5) * 0.3, R * 0.14, R * 0.04, shade * 1.02);
    };
    for (let i = 0; i < 13; i++) {
        const a = i * 0.4833 + rnd() * 0.3, r = R * (0.19 + rnd() * 0.06);
        twig(cx + Math.sin(a) * r, cy - Math.cos(a) * r, a + (rnd() - 0.5) * 0.9, R * (0.1 + rnd() * 0.05), 0.66 + rnd() * 0.16);
    }
    for (let i = 0; i < 8; i++) {
        const a = i * 2.39996 + 0.7, r = R * 0.2 * Math.sqrt((i + 0.2) / 8);
        twig(cx + Math.sin(a) * r, cy - Math.cos(a) * r, a + (rnd() - 0.5) * 2, R * 0.12, 0.84 + rnd() * 0.12);
    }
    const img = ctx.getImageData(0, 0, S, S).data, px = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        // (canvas rows run down, texture rows up)
        const o = (y * S + x) * 4, q = ((S - 1 - y) * S + x) * 4, a = img[o + 3];
        if (x >= S - 22 && y < 22) { px[q] = px[q + 1] = px[q + 2] = px[q + 3] = 255; continue; }
        px[q] = a ? img[o] : 150; px[q + 1] = a ? img[o + 1] : 150; px[q + 2] = a ? img[o + 2] : 142; px[q + 3] = a;
    }
    const t = RawTexture.CreateRGBATexture(px, S, S, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    t.name = "crownLeaves";
    t.hasAlpha = true;
    t.wrapU = t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    CROWN = t;
    return t;
}
