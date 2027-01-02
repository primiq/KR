import { inDesert, OASIS_WATER, wetAt } from "../world/desertField";
import { Color3, DynamicTexture, type Mesh, MeshBuilder, PBRMaterial, Quaternion, type Scene, StandardMaterial, Vector3 } from "@babylonjs/core";
import type { Flowers, FlowerHit } from "../world/flowers";
import * as THREE from "three";
import { clamp, mulberry32 } from "../core/noise";
import { shakeFoliage } from "../render/foliage";
import { Inst, LodField, shadowCasters } from "../render/inst";
import { meshFromThree } from "../render/geometry";
import { rockMaterial, solid } from "../render/materials";
import { near, onPlanet, PLANET, planetSpot, wrap } from "../world/planet";
import { findSpawn, heightAt, RIVER_SPRING, slopeAt } from "../world/island";
import type { Vegetation, Zone } from "../world/vegetation";
import { TreeCuts } from "./cuts";
import { vnoise } from "./heldGeo";
import { VM_LIGHT } from "./hands";
import { type ItemId } from "./items";
import type { ResNode } from "./nodes";
import { creviceAt, ICE_R0, inland, poolAt, poolsNear } from "../world/arctic";

export type HitFx = "wood" | "stone" | "ore" | "leaf" | "ember" | "flesh" | "water" | "sand";

const _c = new THREE.Color(), _fv = new Vector3();
const _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _qy = new THREE.Quaternion();

// ---------------------------------------------------------------- particles
/** a piece of something broken: a little block (-0.5 .. 0.5) with its corners knocked about and no two sides the same shade.
 *  `taper`: how much it narrows to its ends along z (a splinter), or is hacked down at its top (a chip of stone) */
function shard(seed: number, rough: number, taper: number): THREE.BufferGeometry {
    const g = new THREE.BoxGeometry(1, 1, 1, 1, 1, 2).toNonIndexed(), p = g.getAttribute("position"), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), p.getY(i), p.getZ(i));
        const k = 1 - taper * Math.pow(Math.abs(v.z) * 2, 1.5) * (v.z > 0 ? 1 : 0.7), h = (q: number) => rough * vnoise(v.x * 5 + seed, v.y * 5 + q, v.z * 5 + 0.3 * q);
        p.setXYZ(i, v.x * k + h(1.5) * 0.5, v.y * (0.4 + 0.6 * k) + h(4.5) * 0.5 + (taper > 0.5 ? 0.35 * (0.25 - v.z * v.z) : 0), v.z + h(7.5) * 0.4);
    }
    g.deleteAttribute("uv");
    g.computeVertexNormals();
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const t = 0.78 + 0.34 * Math.abs(vnoise(Math.floor(i / 3) * 1.7 + seed, 2.5, 8.5)); c[i * 3] = t; c[i * 3 + 1] = t; c[i * 3 + 2] = t; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return g;
}
/** a small leaf, folded a little down its middle, seen from both sides */
function leafBit(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), L = [[-0.5, 0, 0], [-0.1, 0.5, -0.5], [0.5, 0, 0], [-0.1, 0.5, 0.5]], pos: number[] = [];
    for (const [a, b, c] of [[0, 2, 1], [0, 3, 2], [0, 1, 2], [0, 2, 3]]) pos.push(...L[a], ...L[b], ...L[c]);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
}

/** Loose bits of one shape that fall, bounce on the real terrain, settle flat and lie there for a while. */
class Debris {
    private readonly mesh: Mesh;
    private readonly mat: Float32Array;
    private readonly col: Float32Array;
    private readonly pos: Float32Array;
    private readonly vel: Float32Array;
    private readonly rot: Float32Array;
    private readonly spin: Float32Array;
    private readonly scl: Float32Array;
    private readonly life: Float32Array;
    private readonly fade: Float32Array;
    private readonly grav: Float32Array;
    private readonly drag: Float32Array;
    private readonly bounce: Float32Array;
    private readonly flutter: Float32Array;
    /** lying still: nothing to work out until it goes */
    private readonly still: Uint8Array;
    private next = 0;
    private dummy = new THREE.Object3D();
    private any = false;
    private clock = 0;
    private colorsDirty = false;

    /** a hidden instance: scale 0, but w = 1 (an all-zero matrix would throw its vertices to infinity) */
    private hide(i: number) {
        this.mat.fill(0, i * 16, i * 16 + 16);
        this.mat[i * 16 + 15] = 1;
    }

    constructor(scene: Scene, name: string, geo: THREE.BufferGeometry, private readonly N: number, m: PBRMaterial) {
        const f = (k: number) => new Float32Array(N * k);
        this.mat = f(16); this.col = f(4); this.pos = f(3); this.vel = f(3); this.rot = f(3); this.spin = f(3); this.scl = f(3);
        this.life = f(1); this.fade = f(1); this.grav = f(1); this.drag = f(1); this.bounce = f(1); this.flutter = f(1); this.still = new Uint8Array(N);
        for (let i = 0; i < N; i++) this.hide(i);
        this.mesh = meshFromThree(name, geo, scene);
        this.mesh.material = m;
        this.mesh.isPickable = false;
        this.mesh.receiveShadows = true;
        this.col.fill(1);
        this.mesh.thinInstanceSetBuffer("matrix", this.mat, 16, false);
        this.mesh.thinInstanceSetBuffer("color", this.col, 4, false);
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.metadata = { keepUnderground: true };
        // (drawn only while there are bits in the air or lying about: 420 hidden ones cost 5000 triangles every frame)
        this.mesh.setEnabled(false);
    }

    add(x: number, y: number, z: number, vx: number, vy: number, vz: number, hex: number, sx: number, sy: number, sz: number, life: number, grav = 9, drag = 0.4, bounce = 0.35, flutter = 0) {
        const i = this.next;
        this.next = (this.next + 1) % this.N;
        const o = i * 3;
        this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
        this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
        this.rot[o] = Math.random() * 6.28; this.rot[o + 1] = Math.random() * 6.28; this.rot[o + 2] = Math.random() * 6.28;
        const sp = 8 + Math.random() * 16;
        this.spin[o] = (Math.random() - 0.5) * sp; this.spin[o + 1] = (Math.random() - 0.5) * sp; this.spin[o + 2] = (Math.random() - 0.5) * sp;
        this.scl[o] = sx; this.scl[o + 1] = sy; this.scl[o + 2] = sz;
        this.life[i] = life; this.fade[i] = Math.min(0.4, life * 0.2);
        this.grav[i] = grav; this.drag[i] = drag; this.bounce[i] = bounce; this.flutter[i] = flutter; this.still[i] = 0;
        _c.setHex(hex);
        const k = 0.78 + Math.random() * 0.4;
        this.col[i * 4] = _c.r * k; this.col[i * 4 + 1] = _c.g * k; this.col[i * 4 + 2] = _c.b * k; this.col[i * 4 + 3] = 1;
        this.colorsDirty = true;
        this.any = true;
        this.mesh.setEnabled(true);
    }

    update(dt: number) {
        if (!this.any) return;
        this.clock += dt;
        const d = this.dummy;
        let alive = false, moved = false;
        for (let i = 0; i < this.N; i++) {
            if (this.life[i] <= 0) continue;
            this.life[i] -= dt;
            const o = i * 3;
            if (this.life[i] <= 0) { this.hide(i); moved = true; continue; }
            alive = true;
            if (this.still[i] && this.life[i] > this.fade[i]) continue;
            moved = true;
            const dg = Math.exp(-this.drag[i] * dt);
            this.vel[o] *= dg;
            this.vel[o + 2] *= dg;
            this.vel[o + 1] -= this.grav[i] * dt;
            if (this.flutter[i]) {
                this.vel[o] += Math.sin(this.clock * 5 + i) * 1.6 * dt;
                this.vel[o + 2] += Math.cos(this.clock * 4.3 + i * 1.7) * 1.6 * dt;
                if (this.vel[o + 1] < -1.1) this.vel[o + 1] = -1.1;
            }
            if (!this.still[i]) { this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt; }
            const rest = this.scl[o + 1] * 0.5 + 0.004;
            const g = heightAt(this.pos[o], this.pos[o + 2]);
            let moving = !this.still[i];
            if (this.bounce[i] < 0) { if (this.pos[o + 1] < 0.03) this.life[i] = Math.min(this.life[i], 0.04); }
            else if (g < -0.05) { if (this.pos[o + 1] < 0) this.life[i] = Math.min(this.life[i], 0.08); }
            else if (this.pos[o + 1] < g + rest) {
                this.pos[o + 1] = g + rest;
                if (this.vel[o + 1] < -0.8 && this.bounce[i] > 0) this.vel[o + 1] = -this.vel[o + 1] * this.bounce[i];
                else this.vel[o + 1] = 0;
                this.vel[o] *= 0.55; this.vel[o + 2] *= 0.55;
                this.spin[o] *= 0.4; this.spin[o + 1] *= 0.5; this.spin[o + 2] *= 0.4;
                // (over onto its flat side)
                for (const a of [o, o + 2]) this.rot[a] += (Math.round(this.rot[a] / Math.PI) * Math.PI - this.rot[a]) * Math.min(1, dt * 22);
                moving = Math.abs(this.vel[o + 1]) > 0.01 || Math.hypot(this.vel[o], this.vel[o + 2]) > 0.04;
                if (!moving) this.still[i] = 1;
            }
            if (moving) { this.rot[o] += this.spin[o] * dt; this.rot[o + 1] += this.spin[o + 1] * dt; this.rot[o + 2] += this.spin[o + 2] * dt; }
            d.position.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]);
            d.rotation.set(this.rot[o], this.rot[o + 1], this.rot[o + 2]);
            const f = Math.min(1, this.life[i] / this.fade[i]);
            d.scale.set(this.scl[o] * f, this.scl[o + 1] * f, this.scl[o + 2] * f);
            d.updateMatrix();
            this.mat.set(d.matrix.elements, i * 16);
        }
        if (moved) this.mesh.thinInstanceBufferUpdated("matrix");
        if (this.colorsDirty) { this.mesh.thinInstanceBufferUpdated("color"); this.colorsDirty = false; }
        this.any = alive;
        if (!alive) this.mesh.setEnabled(false);
    }
}

