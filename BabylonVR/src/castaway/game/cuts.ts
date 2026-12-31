// What an axe does to a tree: the notch that opens in its trunk and grows with every hit, the stump it leaves with the rings
// showing, and the cut end of the trunk that falls. All of it is made from the tree's own shape (render: whatever the trunks look
// like, the cut fits them), and only for the few trees being chopped near you. Nothing here is sent or saved: how deep a notch is
// follows from the wood left in the tree, and its side from where whoever hit it stood, both of which everyone already knows.
import { type Material, Mesh, Quaternion, type Scene, VertexBuffer, VertexData } from "@babylonjs/core";
import * as THREE from "three";
import { Inst, shadowCasters } from "../render/inst";
import { grained } from "../render/grain";
import { heightAt } from "../world/island";
import { near, PLANET } from "../world/planet";
import type { Vegetation } from "../world/vegetation";
import { vnoise } from "./heldGeo";
import type { ResNode } from "./nodes";

/** a mesh as loose triangles, every vertex a row of all its attributes (position first) */
interface Soup { kinds: string[]; sizes: number[]; stride: number; col: number; v: Float32Array }
/** cut timber: position, normal, colour (r g b), uv (across the trunk from its heart, in metres) */
class Timber {
    pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = [];
    /** one flat triangle, turned to face `out` */
    tri(a: number[], b: number[], c: number[], ox: number, oy: number, oz: number, cx: number, cz: number, k: number, ca: V3, cb: V3, cc: V3) {
        let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-9) return;
        nx /= l; ny /= l; nz /= l;
        if (nx * ox + ny * oy + nz * oz < 0) { const q = b; b = c; c = q; const w = cb; cb = cc; cc = w; nx = -nx; ny = -ny; nz = -nz; }
        // (Babylon's order: the front of a triangle runs the other way round to three's)
        for (const [p, t] of [[a, ca], [c, cc], [b, cb]] as const) {
            this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.col.push(t[0], t[1], t[2], 1); this.uv.push((p[0] - cx) * k, (p[2] - cz) * k);
        }
    }
    data(): VertexData {
        const d = new VertexData();
        d.positions = new Float32Array(this.pos); d.normals = new Float32Array(this.nor); d.colors = new Float32Array(this.col); d.uvs = new Float32Array(this.uv);
        d.indices = Uint32Array.from({ length: this.pos.length / 3 }, (_, i) => i);
        return d;
    }
}
type V3 = [number, number, number];

/** one notch: which way it faces (in the world), how high up the trunk (m above the foot), how much wood has gone out of it (0 .. 1) */
interface Cut { nx: number; nz: number; h: number; k: number }
interface Live { node: ResNode; bark: Mesh; wood: Mesh; seen: number[] }

/** where the axe bites when it is not known (another player's hit, a world just loaded): about the hip. Never higher than
 *  this above where you stand, so that a stump is a stump */
const USUAL = 1.05, LOW = 0.5, HIGH = 1.3;
/** a tree's notch is drawn when you are nearer than this (m); this many trees at once at most */
const REACH = 42, MOST = 6;
/** the copy of a place nearest to another (the planet joins up with itself, the island does not) */
const by = (v: number, to: number) => (PLANET.on ? near(v, to) : v);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** a growing list of vertices, kept as one block of floats: most of a tree is copied into it in long runs, not vertex by vertex */
class Rows {
    v: Float32Array; n = 0;
    constructor(room: number) { this.v = new Float32Array(room); }
    private room(k: number) { if (this.n + k > this.v.length) { const a = new Float32Array(Math.max(this.n + k, Math.ceil(this.v.length * 1.4))); a.set(this.v.subarray(0, this.n)); this.v = a; } }
    run(src: Float32Array, from: number, to: number) { if (to <= from) return; this.room(to - from); this.v.set(src.subarray(from, to), this.n); this.n += to - from; }
    row(q: number[]) { this.room(q.length); for (let k = 0; k < q.length; k++) this.v[this.n + k] = q[k]; this.n += q.length; }
    get data() { return this.v.subarray(0, this.n); }
}

