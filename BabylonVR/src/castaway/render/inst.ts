import { fades, LOD_BAND, LOD_FADE } from "./lodFade";
import { behindLand, ridgeVersion } from "./ridge";
import { nearX, nearZ, overHorizon, planetBent, planetView } from "./planetBend";
import { BoundingInfo, type Camera, type Material, type Mesh, type Scene, Vector3, VertexBuffer } from "@babylonjs/core";
import type * as THREE from "three";
import { meshFromThree } from "./geometry";

const dirty = new Set<Inst>();
let hooked: Scene | null = null;

/** Every mesh that should cast shadows registers here; the sun's shadow generator picks them up. */
export const shadowCasters = new Set<Mesh>();
/** the shapes that only throw shadows (LodField.shade): on a layer the camera sees just while the shadow map is drawn */
export const shades: Mesh[] = [];
/** bumped whenever the casters change in a way their count would not show (one swapped for another) */
export const shadowEpoch = { n: 0 };

/**
 * A Babylon mesh drawn with thin instances, behind the same small API as three's InstancedMesh (setMatrixAt /
 * getMatrixAt / count / visible / instanceMatrix.needsUpdate), so Castaway's vegetation and pickup code ports
 * line for line. three's Matrix4 elements and Babylon's matrix buffers share one memory layout.
 * A `far` mesh (a lighter copy of the geometry) can share the same instance buffer for distance LOD.
 */
export class Inst {
    readonly mesh: Mesh;
    readonly array: Float32Array;
    far: Mesh | null = null;
    /** the furthest level (PC only): one picture per tree (render/impostor.ts), on the same instance buffer */
    imp: Mesh | null = null;
    private n: number;
    private shown = true;
    private farShown = false;
    private impShown = false;
    /** drawn by a LodField (below) instead of by its own mesh: this one then only holds every copy's matrix */
    field: LodField | null = null;
    readonly instanceMatrix = { set needsUpdate(_v: boolean) { /* replaced in constructor */ } };

    constructor(
        name: string,
        geo: THREE.BufferGeometry | Mesh,
        mat: Material,
        readonly cap: number,
        scene: Scene,
        castShadow = false,
    ) {
        this.mesh = "getScene" in geo ? geo : meshFromThree(name, geo, scene);
        this.mesh.material = mat;
        this.mesh.isPickable = false;
        this.mesh.receiveShadows = true;
        this.array = new Float32Array(Math.max(1, cap) * 16);
        this.mesh.thinInstanceSetBuffer("matrix", this.array, 16, false);
        this.n = cap;
        this.mesh.thinInstanceCount = cap;
        this.mesh.setEnabled(cap > 0);
        if (castShadow) shadowCasters.add(this.mesh);
        Object.defineProperty(this.instanceMatrix, "needsUpdate", { set: () => dirty.add(this) });
        if (hooked !== scene) {
            hooked = scene;
            scene.onBeforeRenderObservable.add(() => {
                for (const d of dirty) d.flush();
                dirty.clear();
            });
        }
    }

    /** A lighter copy of the geometry drawn instead beyond the LOD distance (same instances). */
    addFar(geo: THREE.BufferGeometry, scene: Scene): void {
        const f = meshFromThree(`${this.mesh.name}_far`, geo, scene);
        f.material = this.mesh.material;
        f.isPickable = false;
        f.receiveShadows = true;
        f.thinInstanceSetBuffer("matrix", this.array, 16, false);
        f.thinInstanceCount = this.n;
        f.setEnabled(false);
        this.far = f;
    }

