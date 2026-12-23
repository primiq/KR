import { type Bone, BoundingInfo, Constants, type Material, Mesh, RawTexture, type Scene, Skeleton, Vector3, VertexBuffer, VertexData } from "@babylonjs/core";
import type * as THREE from "three";
import { dataFromThree } from "./geometry";

/** how many parts one rig mesh can hold: two sizes only, so that there are only two shader variants (a uniform matrix each) */
const SMALL = 15, LARGE = 31;

/**
 * A skeleton whose bone matrices are written straight into its buffer by the mirror. (No Babylon bones are animated: the
 * list only tells the shader how much room to make.) Handed to the shader as uniforms, or with `texture` (a body or a
 * hand of many bones) in a small texture, where the GPU can always take that.
 */
export class PartMatrices extends Skeleton {
    readonly m: Float32Array;
    private tex: RawTexture | null = null;
    constructor(scene: Scene, size: number, texture = false) {
        super("rigParts", "rigParts", scene);
        this.useTextureToStoreBoneMatrices = texture;
        this.m = new Float32Array((size + 1) * 16);
        for (let i = 0; i <= size; i++) this.m[i * 16] = this.m[i * 16 + 5] = this.m[i * 16 + 10] = this.m[i * 16 + 15] = 1;
        this.bones = new Array<Bone>(size).fill({ id: "", name: "" } as Bone);
        // (nothing to look up by name, clone or serialise here)
        scene.removeSkeleton(this);
        if (!this.isUsingTextureForMatrices) return;
        this._textureWidth = (size + 1) * 4; this._textureHeight = 1;
        this.tex = RawTexture.CreateRGBATexture(this.m, this._textureWidth, 1, scene, false, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
    }
    /** the matrices have changed */
    changed(): void { this.tex?.update(this.m); }
    override getTransformMatrixTexture(): RawTexture | null { return this.tex; }
    free(): void { this.tex?.dispose(); this.tex = null; }
    override prepare(): void { /* the matrices are already in place */ }
    override getTransformMatrices(): Float32Array { return this.m; }
}

/**
 * Several rigid three.js meshes that share one material, drawn as one Babylon mesh: every part keeps its own local
 * vertices and is placed by its own matrix in the vertex shader, so a jointed animal (ten moving parts) or a circle of
 * standing stones is one draw call instead of one per part, in every pass (view, sea reflection, each shadow cascade).
 */
export class RigMesh {
    static readonly MAX = LARGE;
    readonly mesh: Mesh;
    private readonly skel: PartMatrices;
    private readonly spheres: Float32Array;
    private dirty = true;
    private readonly lo = new Vector3();
    private readonly hi = new Vector3();
    /** the sphere round everything, for the size cull */
    readonly at: [number, number, number, number] = [0, 0, 0, 0];