const soups = new WeakMap<Mesh, Soup>();
function soupOf(m: Mesh): Soup {
    let s = soups.get(m);
    if (s) return s;
    const order = [VertexBuffer.PositionKind, VertexBuffer.NormalKind, VertexBuffer.ColorKind];
    const kinds = [...order, ...m.getVerticesDataKinds().filter((k) => !order.includes(k) && !/^(matrix|world|instance|lodBand)/i.test(k))].filter((k) => m.isVerticesDataPresent(k));
    const data = kinds.map((k) => m.getVerticesData(k)!), n = data[0].length / 3, sizes = data.map((d) => d.length / n), stride = sizes.reduce((a, b) => a + b, 0);
    const idx = m.getIndices()!, v = new Float32Array(idx.length * stride);
    let at = 0;
    for (let k = 0; k < data.length; k++) {
        const D = data[k], w = sizes[k];
        for (let i = 0, o = at; i < idx.length; i++, o += stride) for (let j = 0, q = idx[i] * w; j < w; j++) v[o + j] = D[q + j];
        at += w;
    }
    s = { kinds, sizes, stride, col: kinds.includes(VertexBuffer.ColorKind) ? 6 : -1, v };
    soups.set(m, s);
    return s;
}
function soupData(s: Soup, v: Float32Array): VertexData {
    const n = v.length / s.stride, d = new VertexData();
    let o = 0;
    s.kinds.forEach((k, q) => {
        const w = s.sizes[q], a = new Float32Array(n * w);
        for (let i = 0, p = 0, q = o; i < n; i++, q += s.stride) for (let j = 0; j < w; j++) a[p++] = v[q + j];
        d.set(a, k);
        o += w;
    });
    const I = new Uint32Array(n);
    for (let i = 0; i < n; i++) I[i] = i;
    d.indices = I;
    return d;
}

type Poly = number[][];
/** where the leaves' wind is packed into a vertex (whole hundredths and a fraction: half way between two is neither) */
let packed = -1;
/** a flat piece cut in two where `f` is zero: [the part where f >= 0, the part where f < 0] */
function split(p: Poly, f: (v: number[]) => number): [Poly, Poly] {
    const A: Poly = [], B: Poly = [];
    for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], fa = f(a), fb = f(b);
        (fa >= 0 ? A : B).push(a);
        if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb), m = a.map((x, k) => (k === packed ? Math.round(x + (b[k] - x) * t) : x + (b[k] - x) * t)); A.push(m); B.push(m); }
    }
    return [A.length > 2 ? A : [], B.length > 2 ? B : []];
}
const fan = (out: Rows, p: Poly) => { for (let i = 1; i + 1 < p.length; i++) { out.row(p[0]); out.row(p[i]); out.row(p[i + 1]); } };

interface Ring { cx: number; cz: number; r: number; pts: [number, number][] }
/** the trunk's outline at height y (in the tree's own space), without roots and creepers standing off it */
function outline(s: Soup, y: number): Ring {
    const hits: [number, number][] = [], S = s.stride, v = s.v;
    for (let o = 0; o < v.length; o += 3 * S) {
        const y0 = v[o + 1], y1 = v[o + S + 1], y2 = v[o + 2 * S + 1];
        if ((y0 > y && y1 > y && y2 > y) || (y0 < y && y1 < y && y2 < y)) continue;
        for (let e = 0; e < 3; e++) {
            const a = o + e * S, b = o + ((e + 1) % 3) * S, ya = v[a + 1] - y, yb = v[b + 1] - y;
            if (ya >= 0 === yb >= 0) continue;
            const t = ya / (ya - yb), x = v[a] + (v[b] - v[a]) * t, z = v[a + 2] + (v[b + 2] - v[a + 2]) * t;
            if (x * x + z * z < 1.7) hits.push([x, z]);
        }
    }
    if (hits.length < 5) return { cx: 0, cz: 0, r: 0.3, pts: Array.from({ length: 12 }, (_, i) => [Math.cos(i * 0.5236) * 0.3, Math.sin(i * 0.5236) * 0.3]) };
    let cx = 0, cz = 0, r = 0;
    // (the middle of what lies close in, twice: a root to one side must not pull it over)
    let use = hits;
    for (let k = 0; k < 3; k++) {
        cx = 0; cz = 0;
        const x0 = Math.min(...use.map((p) => p[0])), x1 = Math.max(...use.map((p) => p[0])), z0 = Math.min(...use.map((p) => p[1])), z1 = Math.max(...use.map((p) => p[1]));
        cx = (x0 + x1) / 2; cz = (z0 + z1) / 2;
        const d = use.map((p) => Math.hypot(p[0] - cx, p[1] - cz)).sort((a, b) => a - b);
        r = d[d.length >> 1];
        use = use.filter((p) => Math.hypot(p[0] - cx, p[1] - cz) < r * 1.45);
    }
    // the outermost point in each direction, once round
    const N = 28, far = new Array<[number, number] | null>(N).fill(null);
    for (const p of use) {
        const i = Math.floor((Math.atan2(p[1] - cz, p[0] - cx) / (Math.PI * 2) + 1) * N) % N, q = far[i];
        if (!q || Math.hypot(p[0] - cx, p[1] - cz) > Math.hypot(q[0] - cx, q[1] - cz)) far[i] = p;
    }
    const pts = far.filter((p): p is [number, number] => !!p).sort((a, b) => Math.atan2(a[1] - cz, a[0] - cx) - Math.atan2(b[1] - cz, b[0] - cx));
    return { cx, cz, r, pts };
}

