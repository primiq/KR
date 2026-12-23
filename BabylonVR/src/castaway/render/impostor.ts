// Impostors: a far-away tree drawn as one flat square showing a picture of itself, instead of its real geometry.
// (PC on Medium and High only: Quest, phones and Low keep the two 3D levels; see vegetation.ts enableImpostors.)
//
// The bake: when the island is built, each tree shape is photographed from 8 x 8 directions over the upper half of a
// sphere (a "hemi-octahedral" grid: every direction from straight down from above to level with the horizon gets one
// cell) into two square pictures: its colours (with a cut-out alpha) and its surface directions. All 64 views are drawn
// in one go: the tree is copied 64 times, each copy turned to face its cell and squeezed into it, straight in clip space.
//
// The drawing: one square per tree, sharing the 3D trees' own instance matrices (so a tree that is felled or shaken does
// the same at a distance). A plugin on a PBR material turns the square to face the camera, picks the four views nearest
// to the direction you see the tree from and blends them, and hands the colour, the cut-out and the surface direction to
// the PBR lighting: the same sun, moon, sky light, fog and tone mapping as the real trees, so they match at any hour.
import {
    type BaseTexture, Color4, Constants, type Material, MaterialPluginBase, type MaterialDefines, Mesh, PBRMaterial, RenderTargetTexture,
    type Scene, ShaderLanguage, ShaderMaterial, type SubMesh, type UniformBuffer, VertexBuffer, VertexData, type AbstractEngine,
} from "@babylonjs/core";
import * as THREE from "three";
import { FOL_TINT } from "./foliage";
import { VELOCITY_FIX } from "./velocity";

/** views across and down the grid */
export const IMP_N = 8;
/** the pictures' colour trimmed to match the real trees side by side (measured from the sea at noon) */
const IMP_GAIN = 0.88;

export interface ImpostorBake {
    albedo: RenderTargetTexture;
    normal: RenderTargetTexture;
    /** the bounding sphere the views were framed on (the tree's own coordinates) */
    cx: number; cy: number; cz: number; r: number;
}

// ---------------------------------------------------------------- the bake
// the direction (from the tree towards the viewer) of grid cell (i, j)
function cellDir(i: number, j: number, out: THREE.Vector3) {
    const gx = ((i + 0.5) / IMP_N) * 2 - 1, gy = ((j + 0.5) / IMP_N) * 2 - 1;
    const x = (gx + gy) / 2, z = (gx - gy) / 2, y = 1 - Math.abs(x) - Math.abs(z);
    return out.set(x, Math.max(y, 0), z).normalize();
}

const BAKE_VS = `
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute vec3 onorm;
attribute vec3 fdir;
varying vec4 vC;
varying vec3 vN;
#ifdef TEX
attribute vec2 uv;
varying vec2 vUV;
#endif
void main() {
    vC = color;
#ifdef TEX
    vUV = uv;
#endif
    // (two-sided leaves: the side that faces this view)
    vN = dot(onorm, fdir) < 0.0 ? -onorm : onorm;
    gl_Position = vec4(position, 1.0);
}`;
const BAKE_FS = `
precision highp float;
uniform float mode;
varying vec4 vC;
varying vec3 vN;
#ifdef TEX
uniform sampler2D tex;
varying vec2 vUV;
#endif
void main() {
    vec3 c = vC.rgb;
#ifdef TEX
    // (a leaf card: cut out by the texture's alpha, its colour from an sRGB picture, as the real material reads it)
    vec4 t = texture2D(tex, vUV);
    if (t.a < 0.4) discard;
    c *= pow(t.rgb, vec3(2.2));
#endif
    gl_FragColor = mode < 0.5 ? vec4(c, 1.0) : vec4(normalize(vN) * 0.5 + 0.5, 1.0);
}`;

/**
 * Photographs a tree from IMP_N x IMP_N directions. `tile`: pixels per view (the pictures are IMP_N * tile square).
 * `clear`: the colour round the tree (alpha 0), close to the leaves so the blurred mip levels do not get dark fringes.
 */
