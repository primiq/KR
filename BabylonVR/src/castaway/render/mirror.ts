import { BoundingInfo, Color3, Constants, DynamicTexture, Material, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, type Scene, StandardMaterial, Vector3 } from "@babylonjs/core";
import * as THREE from "three";
import { meshFromThree } from "./geometry";
import { VColorGlowPlugin } from "./vcGlow";
import { dressSkin } from "./skin";
import { dressGrain, type Grain } from "./grain";
import { shadowCasters, shadowEpoch } from "./inst";
import { type PartMatrices, RigMesh, skinnedMesh } from "./rig";

/** how many lights every lit material makes room for (8; 5 in a headset, where each one is a cost on every pixel) */
export const lightRoom = { n: 8 };

export interface MirrorOptions {
    /** a Babylon material for a three material (null: the default translation) */
    custom?: (m: THREE.Material) => Material | null;
    /** merged into every Babylon mesh's metadata (e.g. { keepUnderground: true }) */
    tag?: Record<string, unknown>;
    /** draw into this Babylon rendering group (1: over the world, with its own depth: the first-person hands) */
    group?: number;
    /** a Babylon layer mask for every mesh (e.g. one no camera sees, for a copy only a mirror draws) */
    layerMask?: number;
}

/** a soft round glow, for sprites that have no texture (cave crystal halos) */
const haloCanvas = new Map<string, HTMLCanvasElement>();
function softDot(col: THREE.Color) {
    const key = col.getHexString();
    let c = haloCanvas.get(key);
    if (c) return c;
    c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    const r = Math.round(col.r * 255), gg = Math.round(col.g * 255), b = Math.round(col.b * 255);
    for (let i = 0; i <= 8; i++) { const t = i / 8, a = Math.pow(Math.max(0, 1 - t), 2); gr.addColorStop(t, `rgba(${r},${gg},${b},${a.toFixed(3)})`); }
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    haloCanvas.set(key, c);
    return c;
}

/** `bones`: the bone matrices it was last skinned with */
interface SkinView { mesh: Mesh; skel: PartMatrices; seen: number; bones: Float32Array }
const _bone = new THREE.Matrix4(), _place = new Matrix(), _lo = new Vector3(), _hi = new Vector3();

/** `last`: how many instances it drew last frame; `dirty`: something moved, appeared or changed colour since */
interface Bucket { key: string; sphere: [number, number, number, number]; mesh: Mesh; data: Float32Array; cap: number; n: number; col: Float32Array | null; last: number; dirty: boolean; boxed?: boolean }

/** a matrix into a bucket's buffer, noting whether it changed (most of the world stands still: no upload then) */
function putMatrix(b: Bucket, src: number[]) {
    const d = b.data, o = b.n * 16;
    // (three's matrices are doubles, the buffer floats: compare what would be stored)
    if (!b.dirty) for (let k = 0; k < 16; k++) if (d[o + k] !== Math.fround(src[k])) { b.dirty = true; break; }
    if (b.dirty) d.set(src, o);
}
function putColour(b: Bucket, r: number, g: number, bl: number, a: number) {
    const c = b.col!, o = b.n * 4;
    if (c[o] !== Math.fround(r) || c[o + 1] !== Math.fround(g) || c[o + 2] !== Math.fround(bl) || c[o + 3] !== Math.fround(a)) { b.dirty = true; c[o] = r; c[o + 1] = g; c[o + 2] = bl; c[o + 3] = a; }
}

/**
 * A three.js group marked `userData.rig`: its opaque meshes are joined into one Babylon mesh per material (render/rig.ts),
 * each still moving by itself. `list`: every plain mesh under the group in order, to notice when parts come or go.
 */
interface RigView { list: THREE.Mesh[]; geos: THREE.BufferGeometry[]; mats: THREE.Material[]; at: ({ r: RigMesh; k: number } | null)[]; rigs: RigMesh[]; seen: number }

/** smaller than this many pixels (its radius) on the screen, a thing far off is not drawn: it could not be seen */
const TINY_PX = 0.6;

const _im = new THREE.Matrix4(), _wm = new THREE.Matrix4();
interface SpriteView { plane: Mesh; mat: StandardMaterial; tex: DynamicTexture; version: number; seen: number }

/**
 * Draws a three.js scene graph (Castaway's animal and player rigs, animated by its own code) with Babylon. Every frame
 * the visible three meshes' world matrices are written into one thin-instanced Babylon mesh per geometry + material,
 * so a whole herd of jointed creatures costs a handful of draw calls (three's matrix layout is Babylon's). Materials
 * are translated once: vertex-coloured bodies, flat-coloured / additive basics, canvas-textured plates. three.js
 * sprites (name tags, health bars, chat bubbles) become billboard planes that follow their canvases.
 */