/** bark, as it flies off a trunk (a palm's is greyer, but these are small) */
const BARK_BITS = [0x5a4330, 0x46331f, 0x6e543c, 0x3a2a1c];

/** Debris: chips and splinters, stones, leaves and embers, plus soft puffs of dust. */
class Particles {
    private readonly chips: Debris;
    private readonly stones: Debris;
    private readonly leaves: Debris;
    private readonly drops: Debris;

    private readonly D = 48;
    private dust: Mesh;
    private readonly dustMat: StandardMaterial;
    private dmat = new Float32Array(48 * 16);
    private dcol = new Float32Array(48 * 4);
    private dpos = new Float32Array(48 * 3);
    private dvel = new Float32Array(48 * 3);
    private dlife = new Float32Array(48);
    private dmax = new Float32Array(48);
    private dsize = new Float32Array(48);
    private dturn = new Float32Array(48);
    private dthick = new Float32Array(48);
    private dnext = 0;
    private dany = false;
    private dummy = new THREE.Object3D();

    constructor(private readonly scene: Scene) {
        const mk = (name: string, rough: number) => {
            const m = new PBRMaterial(name, scene);
            m.metallic = 0; m.roughness = rough; m.albedoColor = Color3.White();
            return m;
        };
        const solidBits = mk("debrisMat", 0.9);
        this.chips = new Debris(scene, "debris", shard(3, 0.42, 0.72), 340, solidBits);
        this.stones = new Debris(scene, "debrisStone", shard(9, 0.75, 0.3), 110, solidBits);
        this.leaves = new Debris(scene, "debrisLeaf", leafBit(), 110, mk("debrisLeafMat", 0.7));
        this.drops = new Debris(scene, "debrisDrop", new THREE.IcosahedronGeometry(0.5, 1), 130, mk("debrisDropMat", 0.45));
        for (let i = 0; i < this.D; i++) this.dhide(i);

        // dust: soft ragged clouds that always face you, lit by the day (they used to be pale balls)
        const S = 64, tex = new DynamicTexture("dustTex", S, scene, true), c = tex.getContext() as CanvasRenderingContext2D, im = c.createImageData(S, S);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
            const u = x / S * 2 - 1, v = y / S * 2 - 1, n = 0.5 * vnoise(u * 2.2 + 3, v * 2.2, 1.5) + 0.3 * vnoise(u * 5, v * 5 + 7, 2.5) + 0.2 * vnoise(u * 11, v * 11, 5.5);
            const a = clamp(1 - Math.hypot(u, v) * 1.02, 0, 1), k = (y * S + x) * 4;
            im.data[k] = im.data[k + 1] = im.data[k + 2] = 255;
            im.data[k + 3] = Math.round(255 * clamp(a * a * (3 - 2 * a) * (0.75 + 0.9 * n), 0, 1));
        }
        c.putImageData(im, 0, 0); tex.hasAlpha = true; tex.update();
        const dm = this.dustMat = new StandardMaterial("dustMat", scene);
        dm.disableLighting = true;
        dm.emissiveColor = Color3.White();
        dm.opacityTexture = tex;
        dm.disableDepthWrite = true;
        dm.backFaceCulling = false;
        this.dust = MeshBuilder.CreatePlane("dust", { size: 2 }, scene);
        this.dust.material = dm;
        this.dust.hasVertexAlpha = true;
        this.dust.isPickable = false;
        this.dust.metadata = { keepUnderground: true };
        this.dust.thinInstanceSetBuffer("matrix", this.dmat, 16, false);
        this.dust.thinInstanceSetBuffer("color", this.dcol, 4, false);
        this.dust.alwaysSelectAsActiveMesh = true;
        this.dust.setEnabled(false);
    }
    private dhide(i: number) { this.dmat.fill(0, i * 16, i * 16 + 16); this.dmat[i * 16 + 15] = 1; }

    /** An axe in a trunk at `p`, swung from (px, pz): pale chips and splinters thrown back out of the cut, flakes of bark, sawdust. */
    chop(p: Vector3, px: number, pz: number, n: number) {
        let dx = wrapNear(px, p.x) - p.x, dz = wrapNear(pz, p.z) - p.z;
        const l = Math.hypot(dx, dz) || 1, C = this.chips, R = Math.random, W = FX_COLORS.wood;
        dx /= l; dz /= l;
        // (a hit seen from afar still flies off the near side of the tree; `s`: to one side, `o`: out of the cut)
        const fly = (sp: number, up: number): [number, number, number] => { const s = (R() - 0.5) * 2.2 * sp, o = (0.25 + R() * 0.8) * sp; return [dx * o - dz * s, up * (0.2 + R()), dz * o + dx * s]; };
        const x = p.x - dx * 0.03, z = p.z - dz * 0.03;
        for (let k = 0; k < n; k++) {
            const [a, b, c] = fly(1.9, 1.9), hex = W[Math.floor(R() * W.length)];
            if (R() < 0.55) C.add(x, p.y + (R() - 0.5) * 0.06, z, a, b, c, hex, 0.004 + R() * 0.006, 0.003 + R() * 0.004, 0.03 + R() * 0.06, 5 + R() * 6, 9.5, 0.8, 0.25);
            else C.add(x, p.y + (R() - 0.5) * 0.06, z, a, b, c, hex, 0.014 + R() * 0.02, 0.004 + R() * 0.004, 0.022 + R() * 0.036, 6 + R() * 7, 9.5, 1.1, 0.22);
        }
        for (let k = 0; k < n * 0.6; k++) { const [a, b, c] = fly(1.4, 1.3); C.add(x, p.y + (R() - 0.5) * 0.14, z, a, b, c, BARK_BITS[k % 4], 0.009 + R() * 0.02, 0.004 + R() * 0.006, 0.015 + R() * 0.035, 5 + R() * 6, 9.5, 0.9, 0.2); }
        // (sawdust: crumbs that drop almost straight down, and a breath of it in the air)
        for (let k = 0; k < n * 1.3; k++) { const [a, b, c] = fly(0.9, 0.9), s = 0.003 + R() * 0.004; C.add(x, p.y, z, a, b, c, W[k % W.length], s, s, s * 1.5, 0.8 + R() * 0.8, 8, 2.2, 0); }
        this.puff(_pv.set(p.x + dx * 0.08, p.y - 0.05, p.z + dz * 0.08), 0.09, 2, 0.25, 0xe0c8a0, 0.3);
    }

    /** Material chips from a hit. */
    burst(p: Vector3, colors: number[], kind: HitFx, n: number, speed: number) {
        const pick = () => colors[Math.floor(Math.random() * colors.length)];
        for (let k = 0; k < n; k++) {
            const a = Math.random() * 6.283, sp = speed * (0.35 + Math.random() * 0.75);
            const vx = Math.cos(a) * sp, vz = Math.sin(a) * sp, vy = 1.2 + Math.random() * speed * 0.8;
            if (kind === "wood") {
                if (Math.random() < 0.6) this.chips.add(p.x, p.y, p.z, vx * 0.8, vy, vz * 0.8, pick(), 0.006 + Math.random() * 0.012, 0.005 + Math.random() * 0.006, 0.05 + Math.random() * 0.12, 3 + Math.random() * 5);
                else this.chips.add(p.x, p.y, p.z, vx * 0.8, vy, vz * 0.8, pick(), 0.02 + Math.random() * 0.035, 0.006 + Math.random() * 0.008, 0.03 + Math.random() * 0.05, 3 + Math.random() * 5);
            } else if (kind === "leaf") this.leaves.add(p.x, p.y, p.z, vx * 0.5, vy * 0.3, vz * 0.5, pick(), 0.07 + Math.random() * 0.06, 0.018, 0.04 + Math.random() * 0.03, 2.6 + Math.random() * 2.4, 1.4, 1.6, 0.0, 1);
            else if (kind === "ember") this.drops.add(p.x, p.y, p.z, vx * 0.4, vy * 0.9, vz * 0.4, pick(), 0.022, 0.022, 0.022, 0.5 + Math.random() * 0.5, 2.5, 0.8, 0, 0);
            else if (kind === "water") {
                const s = 0.02 + Math.random() * 0.03;
                this.drops.add(p.x, p.y, p.z, vx * 0.5, 1.5 + Math.random() * speed * 0.9, vz * 0.5, pick(), s, s * 1.6, s, 0.5 + Math.random() * 0.5, 9, 0.2, -1);
            } else if (kind === "sand") {
                const s = 0.012 + Math.random() * 0.022;
                this.drops.add(p.x, p.y, p.z, vx * 0.6, vy * 0.7, vz * 0.6, pick(), s, s * 0.8, s, 0.6 + Math.random() * 0.5, 9, 0.3, 0.1);
            } else if (kind === "flesh") {
                const s = 0.025 + Math.random() * 0.03;
                this.drops.add(p.x, p.y, p.z, vx * 0.8, vy * 0.8, vz * 0.8, pick(), s, s, s, 0.7 + Math.random() * 0.6, 9, 0.3, 0.2);
            } else {
                // (a few lumps and many small flakes)
                const s = Math.random() < 0.3 ? 0.035 + Math.random() * 0.045 : 0.01 + Math.random() * 0.02;
                this.stones.add(p.x, p.y, p.z, vx, vy, vz, pick(), s * (0.8 + Math.random() * 0.6), s * (0.5 + Math.random() * 0.5), s * (0.8 + Math.random() * 0.6), 2.5 + Math.random() * 4, 10, 0.3, 0.38);
            }
        }
        if (kind === "stone" || kind === "ore") this.puff(p, 0.2, 2, 0.6, 0xc9c4b8, 0.4);
    }

    scatterLeaves(c: Vector3, colors: number[], n: number, spread: number) {
        for (let k = 0; k < n; k++) {
            const a = Math.random() * 6.283, d = Math.random() * spread;
            this.leaves.add(c.x + Math.cos(a) * d, c.y + Math.random() * 0.8, c.z + Math.sin(a) * d, (Math.random() - 0.5) * 2, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 2, colors[Math.floor(Math.random() * colors.length)], 0.12 + Math.random() * 0.08, 0.03, 0.07 + Math.random() * 0.05, 3 + Math.random() * 3, 1.8, 1.2, 0, 1);
        }
    }

    puff(p: Vector3, size: number, n: number, rise: number, hex = 0xcdbb98, thick = 0.5) {
        _c.setHex(hex);
        const go = Math.min(1, size * 2.2 + 0.1);
        for (let k = 0; k < n; k++) {
            const i = this.dnext;
            this.dnext = (this.dnext + 1) % this.D;
            const a = Math.random() * 6.283, o = i * 3;
            this.dpos[o] = p.x + Math.cos(a) * size * 0.3; this.dpos[o + 1] = p.y + 0.05; this.dpos[o + 2] = p.z + Math.sin(a) * size * 0.3;
            this.dvel[o] = Math.cos(a) * (0.4 + Math.random() * 0.8) * go; this.dvel[o + 1] = rise * (0.5 + Math.random() * 0.8); this.dvel[o + 2] = Math.sin(a) * (0.4 + Math.random() * 0.8) * go;
            this.dlife[i] = this.dmax[i] = 0.9 + Math.random() * 0.9;
            this.dsize[i] = size * (0.8 + Math.random() * 0.8);
            this.dturn[i] = Math.random() * 6.283; this.dthick[i] = thick;
            const t = 0.9 + Math.random() * 0.2;
            this.dcol[i * 4] = _c.r * t; this.dcol[i * 4 + 1] = _c.g * t; this.dcol[i * 4 + 2] = _c.b * t; this.dcol[i * 4 + 3] = 0;
        }
        this.dany = true; this.dust.setEnabled(true);
    }

    update(dt: number) {
        this.chips.update(dt); this.stones.update(dt); this.leaves.update(dt); this.drops.update(dt);
        if (!this.dany) return;
        let alive = false;
        const d = this.dummy, cam = this.scene.activeCamera?.globalPosition;
        const day = 0.06 + 0.8 * VM_LIGHT.value;
        this.dustMat.emissiveColor.set(day, day, day);
        for (let i = 0; i < this.D; i++) {
            if (this.dlife[i] <= 0) continue;
            this.dlife[i] -= dt;
            const o = i * 3;
            if (this.dlife[i] <= 0) { this.dhide(i); continue; }
            alive = true;
            const u = 1 - this.dlife[i] / this.dmax[i];
            const dg = Math.exp(-2.2 * dt);
            this.dvel[o] *= dg; this.dvel[o + 1] *= dg; this.dvel[o + 2] *= dg;
            this.dpos[o] += this.dvel[o] * dt; this.dpos[o + 1] += this.dvel[o + 1] * dt; this.dpos[o + 2] += this.dvel[o + 2] * dt;
            d.position.set(this.dpos[o], this.dpos[o + 1], this.dpos[o + 2]);
            if (cam) d.lookAt(wrapNear(cam.x, d.position.x), cam.y, wrapNear(cam.z, d.position.z));
            d.rotateZ(this.dturn[i] + u * 0.5);
            d.scale.setScalar(this.dsize[i] * (0.5 + 1.6 * Math.sqrt(u)));
            this.dcol[i * 4 + 3] = this.dthick[i] * Math.min(1, u * 9) * (1 - u) * (1 - u);
            d.updateMatrix();
            this.dmat.set(d.matrix.elements, i * 16);
        }
        this.dust.thinInstanceBufferUpdated("matrix"); this.dust.thinInstanceBufferUpdated("color");
        this.dany = alive;
        if (!alive) this.dust.setEnabled(false);
    }
}
const _pv = new Vector3(), _pm = new Vector3();
/** the copy of a place nearest to another, where the world joins up with itself */
const wrapNear = (v: number, to: number) => (PLANET.on ? near(v, to) : v);

