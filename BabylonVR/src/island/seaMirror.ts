import { type AbstractMesh, Color4, Constants, Frustum, Matrix, Mesh, MirrorTexture, Plane, type Scene, VertexBuffer, VertexData } from "@babylonjs/core";

/** what is known about a mesh: `skip` never reflected, `ok` worth drawing at the moment, `far` its lighter copy */
interface Verdict { skip: boolean; ok: boolean; far: AbstractMesh | null; next: number }

/** kinds with a lighter copy of the geometry for the distance (vegetation.ts names it "..._far") */
const HAS_FAR = /^(palm|jungle|bush|berry|berryBare|boulder|ore)\d/;

/**
 * The picture the sea mirrors. Waves blur it, so it needs far less than the view itself: things that would be a few pixels
 * in it are left out, trees and rocks are drawn with the lighter shapes they have for the distance, the ground with a
 * coarser one of its own (`setGround`), and nothing that is wholly under the water.
 */
export class SeaMirror {
    readonly texture: MirrorTexture;
    /** the view the picture was taken from: the sea looks things up in it through this, so it need not be redrawn each frame */
    readonly viewProjection = new Matrix();
    /** false until it has been drawn once */
    drawn = false;
    private readonly verdicts = new Map<AbstractMesh, Verdict>();
    private readonly lent: AbstractMesh[] = [];
    private frame = 0;
    private lvl = 0;
    private ground: { mesh: Mesh; tiles: Mesh[]; seen: unknown[] }[] = [];
    private groundN = 0;

    /** `smallest`: the least size (radius over distance) worth reflecting; `skip`: never reflected */
    constructor(private readonly scene: Scene, sea: AbstractMesh, ratio: number, refreshRate: number, private readonly smallest: number, private readonly skip: (m: AbstractMesh) => boolean) {
        const mt = this.texture = new MirrorTexture("oceanReflection", { ratio }, scene, false, Constants.TEXTURETYPE_HALF_FLOAT);
        this.level = 0;
        mt.refreshRate = refreshRate;
        // The list: every mesh but the sea, kept up to date as meshes come and go. (Not Babylon's renderListPredicate: with
        // one, it empties and refills the list every frame, and an emptied list marks every material in the scene as
        // needing its lights worked out again, so every material was re-prepared every frame: a large share of the CPU.)
        const list: AbstractMesh[] = scene.meshes.filter((m) => m !== sea);
        mt.renderList = list;
        scene.onNewMeshAddedObservable.add((m) => { if (m !== sea) list.push(m); });
        scene.onMeshRemovedObservable.add((m) => { const i = list.indexOf(m); if (i >= 0) list.splice(i, 1); this.verdicts.delete(m); });
        // (what the mirrored view can see of it, and is worth drawing)
        const out: AbstractMesh[] = [], planes = Frustum.GetPlanes(scene.getTransformMatrix());
        mt.getCustomRenderList = (_pass, l, len) => {
            Frustum.GetPlanesToRef(scene.getTransformMatrix(), planes);
            out.length = 0;
            this.giveBack();
            if (!l) return null;
            this.followGround();
            for (let i = 0; i < len; i++) {
                const m = l[i] as AbstractMesh;
                if (!m.isEnabled() || !m.isVisible || !(m.alwaysSelectAsActiveMesh || m.isInFrustum(planes))) continue;
                const p = this.pick(m);
                if (p) out.push(p);
            }
            for (const m of this.lent) m.setEnabled(true);
            return out;
        };
        mt.clearColor = new Color4(0, 0, 0, 1);
        // (Babylon works out the camera's projection before it binds this texture, from the shape of whatever was drawn to last:
        //  after a square shadow map the mirror picture held only the middle of the screen, with an edge you could see in the sea)
        mt.onBeforeBindObservable.add(() => scene.getEngine().restoreDefaultFramebuffer());
        mt.onBeforeRenderObservable.add(() => {
            const cam = scene.activeCamera; if (!cam) return;
            cam.getViewMatrix().multiplyToRef(scene.getProjectionMatrix(), this.viewProjection);
            this.frame++;
        });
        mt.onAfterRenderObservable.add(() => {
            this.drawn = true;
            this.giveBack();
        });
        scene.customRenderTargets.push(mt);
    }

    /** the lighter copies go back to being hidden */
    private giveBack() {
        for (const m of this.lent) m.setEnabled(false);
        this.lent.length = 0;
    }

    set level(y: number) { this.lvl = y; this.texture.mirrorPlane = new Plane(0, -1, 0, y - 0.05); }

    /** drawn or paused (not drawn at all) */
    set active(on: boolean) {
        const list = this.scene.customRenderTargets, i = list.indexOf(this.texture);
        if (on && i < 0) { list.push(this.texture); this.texture.resetRefreshCounter(); this.drawn = false; } else if (!on && i >= 0) list.splice(i, 1);
    }