export class ThreeMirror {
    private buckets = new Map<string, Bucket>();
    private mats = new Map<THREE.Material, Material>();
    private sprites = new Map<THREE.Sprite, SpriteView>();
    private skins = new Map<THREE.SkinnedMesh, SkinView>();
    private memo = new WeakMap<THREE.Object3D, { g: THREE.BufferGeometry; m: THREE.Material; b: Bucket }>();
    private liveMats: { m: THREE.MeshStandardMaterial; p: PBRMaterial }[] = [];
    /** basic (unlit) materials whose colour changes (a placing preview's green or red): followed every frame */
    private liveBasic: { m: THREE.MeshBasicMaterial; s: StandardMaterial }[] = [];
    private live: { map: THREE.Texture; tex: DynamicTexture; version: number }[] = [];
    private rigs = new Map<THREE.Object3D, RigView>();
    /** the one material of every plain vertex-coloured body (it is the same for all of them) */
    private body: PBRMaterial | null = null;
    private frame = 0;
    /** the eye this frame, and how small (radius over distance, squared) is too small to see */
    private ex = 0; private ey = 0; private ez = 0; private tiny2 = 0;
    private ids = new WeakMap<object, number>();
    private nextId = 1;

    constructor(
        private readonly scene: Scene,
        private readonly root: THREE.Object3D,
        private readonly fallback: Material | null,
        private readonly shadows: boolean,
        private readonly opts: MirrorOptions = {},
    ) {}

    private id(o: object) {
        let i = this.ids.get(o);
        if (!i) { i = this.nextId++; this.ids.set(o, i); }
        return i;
    }