const FX_COLORS: Record<HitFx, number[]> = {
    wood: [0xd8b27c, 0xe6c896, 0xc79c62],
    leaf: [0x4f7a2a, 0x6d9436, 0x3a6322, 0x92993f],
    stone: [0xb8b4aa, 0x8f8b84, 0xd0ccc2, 0x6f6b64],
    ore: [0xe0893f, 0x8f8b84, 0xf0b070, 0x5b5249],
    ember: [0xff9a2e, 0xffd25a, 0xff6a1a],
    flesh: [0xb02a35, 0x7a1a22, 0xd04050],
    water: [0xcfeaf5, 0xffffff, 0x8fd0e6],
    sand: [0xf0d9a0, 0xe2c48a, 0xc9ab72, 0xa08358],
};
const DRY_LEAF = [0x5b7d2a, 0x739436, 0x8a9440, 0x7a6a2a, 0x4c7226];

// ---------------------------------------------------------------- ground pickups
/** a tag for this run of the game, so ids made now never match ids saved earlier */
const SESSION = `${Math.floor(Math.random() * 36 ** 3).toString(36)}.`;
export interface Pickup { nid: string; id: ItemId; count: number; dur?: number; x: number; y: number; z: number; mesh: Inst; index: number; /** which look (mesh) it uses: its item's, or a style of its own such as "frozen_log" */ key: string }