    get count() { return this.n; }
    set count(v: number) {
        this.n = v;
        if (this.field) { this.field.dirty = true; return; }
        this.mesh.thinInstanceCount = v;
        // (a thin-instanced mesh with no instances would draw its bare geometry at the origin)
        this.mesh.setEnabled(this.shown && v > 0);
        if (this.far) {
            this.far.thinInstanceCount = v;
            this.far.setEnabled(this.farShown && v > 0);
        }
        if (this.imp) {
            this.imp.thinInstanceCount = v;
            this.imp.setEnabled(this.impShown && v > 0);
        }
    }
    get visible() { return this.shown; }
    set visible(v: boolean) {
        if (v === this.shown) return;
        this.shown = v;
        if (this.field) { this.field.dirty = true; return; }
        this.mesh.setEnabled(v && this.n > 0);
    }
    get farVisible() { return this.farShown; }
    set farVisible(v: boolean) {
        if (!this.far || v === this.farShown) return;
        this.farShown = v;
        this.far.setEnabled(v && this.n > 0);
    }

    get impVisible() { return this.impShown; }
    set impVisible(v: boolean) {
        if ((!this.imp && !this.group) || v === this.impShown) return;
        this.impShown = v;
        if (this.group) this.group.show(this, v);
        else this.imp!.setEnabled(v && this.n > 0);
    }
    /** this tile's trees drawn by one shared picture mesh with every other tile of the same shape (see ImpGroup) */
    group: ImpGroup | null = null;
    setImpGroup(g: ImpGroup): void { this.group = g; this.impShown = false; g.add(this); }
    /** the impostor level: `quad` drawn with this tree tile's own instances. `billboard`: it turns to face the camera
     *  (render/impostor.ts), so its bounds are a cube round the square, and off-screen tiles are skipped like any mesh */
    setImpostor(quad: Mesh | null, billboard = false): void {
        this.imp?.dispose();
        this.imp = quad;
        this.impShown = false;
        if (!quad) return;
        quad.thinInstanceSetBuffer("matrix", this.array, 16, false);
        quad.thinInstanceCount = this.n;
        if (billboard) {
            const p = quad.getVerticesData(VertexBuffer.PositionKind)!;
            let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z = 0;
            for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); z = p[i + 2]; }
            const cx = (x0 + x1) / 2, h = (x1 - x0) / 2;
            quad.alwaysSelectAsActiveMesh = false;
            quad.rawBoundingInfo = new BoundingInfo(new Vector3(cx - h, y0, z - h), new Vector3(cx + h, y1, z + h));
            quad.thinInstanceRefreshBoundingInfo(false);
            this.impBounds = true;
        }
        quad.setEnabled(false);
    }
    private impBounds = false;

    setMatrixAt(i: number, m: THREE.Matrix4): void {
        this.array.set(m.elements, i * 16);
    }
    getMatrixAt(i: number, m: THREE.Matrix4): void {
        m.fromArray(this.array, i * 16);
    }
    /** bounding info for frustum culling, from the instances as they are now */
    refreshBounds(): void {
        this.mesh.thinInstanceRefreshBoundingInfo(false);
        if (this.far) this.far.thinInstanceRefreshBoundingInfo(false);
        if (this.imp && this.impBounds) this.imp.thinInstanceRefreshBoundingInfo(false);
    }
    private flush(): void {
        if (this.field) { this.field.dirty = true; return; }
        this.mesh.thinInstanceBufferUpdated("matrix");
        if (this.far) this.far.thinInstanceBufferUpdated("matrix");
        if (this.imp) this.imp.thinInstanceBufferUpdated("matrix");
        if (this.group && this.impShown) this.group.show(this, true);
    }
}

/**
 * One picture mesh (render/impostor.ts) for every tile of one tree shape: a single draw call however many tiles show.
 * Each tile has its own block of the shared instance buffer: its trees' matrices when it shows pictures, zeros (nothing
 * drawn) when not. Blocks are copied only when a tile switches, or when its trees change (felled, shaken, regrown).
 */
