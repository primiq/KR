import { type BaseTexture, Color3, DynamicTexture, type Material, type Mesh, PBRMaterial, type Scene, StandardMaterial } from "@babylonjs/core";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Noise2D, mulberry32, smoothstep as sstep } from "../core/noise";
import type { Quality } from "../core/quality";
import type { ResNode } from "../game/nodes";
import { meshFromThree } from "../render/geometry";
import { type FieldLevel, ImpGroup, Inst, LodField, shadowCasters } from "../render/inst";
import { foliageMaterial, rockMaterial } from "../render/materials";
import { softBlades, GrassLodPlugin, GrassMode } from "../render/grassLod";
import { bakeImpostor, impostorMaterial, impostorQuad } from "../render/impostor";
import { crownTexture, bigLeafTexture, frondTexture, grassTexture, LEAF_CUT, leafTexture, smallLeaves } from "../render/leaves";
import { GeoBuilder, hash3, type Vtx } from "./geo";
import { DESERT_X, DESERT_Z, OASIS_R } from "./desertField";
import { overHorizon } from "../render/planetBend";
import { LodFadePlugin } from "../render/lodFade";
import { layLitter, litterAt, litterSize } from "../render/litter";
import { behindLand, drawnGround, ridgeVersion } from "../render/ridge";
import { loopNoise, PLANET, PLANET_P, planetSpot, SEAM, wrap } from "./planet";
import { heightAt, inCut, riverDist, rockiness, slopeAt, TERRAIN_SIZE } from "./island";
import { buildBush, buildBigLeaf, buildDryFrond, buildFern, buildJungleTree, buildPalm, buildTurf } from "./plants";
import { ICE_R0 } from "./arctic";
import { featuresNear, SEA_END, shoreR } from "./seafeatures";
/** (no island grass out on the ice) */
const ICE_GRASS2 = (ICE_R0 - 50) ** 2;

/** gameplay objects: identical for every player, whatever their graphics setting */
const CANON = { palms: 200, trees: 130, rocks: 150, berries: 22 };
/** the same on the planet: four times the land, and greener */
const CANON_P = { palms: 470, trees: 420, rocks: 330, berries: 64 };
const CULL_TILE = 90;
const SEAT = new Float64Array(3);
/** how near (m) a tree, bush or rock is drawn in full, on High, Medium and Low (phones and headsets too) */
const NEAR: Record<string, [number, number, number]> = {
    palm: [85, 65, 46], jungle: [85, 65, 46], bush: [55, 42, 27], berry: [55, 42, 30], berryBare: [55, 42, 30], boulder: [45, 36, 24], ore: [45, 36, 24],
};

export interface Collider { x: number; z: number; r: number }

/** Spatial hash of trunk/rock circles for the player controller. */
export class ColliderGrid {
    private cells = new Map<number, Collider[]>();
    private cell = 8;
    private key(i: number, j: number) { return (i * 73856093) ^ (j * 19349663); }
    add(c: Collider) {
        const k = this.key(Math.floor(c.x / this.cell), Math.floor(c.z / this.cell));
        let a = this.cells.get(k);
        if (!a) this.cells.set(k, (a = []));
        a.push(c);
    }
    remove(c: Collider) {
        const a = this.cells.get(this.key(Math.floor(c.x / this.cell), Math.floor(c.z / this.cell)));
        if (!a) return;
        const i = a.indexOf(c);
        if (i >= 0) a.splice(i, 1);
    }
    /** True if any collider circle overlaps the axis-aligned box. */
    anyIn(x0: number, z0: number, x1: number, z1: number, pad = 0): boolean {
        for (let i = Math.floor((x0 - 4) / this.cell); i <= Math.floor((x1 + 4) / this.cell); i++) {
            for (let j = Math.floor((z0 - 4) / this.cell); j <= Math.floor((z1 + 4) / this.cell); j++) {
                const a = this.cells.get(this.key(i, j));
                if (!a) continue;
                for (const c of a) {
                    const cx = Math.max(x0, Math.min(c.x, x1)), cz = Math.max(z0, Math.min(c.z, z1));
                    const r = c.r + pad;
                    if ((c.x - cx) ** 2 + (c.z - cz) ** 2 < r * r) return true;
                }
            }
        }
        return false;
    }
    near(x: number, z: number, rad: number, out: Collider[]) {
        const r2 = rad * rad;
        for (let i = Math.floor((x - rad) / this.cell); i <= Math.floor((x + rad) / this.cell); i++) {
            for (let j = Math.floor((z - rad) / this.cell); j <= Math.floor((z + rad) / this.cell); j++) {
                const a = this.cells.get(this.key(i, j));
                if (!a) continue;
                for (const c of a) if ((c.x - x) ** 2 + (c.z - z) ** 2 < r2) out.push(c);
            }
        }
        return out;
    }
    /** Push (x, z) out of any collider; returns the corrected position in `out`. */
    resolve(x: number, z: number, pr: number, out: { x: number; z: number }) {
        const ci = Math.floor(x / this.cell), cj = Math.floor(z / this.cell);
        for (let i = ci - 1; i <= ci + 1; i++) {
            for (let j = cj - 1; j <= cj + 1; j++) {
                const a = this.cells.get(this.key(i, j));
                if (!a) continue;
                for (const c of a) {
                    const dx = x - c.x, dz = z - c.z;
                    const min = c.r + pr;
                    const d2 = dx * dx + dz * dz;
                    if (d2 < min * min) {
                        const d = Math.sqrt(d2) || 1e-4;
                        x = c.x + (dx / d) * min;
                        z = c.z + (dz / d) * min;
                    }
                }
            }
        }
        out.x = x;
        out.z = z;
    }
}

export interface Placement { x: number; z: number; y: number; rot: number; scale: number; squash?: [number, number, number] }
export interface Zone { x: number; z: number; r: number }
type InstRef = { mesh: Inst; index: number; base: THREE.Matrix4 };

function scatter(count: number, rnd: () => number, minDist: number, radius: number, prob: (x: number, z: number, h: number, slope: number) => number, avoid?: Zone | Zone[]): Placement[] {
    const zones = avoid ? (Array.isArray(avoid) ? avoid : [avoid]) : [];
    const out: Placement[] = [];
    const cell = Math.max(minDist, 1);
    const grid = new Map<string, Placement[]>();
    const key = (i: number, j: number) => `${i},${j}`;
    let attempts = 0;
    while (out.length < count && attempts < count * 60) {
        attempts++;
        let x: number, z: number;
        if (PLANET.on) [x, z] = planetSpot(rnd, SEAM + 2);
        else { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius; x = Math.cos(a) * r; z = Math.sin(a) * r; }
        if (zones.some((q) => Math.hypot(x - q.x, z - q.z) < q.r)) continue;
        const h = heightAt(x, z);
        const s = slopeAt(x, z);
        if (rnd() > prob(x, z, h, s)) continue;
        const ci = Math.floor(x / cell), cj = Math.floor(z / cell);
        let ok = true;
        for (let i = ci - 1; i <= ci + 1 && ok; i++) for (let j = cj - 1; j <= cj + 1 && ok; j++) {
            const g = grid.get(key(i, j));
            if (!g) continue;
            for (const p of g) if ((p.x - x) ** 2 + (p.z - z) ** 2 < minDist * minDist) { ok = false; break; }
        }
        if (!ok) continue;
        const p: Placement = { x, z, y: h, rot: rnd() * Math.PI * 2, scale: 1 };
        out.push(p);
        const k = key(ci, cj);
        const g = grid.get(k);
        if (g) g.push(p);
        else grid.set(k, [p]);
    }
    return out;
}

/** Lowest ground under a circular footprint, so trunks and rocks sit on the downhill side instead of floating. */
function groundLow(x: number, z: number, r: number): number {
    let h = heightAt(x, z);
    for (let k = 0; k < 6; k++) {
        const a = k * (Math.PI / 3);
        h = Math.min(h, heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    return h;
}

const _A = new THREE.Matrix4(), _R = new THREE.Matrix4(), _S = new THREE.Matrix4(), _T = new THREE.Matrix4();
const _Q = new THREE.Quaternion(), _V = new THREE.Vector3();

/** `detail` 2 = 180 triangles (close up), 1 = 80 (far away: the same shape), 0 = pebbles */
export function buildRockGeometry(seed: number, detail = 2): THREE.BufferGeometry {
    const g = new THREE.IcosahedronGeometry(1, detail);
    g.deleteAttribute("uv");
    g.deleteAttribute("normal");
    const pos = g.attributes.position as THREE.BufferAttribute;
    const s = seed * 1.37;
    // (flat faces where pieces have split off: planes cutting into the round, leaving edges between them)
    const dice = mulberry32(seed * 977 + 5), cuts: [number, number, number, number][] = [];
    for (let k = 0; k < 9; k++) {
        const y = 1 - (1.35 * (k + 0.5)) / 9, a = k * 2.39996 + dice() * 0.9 + s, r = Math.sqrt(1 - y * y);
        cuts.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.74 + dice() * 0.2]);
    }
    for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const l = Math.hypot(x, y, z);
        x /= l; y /= l; z /= l;
        const lobe = 0.2 * Math.sin(3.1 * x + s) * Math.cos(2.9 * y + 0.4 * s) * Math.sin(3.3 * z + 2.1);
        let r = 1.06 + lobe + 0.1 * hash3(x * 2 + s, y * 2, z * 2);
        for (const c of cuts) { const f = x * c[0] + y * c[1] + z * c[2]; if (f * r > c[3]) r = c[3] / f; }
        y = y < -0.25 ? y * 0.45 : y;
        pos.setXYZ(i, x * r, y * r, z * r);
    }
    const merged = mergeVertices(g, 1e-4);
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    return merged;
}

/**
 * A piece of the bedrock standing out of the slope: thin broken beds lying on one another, each a little smaller than
 * the one under it, sharp and ragged along the edges. `lite`: fewer beds (phones), `far`: two.
 */
function buildLedge(seed: number, far = false, lite = false): THREE.BufferGeometry {
    const rnd = mulberry32(seed), b = new GeoBuilder(), white = new THREE.Color(1, 1, 1), beds = far ? 2 : lite ? 3 : 5, n = far ? 7 : lite ? 9 : 13;
    let y = -0.62, cx = 0, cz = 0, R = 1;
    // (one outline for the whole piece, each bed broken off along it a little differently)
    const base = Array.from({ length: n }, () => 0.72 + 0.36 * rnd()), long = 1.2 + rnd() * 0.5;
    for (let l = 0; l < beds; l++) {
        const thick = (l ? 0.62 / (beds - 0.4) : 0.42) * (0.6 + rnd() * 0.8), ring: [number, number, number][] = [];
        for (let i = 0; i < n; i++) {
            const a = ((i + 0.6 * Math.sin(i * 5.3 + seed)) / n) * Math.PI * 2, r = R * base[i] * (0.86 + 0.28 * rnd());
            ring.push([cx + Math.cos(a) * r * long, cz + Math.sin(a) * r, 0.93 + 0.1 * rnd()]);
        }
        const v = (i: number, top: boolean): Vtx => {
            const [x, z, k0] = ring[((i % n) + n) % n], k = top ? k0 : 0.95, h = top ? thick * (0.94 + 0.12 * k0) : 0;
            return { p: new THREE.Vector3(cx + (x - cx) * k, y + h, cz + (z - cz) * k), c: white, s: 0, f: 0 };
        };
        const mid: Vtx = { p: new THREE.Vector3(cx, y + thick * 1.05, cz), c: white, s: 0, f: 0 };
        for (let i = 0; i < n; i++) {
            b.tri(mid, v(i + 1, true), v(i, true));
            b.quad(v(i, false), v(i, true), v(i + 1, true), v(i + 1, false));
        }
        y += thick * 0.97;
        cx += (rnd() - 0.5) * 0.3; cz += (rnd() - 0.5) * 0.24; R *= far ? 0.7 : 0.8 + rnd() * 0.14;
    }
    return b.build();
}