    private material(m: THREE.Material): Material {
        let b = this.mats.get(m);
        if (b) return b;
        const c0 = this.opts.custom?.(m);
        if (c0) { this.mats.set(m, c0); return c0; }
        const anyM = m as THREE.MeshBasicMaterial & THREE.MeshStandardMaterial;
        const map = anyM.map as THREE.CanvasTexture | null | undefined;
        if (m.name === "body" || m.name === "animal" || (!map && m.type === "MeshBasicMaterial" && anyM.vertexColors)) {
            b = this.fallback ?? (this.body ??= (() => {
                const p = new PBRMaterial(`mirror_${m.name}`, this.scene); p.maxSimultaneousLights = lightRoom.n;
                p.albedoColor = Color3.White();
                p.roughness = 0.84;
                p.metallic = 0;
                return p;
            })());
        } else if (map && (map as THREE.CanvasTexture).image) {
            const p = new PBRMaterial(`mirror_tex${this.id(m)}`, this.scene); p.maxSimultaneousLights = lightRoom.n;
            const img = map.image as HTMLCanvasElement | ImageBitmap | HTMLImageElement;
            // (a canvas made once, a recoloured texture say, is just an image: not watched for changes, no glow)
            const isCanvas = typeof HTMLCanvasElement !== "undefined" && img instanceof HTMLCanvasElement && !map.userData.still;
            // (a decoded image, e.g. from a .glb: copied onto a canvas once)
            let cv: HTMLCanvasElement;
            if (isCanvas) cv = img as HTMLCanvasElement;
            else {
                cv = document.createElement("canvas");
                const el = img as HTMLImageElement;
                const loading = typeof HTMLImageElement !== "undefined" && el instanceof HTMLImageElement && !el.complete;
                cv.width = loading ? 2 : img.width; cv.height = loading ? 2 : img.height;
                if (!loading) cv.getContext("2d")!.drawImage(img as CanvasImageSource, 0, 0);
                // (a texture still loading, a photo say: drawn and uploaded once it arrives)
                else el.addEventListener("load", () => { cv.width = el.width; cv.height = el.height; cv.getContext("2d")!.drawImage(el, 0, 0); this.mats.get(m)?.getActiveTextures().forEach((tx) => (tx as DynamicTexture).update?.(map.flipY !== false)); }, { once: true });
            }
            const t = new DynamicTexture("mirrorCanvas", cv, { scene: this.scene, invertY: map.flipY !== false } as never);
            t.update(map.flipY !== false);
            t.wrapU = t.wrapV = 1;
            // a canvas that keeps changing (the warp level's screen, a picture): re-uploaded when three's version moves on
            if (isCanvas) this.live.push({ map, tex: t, version: map.version });
            if (m.type === "MeshBasicMaterial") {
                // unlit: the canvas as it is
                const u = new StandardMaterial(`mirror_screen${this.id(m)}`, this.scene); u.maxSimultaneousLights = lightRoom.n;
                u.disableLighting = true;
                u.emissiveTexture = t;
                u.backFaceCulling = m.side !== THREE.DoubleSide;
                if (!m.depthTest) { u.depthFunction = Constants.ALWAYS; u.disableDepthWrite = true; }
                if (map.magFilter === THREE.NearestFilter) t.updateSamplingMode(1);
                p.dispose();
                this.mats.set(m, u);
                return u;
            }
            p.albedoTexture = t;
            // (a tint over the texture: Bora's eyebrows take his hair colour)
            if ((anyM as THREE.MeshStandardMaterial).color) { const c = anyM.color; p.albedoColor = new Color3(c.r, c.g, c.b); }
            // (and a glow through the same texture: Bora's first-person arms light themselves a little, less at night)
            if ((anyM as THREE.MeshStandardMaterial).emissiveMap) {
                p.emissiveTexture = t; const e = anyM.emissive, k = anyM.emissiveIntensity ?? 1; p.emissiveColor = new Color3(e.r * k, e.g * k, e.b * k);
                if (m.userData.liveEmissive) this.liveMats.push({ m: anyM, p });
            }
            if (isCanvas) { p.emissiveTexture = t; p.emissiveColor = new Color3(0.3, 0.3, 0.3); }
            p.roughness = (anyM as THREE.MeshStandardMaterial).roughness ?? 0.8;
            p.metallic = 0;
            p.backFaceCulling = m.side !== THREE.DoubleSide;
            if (m.alphaTest > 0) { t.hasAlpha = true; p.useAlphaFromAlbedoTexture = true; p.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; p.alphaCutOff = m.alphaTest; }
            b = p;
        } else if (m.type === "MeshStandardMaterial" || m.type === "MeshPhysicalMaterial") {
            const p = new PBRMaterial(`mirror_std${this.id(m)}`, this.scene); p.maxSimultaneousLights = lightRoom.n;
            const c = anyM.color, e = anyM.emissive;
            p.albedoColor = new Color3(c.r, c.g, c.b);
            p.emissiveColor = new Color3(e.r, e.g, e.b);
            p.roughness = anyM.roughness;
            p.metallic = anyM.metalness;
            p.backFaceCulling = m.side !== THREE.DoubleSide;
            if (m.side === THREE.DoubleSide) p.twoSidedLighting = true;
            if (m.transparent || m.opacity < 1) {
                p.alpha = m.opacity;
                p.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
                if (!m.depthWrite) p.disableDepthWrite = true;
                // (a see-through figure: its own far side does not show through it)
                if (m.userData.prepass) { p.needDepthPrePass = true; p.forceDepthWrite = true; }
            }
            if (m.polygonOffset) p.zOffset = m.polygonOffsetFactor;
            // glow from the vertex colours; emissive / opacity that the game changes over time (a town's windows at night)
            if (m.userData.vcGlow) new VColorGlowPlugin(p, m.userData.vcGlow);
            if (m.userData.skin) dressSkin(p);
            if (m.userData.grain) dressGrain(p, m.userData.grain as Grain);
            if (m.userData.liveEmissive) this.liveMats.push({ m: anyM, p });
            b = p;
        } else {
            const s = new StandardMaterial(`mirror_basic${this.id(m)}`, this.scene); s.maxSimultaneousLights = lightRoom.n;
            s.disableLighting = true;
            const c = anyM.color ?? new THREE.Color(1, 1, 1);
            s.emissiveColor = new Color3(c.r, c.g, c.b).toGammaSpace();
            if (m.userData.liveColor) this.liveBasic.push({ m: anyM, s });
            s.backFaceCulling = m.side !== THREE.DoubleSide;
            // depth only (a boat's hull lid keeps the sea out of it): drawn with the opaque world, before the water
            if (!m.colorWrite) { s.disableColorWrite = true; s.backFaceCulling = false; }
            // (glowing things deep in the sea: seen through the dark water from afar)
            if ((m as THREE.MeshBasicMaterial).fog === false) s.fogEnabled = false;
            if (m.transparent || m.opacity < 1) {
                s.alpha = m.opacity;
                s.disableDepthWrite = true;
                if (m.blending === THREE.AdditiveBlending) s.alphaMode = Constants.ALPHA_ADD;
            }
            b = s;
        }
        this.mats.set(m, b);
        return b;
    }