export class ImpGroup {
    private arr = new Float32Array(16);
    private at = new Map<Inst, number>();
    private used = 0;
    private shown = 0;
    private dirtyBuf = false;
    constructor(readonly mesh: Mesh) {
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.thinInstanceSetBuffer("matrix", this.arr, 16, false);
        mesh.thinInstanceCount = 0;
        mesh.setEnabled(false);
        mesh.getScene().onBeforeRenderObservable.add(() => {
            if (!this.dirtyBuf) return;
            this.dirtyBuf = false;
            this.mesh.thinInstanceBufferUpdated("matrix");
        });
    }
    add(t: Inst) {
        if (this.at.has(t)) return;
        const need = (this.used + t.cap) * 16;
        if (need > this.arr.length) {
            const a = new Float32Array(Math.max(need, this.arr.length * 2));
            a.set(this.arr);
            this.arr = a;
            this.mesh.thinInstanceSetBuffer("matrix", this.arr, 16, false);
        }
        this.at.set(t, this.used);
        this.used += t.cap;
        this.mesh.thinInstanceCount = this.used;
    }
    show(t: Inst, v: boolean) {
        const o = this.at.get(t);
        if (o === undefined) return;
        if (v) this.arr.set(t.array.subarray(0, t.cap * 16), o * 16);
        else this.arr.fill(0, o * 16, (o + t.cap) * 16);
        this.dirtyBuf = true;
        // (shown tiles counted, so the mesh is off entirely when none are)
        if (v !== this.isShown(t)) { this.flags.set(t, v); this.shown += v ? 1 : -1; this.mesh.setEnabled(this.shown > 0); }
    }
    private flags = new Map<Inst, boolean>();
    private isShown(t: Inst) { return this.flags.get(t) ?? false; }
}

export interface FieldLevel {
    mesh: Mesh;
    /** drawn from where the level before it ends to this far away (m); 0: not at all */
    to: number;
    arr: Float32Array;
    n: number;
    /** the box round the feet of its copies: x, y, z from and to */
    box: Float64Array;
    /** it dissolves into its neighbours (render/lodFade.ts); the distances its copies were last told */
    band: Float32Array | null; from: number; till: number;
}

/**
 * Many copies of one shape spread over the island, drawn as at most one mesh per level of detail (near, far, picture).
 * Which level a copy is in goes by its own distance, not that of a tile of the island it shares with others, so only the
 * few trees really near you are drawn in full, and the whole island's trees of one shape are two or three draw calls
 * where every tile used to be its own. Each level's instance buffer is packed afresh when you have walked `step` metres or
 * turned, or a copy changed (felled, shaken, picked up); copies well outside the view are left out (but for those within
 * `keep` metres: they may cast a shadow into it).
 */
export class LodField {
    private static all: LodField[] = [];
    /** the view the fields are packed for: the camera's place, its direction on the ground and half its width as an angle */
    static readonly view = { x: 0, z: 0, yaw: 0, half: Math.PI };
    readonly levels: FieldLevel[] = [];
    dirty = true;
    private px = 1e9; private pz = 1e9; private cx = 1e9; private cz = 1e9; private yaw = 0; private half = 0;
    /** the planet's horizon it was packed for */
    private far = 0;
    private ridge = -1;
    private size = new Vector3(1, 1, 1);

    /** `src` holds the copies (its own mesh becomes the nearest level); `pad`: about how far a copy reaches from its foot */
    constructor(readonly src: Inst, nearTo: number, private readonly step = 5, private readonly keep = 12, private readonly pad = 8) {
        src.field = this;
        src.mesh.computeWorldMatrix(true);
        const b = src.mesh.getRawBoundingInfo?.() ?? src.mesh.getBoundingInfo(), e = b.boundingBox;
        const r = Math.max(Math.abs(e.minimum.x), Math.abs(e.maximum.x), Math.abs(e.minimum.z), Math.abs(e.maximum.z)) * 1.6;
        this.size.set(r, Math.max(Math.abs(e.minimum.y), Math.abs(e.maximum.y)) * 1.6, r);
        this.level(src.mesh, nearTo);
        LodField.all.push(this);
    }