/** A handful of the forest floor that stands up from it: curled dead leaves lying anyhow, and a few twigs. */
function buildFallen(seed: number, leaves: number, twigs: number): THREE.BufferGeometry {
    const rnd = mulberry32(seed), b = new GeoBuilder(), up = new THREE.Vector3(0, 1, 0);
    const tones = ["#8a6a48", "#6b5038", "#a68a60", "#5c4634", "#b59a6c", "#7a5a3c", "#8c5f3a", "#8f8456"].map((h) => new THREE.Color(h));
    for (let i = 0; i < leaves; i++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.75, L = 0.032 + rnd() * 0.04, w = L * (0.4 + rnd() * 0.2), t = rnd() * 6.283, lift = 0.008 + rnd() * 0.022, curl = 0.006 + rnd() * 0.02, roll = (rnd() - 0.5) * 0.7;
        const o = new THREE.Vector3(Math.cos(a) * d, lift, Math.sin(a) * d), f = new THREE.Vector3(Math.cos(t), (rnd() - 0.5) * 0.4, Math.sin(t)).normalize(), side = new THREE.Vector3(-f.z, roll, f.x).normalize();
        const c = tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar(0.75 + rnd() * 0.5), c2 = c.clone().multiplyScalar(0.72);
        const at = (u: number, v: number, h: number, col: THREE.Color): Vtx => ({ p: o.clone().addScaledVector(f, u * L).addScaledVector(side, v * w).add(new THREE.Vector3(0, h, 0)), n: up.clone().addScaledVector(side, -v * 0.6).addScaledVector(f, u * 0.3).normalize(), c: col, s: 0, f: 0 });
        // (rounded behind, drawn out to a point in front, folded a little along the rib)
        const foot = at(-1, 0, curl, c2), tip = at(1.1, 0, curl, c), l = at(-0.5, -0.8, curl * 0.6, c), r = at(-0.5, 0.8, curl * 0.6, c2), l2 = at(0.25, -0.85, curl, c), r2 = at(0.25, 0.85, curl, c2), mid = at(0, 0, 0, c2);
        b.tri(foot, l, mid); b.tri(l, l2, mid); b.tri(l2, tip, mid); b.tri(tip, r2, mid); b.tri(r2, r, mid); b.tri(r, foot, mid);
    }
    for (let i = 0; i < twigs; i++) {
        const a = rnd() * 6.283, d = rnd() * 0.5, t = rnd() * 6.283, L = 0.16 + rnd() * 0.36, w = 0.004 + rnd() * 0.007, c = new THREE.Color("#6a543f").multiplyScalar(0.7 + rnd() * 0.6);
        let p = new THREE.Vector3(Math.cos(a) * d, 0.012 + rnd() * 0.02, Math.sin(a) * d), u = t;
        for (let k = 0; k < 2; k++) {
            const q = p.clone().add(new THREE.Vector3(Math.cos(u) * L * 0.5, (rnd() - 0.45) * 0.03, Math.sin(u) * L * 0.5)), side = new THREE.Vector3(-Math.sin(u), 0, Math.cos(u)), top = new THREE.Vector3(0, w * 1.2, 0);
            const v = (o: THREE.Vector3, g: number, k2: number): Vtx => ({ p: o.clone().addScaledVector(side, g * w).addScaledVector(top, g ? 0 : 1), n: up.clone().addScaledVector(side, g * 0.8).normalize(), c: c.clone().multiplyScalar(k2), s: 0, f: 0 });
            b.quad(v(p, -1, 0.7), v(q, -1, 0.7), v(q, 0, 1.25), v(p, 0, 1.25)); b.quad(v(p, 0, 1.25), v(q, 0, 1.25), v(q, 1, 0.8), v(p, 1, 0.8));
            p = q; u += (rnd() - 0.5) * 1.2;
        }
    }
    return b.build();
}

/** one shape's copies all over the island: near and far 3D versions, then pictures (made later, see setImpostors) */
interface Field { f: LodField; near: number; far: FieldLevel | null; imp: FieldLevel | null; kind: string }

interface GrassMemo { idx: Map<number, number>; data: Float64Array; n: number }

/**
 * Castaway's vegetation, rebuilt on Babylon thin instances: the same seeds, counts and placement rules (so node
 * indices match for multiplayer and saves), the same procedural palms, jungle trees, bushes and boulders, plus
 * distance LOD and tile culling. Every harvestable tree / rock / bush is a ResNode.
 */
/** The desert oasis's plants and rocks: palms in clumps round the pond, bushes, berry bushes, a rocky outcrop on the far
 *  shore and stones out in the sand (the same every time: their node numbers are saved). */
function planOasis() {
    const rnd = mulberry32(31337), out: Placement[] = [];
    // (where the way in used to be, by the pond: kept, so the oasis's plants stay where they were in saved worlds)
    const clearOf = [{ x: DESERT_X, z: DESERT_Z + OASIS_R + 9, r: 4 }, { x: DESERT_X, z: DESERT_Z + OASIS_R + 15, r: 3.5 }];
    const ok = (x: number, z: number, gap: number) => !clearOf.some((c) => Math.hypot(c.x - x, c.z - z) < c.r) && !out.some((p) => Math.hypot(p.x - x, p.z - z) < gap);
    /** n placements at polar points (r, angle) round the pond, at least `gap` apart */
    const take = (n: number, at: () => [number, number], gap: number, s0: number, s1: number) => {
        const list: Placement[] = [];
        for (let t = 0; t < n * 30 && list.length < n; t++) {
            const [r, a] = at(), x = DESERT_X + Math.cos(a) * r, z = DESERT_Z + Math.sin(a) * r;
            if (!ok(x, z, gap)) continue;
            const p: Placement = { x, z, y: heightAt(x, z), rot: rnd() * Math.PI * 2, scale: s0 + rnd() * (s1 - s0) };
            list.push(p); out.push(p);
        }
        return list;
    };
    // palms: clumps of three to five, most round the water's edge, a few further out in the green
    const palms: Placement[] = [];
    for (let c = 0; c < 9; c++) {
        const ca = (c / 9) * Math.PI * 2 + rnd() * 0.4, cr = OASIS_R + 3.5 + rnd() * (c < 6 ? 6 : 20), n = 3 + Math.floor(rnd() * 3);
        // (a point within 4 m of the clump's middle, as r and angle from the pond's)
        palms.push(...take(n, () => {
            const ox = Math.cos(ca) * cr + (rnd() - 0.5) * 8, oz = Math.sin(ca) * cr + (rnd() - 0.5) * 8;
            return [Math.max(OASIS_R + 2, Math.hypot(ox, oz)), Math.atan2(oz, ox)];
        }, 2.4, 0.75, 1.45));
    }
    palms.push(...take(6, () => [OASIS_R + 25 + rnd() * 20, rnd() * Math.PI * 2], 5, 0.8, 1.3));
    const berries = take(9, () => [OASIS_R + 5 + rnd() * 24, rnd() * Math.PI * 2], 3, 1.0, 1.4);
    const bushes = take(46, () => [OASIS_R + 2 + rnd() * 34, rnd() * Math.PI * 2], 1.6, 0.7, 1.4);
    // the rocky outcrop on the far shore, and stones scattered out in the sand
    const OUT = Math.PI * 1.35;
    const stones = [...take(7, () => [OASIS_R + 5 + rnd() * 9, OUT + (rnd() - 0.5) * 0.5], 2.2, 0.9, 2.3), ...take(10, () => [55 + rnd() * 70, rnd() * Math.PI * 2], 8, 0.8, 1.8)];
    const ores = [...take(2, () => [OASIS_R + 9 + rnd() * 6, OUT + (rnd() - 0.5) * 0.6], 2.5, 0.8, 1.4), ...take(3, () => [70 + rnd() * 60, rnd() * Math.PI * 2], 10, 0.8, 1.5)];
    return { palms, berries, bushes, stones, ores };
}

/** The open sea's islets: palms to fell (a good stand on the bigger ones), boulders and now and then metal ore, so a raft
 *  can stock up on wood, stone, food and water out there. All from each islet's own numbers (the same for everyone); made
 *  after the oasis so no older node number shifts. */
function planIslets() {
    const palms: Placement[] = [], stones: Placement[] = [], ores: Placement[] = [];
    const groups: { x: number; z: number; palms: Placement[]; stones: Placement[]; ores: Placement[] }[] = [];
    const isles = featuresNear(0, 0, SEA_END + 300).filter((f) => f.kind === "islet").sort((a, b) => a.id - b.id);
    for (const f of isles) {
        const rnd = mulberry32(Math.floor(f.seed * 1000) + 7), mine: Placement[] = [];
        const big = f.r > 17, n = big ? 5 + Math.floor(rnd() * 5) : 2 + Math.floor(rnd() * 2);
        const take = (count: number, d0: number, d1: number, gap: number, s0: number, s1: number, list: Placement[]) => {
            for (let t = 0, got = 0; t < count * 30 && got < count; t++) {
                const a = rnd() * Math.PI * 2, d = shoreR(f, a) * (d0 + rnd() * (d1 - d0)), x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
                const y = heightAt(x, z);
                if (y < 0.7 || mine.some((p) => Math.hypot(p.x - x, p.z - z) < gap)) continue;
                const p: Placement = { x, z, y, rot: rnd() * Math.PI * 2, scale: s0 + rnd() * (s1 - s0) };
                mine.push(p); list.push(p); got++;
            }
        };
        const g = { x: f.x, z: f.z, palms: [] as Placement[], stones: [] as Placement[], ores: [] as Placement[] };
        take(n, 0.05, 0.62, 2.6, 0.75, 1.3, g.palms);
        take(big ? 2 + Math.floor(rnd() * 2) : f.rock ? 1 : 0, 0.3, 0.72, 3, 0.8, 1.6, g.stones);
        take(rnd() < (big ? 0.75 : 0.3) ? 1 + (big && rnd() < 0.4 ? 1 : 0) : 0, 0.25, 0.7, 3, 0.8, 1.3, g.ores);
        palms.push(...g.palms); stones.push(...g.stones); ores.push(...g.ores); groups.push(g);
    }
    for (const p of [...stones, ...ores]) p.squash = [1.0 + hash3(p.x, 1, 2) * 0.3, 0.62 + 0.25 * Math.abs(hash3(p.x, 5, 7)), 1.0 + hash3(p.z, 9, 4) * 0.3];
    return { palms, stones, ores, groups };
}

export class Vegetation {
    readonly colliders = new ColliderGrid();
    private grassNoise = new Noise2D(77);
    private grassMats: PBRMaterial[] = [];
    /** the grass by night: its blades stand up into every bit of light there is and glowed against the dark ground, so they
     *  are toned down as the light goes (`day` 0..1) */
    setGrassLight(day: number) { const k = 0.34 + 0.66 * day; for (const m of this.grassMats) m.albedoColor.set(k, k, k); }
    private tiers: { mesh: Inst; keep: Inst | null; cap: number; cell: number; level: number; r0: number; r1: number; at: { x: number; z: number; yaw: number; half: number }; step: number; ridge?: number; memo?: GrassMemo; lod: [number, number, number] }[] = [];
    /** PC: the middle and far grass rings as crossed cards of whole clumps (see setImpostors); the governor's level */
    private grassCards = false;
    private grassLevel = 0;
    readonly nodes: ResNode[] = [];
    /** where the bushes stand, berries or not (they have nothing to bump into, but no field goes under one) */
    readonly shrubs: { x: number; z: number }[] = [];
    /** the ground under each tree and rock when it was last placed (so digging under it moves what you hit) */
    private nodeG0 = new Map<ResNode, number>();
    readonly palmPlacements: Placement[] = [];
    /** the open sea islets' palms (coconuts are scattered under them, see resources.ts) */
    isletPalms: Placement[] = [];
    readonly perches: { x: number; y: number; z: number; node: ResNode; palm: boolean }[] = [];
    /** planted trees (saplings): a pool of hidden instances and their nodes, added last so the canonical node indices never shift */
    static readonly PLANT_POOL = 12;
    /** as many again of each kind for the villagers (planet only) */
    static readonly VILLAGE_POOL = 9;
    readonly plantSlots: { kind: "palm" | "tree"; node: ResNode; used: boolean; set: (x: number, y: number, z: number, rot: number, scale: number) => void; clear: () => void }[] = [];
    private seat: { m: Inst; i: number; mat: THREE.Matrix4; x: number; z: number; g0: number; y0: number; decor: boolean; hidden: boolean }[] = [];
    private cullable: { mesh: Inst; c: THREE.Vector3; r: number; far: boolean; lod: number; kind?: string }[] = [];
    /** the trees that get impostors on PC (see enableImpostors): their full shapes and each tile's mesh, by kind */
    private impKinds = new Map<string, { geos: THREE.BufferGeometry[]; mat: PBRMaterial; tiles: { inst: Inst; gi: number }[]; fields?: Field[]; clear: [number, number, number];
        /** pixels per view; where its pictures start and end (m; `from` 0: the shared tree distances); a leaf texture */
        tile?: number; from?: number; to?: number; tex?: BaseTexture | null; gain?: number; cut?: number;
        /** its own `to` stands even past the shared reach (the islets' palms: few, and seen from far out at sea) */
        reach?: boolean;
        /** the baked squares, once made (tiles built later, like the islets', get theirs straight away) */
        quads?: Mesh[]; groups?: ImpGroup[] }>();
    /** the island's own trees, bushes and rocks: one field per shape, each copy at its own level of detail (see LodField) */
    private fields: Field[] = [];
    /** where impostors take over from the light 3D copies, and how far they reach (0: impostors off) */
    private impFrom = 0;
    private impTo = 0;
    private impBusy = false;
    private impLite = false;
    private cullAt = { x: 1e9, z: 1e9 };
    private drawScale = 1;
    /** template meshes (no instances) for felled trees to clone */
    private templates = new Map<THREE.BufferGeometry, Mesh>();