type GeoFn = () => THREE.BufferGeometry;
const box = (w: number, h: number, d: number, y: number): GeoFn => () => new THREE.BoxGeometry(w, h, d).translate(0, y, 0);
const ico = (r: number, det: number, sx: number, sy: number, sz: number, y: number): GeoFn => () => new THREE.IcosahedronGeometry(r, det).scale(sx, sy, sz).translate(0, y, 0);
const rod = (r0: number, r1: number, len: number, seg: number, y: number, rz = Math.PI / 2): GeoFn => () => new THREE.CylinderGeometry(r0, r1, len, seg).rotateZ(rz).translate(0, y, 0);
/** round it off: every corner's normal straight out from the middle, so twenty flat sides still shade like a ball */
const smooth = (g: THREE.BufferGeometry) => {
    g.computeBoundingBox();
    const c = g.boundingBox!.getCenter(new THREE.Vector3()), p = g.getAttribute("position"), n = g.getAttribute("normal"), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)).sub(c).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    return g;
};
const dome = (y: number): GeoFn => () => new THREE.SphereGeometry(0.14, 8, 5, 0, 6.283, 0, 1.6).translate(0, y, 0);
const PICKUP_STYLE: Partial<Record<ItemId | "frozen_log", { color: string; geo: GeoFn }>> = {
    // a frosted log lying in the Arctic snow (picked up as wood) and a lump of frozen meat
    frozen_log: { color: "#85705f", geo: () => new THREE.CylinderGeometry(0.16, 0.19, 1.5, 9).rotateZ(Math.PI / 2).translate(0, 0.16, 0) },
    frozen_meat: { color: "#c9a3b0", geo: ico(0.15, 1, 1.2, 0.65, 0.9, 0.09) },
    fiber: { color: "#b4c46a", geo: () => new THREE.ConeGeometry(0.11, 0.3, 5).translate(0, 0.15, 0) },
    metal: { color: "#bcc4cb", geo: box(0.2, 0.07, 0.11, 0.04) },
    roasted_coconut: { color: "#9a6030", geo: ico(0.11, 2, 1, 1, 1, 0.11) },
    metal_hatchet: { color: "#aeb6bd", geo: box(0.34, 0.06, 0.1, 0.04) },
    metal_pickaxe: { color: "#aeb6bd", geo: box(0.4, 0.06, 0.1, 0.04) },
    diamond_pickaxe: { color: "#6feeff", geo: box(0.4, 0.06, 0.1, 0.04) },
    hoe: { color: "#8b6a44", geo: box(0.55, 0.05, 0.14, 0.04) },
    watering_can: { color: "#9a6a3c", geo: () => new THREE.CylinderGeometry(0.11, 0.13, 0.24, 12).translate(0, 0.12, 0) },
    potato: { color: "#b98f58", geo: ico(0.085, 1, 1.25, 0.8, 0.9, 0.06) },
    baked_potato: { color: "#8a5a30", geo: ico(0.085, 1, 1.25, 0.8, 0.9, 0.06) },
    carrot: { color: "#ef7a1e", geo: () => new THREE.ConeGeometry(0.04, 0.32, 8).rotateZ(Math.PI / 2).translate(0, 0.04, 0) },
    wheat: { color: "#d8b45e", geo: rod(0.07, 0.04, 0.42, 7, 0.05) },
    corn: { color: "#f3c535", geo: rod(0.035, 0.05, 0.32, 9, 0.05) },
    roasted_corn: { color: "#c98a2c", geo: rod(0.035, 0.05, 0.32, 9, 0.05) },
    pearl: { color: "#f4ece4", geo: ico(0.04, 2, 1, 1, 1, 0.04) },
    nautilus: { color: "#e2c9a4", geo: ico(0.09, 2, 1, 0.55, 1, 0.05) },
    reef_marker: { color: "#4dffc4", geo: ico(0.09, 2, 1, 1, 1, 0.09) },
    mango: { color: "#dd7d22", geo: ico(0.06, 2, 1.2, 0.95, 0.9, 0.055) },
    pumpkin: { color: "#e07a18", geo: ico(0.17, 2, 1, 0.76, 1, 0.12) },
    dough: { color: "#ead9b0", geo: ico(0.1, 1, 1.2, 0.6, 1, 0.06) },
    bread: { color: "#c07f3a", geo: ico(0.13, 1, 1.4, 0.65, 0.9, 0.08) },
    garden_salad: { color: "#6f9a3e", geo: dome(0.02) },
    coal: { color: "#1c1d21", geo: ico(0.1, 0, 1, 1, 1, 0.09) },
    diamond: { color: "#7ff4ff", geo: () => new THREE.OctahedronGeometry(0.1, 0).translate(0, 0.12, 0) },
    campfire: { color: "#7a5230", geo: rod(0.1, 0.1, 0.5, 6, 0.1) },
    furnace: { color: "#8b8982", geo: box(0.36, 0.3, 0.36, 0.15) },
    workbench: { color: "#b98a52", geo: box(0.5, 0.2, 0.3, 0.1) },
    sleeping_bag: { color: "#4f8f7a", geo: rod(0.1, 0.1, 0.55, 10, 0.1) },
    bed: { color: "#e9e3cf", geo: box(0.5, 0.14, 0.3, 0.07) },
    box: { color: "#a47a46", geo: box(0.36, 0.26, 0.26, 0.13) },
    building_plan: { color: "#3b73a8", geo: rod(0.06, 0.06, 0.34, 8, 0.06) },
    spear: { color: "#8b6a44", geo: rod(0.02, 0.02, 1.5, 5, 0.03) },
    fishing_rod: { color: "#8b6a44", geo: rod(0.015, 0.025, 1.3, 5, 0.03) },
    meat_stick: { color: "#b8434d", geo: rod(0.05, 0.02, 0.6, 6, 0.05) },
    roast_stick: { color: "#6e3618", geo: rod(0.05, 0.02, 0.6, 6, 0.05) },
    guitar: { color: "#c98a43", geo: () => new THREE.CylinderGeometry(0.17, 0.17, 0.09, 12).scale(1, 1, 1.5).translate(0, 0.045, 0) },
    raw_meat: { color: "#b8434d", geo: ico(0.13, 1, 1.2, 0.6, 0.9, 0.08) },
    cooked_meat: { color: "#7a4422", geo: ico(0.13, 1, 1.2, 0.6, 0.9, 0.08) },
    raw_fish: { color: "#7fb0cc", geo: ico(0.14, 1, 1.9, 0.5, 0.7, 0.06) },
    cooked_fish: { color: "#c58a4e", geo: ico(0.14, 1, 1.9, 0.5, 0.7, 0.06) },
    wood: { color: "#8a5a30", geo: rod(0.06, 0.07, 0.75, 6, 0.07) },
    stone: { color: "#9b9a94", geo: ico(0.14, 1, 1, 0.65, 1, 0.09) },
    metal_ore: { color: "#b5703c", geo: ico(0.14, 1, 1, 0.7, 1, 0.09) },
    coconut: { color: "#5b3c22", geo: ico(0.125, 1, 1, 1, 1, 0.125) },
    flower_daisy: { color: "#f7f5ee", geo: ico(0.05, 1, 1, 0.4, 1, 0.03) },
    flower_poppy: { color: "#d8261d", geo: ico(0.05, 1, 1, 0.6, 1, 0.03) },
    flower_bluebell: { color: "#4f63d8", geo: ico(0.045, 1, 1, 0.6, 1.4, 0.03) },
    flower_sunflower: { color: "#f6c21a", geo: () => new THREE.CylinderGeometry(0.09, 0.09, 0.03, 10).translate(0, 0.02, 0) },
    flower_hibiscus: { color: "#ec3f86", geo: ico(0.07, 1, 1, 0.45, 1, 0.03) },
    flower_lavender: { color: "#9a6bd6", geo: rod(0.02, 0.02, 0.3, 5, 0.02) },
    flower_orchid: { color: "#f2d9f0", geo: ico(0.05, 1, 1, 0.5, 1, 0.03) },
    flower_paradise: { color: "#ff8a1a", geo: () => new THREE.ConeGeometry(0.04, 0.2, 5).rotateZ(Math.PI / 2).translate(0, 0.03, 0) },
    flower_pot: { color: "#b5653a", geo: () => new THREE.CylinderGeometry(0.12, 0.09, 0.18, 10).translate(0, 0.09, 0) },
    rug: { color: "#8a2f2a", geo: rod(0.08, 0.08, 0.6, 8, 0.08) },
    table: { color: "#a8743f", geo: () => new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12).translate(0, 0.03, 0) },
    cat_bed: { color: "#c4634f", geo: () => new THREE.TorusGeometry(0.2, 0.07, 6, 12).rotateX(Math.PI / 2).translate(0, 0.07, 0) },
    ward_lantern: { color: "#2b3138", geo: box(0.18, 0.26, 0.18, 0.13) },
    lantern: { color: "#3d4348", geo: box(0.14, 0.2, 0.14, 0.1) },
    door: { color: "#8a5a30", geo: box(0.5, 0.06, 1.0, 0.03) },
    picture_frame: { color: "#8a5a30", geo: box(0.5, 0.04, 0.4, 0.02) },
    turtle_egg: { color: "#f2ede0", geo: ico(0.045, 2, 1, 1, 1, 0.04) },
    berries: { color: "#c9253d", geo: ico(0.075, 1, 1, 1, 1, 0.075) },
    sapling: { color: "#5fae45", geo: () => new THREE.ConeGeometry(0.1, 0.34, 6).translate(0, 0.17, 0) },
    torch: { color: "#8b5e34", geo: rod(0.03, 0.035, 0.5, 6, 0.05, 1.2) },
    rock: { color: "#8e8a82", geo: ico(0.12, 1, 1, 0.75, 1, 0.09) },
    hatchet: { color: "#8b6a44", geo: box(0.34, 0.06, 0.1, 0.04) },
    pickaxe: { color: "#8b6a44", geo: box(0.4, 0.06, 0.1, 0.04) },
    leather: { color: "#a8693a", geo: box(0.3, 0.035, 0.24, 0.02) },
    leather_cap: { color: "#a8693a", geo: dome(0.02) },
    leather_vest: { color: "#a8693a", geo: box(0.34, 0.06, 0.28, 0.03) },
    leather_pants: { color: "#a8693a", geo: box(0.3, 0.06, 0.34, 0.03) },
    metal_helmet: { color: "#b9c2c9", geo: dome(0.02) },
    metal_chestplate: { color: "#b9c2c9", geo: box(0.34, 0.06, 0.28, 0.03) },
    metal_greaves: { color: "#b9c2c9", geo: box(0.3, 0.06, 0.34, 0.03) },
    diamond_helmet: { color: "#58dff0", geo: dome(0.02) },
    diamond_chestplate: { color: "#58dff0", geo: box(0.34, 0.06, 0.28, 0.03) },
    diamond_greaves: { color: "#58dff0", geo: box(0.3, 0.06, 0.34, 0.03) },
};

/** Items lying on the ground: one thin-instanced mesh per item kind, created the first time one is dropped. */
export class PickupField {
    readonly items = new Set<Pickup>();
    private meshes = new Map<string, Inst>();
    private free = new Map<string, number[]>();
    private used = new Map<string, Uint8Array>();
    private dummy = new THREE.Object3D();
    private readonly CAP = PLANET.on ? 260 : 140;
    /** how far away things on the ground are still drawn (m) */
    static reach = 80;
    readonly byId = new Map<string, Pickup>();
    /** network ids: scattered items are 'i<n>' on every client, later ones carry their creator's prefix */
    idPrefix = "i";
    private idCount = 0;
    onSpawn: ((p: Pickup) => void) | null = null;
    onRemove: ((p: Pickup) => void) | null = null;
    onCount: ((p: Pickup) => void) | null = null;
    private zero = new THREE.Matrix4().makeScale(0, 0, 0);

    constructor(private readonly scene: Scene) {}

    /** the shape of everything that can lie on the ground, before the first one is dropped (behind the loading screen) */
    *warm(): Generator<void> { let i = 0; for (const id of Object.keys(PICKUP_STYLE)) { this.meshFor(id as ItemId); if (++i % 3 === 0) yield; } }