    /** the next level out: another mesh of the same thing */
    level(mesh: Mesh, to: number): FieldLevel {
        const l: FieldLevel = { mesh, to, arr: new Float32Array(Math.max(1, this.src.cap) * 16), n: 0, box: new Float64Array(6), band: null, from: -1, till: -1 };
        if (fades(mesh.material)) {
            l.band = new Float32Array(Math.max(1, this.src.cap) * 2);
            mesh.thinInstanceSetBuffer(LOD_BAND, l.band, 2, false);
        }
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = false;
        mesh.thinInstanceSetBuffer("matrix", l.arr, 16, false);
        mesh.thinInstanceCount = 0;
        mesh.setEnabled(false);
        if (this.src.mesh.metadata) mesh.metadata = this.src.mesh.metadata;
        this.levels.push(l);
        this.dirty = true;
        return l;
    }
    addFar(name: string, geo: THREE.BufferGeometry, to: number): FieldLevel {
        const m = meshFromThree(name, geo, this.src.mesh.getScene());
        m.material = this.src.mesh.material;
        m.receiveShadows = this.src.mesh.receiveShadows;
        return this.level(m, to);
    }

    /**
     * A lighter shape that throws the nearest level's shadow for it, and is never seen itself (on no layer). A leafy crown right
     * over you covers the whole of the near shadow rings many cards deep: drawn in full it cost more than the picture did.
     */
    shade(name: string, geo: THREE.BufferGeometry): void {
        const m = meshFromThree(name, geo, this.src.mesh.getScene()), near = this.levels[0].mesh;
        m.material = near.material;
        m.isPickable = false;
        m.layerMask = 0;
        m.metadata = { ...(near.metadata as object | null), shade: true };
        m.thinInstanceSetBuffer("matrix", this.levels[0].arr, 16, false);
        m.thinInstanceCount = 0;
        m.setEnabled(false);
        this.shadeMesh = m;
        shades.push(m);
        if (shadowCasters.delete(near)) shadowCasters.add(m);
        this.dirty = true;
    }
    private shadeMesh: Mesh | null = null;

    private bound(l: FieldLevel, m: Mesh): void {
        const b = l.box, s = this.size;
        m.setBoundingInfo(new BoundingInfo(new Vector3(b[0] - s.x, b[1] - s.y, b[2] - s.z), new Vector3(b[3] + s.x, b[4] + s.y, b[5] + s.z), m.computeWorldMatrix(true)));
    }

    /** once a frame, after everything has moved */
    static update(scene: Scene, px: number, pz: number) {
        const cam = scene.activeCamera, v = LodField.view;
        if (cam) LodField.look(cam, scene, v); else v.half = Math.PI;
        for (const f of LodField.all) f.update(px, pz, v);
    }
    private static look(cam: Camera, scene: Scene, v: { x: number; z: number; yaw: number; half: number }) {
        const m = cam.getWorldMatrix().m, s = scene.useRightHandedSystem ? -1 : 1;
        const x = m[8] * s, y = m[9] * s, z = m[10] * s, flat = Math.hypot(x, z);
        v.x = m[12]; v.z = m[14];
        // (a headset: both eyes together, a little more than any of them sees)
        const xr = cam.rigCameras.length > 0, tv = xr ? 1.45 : Math.tan(cam.fov / 2), th = xr ? 1.75 : tv * scene.getEngine().getAspectRatio(cam);
        // (looking up or down, the picture's corners reach further round: past straight down, all the way round)
        const depth = flat - Math.abs(y) * tv;
        v.half = depth < 0.08 ? Math.PI : Math.min(Math.PI, Math.atan2(th, depth) + 0.42);
        v.yaw = Math.atan2(x, z);
    }