    private track(m: Inst, i: number, mat: THREE.Matrix4, x: number, z: number, decor: boolean) {
        this.seat.push({ m, i, mat, x, z, g0: heightAt(x, z), y0: mat.elements[13], decor, hidden: false });
    }

    /** The ground inside this rectangle changed (foundation cut / restored): lift or sink what stands on it, hide loose scenery under slabs. */
    reseat(x0: number, z0: number, x1: number, z1: number) {
        // (the trees and rocks themselves: what you hit goes up or down with the ground, as they are drawn)
        for (const n of this.nodes) {
            if (n.x < x0 || n.x > x1 || n.z < z0 || n.z > z1 || n.pool !== undefined) continue;
            const g = heightAt(n.x, n.z), o = this.nodeG0.get(n);
            if (o === undefined) continue;
            n.y += g - o; this.nodeG0.set(n, g);
        }
        const T = new THREE.Matrix4();
        const zero = new THREE.Matrix4().makeScale(0, 0, 0);
        const dirty = new Set<Inst>();
        for (const e of this.seat) {
            if (e.x < x0 || e.x > x1 || e.z < z0 || e.z > z1) continue;
            e.mat.elements[13] = e.y0 + (heightAt(e.x, e.z) - e.g0);
            if (e.decor) {
                const hide = inCut(e.x, e.z, 0.6);
                e.m.setMatrixAt(e.i, hide ? zero : e.mat);
                e.hidden = hide;
            } else {
                e.m.getMatrixAt(e.i, T);
                if (T.elements[0] === 0 && T.elements[5] === 0) continue;
                e.m.setMatrixAt(e.i, e.mat);
            }
            dirty.add(e.m);
        }
        for (const m of dirty) m.instanceMatrix.needsUpdate = true;
    }

    /** a little ground was tilled, or left to grow over again: the loose scenery there, and only the grass that stands on it */
    regrow(x0: number, z0: number, x1: number, z1: number) {
        this.reseat(x0, z0, x1, z1);
        for (const t of this.tiers) {
            if (t.memo) for (let i = Math.floor(x0 / t.cell); i <= Math.floor(x1 / t.cell); i++) for (let j = Math.floor(z0 / t.cell); j <= Math.floor(z1 / t.cell); j++) t.memo.idx.delete((i + 32768) * 65536 + (j + 32768));
            t.at.x = 1e9;
        }
    }

    /** (set by the game) whether an islet's ground is drawn at (x, z): its palms, boulders and ore show only with it,
     *  or from the main island a far islet's palm pictures would hang over empty sea */
    groundShown: ((x: number, z: number) => boolean) | null = null;
    /** cull again on the next update (something it depends on changed) */
    recull() { this.cullAt.x = 1e9; }

    setDrawScale(k: number) {
        if (k !== this.drawScale) { this.drawScale = k; this.cullAt.x = 1e9; this.setReach(); }
    }

    /** how far each level of the fields reaches (again after the pictures came, or the draw distance changed) */
    private setReach() {
        const lim = this.q.treeCull * this.drawScale;
        for (const q of this.fields) {
            const k = this.impKinds.get(q.kind), near = Math.min(lim, q.near * this.drawScale), pics = q.imp && this.impTo > 0;
            q.f.levels[0].to = near;
            if (q.far) q.far.to = pics ? Math.max(near, Math.min(k?.from || 1e9, this.impFrom)) : lim;
            if (q.imp) q.imp.to = pics ? Math.min(k?.to ?? 1e9, this.impTo) : 0;
            q.f.dirty = true;
        }
    }

    /** drop whole tiles of trees / rocks / bushes beyond the draw distance; swap to the light copies past the LOD distance */
    private cull(px: number, pz: number) {
        if (Math.hypot(px - this.cullAt.x, pz - this.cullAt.z) < 6) return;
        this.cullAt.x = px;
        this.cullAt.z = pz;
        const lim = this.q.treeCull * this.drawScale, hi = (this.q.name === "high" ? 1.5 : 1) * this.drawScale;
        for (const t of this.cullable) {
            const d = Math.hypot(t.c.x - px, t.c.z - pz) - t.r;
            if (t.kind?.startsWith("islet") && this.groundShown && !this.groundShown(t.c.x, t.c.z)) { t.mesh.visible = false; t.mesh.farVisible = false; t.mesh.impVisible = false; continue; }
            if (!t.far) { t.mesh.visible = d < lim; continue; }
            const lod = Math.min(lim, t.lod * hi);
            t.mesh.visible = d < lod;
            // (with impostors: the light copy only out to impFrom, then the pictures, much further than the 3D trees went)
            if ((t.mesh.imp || t.mesh.group) && this.impTo > 0) {
                const k = t.kind ? this.impKinds.get(t.kind) : undefined;
                const from = Math.max(lod, k?.from || this.impFrom), to = k?.to ? (k.reach ? k.to : Math.min(k.to, this.impTo)) : this.impTo;
                t.mesh.farVisible = d >= lod && d < from;
                t.mesh.impVisible = d >= from && d < to;
            } else {
                t.mesh.farVisible = d >= lod && d < lim;
                t.mesh.impVisible = false;
            }
        }
    }

    /**
     * Impostors for the far palms and jungle trees (PC on Medium and High: main.ts decides). Each tree shape is baked
     * once (render/impostor.ts), then every tile of trees gets a picture level sharing its instances: the light 3D copy
     * out to `from` metres, pictures from there to `to`. Off again with `on` false (the 3D levels as before).
     */
    /** `lite` (phones, tablets, headsets, Low): smaller pictures, and grass cards of 4 tufts so the near grass can stay single
     *  tufts (the same density either side of the hand-over, at no extra cost close up) */
    async setImpostors(on: boolean, from: number, to: number, tile: number, lite = false) {
        this.impLite = lite;
        if (!on) { this.impTo = 0; this.cullAt.x = 1e9; this.setReach(); this.grassCards = false; GrassLodPlugin.clumps = false; this.setGrassDetail(this.grassLevel); return; }
        this.impFrom = from;
        if (!this.impBusy && [...this.impKinds.values()].some((k) => !k.quads)) {
            this.impBusy = true;
            try {
                for (const [name, k] of this.impKinds) {
                    if (k.quads) continue;
                    const bakes = [];
                    // (a kind's own picture size is for the full 128 px setting: scaled with it)
                    const px = k.tile ? Math.max(32, Math.round((k.tile * tile) / 128 / 16) * 16) : tile;
                    // (one shape per frame: on a headset or a phone a long stall would be felt)
                    for (const g of k.geos) { bakes.push(await bakeImpostor(this.scene, g, px, k.clear, k.tex)); await new Promise((r) => requestAnimationFrame(() => r(null))); }
                    const quads = bakes.map((b, gi) => {
                        const q = impostorQuad(`${name}${gi}_imp`, b, this.scene);
                        q.material = impostorMaterial(this.scene, `${name}${gi}_impMat`, b, k.mat, k.gain, k.cut, /alm$/.test(name) ? 0.55 : name === "jungle" ? 1 : 0.8);
                        q.setEnabled(false);
                        return q;
                    });
                    k.quads = quads;
                    // (the island's own: each shape's pictures are the last level of its field)
                    k.fields?.forEach((q, gi) => {
                        const quad = quads[gi].clone(`${name}${gi}_imp`)!;
                        quad.makeGeometryUnique();
                        q.imp = q.f.level(quad, 0);
                    });
                    // (one picture mesh per shape for all its tiles: one draw call each, see ImpGroup)
                    k.groups = quads.map((q) => new ImpGroup(q));
                    for (const t of k.tiles) if (!t.inst.group) t.inst.setImpGroup(k.groups[t.gi]);
                }
                await this.makeGrassCards();
            } finally { this.impBusy = false; }
        }
        this.impTo = to;
        this.setReach();
        this.grassCards = true;
        GrassLodPlugin.clumps = true;
        this.setGrassDetail(this.grassLevel);
        this.cullAt.x = 1e9;
    }