const SAP: V3 = [1, 1, 1], INNER: V3 = [0.34, 0.2, 0.13], DEEP: V3 = [0.62, 0.52, 0.45];
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Opens a notch in a trunk: what lies outside the slanting face of the cut goes, and the face is put there as bare wood.
 * `n`: which way it faces, `y`: its height, `D`: how deep, `cell`: how fine the cut face is (all in the tree's own space).
 */
function carve(s: Soup, v: Float32Array, ring: Ring, nx: number, nz: number, y: number, D: number, cell: number, wood: Timber, scl: number): Float32Array {
    const S = s.stride, R = ring.r, out = new Rows(v.length + 60000), hUp = 0.07 + D * 0.72, hDn = 0.035 + D * 0.26, a = y - hDn * 1.25, b = y + hUp * 1.25, seed = ring.cx * 40 + y * 7 + nx * 3;
    const face = (q: number[]) => (q[0] - ring.cx) * nx + (q[2] - ring.cz) * nz, side = (q: number[]) => (q[0] - ring.cx) * -nz + (q[2] - ring.cz) * nx;
    // (how far out the wood still reaches at a point of the cut: two slopes meeting in a line, each blow's flat a little askew)
    const lim = (u: number, h: number) => {
        // (every blow took its own flake out: shallow steps that lap over each other, and the torn fibres on them)
        const t = h - y, st = (h * 9 + 0.9 * vnoise(u * 5 + seed, 2.5, 6.5) + 40) % 1, blow = 0.024 * (st - 0.5) * (0.5 + 0.5 * vnoise(u * 7, h * 5 + seed, 8.5)) + 0.014 * vnoise(u * 9 + seed, h * 11, 1.5) + 0.008 * vnoise(u * 52, h * 15 + seed, 4.5), rag = 1 + 0.22 * vnoise(u * 13 + seed, t > 0 ? 2.5 : 7.5, 0.5);
        const w = 1 - (t > 0 ? t / (hUp * rag) : -t / (hDn * rag));
        return R - D * w + blow * Math.min(1, D * 8);
    };
    const u0 = -Math.ceil(R * 1.5 / cell) * cell;
    let from = 0;
    for (let o = 0; o < v.length; o += 3 * S) {
        // (most of the tree is nowhere near the cut: that is copied as it is)
        let keep = true;
        const y0 = v[o + 1], y1 = v[o + S + 1], y2 = v[o + 2 * S + 1], lo = Math.min(y0, y1, y2), hi = Math.max(y0, y1, y2);
        if (hi > a && lo < b) {
            let nearest = -1e9, off = true;
            for (let k = 0; k < 3; k++) {
                const x = v[o + k * S] - ring.cx, z = v[o + k * S + 2] - ring.cz;
                nearest = Math.max(nearest, x * nx + z * nz);
                off &&= Math.hypot(x, z) > R * 1.9;
            }
            keep = nearest < R - D - 0.02 || off;
        }
        if (keep) continue;
        out.run(v, from, o);
        from = o + 3 * S;
        const P: Poly = [0, 1, 2].map((k) => Array.from({ length: S }, (_, j) => v[o + k * S + j]));
        let [mid, low] = split(P, (q) => q[1] - a);
        if (low.length) fan(out, low);
        let top: Poly;
        [top, mid] = mid.length ? split(mid, (q) => q[1] - b) : [[], []];
        if (top.length) fan(out, top);
        // into little squares, so the cut's edge and face can be rough
        for (let h = a + cell; mid.length; h += cell) {
            let row: Poly;
            [mid, row] = split(mid, (q) => q[1] - h);
            for (let u = u0 + cell; row.length; u += cell) {
                let bit: Poly;
                [row, bit] = u > -u0 ? [[], row] : split(row, (q) => side(q) - u);
                if (!bit.length) continue;
                // (parted along the very edge of the cut, then where the bark's thickness ends: a thin dark line round the pale wood)
                const known = new Map<number[], number>();
                const e = (q: number[]) => { let d = known.get(q); if (d === undefined) known.set(q, (d = face(q) - lim(side(q), q[1]))); return d; };
                if (bit.every((q) => e(q) <= 0)) { fan(out, bit); continue; }
                const [gone, rest] = split(bit, e);
                if (rest.length) fan(out, rest);
                if (!gone.length) continue;
                const [clean, rim] = split(gone, (q) => e(q) - 0.013 / scl);
                for (const [part, dark] of [[clean, false], [rim, true]] as const) {
                    if (!part.length) continue;
                    // (pushed straight back onto the face of the cut)
                    const w = part.map((q) => { const g = Math.max(0, e(q)); return [q[0] - nx * g, q[1], q[2] - nz * g]; });
                    const c = part.map((q): V3 => (dark ? INNER : mix3(SAP, DEEP, clamp(1 - Math.abs(q[1] - y) / (0.05 + D * 0.3), 0, 1) * clamp(D * 3, 0, 1))));
                    for (let i = 1; i + 1 < w.length; i++) wood.tri(w[0], w[i], w[i + 1], nx, 0.01, nz, ring.cx, ring.cz, scl, c[0], c[i], c[i + 1]);
                }
            }
        }
    }
    out.run(v, from, v.length);
    // splinters left standing where the fibres tore: along the lower lip, and hanging from the slope above
    const many = Math.round(clamp(R * 26 * (0.4 + D), 4, 16));
    for (let i = 0; i < many; i++) {
        const u = (vnoise(i * 3.7 + seed, 1.5, 2.5) * 1.1) * R * 0.8, up = i % 3 !== 0, h = up ? y - hDn * (0.2 + 0.5 * Math.abs(vnoise(i * 1.9, seed, 3.5))) : y + hUp * (0.3 + 0.5 * Math.abs(vnoise(i * 2.3, seed, 8.5)));
        const f = lim(u, h), half = Math.sqrt(Math.max(0, R * R - u * u));
        if (f > half - 0.01) continue;
        const len = (0.03 + 0.05 * Math.abs(vnoise(i * 5.1, 6.5, seed))) * (up ? 1 : -1), th = 0.0045 + 0.004 * Math.abs(vnoise(i, 9.5, seed));
        const at = (du: number, df: number, dh: number) => [ring.cx + nx * (f + df) - nz * (u + du), h + dh, ring.cz + nz * (f + df) + nx * (u + du)];
        const A = at(-th, -0.004, -len * 0.2), B = at(th, -0.004, -len * 0.2), C = at(0, th * 1.6, -len * 0.2), T = at(len * 0.12, 0.012 + 0.01 * (i % 2), len);
        for (const [p, q, ou] of [[A, C, -1], [C, B, 1], [A, B, 0]] as const) wood.tri(p, q, T, nx * 0.6 - nz * ou, 0.1, nz * 0.6 + nx * ou, ring.cx, ring.cz, scl, SAP, SAP, [1.1, 1.08, 1.02]);
    }
    return out.data;
}

/** everything of a list of triangles on one side of a level cut */
function level(S: number, v: Float32Array, y: number, above: boolean): Float32Array {
    const out = new Rows(above ? v.length + 6000 : 60000);
    let from = 0;
    for (let o = 0; o < v.length; o += 3 * S) {
        const y0 = v[o + 1], y1 = v[o + S + 1], y2 = v[o + 2 * S + 1], lo = Math.min(y0, y1, y2), hi = Math.max(y0, y1, y2);
        if (above ? lo >= y : hi <= y) continue;
        out.run(v, from, o);
        from = o + 3 * S;
        if (above ? hi <= y : lo >= y) continue;
        const P: Poly = [0, 1, 2].map((k) => Array.from({ length: S }, (_, j) => v[o + k * S + j]));
        const [t, b] = split(P, (q) => q[1] - y), k = above ? t : b;
        if (k.length) fan(out, k);
    }
    out.run(v, from, v.length);
    return out.data;
}

/** the bare end of a trunk: rough, with a rim of bark and torn wood standing where the last of it broke */
function endCap(wood: Timber, ring: Ring, pts: [number, number][], y: number, up: boolean, scl: number, fine: boolean, tear: [number, number] | null) {
    const n = pts.length;
    let mx = 0, mz = 0;
    for (const p of pts) { mx += p[0] / n; mz += p[1] / n; }
    // (more points round it than the outline has corners, so the rings of it can be uneven)
    const E: [number, number][] = [], per = fine ? 2 : 1;
    for (let i = 0; i < n; i++) for (let k = 0; k < per; k++) { const a = pts[i], b = pts[(i + 1) % n], t = k / per; E.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    const steps = fine ? [0, 0.22, 0.44, 0.64, 0.82, 0.94, 1] : [0, 0.35, 0.68, 0.94, 1], N = E.length;
    const at = (q: number, i: number): number[] => {
        const e = E[i % N], x = mx + (e[0] - mx) * q, z = mz + (e[1] - mz) * q;
        // (a broad strip across it where it tore and did not cut: the hinge)
        let h = 0.012 * vnoise(x * 17, z * 17, y * 5) + 0.006 * vnoise(x * 60, z * 60, 3.5);
        if (tear) { const d = ((x - ring.cx) * tear[0] + (z - ring.cz) * tear[1]) / ring.r + 0.38; h += Math.exp(-d * d * 26) * (0.022 + 0.055 * Math.max(0, vnoise(x * 48, z * 48, 7.5))); }
        return [x, y + (q === 1 ? -0.004 : up ? h : -h), z];
    };
    const tint = (q: number): V3 => (q > 0.97 ? INNER : q > 0.9 ? mix3(SAP, INNER, 0.25) : SAP);
    for (let k = 0; k + 1 < steps.length; k++) for (let i = 0; i < N; i++) {
        const q0 = steps[k], q1 = steps[k + 1], A = at(q0, i), B = at(q0, i + 1), C = at(q1, i + 1), D = at(q1, i), t0 = tint(q0), t1 = tint(q1), o = up ? 1 : -1;
        if (k) wood.tri(A, B, C, 0, o, 0, ring.cx, ring.cz, scl, t0, t0, t1);
        wood.tri(A, C, D, 0, o, 0, ring.cx, ring.cz, scl, t0, t1, t1);
    }
}

/** the stumps of one shape of tree: its own foot, cut off level, and the cut */
interface StumpKind { bark: Inst; cap: Inst; next: number; on: Uint8Array; wood: VertexData }
/** the height the stump shapes are cut at, in the tree's own space (each then made as tall as its tree was cut) */
const STUMP_Y = 1.15;

export class TreeCuts {
    private cuts = new Map<ResNode, Cut[]>();
    private live = new Map<ResNode, Live>();
    private stumps = new Map<THREE.BufferGeometry, StumpKind>();
    private slot = new Map<ResNode, number>();
    private rings = new Map<string, Ring>();
    private readonly wood: Material;
    private readonly cell: number;
    private t = 0;
    private M = new THREE.Matrix4();

    constructor(private readonly scene: Scene, private readonly veg: Vegetation, private readonly shadows: boolean, lite: boolean) {
        this.wood = grained(scene, "#d9b27c", 0.86, "cut");
        this.cell = lite ? 0.065 : 0.026;
    }

    private soup(n: ResNode) { const s = soupOf(this.veg.template(n.fall!.geo)); packed = s.col + 3; return s; }
    private ring(n: ResNode, y: number): Ring {
        const k = `${n.fall!.geo.uuid}:${y.toFixed(2)}`;
        let r = this.rings.get(k);
        if (!r) this.rings.set(k, (r = outline(this.soup(n), y)));
        return r;
    }
    /** a height above the foot in the tree's own space, and the tree's size */
    private own(n: ResNode, h: number): [number, number] {
        const e = n.fall!.base.elements, s = Math.hypot(e[4], e[5], e[6]) || 1;
        return [(h + n.y - e[13]) / s, s];
    }
    /** a direction in the world as the tree sees it (they only ever stand turned about the vertical) */
    private turn(n: ResNode, x: number, z: number): [number, number] {
        const e = n.fall!.base.elements, a = x * e[0] + z * e[2], b = x * e[8] + z * e[10], l = Math.hypot(a, b) || 1;
        return [a / l, b / l];
    }

    /** the tree was hit from (px, pz), at height `y` (world) if that is known, and `amount` of its wood came off */
    hit(n: ResNode, amount: number, px: number, pz: number, y?: number) {
        if (!n.fall) return;
        let nx = by(px, n.x) - n.x, nz = by(pz, n.z) - n.z;
        const l = Math.hypot(nx, nz);
        if (l < 0.01) { nx = 1; nz = 0; } else { nx /= l; nz /= l; }
        const h = y === undefined ? USUAL : clamp(y - n.y, LOW, clamp(heightAt(px, pz) - n.y + HIGH, HIGH, 2)), list = this.known(n);
        // (a blow near one that is there already makes that one deeper; from another side it starts its own)
        let c = list.find((q) => q.nx * nx + q.nz * nz > 0.55 && (y === undefined || Math.abs(q.h - h) < 0.4));
        if (!c && list.length > 2) c = list[list.length - 1];
        if (!c) list.push((c = { nx, nz, h, k: 0 }));
        c.k += amount / n.total;
        list.splice(list.indexOf(c), 1); list.push(c);
        const v = this.live.get(n);
        if (v) this.build(v); else this.t = 0;
    }
    /** its notches; one that was worn before this game knew of it (a saved world) gets one that fits the wood it has left */
    private known(n: ResNode): Cut[] {
        let l = this.cuts.get(n);
        if (!l) {
            this.cuts.set(n, (l = []));
            const gone = 1 - n.left / n.total;
            if (gone > 0.02 && gone < 0.999 && n.pool === undefined) { const a = vnoise(n.x * 3.1, n.z * 2.7, 1.5) * 7; l.push({ nx: Math.cos(a), nz: Math.sin(a), h: USUAL, k: gone }); }
        }
        return l;
    }
    /** a worn tree in a world just loaded */
    worn(n: ResNode) { this.cuts.delete(n); if (n.fall && n.left > 0 && n.left < n.total) this.known(n); this.t = 0; }
    /** how high the deepest cut that fells it is (m above the foot), and which way it faces */
    private last(n: ResNode): Cut | null { const l = this.cuts.get(n); return l?.length ? l[l.length - 1] : null; }
    /** the spot chips fly from: the mouth of the notch */
    mouth(n: ResNode, out: { x: number; y: number; z: number }): boolean {
        const c = this.last(n);
        if (!c) return false;
        const [y, s] = this.own(n, c.h), r = this.ring(n, Math.round(y * 20) / 20).r * s * 0.95;
        out.x = n.x + c.nx * r; out.y = n.y + c.h; out.z = n.z + c.nz * r;
        return true;
    }

    private build(v: Live) {
        const n = v.node, s = this.soup(n), wood = new Timber();
        let soup = s.v;
        for (const c of this.cuts.get(n) ?? []) {
            const [y, scl] = this.own(n, c.h), ring = this.ring(n, y), [nx, nz] = this.turn(n, c.nx, c.nz);
            soup = carve(s, soup, ring, nx, nz, y, ring.r * (0.16 + 0.82 * Math.min(1, c.k)), Math.min(this.cell / scl, ring.r / 6), wood, scl);
        }
        soupData(s, soup).applyToMesh(v.bark, true);
        wood.data().applyToMesh(v.wood, true);
        this.seat(v);
    }
    private seat(v: Live) {
        const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3(), e = v.node.fall!.base.elements;
        v.node.fall!.base.decompose(pos, quat, scl);
        v.bark.position.set(pos.x, pos.y, pos.z);
        v.bark.rotationQuaternion = new Quaternion(quat.x, quat.y, quat.z, quat.w);
        v.bark.scaling.set(scl.x, scl.y, scl.z);
        v.seen = [e[0], e[5], e[12], e[13], e[14]];
        // (the standing copy among all the others steps aside for it)
        v.node.pose?.(0, 0, 0, 0);
    }
    private show(n: ResNode) {
        const mk = (name: string, m: Material) => { const q = new Mesh(name, this.scene); q.material = m; q.isPickable = false; q.receiveShadows = true; return q; };
        const v: Live = { node: n, bark: mk("felled_notch", n.fall!.mat), wood: mk("felled_notch_wood", this.wood), seen: [] };
        v.wood.parent = v.bark;
        this.live.set(n, v);
        this.build(v);
        v.bark.hasVertexAlpha = false; v.wood.hasVertexAlpha = false;
        shadowCasters.add(v.bark);
    }
    /** `back`: the whole tree stands there again */
    private drop(v: Live, back: boolean) {
        shadowCasters.delete(v.bark);
        v.wood.dispose(); v.bark.dispose();
        this.live.delete(v.node);
        if (back) v.node.pose?.(0, 0, 0, 1);
    }

    /** the shiver of a tree that was hit; false when it is not one of ours */
    pose(n: ResNode, ang: number, ax: number, az: number): boolean {
        const v = this.live.get(n);
        if (!v) return false;
        this.M.extractRotation(n.fall!.base);
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(ax, 0, az), ang).multiply(new THREE.Quaternion().setFromRotationMatrix(this.M));
        v.bark.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
        return true;
    }

    /** the tree is down: its notch goes, its stump stands. The height it was cut at (m above the foot) */
    felled(n: ResNode): { h: number; nx: number; nz: number } | null {
        const v = this.live.get(n);
        if (v) this.drop(v, false);
        const c = this.last(n);
        this.cuts.delete(n);
        // (a planted tree's place is free for another at once: no stump)
        if (!n.fall || n.pool !== undefined) return null;
        const h = c?.h ?? USUAL;
        this.stump(n, h);
        return { h, nx: c?.nx ?? 0, nz: c?.nz ?? 0 };
    }
    /** it has grown back */
    whole(n: ResNode) {
        const v = this.live.get(n);
        if (v) this.drop(v, true);
        this.cuts.delete(n);
        this.stump(n, 0);
    }

    /**
     * What the first felled tree of each shape would otherwise wait for, one shape at a time (behind the loading screen): the
     * tree as loose triangles, its stump, and a sliver of its bark and of bare wood, never shown, that keep the shaders of a
     * lone notched or felled tree loaded (the trees standing are drawn another way).
     */
    *warm(): Generator<void> {
        const done = new Set<THREE.BufferGeometry>(), mats = new Set<Material>();
        const sliver = (name: string, d: VertexData, m: Material, shadow: boolean) => {
            const q = new Mesh(name, this.scene);
            d.applyToMesh(q, false);
            q.hasVertexAlpha = false; q.material = m; q.isPickable = false; q.receiveShadows = true;
            q.setEnabled(false);
            if (shadow) shadowCasters.add(q);
        };
        for (const n of this.veg.nodes) {
            if (!n.fall || n.pool !== undefined || done.has(n.fall.geo)) continue;
            done.add(n.fall.geo);
            const s = this.soup(n), k = this.kind(n);
            yield;
            if (!mats.size) sliver("warmWood", k.wood, this.wood, false);
            if (!mats.has(n.fall.mat)) { mats.add(n.fall.mat); sliver("warmBark", soupData(s, s.v.slice(0, s.stride * 3)), n.fall.mat, this.shadows); }
            this.ring(n, this.own(n, USUAL)[0]);
            yield;
        }
    }

    /** the stumps of a tree's shape (made once) */
    private kind(n: ResNode): StumpKind {
        const geo = n.fall!.geo;
        let k = this.stumps.get(geo);
        if (!k) {
            const s = this.soup(n), ring = this.ring(n, STUMP_Y), wood = new Timber(), cap = this.veg.nodes.reduce((a, q) => a + (q.fall?.geo === geo && q.pool === undefined ? 1 : 0), 0);
            const a = ring.cx * 90 + ring.r * 50;
            endCap(wood, ring, ring.pts, STUMP_Y, true, 1, this.cell < 0.04, [Math.cos(a), Math.sin(a)]);
            // (its foot only: nothing that hangs down from the crown)
            const mk = (name: string, d: VertexData, m: Material) => {
                const q = new Mesh(name, this.scene);
                d.applyToMesh(q, false);
                q.hasVertexAlpha = false;
                const i = new Inst(name, q, m, cap, this.scene, this.shadows && name === "stump");
                i.count = 0;
                q.alwaysSelectAsActiveMesh = true;
                return i;
            };
            k = { bark: mk("stump", soupData(s, level(s.stride, s.v, STUMP_Y, false)), n.fall!.mat), cap: mk("stumpTop", wood.data(), this.wood), next: 0, on: new Uint8Array(cap), wood: wood.data() };
            this.stumps.set(geo, k);
        }
        return k;
    }

    private stump(n: ResNode, h: number) {
        if (!h && !this.stumps.has(n.fall!.geo)) return;
        const k = this.kind(n);
        let i = this.slot.get(n);
        if (i === undefined) { if (!h) return; this.slot.set(n, (i = k.next++)); }
        const [y] = this.own(n, h);
        this.M.copy(n.fall!.base);
        if (h) this.M.multiply(new THREE.Matrix4().makeScale(1, y / STUMP_Y, 1)); else this.M.makeScale(0, 0, 0);
        k.on[i] = h ? 1 : 0;
        let c = k.next;
        while (c > 0 && !k.on[c - 1]) c--;
        for (const q of [k.bark, k.cap]) { q.setMatrixAt(i, this.M); q.count = c; q.instanceMatrix.needsUpdate = true; }
    }

    /** the trunk that falls: the tree above the cut, with its broken end (null: the whole tree, as it stood) */
    log(n: ResNode, h: number, wx: number, wz: number): { bark: Mesh; wood: Mesh } {
        const s = this.soup(n), [y, scl] = this.own(n, h), ring = this.ring(n, y), wood = new Timber(), [nx, nz] = this.turn(n, wx, wz), D = ring.r * 0.75;
        // (only the slope above the cut: a notch that starts at its lower edge)
        const all = carve(s, s.v, ring, nx, nz, y, D, Math.min(this.cell * 1.3 / scl, ring.r / 5), wood, scl);
        const w = new Timber();
        for (let i = 0; i < wood.pos.length; i += 9) if (Math.min(wood.pos[i + 1], wood.pos[i + 4], wood.pos[i + 7]) >= y - 0.02) {
            for (let k = 0; k < 9; k++) { w.pos.push(k % 3 === 1 ? Math.max(y, wood.pos[i + k]) : wood.pos[i + k]); w.nor.push(wood.nor[i + k]); }
            for (let k = 0; k < 12; k++) w.col.push(wood.col[i / 9 * 12 + k]);
            for (let k = 0; k < 6; k++) w.uv.push(wood.uv[i / 9 * 6 + k]);
        }
        packed = -1;
        const inside = split(ring.pts.map((p) => [p[0], y, p[1]]), (q) => ring.r - D + 0.035 - ((q[0] - ring.cx) * nx + (q[2] - ring.cz) * nz))[0];
        if (inside.length) endCap(w, ring, inside.map((q): [number, number] => [q[0], q[2]]), y, false, scl, this.cell < 0.04, [nx, nz]);
        const mk = (name: string, d: VertexData, m: Material) => { const q = new Mesh(name, this.scene); d.applyToMesh(q, false); q.hasVertexAlpha = false; q.material = m; q.isPickable = false; q.receiveShadows = true; return q; };
        packed = s.col + 3;
        const bark = mk("felled", soupData(s, level(s.stride, all, y, true)), n.fall!.mat), end = mk("felledEnd", w.data(), this.wood);
        end.parent = bark;
        return { bark, wood: end };
    }

    /** a few times a second: which chopped trees are near enough for their notch to be drawn */
    update(dt: number, px: number, pz: number) {
        for (const v of [...this.live.values()]) {
            const e = v.node.fall!.base.elements, s = v.seen;
            if (v.node.depleted) this.drop(v, false);
            // (a young tree grew, or the ground under it was dug)
            else if (e[0] !== s[0] || e[5] !== s[1] || e[12] !== s[2] || e[13] !== s[3] || e[14] !== s[4]) this.build(v);
        }
        this.t -= dt;
        if (this.t > 0 || !this.cuts.size) return;
        this.t = 0.4;
        const near2: { n: ResNode; d: number }[] = [];
        for (const [n, l] of this.cuts) {
            if (n.depleted || !l.length) continue;
            const d = Math.hypot(by(n.x, px) - px, by(n.z, pz) - pz);
            if (d < REACH + (this.live.has(n) ? 4 : 0)) near2.push({ n, d });
        }
        near2.sort((a, b) => a.d - b.d);
        const want = new Set(near2.slice(0, MOST).map((q) => q.n));
        for (const v of [...this.live.values()]) if (!want.has(v.node)) this.drop(v, true);
        for (const n of want) if (!this.live.has(n)) this.show(n);
    }
}