    /** has the view turned (or widened) too far for what was packed for that direction and half width?
     *  (packed with 0.42 rad to spare on each side: good until it has moved by most of that) */
    static turned(yaw: number, half: number): boolean {
        const v = LodField.view;
        let dy = Math.abs(v.yaw - yaw);
        if (dy > Math.PI) dy = Math.PI * 2 - dy;
        return half < Math.PI && dy + Math.max(0, v.half - half) > 0.32;
    }

    private update(px: number, pz: number, v: { x: number; z: number; yaw: number; half: number }) {
        const turned = LodField.turned(this.yaw, this.half);
        const far = planetView(), ridge = ridgeVersion();
        if (!this.dirty && ridge === this.ridge && !turned && Math.abs(far - this.far) < 0.03 && Math.hypot(px - this.px, pz - this.pz) < this.step && Math.hypot(v.x - this.cx, v.z - this.cz) < this.step) return;
        this.dirty = false; this.far = far; this.ridge = ridge;
        this.px = px; this.pz = pz; this.cx = v.x; this.cz = v.z; this.yaw = v.yaw; this.half = v.half;
        const A = this.src.array, L = this.levels, n = this.src.visible ? this.src.count : 0;
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), cone = v.half < Math.PI, cos = Math.cos(v.half);
        const ball = planetBent(), top = this.size.y;
        let reach = 0;
        // (a copy near a hand-over is in both levels: they dissolve into each other by its real distance, frame by frame. `slack`:
        //  how far you may go before the next packing)
        const slack = this.step + 1;
        let from = 0;
        for (const l of L) {
            l.n = 0; l.box.fill(1e9, 0, 3); l.box.fill(-1e9, 3);
            if (l.band && (l.from !== from || l.till !== l.to)) {
                for (let i = 0; i < l.band.length; i += 2) { l.band[i] = from; l.band[i + 1] = l.to; }
                l.mesh.thinInstanceBufferUpdated(LOD_BAND);
            }
            l.from = from; l.till = l.to;
            from = Math.max(from, l.to);
            reach = Math.max(reach, l.to + (l.band ? slack : 0));
        }
        for (let i = 0, o = 0; i < n; i++, o += 16) {
            if (A[o + 5] === 0 && A[o] === 0 && A[o + 2] === 0) continue;   // (felled, picked up: scale 0)
            let x = A[o + 12], z = A[o + 14];
            if (ball) { x = nearX(x); z = nearZ(z); }
            const d = Math.hypot(x - px, z - pz);
            if (d >= reach || (ball && overHorizon(d - this.step - 4, A[o + 13] + top))) continue;
            // (nor what a hill hides; what is close is kept, it may throw its shadow over the top)
            if (d > 30 && behindLand(x, z, this.pad, A[o + 13] + top)) continue;
            if (cone && d > this.keep) {
                const ex = x - v.x, ez = z - v.z;
                if (ex * fx + ez * fz < Math.hypot(ex, ez) * cos - this.pad) continue;
            }
            const y = A[o + 13];
            for (let k = 0; k < L.length; k++) {
                const l = L[k];
                if (l.to <= l.from) continue;
                if (l.band ? d >= l.to + slack || d < l.from * LOD_FADE - slack : d >= l.to || d < l.from) continue;
                const q = l.n++ * 16, B = l.arr, b = l.box;
                for (let j = 0; j < 16; j++) B[q + j] = A[o + j];
                if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z; if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
            }
        }
        for (const l of L) {
            l.mesh.thinInstanceCount = l.n;
            const on = l.n > 0;
            if (l.mesh.isEnabled(false) !== on) l.mesh.setEnabled(on);
            if (!on) continue;
            l.mesh.thinInstanceBufferUpdated("matrix");
            this.bound(l, l.mesh);
        }
        const h = this.shadeMesh, near = L[0];
        if (!h) return;
        h.thinInstanceCount = near.n;
        if (h.isEnabled(false) !== near.n > 0) h.setEnabled(near.n > 0);
        if (near.n) { h.thinInstanceBufferUpdated("matrix"); this.bound(near, h); }
    }
}