export async function bakeImpostor(scene: Scene, geo: THREE.BufferGeometry, tile: number, clear: [number, number, number], tex?: BaseTexture | null): Promise<ImpostorBake> {
    geo.computeBoundingBox();
    const bb = geo.boundingBox!, c = bb.getCenter(new THREE.Vector3());
    const pos = geo.getAttribute("position"), nrm = geo.getAttribute("normal"), col = geo.getAttribute("color"), uvA = tex ? geo.getAttribute("uv") : null;
    let r = 0;
    for (let k = 0; k < pos.count; k++) r = Math.max(r, Math.hypot(pos.getX(k) - c.x, pos.getY(k) - c.y, pos.getZ(k) - c.z));
    r *= 1.02;
    const n = pos.count, idx = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, k) => k);
    const V = IMP_N * IMP_N;
    const P = new Float32Array(n * V * 3), C = new Float32Array(n * V * 4), O = new Float32Array(n * V * 3), F = new Float32Array(n * V * 3);
    const UV = uvA ? new Float32Array(n * V * 2) : null;
    const I = new Uint32Array(idx.length * V);
    const d = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), q = new THREE.Vector3();
    for (let j = 0; j < IMP_N; j++) for (let i = 0; i < IMP_N; i++) {
        const v = j * IMP_N + i, base = v * n;
        cellDir(i, j, d);
        right.crossVectors(Y, d);
        if (right.lengthSq() < 1e-6) right.set(1, 0, 0); else right.normalize();
        up.crossVectors(d, right).normalize();
        for (let k = 0; k < n; k++) {
            q.set(pos.getX(k) - c.x, pos.getY(k) - c.y, pos.getZ(k) - c.z);
            const px = q.dot(right) / r, py = q.dot(up) / r, pz = q.dot(d) / r;
            const o = (base + k) * 3;
            // the cell's square on the picture, in clip space; nearer the viewer = smaller depth
            P[o] = ((i + 0.5 + px * 0.5) / IMP_N) * 2 - 1;
            P[o + 1] = ((j + 0.5 + py * 0.5) / IMP_N) * 2 - 1;
            P[o + 2] = -pz * 0.9;
            if (nrm) { O[o] = nrm.getX(k); O[o + 1] = nrm.getY(k); O[o + 2] = nrm.getZ(k); } else O[o + 1] = 1;
            F[o] = d.x; F[o + 1] = d.y; F[o + 2] = d.z;
            const oc = (base + k) * 4;
            if (col) {
                // (the trunks: the brown parts, redder than green; the real trees darken them with bark in their shader,
                //  about this much on average, which the bake does not run)
                const rr = col.getX(k), gg = col.getY(k), bk = rr - gg > 0.02 ? 0.72 : 1;
                C[oc] = rr * bk; C[oc + 1] = gg * bk; C[oc + 2] = col.getZ(k) * bk;
            } else C[oc] = C[oc + 1] = C[oc + 2] = 1;
            C[oc + 3] = 1;
            if (UV && uvA) { UV[(base + k) * 2] = uvA.getX(k); UV[(base + k) * 2 + 1] = uvA.getY(k); }
        }
        for (let k = 0; k < idx.length; k++) I[v * idx.length + k] = base + idx[k];
    }
    const m = new Mesh("impostorBake", scene);
    const vd = new VertexData(); vd.positions = P; vd.colors = C; vd.indices = I;
    if (UV) vd.uvs = UV;
    vd.applyToMesh(m);
    m.setVerticesData("onorm", O, false, 3);
    m.setVerticesData("fdir", F, false, 3);
    m.alwaysSelectAsActiveMesh = true; m.isPickable = false;
    const mat = new ShaderMaterial("impostorBakeMat", scene, { vertexSource: BAKE_VS, fragmentSource: BAKE_FS }, {
        attributes: UV ? [VertexBuffer.PositionKind, VertexBuffer.ColorKind, "onorm", "fdir", VertexBuffer.UVKind] : [VertexBuffer.PositionKind, VertexBuffer.ColorKind, "onorm", "fdir"],
        uniforms: ["mode"], samplers: UV ? ["tex"] : [], defines: UV ? ["#define TEX"] : [],
    });
    if (UV && tex) mat.setTexture("tex", tex);
    mat.backFaceCulling = false;
    m.material = mat;
    m.setEnabled(false);
    // (wait for the bake shader: a few frames at most)
    for (let t = 0; t < 200 && !mat.isReady(m); t++) await new Promise((res) => setTimeout(res, 16));
    const size = IMP_N * tile;
    const shot = (mode: number, name: string, bg: Color4) => {
        const rt = new RenderTargetTexture(name, size, scene, { generateMipMaps: true, type: Constants.TEXTURETYPE_UNSIGNED_BYTE, samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE });
        rt.renderList = [m];
        rt.clearColor = bg;
        rt.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        rt.wrapU = rt.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        mat.setFloat("mode", mode);
        // (drawn here and now, in one go: the bake mesh is never on screen)
        m.setEnabled(true);
        rt.render(false);
        m.setEnabled(false);
        return rt;
    };
    const albedo = shot(0, "impostorAlbedo", new Color4(clear[0], clear[1], clear[2], 0));
    const normal = shot(1, "impostorNormal", new Color4(0.5, 1, 0.5, 0));
    m.dispose(); mat.dispose();
    return { albedo, normal, cx: c.x, cy: c.y, cz: c.z, r };
}