    /** the tags, drawing group and layer every mesh of this mirror gets */
    private dress(mesh: Mesh, src?: THREE.Object3D) {
        if (this.opts.tag) mesh.metadata = { ...this.opts.tag };
        if (this.opts.group) mesh.renderingGroupId = this.opts.group;
        if (this.opts.layerMask !== undefined) mesh.layerMask = this.opts.layerMask;
        // a three.js group can tag the Babylon meshes drawn for it (userData.babylonTag): the sky room's mirror uses this
        for (let o: THREE.Object3D | null = src ?? null; o; o = o.parent) if (o.userData.babylonTag) { mesh.metadata = { ...(mesh.metadata ?? {}), ...o.userData.babylonTag }; break; }
    }

    private bucket(g: THREE.BufferGeometry, m: THREE.Material, src?: THREE.Object3D): Bucket {
        // (remembered per three mesh: building the key string for every mesh every frame added up. Not in its userData:
        //  three copies that through JSON when an object is cloned)
        const memo = src ? this.memo.get(src) : undefined;
        if (memo && memo.g === g && memo.m === m && this.buckets.get(memo.b.key) === memo.b) return memo.b;
        const key = `${this.id(g)}:${this.id(m)}`;
        let b = this.buckets.get(key);
        if (b && src) this.memo.set(src, { g, m, b });
        if (!b) {
            const mesh = meshFromThree("mirror", g, this.scene);
            mesh.material = this.material(m);
            mesh.isPickable = false;
            mesh.receiveShadows = true;
            this.dress(mesh, src);
            // (culled like any other mesh: its bounds are worked out from its instances whenever they change, in sync())
            const lit = !(mesh.material instanceof StandardMaterial);
            if (this.shadows && lit) shadowCasters.add(mesh);
            const cap = 8;
            const data = new Float32Array(cap * 16);
            mesh.thinInstanceSetBuffer("matrix", data, 16, false);
            mesh.thinInstanceCount = 0;
            mesh.setEnabled(false);
            // (its geometry's bounding sphere, for culling: the Babylon mesh's own is computed from its instances)
            if (!g.boundingSphere) g.computeBoundingSphere();
            const gs = g.boundingSphere!;
            const sphere: [number, number, number, number] = [gs.center.x, gs.center.y, gs.center.z, Number.isFinite(gs.radius) ? gs.radius : 1];
            b = { key, sphere, mesh, data, cap, n: 0, col: null, last: -1, dirty: true };
            mesh.doNotSyncBoundingInfo = true;
            this.buckets.set(key, b);
            // the three geometry went away (a cave chunk dropped, a rig rebuilt): free its Babylon copy too
            g.addEventListener("dispose", () => { const q = this.buckets.get(key); if (!q) return; shadowCasters.delete(q.mesh); q.mesh.dispose(false, false); this.buckets.delete(key); });
        }
        if (src) this.memo.set(src, { g, m, b });
        return b;
    }

    /** a skinned mesh (a hand, Bora, Mario): bent by its bones in the vertex shader, only their matrices go up when they move */
    private skin(m: THREE.SkinnedMesh) {
        let v = this.skins.get(m);
        m.skeleton.update();
        const bm = m.skeleton.boneMatrices!, nb = m.skeleton.bones.length;
        if (v && v.bones.length !== bm.length) { shadowCasters.delete(v.mesh); v.mesh.dispose(false, false); v.skel.free(); v = undefined; }
        if (!v) {
            const { mesh, skel } = skinnedMesh("mirrorSkin", m.geometry, nb, this.scene);
            mesh.material = this.material(Array.isArray(m.material) ? m.material[0] : m.material);
            mesh.isPickable = false;
            mesh.receiveShadows = true;
            this.dress(mesh);
            if (this.shadows) shadowCasters.add(mesh);
            mesh.rotationQuaternion = new Quaternion();
            // (your own hands are always in view; a body is culled by the box round its bones)
            if (this.opts.group) mesh.alwaysSelectAsActiveMesh = true;
            else mesh.doNotSyncBoundingInfo = true;
            v = { mesh, skel, seen: 0, bones: new Float32Array(bm.length).fill(NaN) };
            this.skins.set(m, v);
        }
        const last = v.bones;
        let moved = false;
        for (let k = 0; k < bm.length; k++) if (bm[k] !== last[k]) { moved = true; break; }
        if (moved) {
            last.set(bm);
            const out = v.skel.m;
            for (let i = 0; i < nb; i++) {
                _bone.fromArray(bm, i * 16).multiply(m.bindMatrix).premultiply(m.bindMatrixInverse).toArray(out, i * 16);
            }
            v.skel.changed();
            if (!this.opts.group) {
                // (the skin lies within half a metre or so of the joints)
                const lo = _lo.setAll(Infinity), hi = _hi.setAll(-Infinity);
                for (const b of m.skeleton.bones) {
                    const e = b.matrixWorld.elements, x = e[12], y = e[13], z = e[14];
                    if (x < lo.x) lo.x = x; if (y < lo.y) lo.y = y; if (z < lo.z) lo.z = z;
                    if (x > hi.x) hi.x = x; if (y > hi.y) hi.y = y; if (z > hi.z) hi.z = z;
                }
                lo.addInPlaceFromFloats(-0.6, -0.6, -0.6); hi.addInPlaceFromFloats(0.6, 0.6, 0.6);
                v.mesh.getBoundingInfo().reConstruct(lo, hi);
            }
        }
        Matrix.FromArrayToRef(m.matrixWorld.elements, 0, _place);
        _place.decompose(v.mesh.scaling, v.mesh.rotationQuaternion!, v.mesh.position);
        if (!v.mesh.isEnabled(false)) v.mesh.setEnabled(true);
        v.seen = this.frame;
    }

