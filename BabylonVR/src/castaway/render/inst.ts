import { BoundingInfo, type Material, type Mesh, type Scene, Vector3, VertexBuffer } from "@babylonjs/core";
import type * as THREE from "three";
import { meshFromThree } from "./geometry";

const dirty = new Set<Inst>();
let hooked: Scene | null = null;

/** Every mesh that should cast shadows registers here; the sun's shadow generator picks them up. */
export const shadowCasters = new Set<Mesh>();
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