// ---------------------------------------------------------------- the drawing
class ImpostorPlugin extends MaterialPluginBase {
    /** `gain`: the colour trimmed to match the real thing; `cut`: how much of it must be there to draw (thin leafy shapes lower) */
    constructor(material: Material, private readonly bake: ImpostorBake, private readonly gain = IMP_GAIN, private readonly cut = 0.5, private readonly tint = 0) {
        super(material, "Impostor", 240, { IMPOSTOR: false });
        this._enable(true);
    }
    override prepareDefines(defines: MaterialDefines): void { defines["IMPOSTOR"] = true; }
    override getClassName(): string { return "ImpostorPlugin"; }
    override isCompatible(shaderLanguage: ShaderLanguage): boolean { return shaderLanguage === ShaderLanguage.GLSL; }
    override getSamplers(samplers: string[]): void { samplers.push("impAlbedo", "impNormal"); }
    override getUniforms() {
        return {
            ubo: [{ name: "impSphere", size: 4, type: "vec4" }, { name: "impTune", size: 4, type: "vec4" }],
            vertex: "#ifdef IMPOSTOR\nuniform vec4 impSphere;\nuniform vec4 impTune;\n#endif\n",
            fragment: "#ifdef IMPOSTOR\nuniform vec4 impSphere;\nuniform vec4 impTune;\n#endif\n",
        };
    }
    override bindForSubMesh(ub: UniformBuffer, _scene: Scene, _engine: AbstractEngine, _subMesh: SubMesh): void {
        const b = this.bake;
        ub.updateFloat4("impSphere", b.cx, b.cy, b.cz, b.r);
        ub.updateFloat4("impTune", this.gain, this.cut, this.tint, 0);
        ub.setTexture("impAlbedo", b.albedo);
        ub.setTexture("impNormal", b.normal);
    }
    override getCustomCode(shaderType: string): { [point: string]: string } | null {
        const N = IMP_N.toFixed(1);
        if (shaderType === "vertex") return {
            CUSTOM_VERTEX_DEFINITIONS: `#ifdef IMPOSTOR
varying vec2 vImpUV;
varying vec2 vImpF;
varying vec2 vImpW;
varying vec3 vImpAx;
varying vec3 vImpAz;
varying vec3 vImpTint;
${FOL_TINT}
#endif
`,
            CUSTOM_VERTEX_UPDATE_WORLDPOS: `#ifdef IMPOSTOR
{
    // the tree's middle and size from its own instance matrix; the square turned to face the camera
    vec3 cX = finalWorld[0].xyz, cY = finalWorld[1].xyz, cZ = finalWorld[2].xyz;
    float sx = length(cX), sy = length(cY), sz = length(cZ);
    vec3 centre = (finalWorld * vec4(impSphere.xyz, 1.0)).xyz;
    float rad = impSphere.w * max(sx, max(sy, sz));
    vec3 toCam = vEyePosition.xyz - centre;
    vec3 dW = normalize(toCam);
    vec3 right = vec3(dW.z, 0.0, -dW.x);
    right = dot(right, right) < 1e-6 ? vec3(1.0, 0.0, 0.0) : normalize(right);
    vec3 upV = normalize(cross(dW, right));
    vec2 corner = vec2((position.x - impSphere.x) / impSphere.w, (position.y - impSphere.y) / impSphere.w);
    worldPos = vec4(centre + (right * corner.x + upV * corner.y) * rad, 1.0);
    vPositionW = worldPos.xyz;
#ifdef NORMAL
    vNormalW = dW;
#endif
    // the view direction in the tree's own frame (it is only turned about y and scaled), onto the grid
    vec3 ax = cX / max(sx, 1e-5), az = cZ / max(sz, 1e-5);
    vec3 dL = normalize(vec3(dot(toCam, ax), max(toCam.y, 0.0), dot(toCam, az)));
    float s1 = abs(dL.x) + abs(dL.y) + abs(dL.z);
    vec2 p = vec2(dL.x, dL.z) / s1;
    vec2 g = vec2(p.x + p.y, p.x - p.y);
    vec2 gf = clamp((g * 0.5 + 0.5) * ${N} - 0.5, 0.0, ${N} - 1.0);
    vec2 f0 = min(floor(gf), vec2(${N} - 2.0));
    vImpF = f0;
    vImpW = gf - f0;
    vImpUV = corner * 0.5 + 0.5;
    vImpAx = ax; vImpAz = az;
    vImpTint = folTint(finalWorld[3].xz, impTune.z);
}
#endif
${VELOCITY_FIX}`,
        };
        if (shaderType !== "fragment") return null;
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef IMPOSTOR
#define IMP_GAIN ${IMP_GAIN.toFixed(3)}
// (a sharper level of the pictures than the screen size alone would pick: far crowns keep the gaps between their fronds
//  instead of melting into a solid blob)
#define IMP_BIAS -0.8
uniform sampler2D impAlbedo;
uniform sampler2D impNormal;
varying vec2 vImpUV;
varying vec2 vImpF;
varying vec2 vImpW;
varying vec3 vImpAx;
varying vec3 vImpAz;
varying vec3 vImpTint;
#endif
`,
            CUSTOM_FRAGMENT_UPDATE_ALPHA: `#ifdef IMPOSTOR
{
    // the four nearest views, blended by how near each is
    vec2 uvc = clamp(vImpUV, 0.004, 0.996);
    vec2 t00 = (vImpF + uvc) / ${N}, t10 = (vImpF + vec2(1.0, 0.0) + uvc) / ${N};
    vec2 t01 = (vImpF + vec2(0.0, 1.0) + uvc) / ${N}, t11 = (vImpF + vec2(1.0, 1.0) + uvc) / ${N};
    float w00 = (1.0 - vImpW.x) * (1.0 - vImpW.y), w10 = vImpW.x * (1.0 - vImpW.y), w01 = (1.0 - vImpW.x) * vImpW.y, w11 = vImpW.x * vImpW.y;
    // (the pictures hold plain, not premultiplied, colour: each view's colour counts by how much of the tree is there
    //  in it, so the empty background round a leaf's edge never tints or brightens it)
    vec4 a0 = texture2D(impAlbedo, t00, IMP_BIAS), a1 = texture2D(impAlbedo, t10, IMP_BIAS), a2 = texture2D(impAlbedo, t01, IMP_BIAS), a3 = texture2D(impAlbedo, t11, IMP_BIAS);
    vec4 k = vec4(w00 * a0.a, w10 * a1.a, w01 * a2.a, w11 * a3.a);
    float cover = k.x + k.y + k.z + k.w;
    if (cover < impTune.y) discard;
    vec3 rgb = (a0.rgb * k.x + a1.rgb * k.y + a2.rgb * k.z + a3.rgb * k.w) / cover;
    vec3 nl = (texture2D(impNormal, t00, IMP_BIAS).xyz * k.x + texture2D(impNormal, t10, IMP_BIAS).xyz * k.y + texture2D(impNormal, t01, IMP_BIAS).xyz * k.z + texture2D(impNormal, t11, IMP_BIAS).xyz * k.w) / cover * 2.0 - 1.0;
    // (a picture's leaves face the viewer more than a real crown's do, and catch a little more sky: trimmed to match)
    surfaceAlbedo = rgb * impTune.x * mix(vec3(1.0), vImpTint, step(rgb.r, rgb.g));
    alpha = 1.0;
    normalW = normalize(vImpAx * nl.x + vec3(0.0, 1.0, 0.0) * nl.y + vImpAz * nl.z);
}
#endif
`,
        };
    }
}

/** the impostor material for one baked tree shape (lit like `like`, the real trees' material) */
export function impostorMaterial(scene: Scene, name: string, bake: ImpostorBake, like: PBRMaterial, gain = IMP_GAIN, cut = 0.5, tint = 0): PBRMaterial {
    const m = new PBRMaterial(name, scene);
    m.metallic = like.metallic ?? 0; m.roughness = like.roughness ?? 0.82;
    m.albedoColor = like.albedoColor.clone();
    m.backFaceCulling = false;
    m.twoSidedLighting = false;
    m.metallicF0Factor = like.metallicF0Factor;
    new ImpostorPlugin(m, bake, gain, cut, tint);
    return m;
}

/** the square every impostor of that shape is drawn with (in the tree's own coordinates, round its middle) */
export function impostorQuad(name: string, bake: ImpostorBake, scene: Scene): Mesh {
    const { cx, cy, cz, r } = bake;
    const m = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = [cx - r, cy - r, cz, cx + r, cy - r, cz, cx + r, cy + r, cz, cx - r, cy + r, cz];
    vd.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    vd.indices = [0, 1, 2, 0, 2, 3];
    vd.applyToMesh(m);
    m.isPickable = false;
    m.receiveShadows = false;
    // (turned to the camera in the shader: its own bounds mean nothing, and the vegetation's tiles already cull)
    m.alwaysSelectAsActiveMesh = true;
    return m;
}

// ---------------------------------------------------------------- grass cards
/**
 * One side view of a clump of grass (or anything low and roughly the same from every side), for crossed cards: the clump
 * from x -halfW..halfW and y 0..height, seen along -z, into a `w` x `h` picture (colour with a cut-out alpha).
 */
export async function bakeCard(scene: Scene, geo: THREE.BufferGeometry, halfW: number, height: number, w: number, h: number, clear: [number, number, number]): Promise<RenderTargetTexture> {
    const pos = geo.getAttribute("position"), nrm = geo.getAttribute("normal"), col = geo.getAttribute("color");
    const n = pos.count, idx = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, k) => k);
    const P = new Float32Array(n * 3), C = new Float32Array(n * 4), O = new Float32Array(n * 3), F = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
        P[k * 3] = pos.getX(k) / halfW; P[k * 3 + 1] = (pos.getY(k) / height) * 2 - 1; P[k * 3 + 2] = -(pos.getZ(k) / halfW) * 0.9;
        if (nrm) { O[k * 3] = nrm.getX(k); O[k * 3 + 1] = nrm.getY(k); O[k * 3 + 2] = nrm.getZ(k); } else O[k * 3 + 1] = 1;
        F[k * 3 + 2] = 1;
        if (col) { C[k * 4] = col.getX(k); C[k * 4 + 1] = col.getY(k); C[k * 4 + 2] = col.getZ(k); } else C[k * 4] = C[k * 4 + 1] = C[k * 4 + 2] = 1;
        C[k * 4 + 3] = 1;
    }
    const m = new Mesh("cardBake", scene);
    const vd = new VertexData(); vd.positions = P; vd.colors = C; vd.indices = Uint32Array.from(idx); vd.applyToMesh(m);
    m.setVerticesData("onorm", O, false, 3);
    m.setVerticesData("fdir", F, false, 3);
    m.alwaysSelectAsActiveMesh = true; m.isPickable = false;
    const mat = new ShaderMaterial("cardBakeMat", scene, { vertexSource: BAKE_VS, fragmentSource: BAKE_FS }, {
        attributes: [VertexBuffer.PositionKind, VertexBuffer.ColorKind, "onorm", "fdir"], uniforms: ["mode"],
    });
    mat.backFaceCulling = false;
    m.material = mat;
    m.setEnabled(false);
    for (let t = 0; t < 200 && !mat.isReady(m); t++) await new Promise((res) => setTimeout(res, 16));
    const rt = new RenderTargetTexture("grassCard", { width: w, height: h }, scene, { generateMipMaps: true, type: Constants.TEXTURETYPE_UNSIGNED_BYTE, samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE });
    rt.renderList = [m];
    rt.clearColor = new Color4(clear[0], clear[1], clear[2], 0);
    rt.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    rt.wrapU = rt.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    mat.setFloat("mode", 0);
    m.setEnabled(true);
    rt.render(false);
    m.setEnabled(false);
    m.dispose(); mat.dispose();
    return rt;
}