    /**
     * The box round all of a bucket's instances (its geometry's bounding sphere, moved and scaled by each one), so it is
     * culled like any other mesh. (Babylon's own thinInstanceRefreshBoundingInfo upset the rest of the scene here.)
     */
    private bound(b: Bucket) {
        const [cx, cy, cz, r] = b.sphere, d = b.data;
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let i = 0; i < b.n; i++) {
            const o = i * 16;
            const wx = d[o] * cx + d[o + 4] * cy + d[o + 8] * cz + d[o + 12], wy = d[o + 1] * cx + d[o + 5] * cy + d[o + 9] * cz + d[o + 13], wz = d[o + 2] * cx + d[o + 6] * cy + d[o + 10] * cz + d[o + 14];
            const sc = Math.sqrt(Math.max(d[o] ** 2 + d[o + 1] ** 2 + d[o + 2] ** 2, d[o + 4] ** 2 + d[o + 5] ** 2 + d[o + 6] ** 2, d[o + 8] ** 2 + d[o + 9] ** 2 + d[o + 10] ** 2));
            const rr = r * sc + 0.05;
            if (wx - rr < x0) x0 = wx - rr; if (wy - rr < y0) y0 = wy - rr; if (wz - rr < z0) z0 = wz - rr;
            if (wx + rr > x1) x1 = wx + rr; if (wy + rr > y1) y1 = wy + rr; if (wz + rr > z1) z1 = wz + rr;
        }
        _lo.set(x0, y0, z0); _hi.set(x1, y1, z1);
        // (in place: things that move every frame must not leave a bounding box behind each time)
        if (b.boxed) b.mesh.getBoundingInfo().reConstruct(_lo, _hi); else { b.boxed = true; b.mesh.setBoundingInfo(new BoundingInfo(_lo, _hi)); }
    }

    private grow(b: Bucket) {
        if (b.n < b.cap) return;
        b.cap *= 2;
        const d = new Float32Array(b.cap * 16);
        d.set(b.data);
        b.data = d;
        b.mesh.thinInstanceSetBuffer("matrix", d, 16, false);
        if (b.col) { const c = new Float32Array(b.cap * 4); c.set(b.col); b.col = c; b.mesh.thinInstanceSetBuffer("color", c, 4, false); }
        // (a new buffer resets the instance count to its size: set it again)
        b.last = -1; b.dirty = true;
    }

    /** this bucket draws an instanced mesh with colours or a fade: give it a per-instance colour buffer */
    private colours(b: Bucket) {
        b.col = new Float32Array(b.cap * 4).fill(1);
        b.mesh.thinInstanceSetBuffer("color", b.col, 4, false);
        b.last = -1; b.dirty = true;
    }

    private sprite(s: THREE.Sprite) {
        let v = this.sprites.get(s);
        const mat = s.material as THREE.SpriteMaterial;
        const map = mat.map as THREE.CanvasTexture | null;
        if (!v) {
            const img = (map?.image as HTMLCanvasElement | undefined) ?? softDot(mat.color ?? new THREE.Color(1, 1, 1));
            const plane = MeshBuilder.CreatePlane("mirrorSprite", { size: 1 }, this.scene);
            plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
            plane.isPickable = false;
            plane.renderingGroupId = 1;
            if (this.opts.tag) plane.metadata = { ...this.opts.tag };
            if (this.opts.group) plane.renderingGroupId = this.opts.group;
            if (this.opts.layerMask !== undefined) plane.layerMask = this.opts.layerMask;
            // (`solid`: a card standing in the world, hidden by what is in front of it, with a depth of its own, so that the lens
            //  keeps it as sharp as what it hangs over. The others lie over the picture)
            const solid = !!s.userData.solid; if (solid) plane.renderingGroupId = 0;
            const tex = new DynamicTexture("mirrorSpriteTex", img, this.scene, solid);
            if (solid) tex.anisotropicFilteringLevel = 4;
            tex.hasAlpha = true;
            tex.update();
            const sm = new StandardMaterial("mirrorSpriteMat", this.scene);
            sm.disableLighting = true;
            if (solid) { sm.diffuseTexture = tex; sm.useAlphaFromDiffuseTexture = true; sm.specularColor.set(0, 0, 0); sm.emissiveColor.set(1, 1, 1); sm.transparencyMode = Material.MATERIAL_ALPHATEST; sm.alphaCutOff = 0.5; plane.applyFog = false; }
            else { sm.emissiveTexture = tex; sm.opacityTexture = tex; sm.disableDepthWrite = true; }
            sm.backFaceCulling = false;
            if (mat.blending === THREE.AdditiveBlending) sm.alphaMode = Constants.ALPHA_ADD;
            plane.material = sm;
            v = { plane, mat: sm, tex, version: map?.version ?? 0, seen: 0 };
            this.sprites.set(s, v);
        }
        if (map && map.version !== v.version) { v.version = map.version; v.tex.update(); }
        const e = s.matrixWorld.elements;
        v.plane.position.set(e[12], e[13], e[14]);
        v.plane.scaling.set(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), 1);
        v.mat.alpha = mat.opacity;
        v.plane.setEnabled(true);
        v.seen = this.frame;
    }

    /** nothing below this height can be seen just now (m; main.ts sets it every frame) */
    static buried = -1e9;

    /** true if something this big, this far away, would be less than a pixel or so on the screen */
    private speck(x: number, y: number, z: number, r2: number) {
        const h = ThreeMirror.buried - y;
        if (h > 0 && h * h > r2) return true;
        const dx = x - this.ex, dy = y - this.ey, dz = z - this.ez;
        return r2 < this.tiny2 * (dx * dx + dy * dy + dz * dz);
    }

    /** where the eye is, and how big a pixel is (a headset's own camera: about 20 pixels to the degree) */
    private look() {
        const cam = this.scene.activeCamera;
        if (!cam) { this.tiny2 = 0; return; }
        const p = cam.globalPosition;
        this.ex = p.x; this.ey = p.y; this.ez = p.z;
        const px = cam.rigCameras.length ? 0.0009 : cam.fov / Math.max(1, this.scene.getEngine().getRenderHeight());
        this.tiny2 = (px * TINY_PX) ** 2;
    }

    /** the plain meshes under a rig, in order, hidden ones too */
    private rigList(o: THREE.Object3D, out: THREE.Mesh[]) {
        if (o.userData.loose) return;
        const m = o as THREE.Mesh;
        if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh) out.push(m);
        for (const c of o.children) this.rigList(c, out);
    }

    private rigFree(v: RigView) {
        for (const r of v.rigs) { shadowCasters.delete(r.mesh); r.dispose(); }
        shadowEpoch.n++;
    }

    private rigBuild(root: THREE.Object3D): RigView {
        const v: RigView = { list: [], geos: [], mats: [], at: [], rigs: [], seen: 0 };
        this.rigList(root, v.list);
        const by = new Map<Material, number[]>();
        v.list.forEach((m, i) => {
            const mt = Array.isArray(m.material) ? m.material[0] : m.material;
            v.geos.push(m.geometry); v.mats.push(mt); v.at.push(null);
            // (see-through things are sorted one by one, and shaders of their own may not know about parts)
            if (mt.transparent || mt.opacity < 1 || !mt.colorWrite) return;
            const bm = this.material(mt);
            if (!(bm instanceof PBRMaterial || (bm instanceof StandardMaterial && !bm.needAlphaBlending()))) return;
            const a = by.get(bm); if (a) a.push(i); else by.set(bm, [i]);
        });
        for (const [bm, all] of by) for (let s = 0; s < all.length; s += RigMesh.MAX) {
            const ids = all.slice(s, s + RigMesh.MAX);
            if (ids.length < 2) continue;
            const r = new RigMesh(this.scene, ids.map((i) => v.list[i]), bm);
            this.dress(r.mesh, v.list[ids[0]]);
            if (this.shadows && !(bm instanceof StandardMaterial)) shadowCasters.add(r.mesh);
            v.rigs.push(r);
            ids.forEach((i, k) => { v.at[i] = { r, k }; });
        }
        shadowEpoch.n++;
        return v;
    }

    /**
     * An object's matrices for this frame, worked out as the walk reaches it (its parent's are done by then): what is
     * hidden, or too far off to see, costs nothing. (three's own updateMatrixWorld goes through every hidden level too.)
     */
    private place(o: THREE.Object3D) {
        if (o.matrixAutoUpdate) o.updateMatrix();
        if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix);
        o.matrixWorldNeedsUpdate = false;
        const s = o as THREE.SkinnedMesh;
        if (s.isSkinnedMesh && s.bindMode === THREE.AttachedBindMode) s.bindMatrixInverse.copy(s.matrixWorld).invert();
    }

    /** skinned meshes seen this frame: done after the walk, once all their bones are in place */
    private bent: THREE.SkinnedMesh[] = [];
    private rigN = 0;
    private rigView: RigView | null = null;
    private rigRoot: THREE.Object3D | null = null;
    /** a rig's parts, in the same order as its list; false: something about it has changed (it is built again) */
    private rigWalk(o: THREE.Object3D, shown: boolean): boolean {
        shown = shown && o.visible;
        // (userData.loose: what comes and goes on it, a tool in the hand, is drawn by itself, or the whole body was joined anew)
        if (o.userData.loose) { if (shown) this.walk(o, 1); return true; }
        if (shown && o !== this.rigRoot) this.place(o);
        const m = o as THREE.Mesh;
        if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh) {
            const v = this.rigView!, i = this.rigN++, mt = Array.isArray(m.material) ? m.material[0] : m.material;
            if (v.list[i] !== m || v.geos[i] !== m.geometry || v.mats[i] !== mt) return false;
            const at = v.at[i];
            if (at) at.r.put(at.k, m.matrixWorld.elements, shown);
            else if (shown) this.leaf(m, 1);
        } else if (shown) this.leaf(o, 1);
        const ch = o.children;
        for (let i = 0; i < ch.length; i++) if (!this.rigWalk(ch[i], shown)) return false;
        return true;
    }

    private rig(root: THREE.Object3D) {
        let v = this.rigs.get(root);
        for (let go = 0; go < 2; go++) {
            if (!v) this.rigs.set(root, (v = this.rigBuild(root)));
            this.rigView = v; this.rigN = 0; this.rigRoot = root;
            if (this.rigWalk(root, true) && this.rigN === v.list.length) break;
            this.rigFree(v); v = undefined; this.rigs.delete(root);
        }
        if (!v) return;
        v.seen = this.frame;
        for (const r of v.rigs) {
            r.settle();
            const a = r.at, on = a[3] > 0 && !this.speck(a[0], a[1], a[2], a[3] * a[3]);
            if (r.mesh.isEnabled(false) !== on) r.mesh.setEnabled(on);
        }
    }

    /** one object (not its children) into the buckets, skins or sprites */
    private leaf(o: THREE.Object3D, fade: number) {
        if ((o as THREE.Sprite).isSprite) { this.sprite(o as THREE.Sprite); return; }
        const m = o as THREE.Mesh;
        if ((m as THREE.SkinnedMesh).isSkinnedMesh) { this.bent.push(m as THREE.SkinnedMesh); return; }
        if (!m.isMesh) return;
        const mt = Array.isArray(m.material) ? m.material[0] : m.material;
        const b = this.bucket(m.geometry, mt, m);
        // basic materials can fade (beacons): follow the three material's opacity
        const bm = b.mesh.material;
        if (bm instanceof StandardMaterial && (mt.transparent || mt.opacity < 1)) bm.alpha = mt.opacity;
        const im = m as THREE.InstancedMesh;
        if (im.isInstancedMesh) {
            // every instance: the mesh's world matrix times the instance matrix; colours (and a fade, footprints) per instance
            const ia = im.instanceMatrix.array as Float32Array, ic = im.instanceColor?.array as Float32Array | undefined;
            const alpha = im.userData.instanceAlpha as Float32Array | undefined;
            if ((ic || alpha) && !b.col) this.colours(b);
            for (let i = 0; i < im.count; i++) {
                const o16 = i * 16;
                if (ia[o16] === 0 && ia[o16 + 1] === 0 && ia[o16 + 2] === 0 && ia[o16 + 5] === 0) continue; // a hidden (zero-scaled) slot
                if (alpha && alpha[i] <= 0.003) continue;
                this.grow(b);
                _im.fromArray(ia, o16);
                _wm.multiplyMatrices(im.matrixWorld, _im);
                if (_wm.elements[13] < ThreeMirror.buried - 8) continue;
                putMatrix(b, _wm.elements);
                if (b.col) {
                    if (ic) putColour(b, ic[i * 3], ic[i * 3 + 1], ic[i * 3 + 2], alpha ? alpha[i] : 1);
                    else putColour(b, 1, 1, 1, alpha ? alpha[i] : 1);
                }
                b.n++;
            }
            return;
        }
        const e = m.matrixWorld.elements, sp = b.sphere;
        const s2 = Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]);
        if (this.speck(e[0] * sp[0] + e[4] * sp[1] + e[8] * sp[2] + e[12], e[1] * sp[0] + e[5] * sp[1] + e[9] * sp[2] + e[13], e[2] * sp[0] + e[6] * sp[1] + e[10] * sp[2] + e[14], sp[3] * sp[3] * s2)) return;
        this.grow(b);
        putMatrix(b, e);
        if (fade < 1 && !b.col) this.colours(b);
        if (b.col) putColour(b, fade, fade, fade, fade);
        b.n++;
    }

    private walk(o: THREE.Object3D, fade: number) {
        if (!o.visible) return;
        this.place(o);
        const u = o.userData;
        // (userData.seen, metres, on a group: past that it cannot be seen at all, a chest on the floor of the deep say)
        if (u.seen !== undefined) { const e = o.matrixWorld.elements; if ((e[12] - this.ex) ** 2 + (e[13] - this.ey) ** 2 + (e[14] - this.ez) ** 2 > u.seen * u.seen) return; }
        if (u.rig) { this.rig(o); return; }
        // (userData.fade, 0..1, on a group: everything under it darkens towards nothing, sea life coming and going in the deep)
        if (u.fade !== undefined) fade *= u.fade;
        this.leaf(o, fade);
        const ch = o.children;
        for (let i = 0; i < ch.length; i++) this.walk(ch[i], fade);
    }

    /** makes ready everything under `o`, which need not be in the scene yet: its shapes on the graphics card, its materials made */
    make(o: THREE.Object3D) {
        o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh) this.bucket(m.geometry, Array.isArray(m.material) ? m.material[0] : m.material, m); });
    }

    sync() {
        this.frame++;
        this.look();
        for (const b of this.buckets.values()) b.n = 0;
        this.bent.length = 0;
        this.walk(this.root, 1);
        for (const m of this.bent) this.skin(m);
        // only what changed goes to the GPU, and gets its bounds worked out again (for culling)
        for (const b of this.buckets.values()) {
            if (b.n !== b.last) { b.dirty = true; b.last = b.n; b.mesh.thinInstanceCount = b.n; b.mesh.setEnabled(b.n > 0); }
            if (!b.dirty) continue;
            b.dirty = false;
            if (b.n) {
                b.mesh.thinInstanceBufferUpdated("matrix");
                if (b.col) b.mesh.thinInstanceBufferUpdated("color");
                this.bound(b);
            }
        }
        for (const v of this.skins.values()) if (v.seen !== this.frame) v.mesh.setEnabled(false);
        for (const [root, v] of this.rigs) {
            if (v.seen === this.frame) continue;
            for (const r of v.rigs) if (r.mesh.isEnabled(false)) r.mesh.setEnabled(false);
            // (taken out of the scene for good: a player who left)
            if (this.frame - v.seen > 300) { let p: THREE.Object3D | null = root; while (p && p !== this.root) p = p.parent; if (!p) { this.rigFree(v); this.rigs.delete(root); } }
        }
        for (const { m, s } of this.liveBasic) { const c = m.color; s.emissiveColor.set(c.r, c.g, c.b).toGammaSpaceToRef(s.emissiveColor); }
        for (const { m, p } of this.liveMats) { const k = m.emissiveIntensity; p.emissiveColor.set(m.emissive.r * k, m.emissive.g * k, m.emissive.b * k); p.albedoColor.set(m.color.r, m.color.g, m.color.b); if (m.transparent) p.alpha = m.opacity; }
        for (const l of this.live) if (l.map.version !== l.version) { l.version = l.map.version; l.tex.update(l.map.flipY !== false); }
        for (const [s, v] of this.sprites) {
            if (v.seen === this.frame) continue;
            v.plane.setEnabled(false);
            // gone for good (a removed name tag or bubble): free it
            if (this.frame - v.seen > 300) { v.plane.dispose(); v.tex.dispose(); v.mat.dispose(); this.sprites.delete(s); }
        }
    }
}