    private meshFor(id: ItemId | "frozen_log"): Inst {
        let m = this.meshes.get(id);
        if (m) return m;
        // (coconuts: the island's and the open sea islets' both, and the ones felled palms drop)
        const CAP = id === "coconut" ? 420 : this.CAP;
        const st = PICKUP_STYLE[id] ?? { color: "#cccccc", geo: box(0.2, 0.2, 0.2, 0.1) };
        const roughness = id.startsWith("metal") || id.startsWith("diamond") ? 0.35 : 0.85;
        const metallic = id === "metal" || id.startsWith("metal_") ? 0.8 : 0;
        m = new Inst(`pickup_${id}`, st.geo(), solid(this.scene, st.color, roughness, metallic), CAP, this.scene);
        for (let i = 0; i < CAP; i++) m.setMatrixAt(i, this.zero);
        m.instanceMatrix.needsUpdate = true;
        m.count = 0;
        m.mesh.metadata = { keepUnderground: true };
        // (only the ones near enough to be more than a speck, and the round ones plainer from a few metres off: the ~300
        //  coconuts lying about the island and the islets used to be drawn in full, all of them, all the time)
        const reach = PickupField.reach, round = id === "coconut" || id === "roasted_coconut" || id === "turtle_egg";
        const f = new LodField(m, round ? 9 : reach, 4, 4, 1);
        if (round) f.addFar(`pickup_${id}_far`, id === "turtle_egg" ? ico(0.045, 0, 1, 1, 1, 0.04)() : smooth(ico(id === "coconut" ? 0.135 : 0.12, 0, 1, 1, 1, 0.125)()), reach);
        this.meshes.set(id, m);
        this.free.set(id, Array.from({ length: CAP }, (_, i) => CAP - 1 - i));
        this.used.set(id, new Uint8Array(CAP));
        return m;
    }

    spawn(id: ItemId, count: number, x: number, y: number, z: number, dur?: number, nid?: string, silent = false, look?: "frozen_log"): Pickup | null {
        // (thrown over the line where the planet's map joins up: it lands on this side of it)
        if (onPlanet(x, z)) { x = wrap(x); z = wrap(z); }
        const key = look ?? id, m = this.meshFor(key), f = this.free.get(key)!;
        const index = f.pop();
        if (index === undefined) return null;
        const d = this.dummy;
        // lie flat on the slope instead of standing level on it
        const gx = heightAt(x + 0.25, z) - heightAt(x - 0.25, z), gz = heightAt(x, z + 0.25) - heightAt(x, z - 0.25);
        _n.set(-gx, 0.5, -gz).normalize();
        d.position.set(x, y - 0.01, z);
        d.quaternion.setFromUnitVectors(_up, _n).multiply(_qy.setFromAxisAngle(_up, Math.random() * Math.PI * 2));
        d.scale.setScalar(1);
        d.updateMatrix();
        m.setMatrixAt(index, d.matrix);
        m.instanceMatrix.needsUpdate = true;
        this.used.get(key)![index] = 1;
        if (index + 1 > m.count) m.count = index + 1;
        // (a fresh id: never one an item already on the ground has; a saved world keeps its items' ids, and the counter starts
        //  over each time the game loads, so a reused id made another player think they already had the new item)
        let fresh = nid;
        if (!fresh) { do fresh = `${this.idPrefix}${SESSION}${this.idCount++}`; while (this.byId.has(fresh)); }
        const p: Pickup = { nid: fresh, id, count, x, y, z, mesh: m, index, dur, key };
        this.items.add(p);
        this.byId.set(p.nid, p);
        if (!silent) this.onSpawn?.(p);
        return p;
    }

    setCount(p: Pickup, n: number) { p.count = n; this.onCount?.(p); }

    /** Ground changed under a building site: settle loose items onto the new surface. */
    reseat(x0: number, z0: number, x1: number, z1: number, ground: (x: number, z: number, y?: number) => number) {
        const m4 = new THREE.Matrix4();
        for (const p of this.items) {
            if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) continue;
            const g = ground(p.x, p.z, p.y + 0.5), dy = g - p.y;
            if (Math.abs(dy) < 0.02) continue;
            p.mesh.getMatrixAt(p.index, m4);
            m4.elements[13] += dy;
            p.mesh.setMatrixAt(p.index, m4);
            p.mesh.instanceMatrix.needsUpdate = true;
            p.y = g;
        }
    }

    clear() { for (const p of [...this.items]) this.remove(p, true); }

    remove(p: Pickup, silent = false) {
        if (!this.items.delete(p)) return;
        this.byId.delete(p.nid);
        if (!silent) this.onRemove?.(p);
        p.mesh.setMatrixAt(p.index, this.zero);
        p.mesh.instanceMatrix.needsUpdate = true;
        const u = this.used.get(p.key)!;
        u[p.index] = 0;
        const f = this.free.get(p.key)!;
        f.push(p.index);
        f.sort((a, b) => b - a);
        let c = p.mesh.count;
        while (c > 0 && !u[c - 1]) c--;
        p.mesh.count = c;
    }
}

// ---------------------------------------------------------------- springs (fresh drinking water)
export interface Spring { x: number; y: number; z: number }

/** Picks flat spots in the hills for freshwater springs. Pure function so vegetation can keep clear of them. */
export function planSprings(spawn: { x: number; z: number }, want = PLANET.on ? 11 : 4): Zone[] {
    const rnd = mulberry32(555);
    const out: Zone[] = [];
    for (let tries = 0; tries < 6000 && out.length < want; tries++) {
        const a = rnd() * Math.PI * 2, r = 25 + rnd() * 165;
        const [x, z] = PLANET.on ? planetSpot(rnd, 14) : [Math.cos(a) * r, Math.sin(a) * r];
        const h = heightAt(x, z);
        if (h < 4 || h > 24) continue;
        if (Math.hypot(x - spawn.x, z - spawn.z) < 70) continue;
        if (out.some((s) => Math.hypot(s.x - x, s.z - z) < 85)) continue;
        let flat = true, hmax = -1e9, hmin = 1e9;
        for (let k = 0; k < 8 && flat; k++) {
            const hh = heightAt(x + Math.cos(k * 0.785) * 2, z + Math.sin(k * 0.785) * 2);
            hmax = Math.max(hmax, hh);
            hmin = Math.min(hmin, hh);
            if (hmax - hmin > 0.45) flat = false;
        }
        if (flat) out.push({ x, z, r: 4.5 });
    }
    if (RIVER_SPRING && !PLANET.on) out.push({ x: RIVER_SPRING.x, z: RIVER_SPRING.z, r: 4.5 });
    return out;
}

class SpringField {
    readonly springs: Spring[] = [];
    constructor(scene: Scene, spots: Zone[], shadows: boolean) {
        const water = new PBRMaterial("springWater", scene);
        water.albedoColor = Color3.FromHexString("#237f9c").toLinearSpace();
        water.metallic = 0;
        water.roughness = 0.05;
        water.clearCoat.isEnabled = true;
        water.emissiveColor = Color3.FromHexString("#0b3a48").toLinearSpace();
        for (const s of spots) {
            let top = -1e9;
            for (let k = 0; k < 8; k++) top = Math.max(top, heightAt(s.x + Math.cos(k * 0.785) * 1.8, s.z + Math.sin(k * 0.785) * 1.8));
            top = Math.max(top, heightAt(s.x, s.z));
            const rim = MeshBuilder.CreateTorus("springRim", { diameter: 2.8, thickness: 0.6, tessellation: 16 }, scene);
            rim.material = rockMaterial(scene);
            rim.position.set(s.x, top + 0.04, s.z);
            rim.scaling.y = 0.8;
            if (shadows) shadowCasters.add(rim);
            rim.receiveShadows = true;
            const disc = MeshBuilder.CreateDisc("springWater", { radius: 1.45, tessellation: 24 }, scene);
            disc.rotation.x = Math.PI / 2;
            disc.position.set(s.x, top + 0.17, s.z);
            disc.material = water;
            this.springs.push({ x: s.x, y: top, z: s.z });
        }
    }
}

// ---------------------------------------------------------------- targeting + gathering
export type Target =
    | { type: "node"; node: ResNode; dist: number; point: Vector3 }
    | { type: "pickup"; pickup: Pickup; dist: number; point: Vector3 }
    | { type: "spring"; spring: Spring; dist: number; point: Vector3 }
    | { type: "sea"; dist: number; point: Vector3 }
    | { type: "flower"; hit: FlowerHit; dist: number; point: Vector3 }
    | { type: "log"; log: FallenLog; dist: number; point: Vector3 };

export function raySphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, cx: number, cy: number, cz: number, r: number): number {
    const lx = cx - ox, ly = cy - oy, lz = cz - oz;
    const tca = lx * dx + ly * dy + lz * dz;
    const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
    const r2 = r * r;
    if (d2 > r2) return -1;
    const thc = Math.sqrt(r2 - d2);
    const t = tca - thc;
    if (t >= 0) return t;
    const t2 = tca + thc;
    return t2 >= 0 ? t2 : -1;
}

interface Faller {
    mesh: Mesh; /** its broken end */ end: Mesh | null; /** how far it settles upwards as it comes down: its middle was at the ground's level, half in the earth */ lift: number; y0: number; t: number; base: THREE.Quaternion; scale: THREE.Vector3;
    axis: THREE.Vector3; dx: number; dz: number; x: number; y: number; z: number;
    H: number; final: number; fall: number; impacted: boolean; leafT: number; palm: boolean;
    /** felled here (a palm drops its coconuts only for the one who felled it, so they are not doubled) */
    local: boolean;
    /** the tree it was, the wood still in the trunk lying on the ground, a jolt when it is chopped (seconds since), and
     *  once it is chopped up or the tree has grown back: seconds into fading away (-1 while it lies there) */
    node: ResNode; wood: number; woodTotal: number; jolt: number; gone: number;
}
/** A felled tree lying on the ground: chop it up for more wood until it is gone (Resources.chopLog). */
export type FallenLog = Readonly<Pick<Faller, "node" | "wood" | "woodTotal" | "palm">>;
/** at most this many felled trees lie about at once (the oldest clears away first) */
const MAX_LOGS = 40;
interface Wobble { node: ResNode; t: number; ax: number; az: number; k: number; amp: number }
const _fq = new THREE.Quaternion();