    /**
     * Grass cards: a clump of about 14 tufts baked into one side-on picture, drawn as two crossed cards in place of each
     * tuft of the middle and far rings. The rings keep their own instances, sizes, thinning and wind (the same plugins),
     * so a ring reads several times as thick for fewer triangles than its single tufts.
     */
    private async makeGrassCards() {
        const tuft = this.turf(false);
        // (each ring's cells are twice the size of the one inside it: four times fewer tufts, so a clump holds four times
        //  what a near spot does; lite: one near tuft)
        const nearN = this.impLite ? 1 : 2, HW = 0.82, HT = 0.62, tex = grassTexture(this.scene);
        // two crossed cards, their normals up like the tufts' (so the light falls on them the same way), the tops swaying
        const card = new THREE.BufferGeometry();
        const P: number[] = [], N: number[] = [], U: number[] = [], S: number[] = [], Fl: number[] = [], I: number[] = [];
        for (const [cx, cz] of [[1, 0], [0, 1]]) {
            const b = P.length / 3;
            for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
                P.push((u * 2 - 1) * HW * cx, v * HT, (u * 2 - 1) * HW * cz); N.push(0, 1, 0); U.push(u * 1.3 + cz * 0.37, v * 0.985); S.push(v * v); Fl.push(v * 0.4);
            }
            I.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
        card.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
        card.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
        card.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
        card.setAttribute("sway", new THREE.Float32BufferAttribute(S, 1));
        card.setAttribute("flutter", new THREE.Float32BufferAttribute(Fl, 1));
        card.setIndex(I);
        // the near ring: real 3D tufts still (you walk through them), `nearN` to an instance, so the whole meadow has one
        // density (each ring's cells are twice the size of the one inside: four times fewer instances, four times the tufts)
        const near3: THREE.BufferGeometry[] = [];
        const nr = mulberry32(777);
        for (let k = 0; k < nearN; k++) {
            const a = (k / nearN) * Math.PI * 2 + nr() * 0.8, d = k === 0 ? 0.05 : 0.16 + nr() * 0.08, s = 0.85 + nr() * 0.3;
            const g = tuft.clone();
            g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), nr() * 6.28), new THREE.Vector3(s, s, s)));
            near3.push(g);
        }
        const nearClump = mergeGeometries(near3)!;
        for (const t of this.tiers) {
            if (t.level < 1) {
                if (nearN === 1) continue;
                for (const m of [t.mesh, t.keep]) {
                    if (!m || m.imp) continue;
                    const q = meshFromThree(`${m.mesh.name}_x3`, nearClump, this.scene);
                    q.material = m.mesh.material;
                    q.isPickable = false;
                    q.receiveShadows = this.q.shadows;
                    q.alwaysSelectAsActiveMesh = true;
                    m.setImpostor(q);
                }
                continue;
            }
            // the middle ring: real grass as well, clumps of the lighter tufts spread over each (four times bigger) cell, as
            // thick as the near ring and looking just like it, so nothing changes as grass comes closer. (A baked card read
            // as a separate patch of turf from a few metres, and every one crossing the line read as turf popping up.)
            // The cards are for the far ring only, where a clump is a few pixels across.
            // (phones, tablets, headsets: every ring real grass, the cards too close there to pass for meadow; cheap, the
            //  far ring there holds only a couple of hundred clumps)
            if (t.level >= 1 && (this.impLite || t.level < this.tiers.length - 1)) {
                const far = this.turf(true), mid: THREE.BufferGeometry[] = [], mr = mulberry32(991);
                for (let k = 0; k < nearN * 4; k++) {
                    const a = mr() * Math.PI * 2, d = Math.sqrt(mr()) * t.cell * 0.5, sc = 0.85 + mr() * 0.3;
                    const g = far.clone();
                    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), mr() * 6.28), new THREE.Vector3(sc, sc, sc)));
                    mid.push(g);
                }
                const midClump = mergeGeometries(mid)!;
                for (const m of [t.mesh, t.keep]) {
                    if (!m || m.imp) continue;
                    const q = meshFromThree(`${m.mesh.name}_clump`, midClump, this.scene);
                    q.material = m.mesh.material;
                    q.isPickable = false;
                    q.receiveShadows = this.q.shadows;
                    q.alwaysSelectAsActiveMesh = true;
                    m.setImpostor(q);
                }
                continue;
            }
            for (const [m, mode] of [[t.mesh, t.level === this.tiers.length - 1 ? GrassMode.Last : GrassMode.Thin], [t.keep, GrassMode.Keep]] as const) {
                if (!m || m.imp) continue;
                const name = `grassCard${t.level}${mode === GrassMode.Keep ? "k" : ""}`;
                const mat = foliageMaterial(this.scene, name, 0.5, true, 0.35);
                // (cards: wider with distance like the tufts, but hardly any taller: a clump is already a good width)
                if (!mat.pluginManager?.getPlugin("GrassLod")) new GrassLodPlugin(mat, t.lod[0], t.lod[1], t.lod[2], mode, 0.2);
                mat.albedoTexture = tex;
                mat.useAlphaFromAlbedoTexture = true;
                mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
                mat.metallicF0Factor = 0.2;
                mat.alphaCutOff = LEAF_CUT;
                mat.twoSidedLighting = false;
                mat.backFaceCulling = false;
                if (!this.grassMats.includes(mat)) this.grassMats.push(mat);
                const q = meshFromThree(name, card, this.scene);
                q.material = mat;
                q.isPickable = false;
                    q.receiveShadows = this.q.shadows;
                q.alwaysSelectAsActiveMesh = true;
                if (this.q.grassTier === "low") softBlades(mat, [q]);
                m.setImpostor(q);
            }
        }
    }

    /** one spot's grass: its blades spread over as much ground as the spot stands for */
    private turf(far: boolean) {
        const lite = this.q.grassTier === "low", spread = this.q.grassTier === "high" ? 0.34 : lite ? 0.5 : 0.42;
        return far ? buildTurf(lite ? 2 : 3, spread, 0.62, 1, 9) : buildTurf(lite ? 4 : 6, spread, 0.4, lite ? 1 : 2, 5);
    }

    /**
     * What lies about on the ground: dead leaves and twigs under the trees, the bedrock's broken edges on bare rock, small stones
     * where rock gives way to earth. Scenery with its own dice: not nodes, nothing to pick up or bump into, so nothing that saves
     * and other players count is touched.
     */
    private floor(trees: Placement[], palms: Placement[], keepOff: Zone[]) {
        const { scene, q } = this, k = q.name === "high" ? 0 : q.name === "medium" ? 1 : 2, land = litterSize(TERRAIN_SIZE), dice = mulberry32(9127);
        const green = (h: number) => sstep(2.8, 4.5, h);
        layLitter(scene, k === 2 ? 512 : 1024, land, [
            ...trees.map((t) => ({ x: t.x, z: t.z, r0: 1.2, r1: 5.2 + 2.6 * t.scale, k: 0.94 * green(t.y) })),
            ...palms.map((t) => ({ x: t.x, z: t.z, r0: 0.4, r1: 3.4, k: 0.55 * green(t.y) })),
        ]);
        const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S3 = new THREE.Vector3();
        interface Bit { x: number; z: number; m: THREE.Matrix4 }
        const put = (name: string, geo: THREE.BufferGeometry, mat: Material, list: Bit[], to: number, far?: [THREE.BufferGeometry, number]) => {
            if (!list.length) return;
            const mesh = new Inst(name, geo, mat, list.length, scene);
            mesh.mesh.receiveShadows = q.shadows;
            list.forEach((o, i) => { mesh.setMatrixAt(i, o.m); this.track(mesh, i, o.m, o.x, o.z, true); });
            mesh.instanceMatrix.needsUpdate = true;
            const f = new LodField(mesh, to, 3, 4, 2);
            if (far) f.addFar(`${name}_far`, far[0], far[1]).mesh.receiveShadows = q.shadows;
        };
        // (lying on the ground as drawn, along its slope)
        const lie = (x: number, z: number, rot: number, s: number, sink: number): Bit | null => {
            const h = heightAt(x, z), seat = drawnGround(x, z, SEAT), gy = seat ? SEAT[0] : h, gx = seat ? SEAT[1] : 0, gz = seat ? SEAT[2] : 0, c = Math.cos(rot) * s, n = Math.sin(rot) * s;
            return { x, z, m: new THREE.Matrix4().set(c, 0, n, x, gx * c - gz * n, s, gx * n + gz * c, gy - sink, -n, 0, c, z, 0, 0, 0, 1) };
        };
        // ---- leaves and twigs
        const leafMat = foliageMaterial(scene, "fallen", 0.0001);
        leafMat.backFaceCulling = false; leafMat.twoSidedLighting = false; leafMat.metallicF0Factor = 0.3;
        if (!leafMat.pluginManager?.getPlugin("LodFade")) new LodFadePlugin(leafMat);
        const each = [16, 10, 5][k], heaps: Bit[][] = [[], []];
        for (const t of trees) for (let i = 0; i < each; i++) {
            const a = dice() * 6.283, d = 0.7 + 5 * Math.pow(dice(), 0.75), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, r = dice() * 6.283, s = 0.8 + dice() * 0.6;
            if (heightAt(x, z) < 3.2 || slopeAt(x, z) > 0.8 || rockiness(x, z) > 0.5 || riverDist(x, z) < 2 || keepOff.some((e) => Math.hypot(x - e.x, z - e.z) < e.r)) continue;
            heaps[i & 1].push(lie(x, z, r, s, 0.004)!);
        }
        heaps.forEach((l, i) => put(`fallen${i}`, buildFallen(70 + i, [22, 14, 8][k], i ? [4, 3, 2][k] : 1), leafMat, l, [20, 16, 11][k]));

        // ---- the bedrock's edges, and stones round the rock's borders: looked for on a coarse grid first, then a fine one
        const beds: Bit[][] = [[], [], []], grit: Bit[] = [], big = 12, fine = 2.4, hmax = land / 2 - (PLANET.on ? SEAM : 60), stone = rockMaterial(scene);
        for (let Z = -hmax; Z < hmax; Z += big) for (let X = -hmax; X < hmax; X += big) {
            let some = false;
            for (const [a, b] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) if (rockiness(X + a * big, Z + b * big) > 0.02) { some = true; break; }
            if (!some) continue;
            // (its own dice per square, so whatever is left out here changes nothing over there)
            const rnd = mulberry32((Math.round((X + 2000) / big) * 7919 + Math.round((Z + 2000) / big) * 104729) >>> 0);
            for (let v = 0; v < big / fine; v++) for (let u = 0; u < big / fine; u++) {
                const x = X + (u + rnd()) * fine, z = Z + (v + rnd()) * fine, pick = rnd(), rot = rnd(), size = rnd(), kind = Math.floor(rnd() * 3), r = rockiness(x, z), h = heightAt(x, z);
                if (r < 0.04 || h < 2.2 || Math.abs(x) > hmax || Math.abs(z) > hmax || riverDist(x, z) < 2.5 || keepOff.some((e) => Math.hypot(x - e.x, z - e.z) < e.r + 1.5)) continue;
                const steep = slopeAt(x, z, 1);
                if (steep > 1.3) continue;
                if (r > 0.42 && pick < [0.8, 0.6, 0.34][k] * sstep(0.02, 0.2, steep)) {
                    // (the beds lie nearly level whatever the slope does, all tilted one way: their edges come out on the downhill side.
                    //  Turned so a long side faces downhill, and never much above the ground, for you walk straight over them)
                    const e = 0.5, dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e), s = 0.4 + 0.75 * size * size, down = Math.atan2(dz, dx) + Math.PI / 2 + (rot - 0.5) * 0.7;
                    const lean = 0.62, on = (X: number, Z: number) => (drawnGround(X, Z, SEAT) ? SEAT[0] : heightAt(X, Z)), y = Math.min(on(x + dx * s, z + dz * s), on(x, z)) - 0.04;
                    // (tilt with the slope first, then turned about its own axis)
                    Q.setFromEuler(new THREE.Euler(dz * lean, 0, -dx * lean)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -down));
                    P.set(x, y, z); S3.set(s, 0.3 + 0.42 * s, s);
                    beds[kind].push({ x, z, m: M.clone().compose(P, Q, S3) });
                } else if (r < 0.8 && pick > [0.45, 0.6, 0.8][k]) {
                    const s = 0.035 + 0.13 * size ** 3;
                    P.set(x, h - s * 0.15, z); E.set(rot * 0.6, rot * 6.283, 0.3 * size); Q.setFromEuler(E); S3.set(s * 1.25, s * 0.75, s);
                    const seat = drawnGround(x, z, SEAT); if (seat) P.y = SEAT[0] - s * 0.15;
                    grit.push({ x, z, m: M.clone().compose(P, Q, S3) });
                }
            }
        }
        beds.forEach((l, i) => put(`ledge${i}`, buildLedge(31 + i, false, k === 2), stone, l, [34, 28, 30][k], k === 2 ? undefined : [buildLedge(31 + i, true), [95, 65, 0][k]]));
        put("grit", buildRockGeometry(9, 0), stone, grit, [26, 20, 12][k]);
    }

    /** a plain copy of a tree's geometry (for the felling animation) */
    template(geo: THREE.BufferGeometry): Mesh {
        let m = this.templates.get(geo);
        if (!m) {
            m = meshFromThree("fellTemplate", geo, this.scene);
            m.setEnabled(false);
            this.templates.set(geo, m);
        }
        return m;
    }

    constructor(
        private readonly scene: Scene,
        readonly q: Quality,
        avoids: Zone[],
    ) {
        let rnd = mulberry32(2024);
        const reseed = (n: number) => { rnd = mulberry32(n); };
        const cluster = new Noise2D(31), C = PLANET.on ? CANON_P : CANON;
        const shadows = q.shadows;
        const dummy = new THREE.Object3D();
        const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
        const spawn = avoids[0];
        const extra = avoids.slice(1);
        if (q.name === "low") smallLeaves();
        const palmMat = foliageMaterial(scene, "palm", 0.55);
        palmMat.albedoTexture = frondTexture(scene);
        palmMat.useAlphaFromAlbedoTexture = true;
        palmMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        palmMat.alphaCutOff = LEAF_CUT;
        const treeMat = foliageMaterial(scene, "jungle", 0.28, false, 1.6);
        // (the crown's leaf cards, like the bushes': each card lit as part of the round crown, from either side)
        treeMat.albedoTexture = crownTexture(scene);
        treeMat.useAlphaFromAlbedoTexture = true;
        treeMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        treeMat.alphaCutOff = 0.42;
        treeMat.twoSidedLighting = false;
        const bushMat = foliageMaterial(scene, "bush", 0.35, true, 0.7);
        // the bushes' crowns are leaf cards, cut out by the leaf texture's alpha (render/leaves.ts)
        bushMat.albedoTexture = leafTexture(scene);
        bushMat.useAlphaFromAlbedoTexture = true;
        bushMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        bushMat.alphaCutOff = 0.4;
        // (each card's normal points out of the crown, so it lights as part of one round bush: seen from behind, two-sided
        //  lighting flipped it to point into the bush and half the cards went black)
        bushMat.twoSidedLighting = false;
        for (const m of [palmMat, treeMat, bushMat, rockMaterial(scene), rockMaterial(scene, true)]) new LodFadePlugin(m);
        // (their normals lean to the sky: seen from below that is a grazing angle, and the sky's mirror image frosted them white)
        for (const m of [treeMat, bushMat]) m.metallicF0Factor = 0.2;

        /** Instances a list of placements across geometry variants; returns one ref per placement. */
        const instanced = (name: string, geos: THREE.BufferGeometry[], mat: Material, list: Placement[], baseYOffset: number, scaleRange: [number, number], castShadow: boolean, footR = 0, decor = false, farGeos?: THREE.BufferGeometry[], lod = 85): InstRef[] => {
            const refs: InstRef[] = new Array(list.length);
            const buckets: number[][] = [], bucketGeo: number[] = [], tileOf = new Map<string, number>();
            list.forEach((p, i) => {
                if (scaleRange[1] > 0) p.scale = scaleRange[0] + rnd() * (scaleRange[1] - scaleRange[0]);
                if (footR > 0) p.y = groundLow(p.x, p.z, footR * p.scale * (p.squash ? (p.squash[0] + p.squash[2]) * 0.5 : 1));
                const gi = i % geos.length, k = `${gi}:${Math.floor(p.x / CULL_TILE)},${Math.floor(p.z / CULL_TILE)}`;
                let b = tileOf.get(k);
                if (b === undefined) { b = buckets.length; tileOf.set(k, b); buckets.push([]); bucketGeo.push(gi); }
                buckets[b].push(i);
            });
            // the island's own (all but the oasis and the islets, a tile or two each): one field per shape
            if (name in NEAR) {
                const lite = q.name === "low", near = NEAR[name][q.name === "high" ? 0 : q.name === "medium" ? 1 : 2];
                const mine = geos.map((g, gi): Field => {
                    const mesh = new Inst(`${name}${gi}`, g, mat, Math.max(1, Math.ceil((list.length - gi) / geos.length)), scene, castShadow && shadows);
                    // (each copy behind you stays drawn where its shadow could reach into view)
                    const f = new LodField(mesh, near, lite ? 4 : 5, castShadow && shadows ? 45 : 8, name === "palm" || name === "jungle" ? 9 : 3);
                    const far = farGeos ? f.addFar(`${name}${gi}_far`, farGeos[gi], q.treeCull) : null;
                    if (far) far.mesh.receiveShadows = shadows;
                    // (the far trees cast too: a wood a little way up the hill throws its shade down to where you see it)
                    if (far && castShadow && shadows && (name === "palm" || name === "jungle")) shadowCasters.add(far.mesh);
                    if (far && castShadow && shadows && name === "jungle") f.shade(`${name}${gi}_shade`, farGeos![gi]);
                    return { f, near, far, imp: null, kind: name };
                });
                list.forEach((p, li) => {
                    const gi = li % geos.length, k = (li - gi) / geos.length, mesh = mine[gi].f.src, sq = p.squash;
                    dummy.position.set(p.x, p.y + baseYOffset, p.z);
                    dummy.rotation.set(0, p.rot, 0);
                    dummy.scale.set(p.scale * (sq ? sq[0] : 1), p.scale * (sq ? sq[1] : 1), p.scale * (sq ? sq[2] : 1));
                    dummy.updateMatrix();
                    mesh.setMatrixAt(k, dummy.matrix);
                    refs[li] = { mesh, index: k, base: dummy.matrix.clone() };
                    this.track(mesh, k, refs[li].base, p.x, p.z, decor);
                });
                this.fields.push(...mine);
                const kind = this.impKinds.get(name);
                if (kind) kind.fields = mine;
                return refs;
            }
            // one Babylon mesh per geometry variant, copied per tile
            const src = geos.map((g, gi) => meshFromThree(`${name}${gi}`, g, scene));
            const farSrc = farGeos?.map((g, gi) => meshFromThree(`${name}${gi}_far`, g, scene));
            src.forEach((m) => m.setEnabled(false));
            farSrc?.forEach((m) => m.setEnabled(false));
            buckets.forEach((items, bi) => {
                if (!items.length) return;
                const gi = bucketGeo[bi];
                // each tile gets its own copy of the geometry: Babylon caches the vertex-array state (thin-instance buffer bindings
                // included) on the geometry, so tiles sharing one would draw each other's instance buffers
                const own = src[gi].clone(`${name}${gi}_${bi}`)!;
                own.makeGeometryUnique();
                const mesh = new Inst(name, own, mat, items.length, scene, castShadow && shadows);
                const c = new THREE.Vector3();
                items.forEach((li, k) => {
                    const p = list[li];
                    const sq = p.squash;
                    dummy.position.set(p.x, p.y + baseYOffset, p.z);
                    dummy.rotation.set(0, p.rot, 0);
                    dummy.scale.set(p.scale * (sq ? sq[0] : 1), p.scale * (sq ? sq[1] : 1), p.scale * (sq ? sq[2] : 1));
                    dummy.updateMatrix();
                    mesh.setMatrixAt(k, dummy.matrix);
                    refs[li] = { mesh, index: k, base: dummy.matrix.clone() };
                    this.track(mesh, k, refs[li].base, p.x, p.z, decor);
                    c.x += p.x / items.length;
                    c.z += p.z / items.length;
                });
                let r = 0;
                for (const li of items) r = Math.max(r, Math.hypot(list[li].x - c.x, list[li].z - c.z));
                mesh.instanceMatrix.needsUpdate = true;
                if (farSrc) {
                    const fm = farSrc[gi].clone(`${name}${gi}_${bi}_far`)!;
                    fm.makeGeometryUnique();
                    fm.material = mat;
                    fm.isPickable = false;
                    fm.receiveShadows = shadows;
                    fm.thinInstanceSetBuffer("matrix", mesh.array, 16, false);
                    fm.thinInstanceCount = items.length;
                    fm.setEnabled(false);
                    mesh.far = fm;
                }
                mesh.refreshBounds();
                this.cullable.push({ mesh, c, r: r + 12, far: !!farSrc, lod, kind: name });
                const kind = this.impKinds.get(name);
                if (kind) {
                    kind.tiles.push({ inst: mesh, gi });
                    if (kind.groups) mesh.setImpGroup(kind.groups[gi]);
                }
            });
            return refs;
        };
        /** Shake / shrink an instance about its footing (hit reactions, rocks wearing down). */
        const poser = (ref: InstRef, x: number, y: number, z: number) => (ang: number, ax: number, az: number, k: number) => {
            _A.makeTranslation(x, y, z);
            if (ang !== 0) { _Q.setFromAxisAngle(_V.set(ax, 0, az), ang); _A.multiply(_R.makeRotationFromQuaternion(_Q)); }
            if (k !== 1) _A.multiply(_S.makeScale(k, k, k));
            _A.multiply(_T.makeTranslation(-x, -y, -z)).multiply(ref.base);
            ref.mesh.setMatrixAt(ref.index, _A);
            ref.mesh.instanceMatrix.needsUpdate = true;
        };
        const hide = (r: InstRef) => { r.mesh.setMatrixAt(r.index, ZERO); r.mesh.instanceMatrix.needsUpdate = true; };
        const show = (r: InstRef, d: boolean) => { r.mesh.setMatrixAt(r.index, d ? ZERO : r.base); r.mesh.instanceMatrix.needsUpdate = true; };

        // ---- palms
        const lite = q.name === "low";
        const palmGeos = [11, 23, 37].map((s) => buildPalm(s, lite ? 1 : 2));
        this.impKinds.set("palm", { geos: palmGeos, mat: palmMat, tiles: [], clear: [0.06, 0.1, 0.03], tex: palmMat.albedoTexture, cut: 0.4 });
        reseed(101);
        const palms = scatter(C.palms, rnd, 4.5, 300, (x, z, h, s) => {
            if (h < 1.6 || h > 13 || s > 0.5 || rockiness(x, z) > 0.3 || riverDist(x, z) < 4) return 0;
            const c = cluster.fbm(x * 0.02, z * 0.02, 2) * 0.5 + 0.5;
            return sstep(1.6, 3.2, h) * (1 - sstep(9, 14, h)) * (0.25 + 0.75 * c) + 0.05;
        }, avoids);
        const palmRefs = instanced("palm", palmGeos, palmMat, palms, -0.15, [0.85, 1.25], true, 0.3, false, [11, 23, 37].map((s) => buildPalm(s, 0)));

        // ---- jungle trees
        const treeGeos = [5, 17].map((s) => buildJungleTree(s, lite ? 1 : 2));
        this.impKinds.set("jungle", { geos: treeGeos, mat: treeMat, tiles: [], clear: [0.06, 0.18, 0.04], tex: treeMat.albedoTexture, gain: 0.75, cut: 0.4 });
        reseed(202);
        const trees = scatter(C.trees, rnd, 6.5, 300, (x, z, h, s) => {
            if (h < (PLANET.on ? 4 : 6) || h > 36 || s > 0.62 || rockiness(x, z) > 0.3 || riverDist(x, z) < 4) return 0;
            const c = cluster.fbm(x * 0.015 + 9, z * 0.015 - 4, 2) * 0.5 + 0.5;
            return PLANET.on ? sstep(4, 8, h) * (0.12 + 0.88 * sstep(0.4, 0.62, c)) : sstep(6, 15, h) * (0.3 + 0.7 * c);
        }, avoids);
        const treeRefs = instanced("jungle", treeGeos, treeMat, trees, -0.25, [0.9, 1.4], true, 0.45, false, [5, 17].map((s) => buildJungleTree(s, 0)));
        this.palmPlacements.push(...palms);

        // (the desert oasis's own trees, bushes and rocks: planned here, made last so the island's node numbers never shift)
        const oasis = planOasis();
        const islets = planIslets();
        this.isletPalms = islets.palms;
        // ---- a soft dark patch on the ground round every trunk's foot (so a tree stands in the ground, not on it)
        const blobTex = new DynamicTexture("trunkShadowTex", 64, scene, false);
        {
            const c = blobTex.getContext() as CanvasRenderingContext2D, gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
            gr.addColorStop(0, "rgba(0,0,0,0.75)"); gr.addColorStop(0.35, "rgba(0,0,0,0.5)"); gr.addColorStop(1, "rgba(0,0,0,0)");
            c.clearRect(0, 0, 64, 64); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); blobTex.hasAlpha = true; blobTex.update();
        }
        const blobMat = new StandardMaterial("trunkShadowMat", scene);
        blobMat.diffuseColor = new Color3(0, 0, 0); blobMat.specularColor = new Color3(0, 0, 0); blobMat.emissiveColor = new Color3(0.02, 0.015, 0.01);
        blobMat.disableLighting = true; blobMat.opacityTexture = blobTex; blobMat.alpha = 0.6; blobMat.zOffset = -4; blobMat.backFaceCulling = false;
        const blobs = new Inst("trunkShadow", new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobMat, palms.length + trees.length + oasis.palms.length + islets.palms.length, scene);
        blobs.mesh.alwaysSelectAsActiveMesh = true;
        let blobIdx = 0;
        const blob = (p: Placement, size: number) => {
            // (on the ground as drawn: on phones' coarse one it sank under in places)
            const h = (x: number, z: number) => (drawnGround(x, z, SEAT) ? SEAT[0] : heightAt(x, z)), sx = (h(p.x + 0.6, p.z) - h(p.x - 0.6, p.z)) / 1.2, sz = (h(p.x, p.z + 0.6) - h(p.x, p.z - 0.6)) / 1.2;
            dummy.position.set(p.x, h(p.x, p.z) + 0.04, p.z);
            dummy.rotation.set(-Math.atan(sz), 0, Math.atan(sx));
            dummy.scale.set(size, 1, size);
            dummy.updateMatrix();
            const k = blobIdx++;
            blobs.setMatrixAt(k, dummy.matrix);
            this.track(blobs, k, dummy.matrix.clone(), p.x, p.z, false);
            blobs.count = blobIdx; blobs.instanceMatrix.needsUpdate = true;
        };
        const addTree = (kind: "palm" | "tree", p: Placement, ref: InstRef, colR: number, geo: THREE.BufferGeometry) => {
        blob(p, (kind === "palm" ? 2.2 : 3.4) * p.scale);
            const col: Collider = { x: p.x, z: p.z, r: colR };
            this.colliders.add(col);
            const total = (kind === "palm" ? 55 : 95) * (0.8 + 0.2 * p.scale);
            this.nodes.push({
                kind, name: kind === "palm" ? "Palm Tree" : "Tree", gather: "wood",
                x: p.x, y: p.y, z: p.z, r: 0.55 * p.scale, offs: [0.9, 1.8, 2.7],
                total, left: total, depleted: false, respawnAt: 0, respawnTime: kind === "palm" ? 1500 : 2000,
                setDepleted: (d) => {
                    show(ref, d);
                    if (d) this.colliders.remove(col);
                    else this.colliders.add(col);
                },
                fall: { geo, mat: ref.mesh.mesh.material!, base: ref.base },
                pose: poser(ref, p.x, p.y, p.z),
            });
        };
        const tops = (geos: THREE.BufferGeometry[]) => geos.map((g) => {
            // (a jungle tree's: where its crown always was, not the tip of a leaf)
            const t = g.userData.top as [number, number, number] | undefined;
            if (t) return new THREE.Vector3(t[0], t[1] - 0.25, t[2]);
            const P = g.getAttribute("position");
            let best = 0;
            for (let i = 1; i < P.count; i++) if (P.getY(i) > P.getY(best)) best = i;
            return new THREE.Vector3(P.getX(best), P.getY(best) - 0.25, P.getZ(best));
        });
        const palmTop = tops(palmGeos), treeTop = tops(treeGeos);
        const perch = (ref: InstRef, top: THREE.Vector3, palm: boolean) => {
            const v = top.clone().applyMatrix4(ref.base);
            this.perches.push({ x: v.x, y: v.y, z: v.z, node: this.nodes[this.nodes.length - 1], palm });
        };
        palms.forEach((p, i) => { addTree("palm", p, palmRefs[i], 0.32 * p.scale, palmGeos[i % palmGeos.length]); perch(palmRefs[i], palmTop[i % palmGeos.length], true); });
        trees.forEach((p, i) => { addTree("tree", p, treeRefs[i], 0.42 * p.scale, treeGeos[i % treeGeos.length]); perch(treeRefs[i], treeTop[i % treeGeos.length], false); });

        // ---- bushes (scenery)
        const bushGeos = [3, 8, 14].map((s) => buildBush(s));
        // (PC impostors for the bushes too: smaller pictures, from 90 m out to 450 m; their leaves cut from the leaf texture)
        const bushImp = { mat: bushMat, tiles: [], clear: [0.1, 0.22, 0.06] as [number, number, number], tile: 96, from: 90, to: 450, tex: bushMat.albedoTexture, gain: 0.65, cut: 0.28 };
        this.impKinds.set("bush", { ...bushImp, geos: bushGeos, tiles: [] });
        this.impKinds.set("berry", { ...bushImp, geos: [buildBush(21, "berry"), buildBush(22, "berry")], tiles: [] });
        this.impKinds.set("berryBare", { ...bushImp, geos: [buildBush(21, "bare"), buildBush(22, "bare")], tiles: [] });
        reseed(303);
        const bushes = scatter(PLANET.on ? q.bushes * 3 : q.bushes, rnd, 1.8, 300, (x, z, h, s) => {
            if (h < 2.5 || h > 32 || s > 0.62 || rockiness(x, z) > 0.3 || riverDist(x, z) < 3) return 0;
            const c = cluster.fbm(x * 0.03 + 3, z * 0.03 + 5, 2) * 0.5 + 0.5;
            return sstep(2.5, 6, h) * (0.3 + 0.7 * c);
        }, [{ x: spawn.x, z: spawn.z, r: 4 }, ...extra]);
        for (const b of bushes) this.shrubs.push({ x: b.x, z: b.z });
        instanced("bush", bushGeos, bushMat, bushes, -0.05, [0.8, 1.5], false, 0.5, true, [3, 8, 14].map((s) => buildBush(s, "plain", true)), 40);

        // ---- berry bushes (harvestable): a full and a picked-bare copy of each
        reseed(404);
        const berries = scatter(C.berries, rnd, 6, 300, (x, z, h, s) => {
            if (h < 2.5 || h > 24 || s > 0.5 || rockiness(x, z) > 0.3 || riverDist(x, z) < 4) return 0;
            return sstep(2.5, 5, h) * 0.6;
        }, [{ x: spawn.x, z: spawn.z, r: 6 }, ...extra]);
        for (const b of berries) this.shrubs.push({ x: b.x, z: b.z });
        const berryFull = instanced("berry", [buildBush(21, "berry"), buildBush(22, "berry")], bushMat, berries, -0.05, [1.0, 1.4], false, 0, false, [21, 22].map((s) => buildBush(s, "berry", true)), 40);
        const berryBare = instanced("berryBare", [buildBush(21, "bare"), buildBush(22, "bare")], bushMat, berries.map((p) => ({ ...p })), -0.05, [0, 0], false, 0, false, [21, 22].map((s) => buildBush(s, "bare", true)), 40);
        berries.forEach((p, i) => {
            berryBare[i].base.copy(berryFull[i].base);
            hide(berryBare[i]);
            const full = berryFull[i], bare = berryBare[i];
            this.nodes.push({
                kind: "berry", name: "Berry Bush", gather: "berries",
                x: p.x, y: p.y, z: p.z, r: 0.95 * p.scale, offs: [0.6 * p.scale],
                total: 3, left: 3, depleted: false, respawnAt: 0, respawnTime: 300,
                setDepleted: (d) => { show(full, d); show(bare, !d); },
            });
        });

        // ---- rocks: stone boulders and metal-ore rocks, all harvestable
        const rockGeos = [1, 2, 3].map((s) => buildRockGeometry(s));
        const oreGeos = [4, 5].map((s) => buildRockGeometry(s));
        reseed(505);
        const rocks = scatter(C.rocks, rnd, 3, 300, (x, z, h, s) => {
            if (h < -2.2 || h > 70 || riverDist(x, z) < 3) return 0;
            let pr = rockiness(x, z) * 0.22;
            if (s > 0.3) pr += 0.8;
            else if (h > -1.5 && h < 2.5) pr += 0.12;
            else if (h > 2.5) pr += 0.04;
            return pr;
        }, [{ x: spawn.x, z: spawn.z, r: 8 }, ...extra]);
        rocks.forEach((p) => {
            p.squash = [1.0 + hash3(p.x, 1, 2) * 0.3, 0.62 + 0.25 * Math.abs(hash3(p.x, 5, 7)), 1.0 + hash3(p.z, 9, 4) * 0.3];
        });
        const isOre = rocks.map((p) => p.y > 1.0 && rnd() < 0.2);
        const stoneList = rocks.filter((_, i) => !isOre[i]);
        const oreList = rocks.filter((_, i) => isOre[i]);
        const stoneRefs = instanced("boulder", rockGeos, rockMaterial(scene), stoneList, -0.2, [0.9, 2.4], true, 0.75, false, [1, 2, 3].map((s) => buildRockGeometry(s, 1)), 55);
        const oreRefs = instanced("ore", oreGeos, rockMaterial(scene, true), oreList, -0.2, [0.8, 1.9], true, 0.75, false, [4, 5].map((s) => buildRockGeometry(s, 1)), 55);
        const addRock = (kind: "stone" | "ore", p: Placement, ref: InstRef) => {
            const sq = p.squash!;
            const col: Collider = { x: p.x, z: p.z, r: 0.8 * p.scale * (sq[0] + sq[2]) * 0.5 };
            this.colliders.add(col);
            const total = kind === "stone" ? 170 + 70 * p.scale : 40 + 20 * p.scale;
            this.nodes.push({
                kind, name: kind === "stone" ? "Boulder" : "Metal Ore", gather: kind === "stone" ? "stone" : "ore",
                x: p.x, y: p.y, z: p.z, r: 0.95 * p.scale * (sq[0] + sq[2]) * 0.5, offs: [0.45 * p.scale * sq[1]],
                total, left: total, depleted: false, respawnAt: 0, respawnTime: kind === "stone" ? 1500 : 3000,
                setDepleted: (d) => {
                    show(ref, d);
                    if (d) this.colliders.remove(col);
                    else this.colliders.add(col);
                },
                pose: poser(ref, p.x, p.y, p.z),
            });
        };
        stoneList.forEach((p, i) => addRock("stone", p, stoneRefs[i]));
        oreList.forEach((p, i) => addRock("ore", p, oreRefs[i]));

        // ---- ground detail: pebbles round boulders, dry fronds under the palms
        reseed(606);
        {
            const pebGeos = [7, 8].map((sd) => buildRockGeometry(sd, 0));
            const pebs: { x: number; y: number; z: number; s: number; r: number }[] = [];
            for (const p of rocks) {
                const n = 2 + Math.floor((hash3(p.x, p.z, 3) + 1) * 2.2);
                for (let k = 0; k < n; k++) {
                    const a = rnd() * Math.PI * 2, d = (0.95 + rnd() * 1.1) * p.scale;
                    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h = heightAt(x, z);
                    if (h < 0.15) continue;
                    pebs.push({ x, y: h, z, s: 0.07 + rnd() * 0.16, r: rnd() * 6.28 });
                }
            }
            pebGeos.forEach((geo, gi) => {
                const items = pebs.filter((_, i) => i % pebGeos.length === gi);
                if (!items.length) return;
                const mesh = new Inst("pebbles", geo, rockMaterial(scene), items.length, scene);
                items.forEach((o, i) => {
                    dummy.position.set(o.x, o.y - o.s * 0.2, o.z);
                    dummy.rotation.set(rnd() * 0.5, o.r, rnd() * 0.5);
                    dummy.scale.set(o.s * 1.2, o.s * 0.8, o.s);
                    dummy.updateMatrix();
                    mesh.setMatrixAt(i, dummy.matrix);
                    this.track(mesh, i, dummy.matrix.clone(), o.x, o.z, true);
                });
                mesh.instanceMatrix.needsUpdate = true;
                new LodField(mesh, q.name === "high" ? 55 : q.name === "medium" ? 45 : 30, 4, 3, 1);
            });
            this.floor(trees, palms, extra);
            // ---- under the big trees: ferns and big-leaved plants in the shade, thickest round the trunks (their own dice, so
            //      nothing you can chop or pick moves: saves and other players count those)
            {
                const dice = mulberry32(7411), each = q.name === "high" ? 13 : q.name === "medium" ? 9 : 4, kinds: { x: number; y: number; z: number; r: number; s: number }[][] = [[], [], []];
                for (const t of trees) for (let k = 0; k < each; k++) {
                    const a = dice() * Math.PI * 2, d = 1.1 + 5.6 * Math.pow(dice(), 0.8), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, r = dice() * Math.PI * 2, s = 0.75 + dice() * 0.75, pick = dice();
                    const h = heightAt(x, z);
                    if (h < 3.2 || slopeAt(x, z) > 0.7 || rockiness(x, z) > 0.35 || riverDist(x, z) < 1.8 || extra.some((e) => Math.hypot(x - e.x, z - e.z) < e.r)) continue;
                    kinds[pick < 0.36 ? 0 : pick < 0.7 ? 1 : 2].push({ x, y: (drawnGround(x, z, SEAT) ? SEAT[0] : h) - 0.04, z, r, s });
                }
                const leafy = foliageMaterial(scene, "bigLeaf", 0.12);
                leafy.roughness = 0.58; leafy.metallicF0Factor = 0.45;
                leafy.albedoTexture = bigLeafTexture(scene);
                const fern = foliageMaterial(scene, "fern", 0.12);
                fern.albedoTexture = frondTexture(scene); fern.useAlphaFromAlbedoTexture = true; fern.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; fern.alphaCutOff = LEAF_CUT;
                fern.twoSidedLighting = leafy.twoSidedLighting = false;
                kinds.forEach((list, k) => {
                    if (!list.length) return;
                    const big = k === 2, name = big ? "bigLeaf" : `fern${k}`, geo = (far: boolean) => (big ? buildBigLeaf(61, far) : buildFern(41 + k, far));
                    const mesh = new Inst(name, geo(q.name === "low"), big ? leafy : fern, list.length, scene);
                    list.forEach((o, i) => {
                        dummy.position.set(o.x, o.y, o.z);
                        dummy.rotation.set(0, o.r, 0);
                        dummy.scale.setScalar(o.s);
                        dummy.updateMatrix();
                        mesh.setMatrixAt(i, dummy.matrix);
                        this.track(mesh, i, dummy.matrix.clone(), o.x, o.z, true);
                    });
                    mesh.instanceMatrix.needsUpdate = true;
                    const f = new LodField(mesh, q.name === "low" ? 22 : 18, 3, 3, 1);
                    if (q.name !== "low") f.addFar(`${name}_far`, geo(true), q.name === "high" ? 70 : 45);
                });
            }
            const fronds: { x: number; y: number; z: number; yaw: number; pitch: number; s: number }[] = [];
            for (const p of palms) {
                const n = 1 + Math.floor(rnd() * 3);
                for (let k = 0; k < n; k++) {
                    const a = rnd() * Math.PI * 2, d = 0.7 + rnd() * 2.4;
                    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, yaw = rnd() * Math.PI * 2, s = 0.7 + rnd() * 0.7;
                    const x2 = x - Math.sin(yaw) * 1.8 * s, z2 = z - Math.cos(yaw) * 1.8 * s;
                    const h1 = heightAt(x, z), h2 = heightAt(x2, z2);
                    if (h1 < 0.8 || h2 < 0.8) continue;
                    fronds.push({ x, y: Math.min(h1, h2) + 0.03, z, yaw, pitch: Math.atan2(h2 - h1, 1.8 * s), s });
                }
            }
            if (fronds.length) {
                const mesh = new Inst("dryFronds", buildDryFrond(), foliageMaterial(scene, "dryFrond", 0.0001), fronds.length, scene);
                mesh.mesh.material!.backFaceCulling = false;
                fronds.forEach((o, i) => {
                    dummy.position.set(o.x, o.y, o.z);
                    dummy.rotation.set(o.pitch, o.yaw, 0, "YXZ");
                    dummy.scale.setScalar(o.s);
                    dummy.updateMatrix();
                    mesh.setMatrixAt(i, dummy.matrix);
                    this.track(mesh, i, dummy.matrix.clone(), o.x, o.z, true);
                });
                dummy.rotation.order = "XYZ";
                mesh.instanceMatrix.needsUpdate = true;
                new LodField(mesh, q.name === "low" ? 12 : 20, 4, 4, 2).addFar("dryFronds_far", buildDryFrond(true), q.name === "high" ? 90 : q.name === "medium" ? 75 : 60);
            }
        }

        // ---- grass: three nested rings round the player, each thinning into the next (render/grassLod.ts)
        const R = q.grassTier === "high" ? [16, 40, 70] : q.grassTier === "medium" ? [12, 30, 50] : [10, 22, 36];
        // (the planet: lusher, for its horizon is close and hides the rest; and a cell that goes a whole number of times round)
        const c1 = q.grassTier === "high" ? 0.55 : q.grassTier === "medium" ? 0.7 : 0.85, c0 = PLANET.on ? PLANET_P / (4 * Math.round(PLANET_P / 4 / (c1 * (q.grassTier === "low" ? 0.62 : 0.8)))) : q.grassTier === "low" ? c1 * 0.82 : c1;
        const spec = [
            { r0: 0, r1: R[0], level: 0, step: 3, far: false },
            { r0: R[0], r1: R[1], level: 1, step: 6, far: false },
            { r0: R[1], r1: R[2], level: 2, step: 10, far: true },
        ];
        for (const t of spec) {
            // (the ring is rebuilt every `step` metres: it holds every tuft that can come into it before the next rebuild)
            const cell = c0 * 2 ** t.level, last = t.level === spec.length - 1;
            const inner = Math.max(0, t.r0 * 0.8 - t.step), outer = t.r1 + t.step;
            const cap = Math.min(Math.ceil((Math.PI * (outer ** 2 - inner ** 2)) / cell ** 2), 40000);
            // each ring (and its keepers) its own material: sizes and fades are worked out on the GPU from the real camera distance
            const mk = (mode: number, n: number) => {
                const name = `grass${t.level}${mode === GrassMode.Keep ? "k" : ""}`;
                const mat = foliageMaterial(scene, name, 0.5, true, 0.35);
                if (!this.grassMats.includes(mat)) this.grassMats.push(mat);
                // (one sample a pixel on phones: bright blades on the darker ground blinked as they moved. Nearer its colour they do so less)
                if (q.grassTier === "low") mat.albedoColor.set(0.78, 0.78, 0.78);
                mat.metallicF0Factor = 0.2;
                mat.albedoTexture = grassTexture(scene);
                mat.useAlphaFromAlbedoTexture = true;
                mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
                mat.alphaCutOff = LEAF_CUT;
                mat.backFaceCulling = false;
                mat.twoSidedLighting = false;
                if (!mat.pluginManager?.getPlugin("GrassLod")) new GrassLodPlugin(mat, t.r0, t.r1, R[2], mode);
                const mesh = new Inst(name, this.turf(t.far), mat, n, scene);
                mesh.count = 0;
                if (q.grassTier === "low") softBlades(mat, [mesh.mesh]);
                mesh.mesh.alwaysSelectAsActiveMesh = true;
                return mesh;
            };
            const mesh = mk(last ? GrassMode.Last : GrassMode.Thin, cap);
            const keep = last ? null : mk(GrassMode.Keep, Math.ceil(cap * 0.35) + 64);
            this.tiers.push({ mesh, keep, cap, cell, level: t.level, r0: t.r0, r1: t.r1, at: { x: 1e9, z: 1e9, yaw: 0, half: Math.PI }, step: t.step, lod: [t.r0, t.r1, R[2]] });
        }

        // ---- planted trees: a pool of instances (palms, jungle trees), hidden until a sapling is planted
        const plantPool = (n: number, tag: string) => { for (const [kind, geo, mat, colR, wood] of [["palm", palmGeos[0], palmMat, 0.32, 55], ["tree", treeGeos[0], treeMat, 0.42, 95]] as const) {
            const mesh = new Inst(`planted_${kind}${tag}`, geo, mat, n, scene, shadows);
            for (let i = 0; i < n; i++) mesh.setMatrixAt(i, ZERO);
            mesh.instanceMatrix.needsUpdate = true;
            mesh.mesh.alwaysSelectAsActiveMesh = true;
            // draw only up to the last slot in use (none at all until somebody plants a tree)
            const inUse = new Uint8Array(n);
            const recount = () => { let c = n; while (c > 0 && !inUse[c - 1]) c--; mesh.count = c; };
            recount();
            for (let i = 0; i < n; i++) {
                const ref: InstRef = { mesh, index: i, base: new THREE.Matrix4() };
                let col: Collider | null = null;
                const node: ResNode = {
                    kind, name: kind === "palm" ? "Palm Tree" : "Tree", gather: "wood", pool: this.plantSlots.length,
                    x: 0, y: 0, z: 0, r: 0.5, offs: [0.9], total: 1, left: 1, depleted: true, respawnAt: Infinity, respawnTime: Infinity,
                    setDepleted: (d) => { if (d) { hide(ref); if (col) { this.colliders.remove(col); col = null; } } else show(ref, false); },
                    fall: { geo, mat, base: ref.base },
                    pose: (ang, ax, az, k) => poser(ref, node.x, node.y, node.z)(ang, ax, az, k),
                };
                const slot = {
                    kind, node, used: false,
                    set: (x: number, y: number, z: number, rot: number, scale: number) => {
                        const ratio = node.depleted ? 1 : node.left / node.total;
                        node.x = x; node.y = y; node.z = z; node.r = Math.max(0.12, 0.55 * scale);
                        node.offs = [0.9 * scale, 1.8 * scale, 2.7 * scale].filter((_o, k) => k === 0 || scale > 0.5);
                        node.total = Math.max(4, wood * (0.8 + 0.2 * scale) * scale * scale); node.left = node.total * ratio; node.depleted = false;
                        dummy.position.set(x, y - 0.1 * scale, z); dummy.rotation.set(0, rot, 0); dummy.scale.setScalar(scale); dummy.updateMatrix();
                        ref.base.copy(dummy.matrix); mesh.setMatrixAt(i, ref.base); mesh.instanceMatrix.needsUpdate = true;
                        if (col) this.colliders.remove(col);
                        col = scale > 0.3 ? { x, z, r: colR * scale } : null;
                        if (col) this.colliders.add(col);
                        slot.used = true; inUse[i] = 1; recount();
                    },
                    clear: () => { slot.used = false; inUse[i] = 0; recount(); node.depleted = true; node.respawnAt = Infinity; node.setDepleted(true); },
                };
                this.plantSlots.push(slot);
                this.nodes.push(node);
            }
        } };
        plantPool(Vegetation.PLANT_POOL, "");

        // ---- the desert oasis (through the secret room's sand door, ~20 km off): palms to fell, berry bushes, bushes, a rocky
        //      outcrop by the pond and stones out in the sand, just like the island's (nodes appended after everything else)
        {
            const oPalm = instanced("oasisPalm", palmGeos, palmMat, oasis.palms, -0.15, [0, 0], true, 0.3, false, [11, 23, 37].map((s) => buildPalm(s, 0)), 120);
            oasis.palms.forEach((p, i) => addTree("palm", p, oPalm[i], 0.32 * p.scale, palmGeos[i % palmGeos.length]));
            instanced("oasisBush", bushGeos, bushMat, oasis.bushes, -0.05, [0, 0], false, 0.5, true, [3, 8, 14].map((s) => buildBush(s, "plain", true)), 50);
            const bFull = instanced("oasisBerry", [buildBush(21, "berry"), buildBush(22, "berry")], bushMat, oasis.berries, -0.05, [0, 0], false, 0, false, [21, 22].map((s) => buildBush(s, "berry", true)), 50);
            const bBare = instanced("oasisBerryBare", [buildBush(21, "bare"), buildBush(22, "bare")], bushMat, oasis.berries.map((p) => ({ ...p })), -0.05, [0, 0], false, 0, false, [21, 22].map((s) => buildBush(s, "bare", true)), 50);
            oasis.berries.forEach((p, i) => {
                bBare[i].base.copy(bFull[i].base); hide(bBare[i]);
                const full = bFull[i], bare = bBare[i];
                this.nodes.push({
                    kind: "berry", name: "Berry Bush", gather: "berries",
                    x: p.x, y: p.y, z: p.z, r: 0.95 * p.scale, offs: [0.6 * p.scale],
                    total: 3, left: 3, depleted: false, respawnAt: 0, respawnTime: 300,
                    setDepleted: (d) => { show(full, d); show(bare, !d); },
                });
            });
            for (const p of [...oasis.stones, ...oasis.ores]) p.squash = [1.0 + hash3(p.x, 1, 2) * 0.3, 0.62 + 0.25 * Math.abs(hash3(p.x, 5, 7)), 1.0 + hash3(p.z, 9, 4) * 0.3];
            const sRefs = instanced("oasisBoulder", rockGeos, rockMaterial(scene), oasis.stones, -0.2, [0, 0], true, 0.75, false, [1, 2, 3].map((s) => buildRockGeometry(s, 1)), 80);
            const oRefs = instanced("oasisOre", oreGeos, rockMaterial(scene, true), oasis.ores, -0.2, [0, 0], true, 0.75, false, [4, 5].map((s) => buildRockGeometry(s, 1)), 80);
            oasis.stones.forEach((p, i) => addRock("stone", p, sRefs[i]));
            oasis.ores.forEach((p, i) => addRock("ore", p, oRefs[i]));
            // dry fronds under the palms and pebbles round the rocks
            const orng = mulberry32(4711);
            const fr: { x: number; y: number; z: number; yaw: number; s: number }[] = [];
            for (const p of oasis.palms) for (let k = 0; k < 2; k++) {
                const a = orng() * 6.28, d = 0.8 + orng() * 2.2, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
                fr.push({ x, y: heightAt(x, z) + 0.03, z, yaw: orng() * 6.28, s: 0.7 + orng() * 0.6 });
            }
            const fm = new Inst("oasisFronds", buildDryFrond(), foliageMaterial(scene, "dryFrond", 0.0001), fr.length, scene);
            fr.forEach((o, i) => { dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(0, o.yaw, 0); dummy.scale.setScalar(o.s); dummy.updateMatrix(); fm.setMatrixAt(i, dummy.matrix); this.track(fm, i, dummy.matrix.clone(), o.x, o.z, true); });
            fm.instanceMatrix.needsUpdate = true; fm.refreshBounds();
            this.cullable.push({ mesh: fm, c: new THREE.Vector3(DESERT_X, 0, DESERT_Z), r: 90, far: false, lod: 0 });
            const pebs: { x: number; y: number; z: number; s: number }[] = [];
            for (const p of [...oasis.stones, ...oasis.ores]) for (let k = 0; k < 4; k++) {
                const a = orng() * 6.28, d = (1 + orng() * 1.3) * p.scale, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
                pebs.push({ x, y: heightAt(x, z), z, s: 0.07 + orng() * 0.15 });
            }
            const pm = new Inst("oasisPebbles", buildRockGeometry(7, 0), rockMaterial(scene), pebs.length, scene);
            pebs.forEach((o, i) => { dummy.position.set(o.x, o.y - o.s * 0.2, o.z); dummy.rotation.set(orng() * 0.5, orng() * 6.28, orng() * 0.5); dummy.scale.set(o.s * 1.2, o.s * 0.8, o.s); dummy.updateMatrix(); pm.setMatrixAt(i, dummy.matrix); this.track(pm, i, dummy.matrix.clone(), o.x, o.z, true); });
            pm.instanceMatrix.needsUpdate = true; pm.refreshBounds();
            this.cullable.push({ mesh: pm, c: new THREE.Vector3(DESERT_X, 0, DESERT_Z), r: 160, far: false, lod: 0 });
        }
        // ---- the open sea's islets: real palms, boulders and ore (appended last: node numbers before them never shift).
        //      Their trees and rocks are nodes from the start (the same numbers for everyone), but only drawn once you come
        //      within ISLET_BUILD of the islet: every islet is its own tile with its own copies of the shapes, too much
        //      memory for phones if all ~35 were made at once. Until then their refs point at a stand-in that draws nothing.
        {
            const STUB = { mesh: { material: palmMat }, setMatrixAt() { /* not drawn yet */ }, getMatrixAt() { /* not drawn yet */ }, instanceMatrix: { needsUpdate: false } } as unknown as Inst;
            const proxy = (p: Placement, yOff: number, footR: number): InstRef => {
                const sq = p.squash;
                p.y = groundLow(p.x, p.z, footR * p.scale * (sq ? (sq[0] + sq[2]) * 0.5 : 1));
                dummy.position.set(p.x, p.y + yOff, p.z);
                dummy.rotation.set(0, p.rot, 0);
                dummy.scale.set(p.scale * (sq ? sq[0] : 1), p.scale * (sq ? sq[1] : 1), p.scale * (sq ? sq[2] : 1));
                dummy.updateMatrix();
                return { mesh: STUB, index: 0, base: dummy.matrix.clone() };
            };
            const lazy = islets.groups.map((g) => ({
                g, built: false, pn: [] as ResNode[], sn: [] as ResNode[], on: [] as ResNode[],
                pr: g.palms.map((p) => proxy(p, -0.15, 0.3)), sr: g.stones.map((p) => proxy(p, -0.2, 0.75)), or: g.ores.map((p) => proxy(p, -0.2, 0.75)),
            }));
            // (the nodes in the same order as ever: every islet's palms, then the boulders, then the ore)
            for (const l of lazy) l.g.palms.forEach((p, i) => { addTree("palm", p, l.pr[i], 0.32 * p.scale, palmGeos[0]); l.pn.push(this.nodes[this.nodes.length - 1]); });
            for (const l of lazy) l.g.stones.forEach((p, i) => { addRock("stone", p, l.sr[i]); l.sn.push(this.nodes[this.nodes.length - 1]); });
            for (const l of lazy) l.g.ores.forEach((p, i) => { addRock("ore", p, l.or[i]); l.on.push(this.nodes[this.nodes.length - 1]); });
            let farPalm: THREE.BufferGeometry | null = null, farStone: THREE.BufferGeometry | null = null, farOre: THREE.BufferGeometry | null = null;
            const fill = (name: string, geo: THREE.BufferGeometry, mat: Material, far: THREE.BufferGeometry, list: Placement[], refs: InstRef[], nodes: ResNode[], yOff: number, footR: number, lod: number) => {
                if (!list.length) return;
                const real = instanced(name, [geo], mat, list, yOff, [0, 0], true, footR, false, [far], lod);
                real.forEach((r, i) => { refs[i].mesh = r.mesh; refs[i].index = r.index; if (nodes[i].depleted) hide(refs[i]); });
            };
            const ISLET_BUILD = 1000;
            // (PC impostors: the islets' palms seen from the sea as pictures, out to where they are built)
            this.impKinds.set("isletPalm", { geos: [palmGeos[0]], mat: palmMat, tiles: [], clear: [0.06, 0.1, 0.03], tex: palmMat.albedoTexture, cut: 0.4, from: 0, to: ISLET_BUILD, reach: true });
            this.buildIslets = (px: number, pz: number) => {
                // (the nearest one not made yet, one per call: no stall)
                let best: (typeof lazy)[number] | null = null, bd = ISLET_BUILD;
                for (const l of lazy) { if (l.built) continue; const d = Math.hypot(l.g.x - px, l.g.z - pz); if (d < bd) { bd = d; best = l; } }
                if (!best) return;
                best.built = true;
                farPalm ??= buildPalm(11, 0); farStone ??= buildRockGeometry(1, 1); farOre ??= buildRockGeometry(4, 1);
                const { g } = best;
                fill("isletPalm", palmGeos[0], palmMat, farPalm, g.palms, best.pr, best.pn, -0.15, 0.3, 120);
                fill("isletBoulder", rockGeos[0], rockMaterial(scene), farStone, g.stones, best.sr, best.sn, -0.2, 0.75, 80);
                fill("isletOre", oreGeos[0], rockMaterial(scene, true), farOre, g.ores, best.or, best.on, -0.2, 0.75, 80);
                // (cull again straight away, so the new ones show at the right detail)
                this.cullAt.x = 1e9;
            };
        }
        // (room for the trees the planet's villagers plant, on top of the players' own. Last: saves know the slots and the nodes by number)
        if (PLANET.on) plantPool(Vegetation.VILLAGE_POOL, "_village");
        this.setReach();
        for (const n of this.nodes) if (n.pool === undefined) this.nodeG0.set(n, heightAt(n.x, n.z));
    }

    /** frame-time governor (headset): 0 = everything, 1 = no far grass, 2 = near grass only, 3 = no grass */
    setGrassDetail(level: number) {
        this.grassLevel = level;
        this.tiers.forEach((t, i) => {
            const on = level <= 0 || (level === 1 ? i < 2 : level === 2 ? i < 1 : false);
            // (a ring drawn as cards draws those instead of its tufts: the same instances, see setImpostors)
            for (const m of [t.mesh, t.keep]) {
                if (!m) continue;
                const card = this.grassCards && !!m.imp;
                m.visible = on && !card;
                m.impVisible = on && card;
            }
        });
    }

    /** make the trees and rocks of the nearest islet not drawn yet, if one is near enough (set up in the constructor) */
    private buildIslets: (px: number, pz: number) => void = () => {};
    private isletT = 0;

    update(px: number, pz: number, force = false) {
        if (force) for (const t of this.tiers) t.memo = undefined;
        if (++this.isletT % 30 === 0) this.buildIslets(px, pz);
        this.cull(px, pz);
        LodField.update(this.scene, px, pz);
        for (const t of this.tiers) this.updateTier(t, px, pz, force);
    }

    private updateTier(t: (typeof this.tiers)[number], px: number, pz: number, force: boolean) {
        // (phones and headsets: their little grass is not worth gathering again every few steps for what a hill hides)
        const hills = this.q.grassTier !== "low";
        if (!force && !LodField.turned(t.at.yaw, t.at.half) && (!hills || ridgeVersion() === t.ridge) && Math.hypot(px - t.at.x, pz - t.at.z) < t.step) return;
        t.ridge = ridgeVersion();
        t.at.x = px;
        t.at.z = pz;
        // (the grass well outside the view is left out: it is more than half of it. Measured from a few metres behind the
        //  camera, so walking to the next rebuild never brings a bare edge into view)
        const v = LodField.view, cone = v.half < Math.PI, cos = Math.cos(v.half), fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), back = t.step + 2;
        t.at.yaw = v.yaw; t.at.half = v.half;
        const { cell, r0, r1, level } = t;
        const c0 = cell / 2 ** level;
        // (the planet: a whole number of cells round it, so the grass meets itself where the map joins up)
        const round = PLANET.on ? Math.round(PLANET_P / cell) : 0, half = PLANET_P / 2;
        // (it starts to fade in a fifth before its inner line: grassLod.ts)
        const inner = Math.max(0, r0 * 0.8 - t.step), outer = r1 + t.step;
        const outs = [t.mesh, t.keep];
        const cnt = [0, 0];
        const i0 = Math.floor((px - outer) / cell), i1 = Math.floor((px + outer) / cell);
        const j0 = Math.floor((pz - outer) / cell), j1 = Math.floor((pz + outer) / cell);
        let memo = t.memo;
        if (!memo || memo.idx.size > 160000) memo = t.memo = { idx: new Map(), data: new Float64Array(8 * 4096), n: 0 };
        for (let jj0 = j0; jj0 <= j1; jj0++) {
            for (let ii0 = i0; ii0 <= i1; ii0++) {
                let i = ii0, j = jj0;
                if (round) { i -= round * Math.floor((i * cell + half) / PLANET_P); j -= round * Math.floor((j * cell + half) / PLANET_P); }
                const key = (i + 32768) * 65536 + (j + 32768);
                let at = memo.idx.get(key);
                if (at === undefined) {
                    at = -1;
                    // the tuft of this cell is the near ring's tuft in one of its sub-cells (picked the same way every time),
                    // so it is the very same tuft as the ring inside draws there
                    let ii = i, jj = j;
                    for (let l = level; l > 0; l--) { const p = subCell(ii, jj, l); ii = 2 * ii + (p & 1); jj = 2 * jj + (p >> 1); }
                    const ra = 0.12 + 0.38 * (hash3(ii, jj, 1.3) + 1), rb = 0.12 + 0.38 * (hash3(ii, jj, 7.1) + 1);
                    const r3 = (hash3(ii, jj, 3.9) + 1) * 0.5, r4 = (hash3(ii, jj, 11.7) + 1) * 0.5;
                    // (not right up to the cell's edge: spots anywhere in it fell in twos and threes, with bare gaps between)
                    const x = (ii + ra) * c0, z = (jj + rb) * c0;
                    const h = heightAt(x, z);
                    if (!(h < 2.2 || x * x + z * z > ICE_GRASS2 || inCut(x, z, 0.6) || rockiness(x, z) > 0.6 || riverDist(x, z) < 1.6)) {
                        const patch = this.grassNoise.fbm(x * 0.05, z * 0.05, 2) * 0.5 + 0.5;
                        // (none out on the bare sand: a few squashed scraps there only blinked. It thins out where the ground turns green)
                        const mask = sstep(2.75, 4.2, h) * (round ? 0.82 + 0.18 * patch : 0.55 + 0.45 * patch);
                        // (dying out over the first of the rock, a tuft in a hollow here and there; and thin on the forest floor)
                        const bare = Math.max(sstep(0.1, 0.55, rockiness(x, z)), 0.8 * sstep(0.35, 0.95, litterAt(x, z)));
                        if (!(r4 > mask * (1 - bare)) && !(slopeAt(x, z, 0.5) > 0.7)) {
                            if ((memo.n + 1) * 8 > memo.data.length) { const g = new Float64Array(memo.data.length * 2); g.set(memo.data); memo.data = g; }
                            at = memo.n++;
                            // is it also the next ring's tuft? (then it is a keeper: it carries on out there instead of thinning out)
                            const pi = Math.floor(i / 2), pj = Math.floor(j / 2), pp = subCell(pi, pj, level + 1);
                            const keeper = t.keep !== null && i === 2 * pi + (pp & 1) && j === 2 * pj + (pp >> 1);
                            const D = memo.data, b = at * 8;
                            // (it stands on the ground as drawn, or on phones, whose ground is coarse, it sank in and stuck out by turns)
                            const seat = drawnGround(x, z, SEAT);
                            D[b] = x; D[b + 1] = z; D[b + 2] = seat ? SEAT[0] : h; D[b + 3] = r3; D[b + 4] = keeper ? 1 : 0;
                            // (the ground's slope there: the turf leans with it, or its outer blades would hang or sink)
                            D[b + 5] = seat ? SEAT[1] : (heightAt(x + 0.4, z) - h) / 0.4; D[b + 6] = seat ? SEAT[2] : (heightAt(x, z + 0.4) - h) / 0.4;
                            // (the planet's meadows are nobody's lawn: knee-high drifts gone to straw at the tips, short lush turf
                            //  between them. grassLod.ts colours each tuft by how tall it stands)
                            D[b + 7] = round ? 0.72 + 1.15 * sstep(-0.05, 0.5, loopNoise(this.grassNoise, x + 31, z - 17, 0.034, 3)) * sstep(2.6, 6, h) + 0.25 * (r4 - 0.4) : 0.7 + 0.3 * sstep(2.6, 4.6, h);
                            D[b + 7] *= 1 - 0.45 * bare;
                        }
                    }
                    memo.idx.set(key, at);
                }
                if (at < 0) continue;
                const D = memo.data, b = at * 8, h = D[b + 2], r3 = D[b + 3], w = D[b + 4];
                let x = D[b], z = D[b + 1];
                if (round) { x = px + wrap(x - px); z = pz + wrap(z - pz); }
                const d = Math.hypot(x - px, z - pz);
                if (d > outer || d < inner || (round && overHorizon(d - t.step - 3, h + 2.3)) || (hills && d > 16 && behindLand(x, z, 1, h + 2.3))) continue;
                if (cone) { const ex = x - v.x + fx * back, ez = z - v.z + fz * back; if (ex * fx + ez * fz < Math.hypot(ex, ez) * cos) continue; }
                const out = outs[w]!;
                const n = cnt[w]!;
                if (n >= out.cap) continue;
                const sc = 0.7 + 0.7 * r3;
                // (a short tuft is a narrow one too: blades squashed to half their height were jagged strips that flickered)
                const wide = sc * Math.min(1, 0.3 + 0.7 * D[b + 7]);
                const rot = r3 * Math.PI * 2, c = Math.cos(rot) * wide, s = Math.sin(rot) * wide;
                const arr = out.array, o = n * 16;
                const gx = D[b + 5], gz = D[b + 6];
                arr[o] = c; arr[o + 1] = gx * c - gz * s; arr[o + 2] = -s; arr[o + 3] = 0;
                arr[o + 4] = 0; arr[o + 5] = sc * D[b + 7]; arr[o + 6] = 0; arr[o + 7] = 0;
                arr[o + 8] = s; arr[o + 9] = gx * s + gz * c; arr[o + 10] = c; arr[o + 11] = 0;
                arr[o + 12] = D[b]; arr[o + 13] = h - 0.03; arr[o + 14] = D[b + 1]; arr[o + 15] = 1;
                cnt[w] = n + 1;
            }
        }
        for (let k = 0; k < 2; k++) {
            const out = outs[k];
            if (!out) continue;
            out.count = cnt[k]!;
            out.instanceMatrix.needsUpdate = true;
        }
    }
}

/** Which of its four sub-cells (0..3) a grass cell of ring `level` takes its tuft from. */
function subCell(i: number, j: number, level: number): number {
    return Math.min(3, Math.floor((hash3(i, j, 40.1 + level) + 1) * 2));
}