    constructor(scene: Scene, readonly parts: THREE.Mesh[], material: Material) {
        const size = parts.length <= SMALL ? SMALL : LARGE;
        const data = parts.map((p) => dataFromThree(p.geometry));
        let nv = 0, ni = 0;
        for (const d of data) { nv += d.positions!.length / 3; ni += d.indices!.length; }
        const vd = new VertexData(), anyCol = data.some((d) => d.colors), anyUv = data.some((d) => d.uvs);
        const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni), bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4);
        const col = anyCol ? new Float32Array(nv * 4).fill(1) : null, uv = anyUv ? new Float32Array(nv * 2) : null;
        this.spheres = new Float32Array(parts.length * 4);
        let v = 0, i = 0;
        data.forEach((d, k) => {
            const n = d.positions!.length / 3;
            pos.set(d.positions!, v * 3); nor.set(d.normals!, v * 3);
            if (col && d.colors) col.set(d.colors, v * 4);
            if (uv && d.uvs) uv.set(d.uvs, v * 2);
            for (let q = 0; q < n; q++) { bi[(v + q) * 4] = k; bw[(v + q) * 4] = 255; }
            const di = d.indices!;
            for (let q = 0; q < di.length; q++) idx[i + q] = di[q] + v;
            v += n; i += di.length;
            const g = parts[k].geometry;
            if (!g.boundingSphere) g.computeBoundingSphere();
            const s = g.boundingSphere!;
            this.spheres.set([s.center.x, s.center.y, s.center.z, Number.isFinite(s.radius) ? s.radius : 1], k * 4);
        });
        vd.positions = pos; vd.normals = nor; vd.indices = idx;
        if (col) vd.colors = col;
        if (uv) vd.uvs = uv;
        const m = this.mesh = new Mesh("mirrorRig", scene);
        vd.applyToMesh(m, false);
        const eng = scene.getEngine(), U8 = VertexBuffer.UNSIGNED_BYTE;
        m.setVerticesBuffer(new VertexBuffer(eng, bi, VertexBuffer.MatricesIndicesKind, { size: 4, type: U8, normalized: false }));
        m.setVerticesBuffer(new VertexBuffer(eng, bw, VertexBuffer.MatricesWeightsKind, { size: 4, type: U8, normalized: true }));
        m.hasVertexAlpha = false;
        m.material = material;
        m.isPickable = false;
        m.receiveShadows = true;
        m.numBoneInfluencers = 1;
        this.skel = new PartMatrices(scene, size);
        m.skeleton = this.skel;
        m.doNotSyncBoundingInfo = true;
        // (parts can be stretched: the shader straightens their normals out, as it does for thin instances)
        m.freezeWorldMatrix();
        m._updateNonUniformScalingState(true);
        m.setEnabled(false);
    }

    /** a part's place this frame (hidden: shrunk to a point) */
    put(k: number, e: ArrayLike<number>, shown: boolean): void {
        const d = this.skel.m, o = k * 16;
        if (shown) {
            if (!this.dirty) for (let q = 0; q < 16; q++) if (d[o + q] !== Math.fround(e[q])) { this.dirty = true; break; }
            if (this.dirty) for (let q = 0; q < 16; q++) d[o + q] = e[q];
        } else if (d[o] !== 0 || d[o + 1] !== 0 || d[o + 2] !== 0 || d[o + 5] !== 0) {
            this.dirty = true;
            for (let q = 0; q < 12; q++) d[o + q] = 0;
            d[o + 12] = e[12]; d[o + 13] = e[13]; d[o + 14] = e[14]; d[o + 15] = 1;
        }
    }

    /** after every part is placed: the box round them (for culling), if anything moved */
    settle(): void {
        if (!this.dirty) return;
        this.dirty = false;
        const d = this.skel.m, sp = this.spheres, lo = this.lo.setAll(Infinity), hi = this.hi.setAll(-Infinity);
        for (let k = 0; k < this.parts.length; k++) {
            const o = k * 16, cx = sp[k * 4], cy = sp[k * 4 + 1], cz = sp[k * 4 + 2];
            const sc = Math.max(d[o] ** 2 + d[o + 1] ** 2 + d[o + 2] ** 2, d[o + 4] ** 2 + d[o + 5] ** 2 + d[o + 6] ** 2, d[o + 8] ** 2 + d[o + 9] ** 2 + d[o + 10] ** 2);
            if (sc === 0) continue;
            const x = d[o] * cx + d[o + 4] * cy + d[o + 8] * cz + d[o + 12], y = d[o + 1] * cx + d[o + 5] * cy + d[o + 9] * cz + d[o + 13], z = d[o + 2] * cx + d[o + 6] * cy + d[o + 10] * cz + d[o + 14];
            const r = sp[k * 4 + 3] * Math.sqrt(sc) + 0.05;
            if (x - r < lo.x) lo.x = x - r; if (y - r < lo.y) lo.y = y - r; if (z - r < lo.z) lo.z = z - r;
            if (x + r > hi.x) hi.x = x + r; if (y + r > hi.y) hi.y = y + r; if (z + r > hi.z) hi.z = z + r;
        }
        if (lo.x > hi.x) { lo.setAll(0); hi.setAll(0); }
        const at = this.at;
        at[0] = (lo.x + hi.x) / 2; at[1] = (lo.y + hi.y) / 2; at[2] = (lo.z + hi.z) / 2; at[3] = Math.hypot(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z) / 2;
        const bi = this.mesh.getBoundingInfo();
        // (in place: a walking animal must not make a new bounding box every frame)
        if (this.made) bi.reConstruct(lo, hi); else { this.made = true; this.mesh.setBoundingInfo(new BoundingInfo(lo, hi)); }
    }
    private made = false;

    dispose(): void { this.mesh.dispose(false, false); this.skel.free(); }
}

/**
 * A skinned three.js mesh (a hand, Bora's body and clothes) bent by its bones on the GPU: only the bones' matrices go up
 * when they move, not every vertex.
 */
export function skinnedMesh(name: string, g: THREE.BufferGeometry, bones: number, scene: Scene): { mesh: Mesh; skel: PartMatrices } {
    const mesh = new Mesh(name, scene);
    dataFromThree(g).applyToMesh(mesh, false);
    mesh.hasVertexAlpha = false;
    const si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight"), n = si.count;
    const bi = bones < 256 ? new Uint8Array(n * 4) : new Uint16Array(n * 4), bw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { bi[i * 4 + k] = si.getComponent(i, k); bw[i * 4 + k] = sw.getComponent(i, k); }
    const eng = scene.getEngine();
    mesh.setVerticesBuffer(new VertexBuffer(eng, bi, VertexBuffer.MatricesIndicesKind, { size: 4, type: bones < 256 ? VertexBuffer.UNSIGNED_BYTE : VertexBuffer.UNSIGNED_SHORT, normalized: false }));
    mesh.setVerticesBuffer(new VertexBuffer(eng, bw, VertexBuffer.MatricesWeightsKind, { size: 4 }));
    mesh.numBoneInfluencers = 4;
    const skel = new PartMatrices(scene, bones, true);
    mesh.skeleton = skel;
    return { mesh, skel };
}