/** Harvesting: what you are aiming at, taking from trees / rocks, felling, crumbling, regrowth, pickups and springs. */
export class Resources {
    readonly pickups: PickupField;
    readonly springs: SpringField;
    private fx: Particles;
    private fallers: Faller[] = [];
    private wobbles = new Map<ResNode, Wobble>();
    onImpact: ((x: number, y: number, z: number, strength: number) => void) | null = null;
    onCrumble: ((x: number, y: number, z: number, kind: "stone" | "ore") => void) | null = null;
    private depleted = new Set<ResNode>();
    /** network: a node was hit or emptied by the local player */
    onNode: ((node: ResNode, hitter: { x: number; z: number }) => void) | null = null;
    private tmp = new Vector3();
    /** notches, stumps and the ends of felled trunks */
    readonly cuts: TreeCuts;

    constructor(scene: Scene, private readonly veg: Vegetation, springSpots: Zone[], shadows: boolean) {
        this.cuts = new TreeCuts(scene, veg, shadows, veg.q.name === "low");
        this.fx = new Particles(scene);
        this.pickups = new PickupField(scene);
        this.springs = new SpringField(scene, springSpots, shadows);
        this.scatterPickups();
    }

    private scatterPickups() {
        const rnd = mulberry32(4242);
        let coconuts = 0;
        for (const p of this.veg.palmPlacements) {
            if (coconuts >= (PLANET.on ? 300 : 130)) break;
            if (rnd() > 0.45) continue;
            for (let k = 0; k < 1 + (rnd() < 0.4 ? 1 : 0); k++) {
                const a = rnd() * Math.PI * 2, r = 0.8 + rnd() * 2.2;
                const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, h = heightAt(x, z);
                if (h < 0.9 || h > 14) continue;
                if (this.pickups.spawn("coconut", 1, x, h, z)) coconuts++;
            }
        }
        let stones = 0, sticks = 0, fibers = 0;
        // (the planet has four times the ground; its first few of each lie within a short walk of where you wake)
        const most = PLANET.on ? 110 : 50, mostF = PLANET.on ? 115 : 60, sp = findSpawn();
        for (let i = 0; i < 6000 && (stones < most || sticks < most || fibers < mostF); i++) {
            const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 215;
            const [x, z] = !PLANET.on ? [Math.cos(a) * r, Math.sin(a) * r] : i % 4 ? planetSpot(rnd) : [sp.x + Math.cos(a) * r * 0.35, sp.z + Math.sin(a) * r * 0.35], h = heightAt(x, z);
            if (h < 1.2 || h > 22 || slopeAt(x, z) > 0.45) continue;
            const k = rnd();
            if (k < 0.3) { if (stones < most && this.pickups.spawn("stone", 2, x, h, z)) stones++; }
            else if (k < 0.6) { if (sticks < most && this.pickups.spawn("wood", 3, x, h, z)) sticks++; }
            else if (fibers < mostF && this.pickups.spawn("fiber", 3, x, h, z)) fibers++;
        }
        // coconuts under the open sea islets' palms (after everything else, so the island's pickups keep their numbers)
        for (const p of this.veg.isletPalms) {
            if (rnd() > 0.65) continue;
            for (let k = 0; k < 1 + (rnd() < 0.5 ? 1 : 0); k++) {
                const a = rnd() * Math.PI * 2, r = 0.8 + rnd() * 2.2;
                const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, h = heightAt(x, z);
                if (h > 0.5) this.pickups.spawn("coconut", 1, x, h, z);
            }
        }
    }

    /** Nearest thing along the view ray within `reach`. `assist` widens hit spheres (touch and VR aiming). */
    /** the resource a swung tool's head is touching (in a headset you hit what your hand reaches, wherever you look) */
    touching(p: Vector3, pad: number): Target | null {
        let best: Target | null = null, bd = pad;
        for (const n of this.veg.nodes) {
            if (n.depleted) continue;
            const ex = n.x - p.x, ez = n.z - p.z, lim = n.r + pad + 3;
            if (ex * ex + ez * ez > lim * lim) continue;
            for (const off of n.offs) {
                const d = Math.hypot(n.x - p.x, n.y + off - p.y, n.z - p.z) - n.r;
                if (d < bd) { bd = d; best = { type: "node", node: n, dist: 0, point: p.clone() }; }
            }
        }
        // (and a felled tree's trunk lying on the ground)
        for (const f of this.fallers) {
            if (f.gone >= 0 || !f.impacted || f.wood <= 0 || Math.hypot(f.x - p.x, f.z - p.z) > f.H + pad + 2) continue;
            const sn = Math.sin(f.final), cs = Math.cos(f.final);
            for (let k = 0; k < 6; k++) {
                const sl = (0.08 + k * 0.15) * f.H, r = k < 4 ? 0.5 : 0.9;
                const d = Math.hypot(f.x + f.dx * sn * sl - p.x, f.y + cs * sl + 0.25 - p.y, f.z + f.dz * sn * sl - p.z) - r;
                if (d < bd) { bd = d; best = { type: "log", log: f, dist: 0, point: p.clone() }; }
            }
        }
        return best;
    }

    findTarget(eye: Vector3, dir: Vector3, reach: number, assist = 1): Target | null {
        const ox = eye.x, oy = eye.y, oz = eye.z, dx = dir.x, dy = dir.y, dz = dir.z;
        let best: Target | null = null;
        let bt = reach;
        for (const n of this.veg.nodes) {
            if (n.depleted) continue;
            const ex = n.x - ox, ez = n.z - oz, lim = reach + n.r * assist + 0.5;
            if (ex * ex + ez * ez > lim * lim) continue;
            for (const off of n.offs) {
                const t = raySphere(ox, oy, oz, dx, dy, dz, n.x, n.y + off, n.z, n.r * assist);
                if (t >= 0 && t < bt) { bt = t; best = { type: "node", node: n, dist: t, point: new Vector3(ox + dx * t, oy + dy * t, oz + dz * t) }; }
            }
        }
        const lg = this.logHit(ox, oy, oz, dx, dy, dz, bt, assist);
        if (lg) { bt = lg.dist; best = lg; }
        for (const p of this.pickups.items) {
            const ex = p.x - ox, ez = p.z - oz;
            if (ex * ex + ez * ez > (reach + 1) * (reach + 1)) continue;
            const t = raySphere(ox, oy, oz, dx, dy, dz, p.x, p.y + 0.12, p.z, 0.42 * assist);
            if (t >= 0 && t < bt) { bt = t; best = { type: "pickup", pickup: p, dist: t, point: new Vector3(ox + dx * t, oy + dy * t, oz + dz * t) }; }
        }
        if (this.flowers) {
            const f = this.flowers.find(eye, dir, Math.min(bt, reach), assist);
            if (f && f.dist < bt) { bt = f.dist; best = { type: "flower", hit: f.hit, dist: f.dist, point: new Vector3(ox + dx * f.dist, oy + dy * f.dist, oz + dz * f.dist) }; }
        }
        for (const s of this.springs.springs) {
            const t = raySphere(ox, oy, oz, dx, dy, dz, s.x, s.y + 0.15, s.z, 1.7);
            if (t >= 0 && t < bt) { bt = t; best = { type: "spring", spring: s, dist: t, point: new Vector3(ox + dx * t, oy + dy * t, oz + dz * t) }; }
        }
        if (!best && dy < -0.03) {
            const t = -oy / dy;
            if (t > 0 && t <= reach + 0.6) {
                const hx = ox + dx * t, hz = oz + dz * t;
                if (heightAt(hx, hz) < -0.12) best = { type: "sea", dist: t, point: new Vector3(hx, 0, hz) };
            }
        }
        // the desert's oasis: its pond and every channel it has run into are fresh water
        if (!best && dy < -0.03 && inDesert(ox, oz)) {
            const t = (OASIS_WATER - oy) / dy;
            if (t > 0 && t <= reach + 0.6) {
                const hx = ox + dx * t, hz = oz + dz * t;
                if (wetAt(hx, hz)) best = { type: "spring", spring: { x: hx, y: OASIS_WATER, z: hz } as unknown as Spring, dist: t, point: new Vector3(hx, OASIS_WATER, hz) };
            }
        }
        // the Arctic's melt pools: clear fresh water to drink
        if (!best && dy < -0.03 && ox * ox + oz * oz > ICE_R0 * ICE_R0) {
            for (const p of poolsNear(ox, oz, reach + 20)) {
                if (Math.hypot(p.x - ox, p.z - oz) > p.r + reach + 2) continue;
                const t = (p.level - oy) / dy;
                if (t <= 0 || t > reach + 0.6) continue;
                const hx = ox + dx * t, hz = oz + dz * t;
                if (Math.hypot(hx - p.x, hz - p.z) < p.r) { best = { type: "spring", spring: { x: hx, y: p.level, z: hz } as unknown as Spring, dist: t, point: new Vector3(hx, p.level, hz) }; break; }
            }
        }
        return best;
    }

    burst(point: Vector3, kind: HitFx, n = 9, speed?: number) {
        if (kind === "wood" && speed === undefined) { this.fx.chop(point, this.px, this.pz, n); return; }
        this.fx.burst(point, FX_COLORS[kind], kind, n, speed ?? (kind === "ore" ? 4.5 : 3.5));
    }
    /** where you are (chips fly back towards you) */
    private px = 0; private pz = 0;