    /**
     * A coarser copy of the ground's tiles for the picture only: every `stride`-th point, four tiles to a mesh, without the
     * parts that are all sea bed. (No camera sees layer 0.) Kept the same as the ground when that is dug or levelled.
     */
    setGround(tiles: Mesh[], perSide: number, stride: number) {
        const G = 2;
        for (let gj = 0; gj < perSide; gj += G) for (let gi = 0; gi < perSide; gi += G) {
            const own: Mesh[] = [];
            for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const t = tiles[(gj + j) * perSide + gi + i]; if (t && t.getBoundingInfo().boundingBox.maximumWorld.y > 0) own.push(t); }
            if (!own.length) continue;
            const pos: number[] = [], nor: number[] = [], uv: number[] = [], rocky: number[] = [], idx: number[] = [];
            const seen: unknown[] = [];
            for (const t of own) {
                const P = t.getVerticesData(VertexBuffer.PositionKind)!, N = t.getVerticesData(VertexBuffer.NormalKind)!, U = t.getVerticesData(VertexBuffer.UVKind)!, K = t.getVerticesData("rocky")!;
                const n1 = Math.round(Math.sqrt(P.length / 3)), m1 = (n1 - 1) / stride + 1, b = pos.length / 3;
                for (let j = 0; j < n1; j += stride) for (let i = 0; i < n1; i += stride) {
                    const k = j * n1 + i;
                    pos.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); nor.push(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]); uv.push(U[k * 2], U[k * 2 + 1]); rocky.push(K[k]);
                }
                for (let j = 0; j + 1 < m1; j++) for (let i = 0; i + 1 < m1; i++) { const a = b + j * m1 + i; idx.push(a, a + 1, a + m1, a + 1, a + m1 + 1, a + m1); }
                seen.push(P);
            }
            const mesh = new Mesh("groundMirror", this.scene), vd = new VertexData();
            vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = idx;
            vd.applyToMesh(mesh, true);
            mesh.setVerticesData("rocky", rocky, false, 1);
            mesh.material = own[0].material;
            mesh.receiveShadows = own[0].receiveShadows;
            mesh.isPickable = false;
            mesh.layerMask = 0;
            mesh.freezeWorldMatrix();
            this.ground.push({ mesh, tiles: own, seen });
        }
        this.stride = stride;
        for (const t of tiles) this.verdicts.set(t, { skip: true, ok: false, far: null, next: 0 });
    }
    private stride = 1;

    /** one tile group a call: has its ground been changed since? */
    private followGround() {
        const g = this.ground[this.groundN = (this.groundN + 1) % Math.max(1, this.ground.length)];
        if (!g) return;
        let o = 0, changed = false;
        const data = g.tiles.map((t) => t.getVerticesData(VertexBuffer.PositionKind)!);
        data.forEach((P, i) => { if (P !== g.seen[i]) { changed = true; g.seen[i] = P; } });
        if (!changed) return;
        const pos: number[] = [], nor: number[] = [];
        g.tiles.forEach((t, q) => {
            const P = data[q], N = t.getVerticesData(VertexBuffer.NormalKind)!, n1 = Math.round(Math.sqrt(P.length / 3));
            for (let j = 0; j < n1; j += this.stride) for (let i = 0; i < n1; i += this.stride) { const k = (j * n1 + i) * 3; for (let c = 0; c < 3; c++) { pos[o] = P[k + c]; nor[o++] = N[k + c]; } }
        });
        g.mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
        g.mesh.updateVerticesData(VertexBuffer.NormalKind, nor);
        g.mesh.refreshBoundingInfo();
    }

    /** what to draw for a mesh: itself, its lighter copy, or nothing */
    private pick(m: AbstractMesh): AbstractMesh | null {
        let v = this.verdicts.get(m);
        if (!v) {
            v = { skip: this.skip(m), ok: false, far: null, next: 0 };
            if (!v.skip && HAS_FAR.test(m.name) && !/_(far|imp)$/.test(m.name)) v.far = this.scene.getMeshByName(`${m.name}_far`);
            this.verdicts.set(m, v);
        }
        if (v.skip) return null;
        // (looked at again a few times a second, not every time: sizes and distances change slowly)
        if (this.frame >= v.next) { v.next = this.frame + 8 + (m.uniqueId % 8); v.ok = this.worth(m); }
        if (!v.ok) return null;
        // (only where the lighter copy holds the very same plants, tile by tile on the islets: the island's fields give each level
        //  of detail its own plants, and an empty one drawn on its own would put a stray tree at the middle of the map)
        const f = v.far as Mesh | null;
        if (f && !f.isDisposed() && !f.isEnabled() && f.thinInstanceCount > 0 && f.thinInstanceCount === (m as Mesh).thinInstanceCount) { this.lent.push(f); return f; }
        return m;
    }

    private worth(m: AbstractMesh): boolean {
        if (m.infiniteDistance || m.layerMask === 0) return true;
        const bi = m.getBoundingInfo(), lo = bi.boundingBox.minimumWorld, hi = bi.boundingBox.maximumWorld;
        if (hi.y < this.lvl - 0.1) return false;
        // (a very detailed thing low over the water: the glass slide's hundreds of rings and posts, only dark lines in the waves)
        const ex = (m as Mesh).geometry?.extend;
        if (ex && m.getTotalIndices() > 60000 && ex.maximum.y - ex.minimum.y < 15) return false;
        const e = this.scene.activeCamera!.globalPosition;
        const d = Math.hypot(Math.max(lo.x - e.x, 0, e.x - hi.x), Math.max(lo.y - e.y, 0, e.y - hi.y), Math.max(lo.z - e.z, 0, e.z - hi.z));
        let r = bi.boundingSphere.radiusWorld;
        // (many copies in one mesh: the size of one of them, not of the whole field)
        const g = (m as Mesh).geometry;
        if ((m as Mesh).hasThinInstances && g?.extend) {
            const a = g.extend.minimum, b = g.extend.maximum, k = (m as unknown as { _thinInstanceDataStorage?: { matrixData?: Float32Array | null } })._thinInstanceDataStorage?.matrixData;
            let s = 1;
            if (k) for (let i = 0; i < k.length; i += 16) { const q = Math.max(Math.hypot(k[i], k[i + 1], k[i + 2]), Math.hypot(k[i + 4], k[i + 5], k[i + 6])); if (q > 0) { s = q; break; } }
            r = 0.5 * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * s;
        }
        return r > d * this.smallest;
    }
}