    /** Takes `amount` from a node (`at`: where the blow landed, when it was yours). Returns true if that emptied it. */
    take(node: ResNode, amount: number, playerX: number, playerZ: number, remote = false, at?: Vector3): boolean {
        if (node.fall) this.cuts.hit(node, amount, playerX, playerZ, at?.y);
        node.left -= amount;
        // (your own blow: the chips come out of the notch it just made)
        if (node.fall && at && this.cuts.mouth(node, _pm)) this.fx.chop(_pm, playerX, playerZ, 14);
        let dx = node.x - playerX, dz = node.z - playerZ;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        if (node.left > 0) {
            // the thing you hit flinches; boulders visibly wear down
            const worn = node.kind === "stone" || node.kind === "ore";
            const k = worn ? 0.58 + 0.42 * (node.left / node.total) : 1;
            this.wobbles.set(node, { node, t: 0, ax: dz, az: -dx, k, amp: worn ? 0.035 : 0.03 });
            if (node.kind === "palm" || node.kind === "tree") {
                shakeFoliage(node.x, node.z, 1);
                if (Math.random() < 0.7) {
                    _fv.set(node.x + (Math.random() - 0.5) * 2, node.y + (node.kind === "palm" ? 5.5 : 7) * (0.8 + Math.random() * 0.3), node.z + (Math.random() - 0.5) * 2);
                    this.burst(_fv, "leaf", 3 + Math.floor(Math.random() * 3), 1.2);
                }
                this.onTreeHit?.(node.x, node.z);
            }
            if (!remote) this.onNode?.(node, { x: playerX, z: playerZ });
            return false;
        }
        node.left = 0;
        node.depleted = true;
        node.respawnAt = this.grow + node.respawnTime;
        this.wobbles.delete(node);
        node.setDepleted(true);
        this.depleted.add(node);
        if (node.fall) this.fell(node, playerX, playerZ, !remote);
        else if (node.kind === "stone" || node.kind === "ore") this.crumble(node);
        if (!remote) this.onNode?.(node, { x: playerX, z: playerZ });
        return true;
    }

    /** A boulder gives way: a shower of chunks and a cloud of dust. */
    private crumble(node: ResNode) {
        const c = new Vector3(node.x, node.y + (node.offs[0] ?? 0.4), node.z);
        const kind: HitFx = node.kind === "ore" ? "ore" : "stone";
        this.fx.burst(c, FX_COLORS[kind], kind, 26, 4.2);
        this.fx.burst(c, FX_COLORS.stone, "stone", 12, 2.6);
        this.fx.puff(new Vector3(node.x, node.y, node.z), Math.max(0.5, node.r * 0.7), 5, 0.9);
        this.onCrumble?.(node.x, node.y, node.z, node.kind === "ore" ? "ore" : "stone");
    }

    /** Berries and similar: empties a node in one go. */
    pick(node: ResNode, remote = false) {
        node.left = 0;
        node.depleted = true;
        node.respawnAt = this.grow + node.respawnTime;
        node.setDepleted(true);
        this.depleted.add(node);
        if (!remote) this.onNode?.(node, { x: node.x, z: node.z });
    }

    /** Network: put a node into the state another player left it in. */
    applyNode(node: ResNode, left: number, hx: number, hz: number, respawnIn = node.respawnTime) {
        if (left <= 0) {
            if (node.depleted) return;
            if (node.gather === "berries") this.pick(node, true);
            else this.take(node, Math.max(0, node.left), hx, hz, true);
            node.respawnAt = this.grow + respawnIn;
        } else if (left < node.left) this.take(node, node.left - left, hx, hz, true);
    }

    private nodeIdx: Map<ResNode, number> | null = null;
    nodeId(n: ResNode): number {
        if (!this.nodeIdx) {
            this.nodeIdx = new Map();
            this.veg.nodes.forEach((q, i) => this.nodeIdx!.set(q, i));
        }
        return this.nodeIdx.get(n) ?? -1;
    }
    nodeAt(i: number): ResNode | undefined { return this.veg.nodes[i]; }
    get nodeList() { return this.veg.nodes; }

    /** Network snapshot: put a node straight into a state, no effects. */
    restoreNode(node: ResNode, left: number, respawnIn: number, logWood = 0, logDir = 0) {
        node.left = Math.max(0, left);
        if (left <= 0) {
            node.depleted = true;
            node.respawnAt = this.grow + respawnIn;
            node.setDepleted(true);
            this.depleted.add(node);
            // its felled tree, still lying where it fell
            if (logWood > 0 && node.fall) this.fell(node, node.x - Math.sin(logDir), node.z - Math.cos(logDir), false, logWood);
        } else if (node.fall) this.cuts.worn(node);
        else if (node.kind === "stone" || node.kind === "ore") node.pose?.(0, 0, 0, 0.58 + 0.42 * (node.left / node.total));
    }

    respawnIn(node: ResNode) { return Math.max(1, node.respawnAt - this.grow); }

    /** `lying`: put it straight down on the ground (a saved or joined world), with that much wood left in it */
    private fell(node: ResNode, px: number, pz: number, local = true, lying = -1) {
        this.logOf(node)?.let();
        const f = node.fall!;
        // (it breaks off at the notch: the stump stays, the trunk above it goes over)
        const cut = this.cuts.felled(node);
        let mesh: Mesh, end: Mesh | null = null;
        if (cut) { const g = this.cuts.log(node, cut.h, px - node.x, pz - node.z); mesh = g.bark; end = g.wood; } else {
            mesh = this.veg.template(f.geo).clone("felled")!;
            mesh.setEnabled(true);
            mesh.material = f.mat;
        }
        const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
        f.base.decompose(pos, quat, scl);
        mesh.position.set(pos.x, pos.y, pos.z);
        mesh.rotationQuaternion = new Quaternion(quat.x, quat.y, quat.z, quat.w);
        mesh.scaling.set(scl.x, scl.y, scl.z);
        shadowCasters.add(mesh);
        let dx = node.x - px, dz = node.z - pz;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        if (!f.geo.boundingBox) f.geo.computeBoundingBox();
        // (`top`: a jungle tree's height as it has always been, whatever its leaf cards reach to: where the log lies goes by it)
        const H = Math.max(3, ((f.geo.userData.top as number[] | undefined)?.[1] ?? f.geo.boundingBox?.max.y ?? 8) * scl.y);
        // topple until the crown rests on the actual ground there (steeper downhill, shallower uphill)
        const crown = H * 0.82;
        const gy = heightAt(node.x + dx * crown, node.z + dz * crown);
        const final = clamp(Math.acos(clamp((gy - node.y + 0.25) / H, -1, 1)), 1.05, 1.62);
        const fall = 1.25 + H * 0.045, woodTotal = Math.round(node.total * 0.5);
        const lg: Faller = {
            mesh, end, lift: cut ? 0.25 + (node.kind === "palm" ? 0.12 : 0.2) * scl.y : 0, y0: pos.y, t: lying >= 0 ? fall + 2 : 0, base: quat.clone(), scale: scl.clone(), axis: new THREE.Vector3(dz, 0, -dx), dx, dz,
            x: node.x, y: node.y, z: node.z, H, final, fall, impacted: lying >= 0, leafT: 0, palm: node.kind === "palm", local,
            node, wood: lying >= 0 ? Math.min(lying, woodTotal) : woodTotal, woodTotal, jolt: 9, gone: -1,
        };
        this.fallers.push(lg);
        if (lying >= 0) this.pose(lg, lg.final);
        // too many lying about: the oldest one clears away
        const lyingNow = this.fallers.filter((g) => g.gone < 0);
        if (lyingNow.length > MAX_LOGS) lyingNow[0].gone = 0;
    }

    private pose(f: Faller, ang: number) {
        _fq.setFromAxisAngle(f.axis, ang).multiply(f.base);
        f.mesh.position.y = f.y0 + f.lift * Math.sin(Math.min(1.57, ang));
        f.mesh.rotationQuaternion!.set(_fq.x, _fq.y, _fq.z, _fq.w);
    }

    /** the felled tree of a node, while it is still lying there (with a helper to clear it away) */
    private logOf(node: ResNode): { f: Faller; let: () => void } | null {
        const f = this.fallers.find((g) => g.node === node && g.gone < 0);
        return f ? { f, let: () => { f.gone = 0; } } : null;
    }

    /** wood left in a node's felled tree and which way it lies (for saves), or null */
    logState(node: ResNode): [number, number] | null {
        const f = this.fallers.find((g) => g.node === node && g.gone < 0 && g.wood > 0);
        return f ? [Math.ceil(f.wood), +Math.atan2(f.dx, f.dz).toFixed(2)] : null;
    }

    /** a felled tree lying where it is aimed at along the trunk (spheres from the stump to the crown) */
    private logHit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number, assist: number): Target | null {
        let best: Target | null = null, bt = reach;
        for (const f of this.fallers) {
            if (f.gone >= 0 || !f.impacted || f.wood <= 0) continue;
            if (Math.hypot(f.x - ox, f.z - oz) > reach + f.H + 1) continue;
            const sn = Math.sin(f.final), cs = Math.cos(f.final);
            for (let k = 0; k < 6; k++) {
                const s = (0.08 + k * 0.15) * f.H, r = (k < 4 ? 0.5 : 0.9) * assist;
                const cx = f.x + f.dx * sn * s, cy = f.y + cs * s + 0.25, cz = f.z + f.dz * sn * s;
                const t = raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r);
                if (t >= 0 && t < bt) { bt = t; best = { type: "log", log: f, dist: t, point: new Vector3(ox + dx * t, oy + dy * t, oz + dz * t) }; }
            }
        }
        return best;
    }

    /** someone else chopped a felled tree */
    onLog: ((nodeIndex: number, wood: number) => void) | null = null;

    /** Chop `amount` of wood off a felled tree; true when that was the last of it (it breaks up and is gone). */
    chopLog(log: FallenLog, amount: number, remote = false): boolean {
        const f = log as Faller;
        if (f.gone >= 0) return true;
        f.wood = Math.max(0, f.wood - amount);
        f.jolt = 0;
        if (!remote) this.onLog?.(this.nodeId(f.node), f.wood);
        if (f.wood > 0) return false;
        // the last of it: a shower of chips and a puff of sawdust along the trunk, then it is gone
        const sn = Math.sin(f.final), cs = Math.cos(f.final);
        for (const s of [0.2, 0.5, 0.8]) {
            const p = new Vector3(f.x + f.dx * sn * s * f.H, f.y + cs * s * f.H + 0.3, f.z + f.dz * sn * s * f.H);
            this.fx.burst(p, [0x8a5e34, 0x6b4426, 0xb08a5a], "wood", 22, 3);
            this.fx.puff(p, 0.9, 4, 0.9);
        }
        this.fx.scatterLeaves(new Vector3(f.x + f.dx * sn * f.H * 0.8, f.y + 1, f.z + f.dz * sn * f.H * 0.8), DRY_LEAF, 16, 1.8);
        f.gone = 0;
        return true;
    }

    /** Network: a felled tree was chopped down to this much wood by someone else. */
    applyLog(nodeIndex: number, wood: number) {
        const n = this.nodeAt(nodeIndex);
        const f = n && this.fallers.find((g) => g.node === n && g.gone < 0);
        if (f && wood < f.wood) this.chopLog(f, f.wood - wood, true);
    }

    /** regrowth time only counts while you are on the main island */
    private grow = 0;
    regrowing: () => boolean = () => true;
    // ---- the Arctic's frozen logs (wood) and frozen meat: laid out by the map in 48 m cells, put down near you and taken
    //      away again behind you (ids "ax<i>_<j>_<k>", the same on every client; not saved). One taken comes back after a while.
    private axT = 0;
    private axOn = new Map<string, Pickup>();
    private axTaken = new Map<string, number>();
    private arcticLoot(dt: number, px: number, pz: number) {
        this.axT -= dt;
        if (this.axT > 0) return;
        this.axT = 1;
        const now = performance.now() / 1000, C = 48, R = 150, P = this.pickups;
        // what has gone (picked up here or by someone else) stays gone for half an hour
        for (const [nid, p] of this.axOn) if (!P.items.has(p)) { this.axOn.delete(nid); this.axTaken.set(nid, now); }
        for (const [nid, t] of this.axTaken) if (now - t > 1800) this.axTaken.delete(nid);
        const near = inland(px, pz) > -R;
        const want = new Set<string>();
        if (near) {
            const i0 = Math.floor((px - R) / C), i1 = Math.floor((px + R) / C), j0 = Math.floor((pz - R) / C), j1 = Math.floor((pz + R) / C);
            for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
                const cx = (i + 0.5) * C, cz = (j + 0.5) * C;
                if (Math.hypot(cx - px, cz - pz) > R || inland(cx, cz) < 10) continue;
                const rnd = mulberry32(((i * 73856093) ^ (j * 19349663)) >>> 0);
                const logs = rnd() < 0.5 ? 1 + (rnd() < 0.35 ? 1 : 0) : 0, meat = rnd() < 0.3 ? 1 : 0;
                for (let k = 0; k < logs + meat; k++) {
                    const x = (i + 0.1 + 0.8 * rnd()) * C, z = (j + 0.1 + 0.8 * rnd()) * C, nid = `ax${i}_${j}_${k}`;
                    if (inland(x, z) < 12 || poolAt(x, z) || creviceAt(x, z) > 0.02) continue;
                    const y = heightAt(x, z);
                    if (Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z)) > 1 || Math.abs(heightAt(x, z + 1) - heightAt(x, z - 1)) > 1) continue;
                    want.add(nid);
                    if (this.axOn.has(nid) || this.axTaken.has(nid) || P.byId.has(nid)) continue;
                    const log = k < logs;
                    const p = log ? P.spawn("wood", 4, x, y, z, undefined, nid, true, "frozen_log") : P.spawn("frozen_meat", 1 + (rnd() < 0.3 ? 1 : 0), x, y, z, undefined, nid, true);
                    if (p) this.axOn.set(nid, p);
                }
            }
        }
        for (const [nid, p] of this.axOn) if (!want.has(nid)) { this.axOn.delete(nid); P.remove(p, true); }
    }

    update(dt: number, px: number, pz: number) {
        this.arcticLoot(dt, px, pz);
        if (this.regrowing()) this.grow += dt;
        this.px = px; this.pz = pz;
        this.fx.update(dt);
        this.cuts.update(dt, px, pz);

        for (const [n, w] of this.wobbles) {
            w.t += dt;
            const ang = w.amp * Math.exp(-8 * w.t) * Math.sin(w.t * 36);
            const kk = w.k * (1 + 0.035 * Math.exp(-9 * w.t) * Math.sin(w.t * 42));
            if (this.cuts.pose(n, w.t > 0.7 ? 0 : ang, w.ax, w.az)) { if (w.t > 0.7) this.wobbles.delete(n); continue; }
            if (w.t > 0.7) { n.pose?.(0, w.ax, w.az, w.k); this.wobbles.delete(n); continue; }
            n.pose?.(ang, w.ax, w.az, kk);
        }

        for (let i = this.fallers.length - 1; i >= 0; i--) {
            const f = this.fallers[i];
            f.t += dt;
            let ang: number;
            if (f.t < f.fall) {
                const k = f.t / f.fall;
                ang = f.final * Math.pow(k, 2.3);
                f.leafT -= dt;
                if (f.leafT <= 0 && k > 0.12) {
                    f.leafT = 0.06;
                    const cx = f.x + f.dx * f.H * Math.sin(ang) * 0.9, cy = f.y + f.H * Math.cos(ang) * 0.9, cz = f.z + f.dz * f.H * Math.sin(ang) * 0.9;
                    this.fx.scatterLeaves(this.tmp.set(cx, cy, cz), DRY_LEAF, 2, 1.2);
                }
            } else {
                const u = f.t - f.fall;
                if (!f.impacted) {
                    f.impacted = true;
                    const sn = Math.sin(f.final);
                    const ix = f.x + f.dx * f.H * sn * 0.85, iz = f.z + f.dz * f.H * sn * 0.85, iy = heightAt(ix, iz);
                    const p = new Vector3(ix, iy, iz);
                    this.fx.puff(p, 1.3 + f.H * 0.06, 7, 1.4);
                    this.fx.puff(new Vector3(f.x + f.dx * f.H * sn * 0.5, f.y + 0.1, f.z + f.dz * f.H * sn * 0.5), 0.9, 3, 0.8);
                    this.fx.scatterLeaves(new Vector3(ix, iy + 1.2, iz), DRY_LEAF, 30, 2.6);
                    this.fx.burst(new Vector3(ix, iy + 0.3, iz), [0x8a5e34, 0x6b4426], "wood", 10, 3.2);
                    // a palm sheds its coconuts when it hits the ground
                    if (f.palm && f.local) {
                        for (let k = 0; k < 1 + Math.floor(Math.random() * 3); k++) {
                            const a = Math.random() * 6.283, d = 0.6 + Math.random() * 1.6;
                            const cx = ix + Math.cos(a) * d, cz = iz + Math.sin(a) * d, ch = heightAt(cx, cz);
                            if (ch > 0.5) this.pickups.spawn("coconut", 1, cx, ch, cz);
                        }
                    }
                    this.onImpact?.(ix, iy, iz, Math.min(1.6, 0.55 + f.H * 0.06));
                }
                ang = f.final - 0.085 * Math.exp(-6 * u) * Math.abs(Math.sin(u * 13));
            }
            // a chop jolts the trunk where it lies
            if (f.jolt < 0.6) { f.jolt += dt; ang += 0.025 * Math.exp(-9 * f.jolt) * Math.sin(f.jolt * 40); }
            this.pose(f, ang);
            // it lies there until it is chopped up (or the tree has grown back): then it fades away where it lies (at its
            // own size: shrinking looked wrong)
            if (f.gone >= 0) {
                f.gone += dt;
                const s = Math.max(0, 1 - f.gone / 0.9);
                f.mesh.visibility = s;
                if (f.end) f.end.visibility = s;
                if (s < 0.98) shadowCasters.delete(f.mesh);
                if (s <= 0) {
                    shadowCasters.delete(f.mesh);
                    f.mesh.dispose();
                    this.fallers.splice(i, 1);
                }
            }
        }

        if (this.autoRespawn) for (const n of this.depleted) {
            if (this.grow < n.respawnAt) continue;
            if (Math.hypot(n.x - px, n.z - pz) < 14) continue; // never pop back in under the player's nose
            if (this.others().some((o) => Math.hypot(n.x - o.x, n.z - o.z) < 14)) continue; // nor anyone else's
            this.respawnNode(n);
            this.onRespawn?.(n);
        }
    }

    /** Multiplayer: only the host decides when things grow back; guests wait for its word. */
    autoRespawn = true;
    others: () => { x: number; z: number }[] = () => [];
    onTreeHit: ((x: number, z: number) => void) | null = null;
    flowers: Flowers | null = null;
    onRespawn: ((n: ResNode) => void) | null = null;

    /** forget a depleted node without bringing it back (a planted tree that was felled leaves its slot free) */
    release(n: ResNode) { this.depleted.delete(n); }

    respawnNode(n: ResNode) {
        if (!n.depleted) return;
        this.logOf(n)?.let();
        if (n.fall) this.cuts.whole(n);
        n.depleted = false;
        n.left = n.total;
        n.setDepleted(false);
        this.depleted.delete(n);
    }

    /** Every node's state, for saves and for players joining (depleted / worn ones only). */
    get depletedList() { return this.depleted; }
}
