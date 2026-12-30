import { Mesh, type Scene, VertexBuffer, VertexData } from "@babylonjs/core";
import { PBRCustomMaterial } from "@babylonjs/materials";
import { clamp, lerp, Noise2D, smoothstep } from "../core/noise";
import type { Quality } from "../core/quality";
import { heightAt, rockiness, TERRAIN_SIZE } from "./island";
import { loopNoise, PLANET, PLANET_P, wrap } from "./planet";
import { overHorizon } from "../render/planetBend";
import { behindLand, ridgeGround, ridgeStale, ridgeVersion } from "../render/ridge";
import { POOL_GLSL, POOL_RECTS, poolRectsTexture } from "../game/building";
import { causticTexture } from "../../island/tileNoise";
import { litterMap, litterSize } from "../render/litter";
import { bedrockGLSL, bindGroundTextures, bindLitter, groundDetail, loadGroundTextures, seaEyes, surfaceWet } from "../render/materials";

/** Tiles per side: each one picks its own level of detail. */
const TILES = 16;
let HALF = TERRAIN_SIZE / 2;
/** how far a coordinate is from the camera's, the short way round on the planet */
const off = (v: number) => (PLANET.on ? wrap(v) : v);

/** Ground height with the border skirt pulled down, so the edge of the map never shows through the sea. */
function skirtH(x: number, z: number): number {
    if (PLANET.on) return heightAt(x, z);
    const e = Math.max(Math.abs(x), Math.abs(z)) / HALF;
    return lerp(heightAt(x, z), -90, smoothstep(0.94, 1.0, e));
}

/**
 * The island ground: Castaway's analytic height field as ONE mesh, drawn in one call. Its vertices never change (but for
 * building sites); the triangles between them are chosen per tile from how far away it is and how much a coarser grid would
 * miss the real shape, with the edges between tiles stitched, so there are no cracks; far tiles behind you are left out. Shaded with sand, grass and rock from
 * one packed texture (render/materials.ts groundTextures) blended by height, slope and Castaway's "rockiness" field, with
 * broad patches of colour worked out per vertex, wet sand at the waterline, a jungle tint up the hills, light absorption
 * under the water and animated caustics on the sea floor.
 */
export class Terrain {
    readonly mesh: Mesh;
    readonly material: PBRCustomMaterial;
    /** cells along a tile, along the whole map, and how big one is (m) */
    private readonly seg: number;
    private readonly n: number;
    private readonly step: number;
    /** heights of every vertex, with one more row all round (for the normals) */
    private readonly h: Float32Array;
    private readonly pos: Float32Array;
    private readonly nrm: Float32Array;
    /** how far (m) the ground lies from each coarser grid at worst, per tile and level */
    private readonly err: Float32Array;
    private readonly levels: number;
    private readonly lod: Uint8Array;
    /** the highest ground in each tile */
    private readonly peak = new Float32Array(TILES * TILES);
    private ridge = -1;
    private readonly idx: Uint32Array | Uint16Array;
    /** the error a level may show, as a part of the distance (at worst about two pixels on a PC's screen) */
    private readonly tol: number;
    /** where the triangles were last chosen for: the camera, the way it faced (along the ground) and half the width it sees */
    private at = { x: 1e9, y: 0, z: 1e9, dx: 0, dz: 1, half: 9 };
    private readonly shown = new Uint8Array(TILES * TILES);
    private time = 0;
    private pools: PBRCustomMaterial | null = null;
    private rough: Mesh | null = null;

    constructor(
        private readonly scene: Scene,
        q: Quality,
        private readonly sunDir: { x: number; y: number; z: number },
    ) {
        HALF = TERRAIN_SIZE / 2;
        // (the planet's ground is a little larger: more points, for the same spacing)
        this.seg = Math.round((q.terrainSegments * TERRAIN_SIZE) / 760 / TILES / 4) * 4;
        this.n = this.seg * TILES;
        this.step = TERRAIN_SIZE / this.n;
        this.tol = q.name === "high" ? 0.0022 : q.name === "medium" ? 0.003 : 0.0035;
        groundDetail.lean = q.name === "low";
        this.levels = 1;
        while (this.seg % (1 << this.levels) === 0 && this.levels < 4) this.levels++;
        this.lod = new Uint8Array(TILES * TILES).fill(255);
        const n = this.n, n1 = n + 1, w = n + 3;
        this.h = new Float32Array(w * w);
        this.pos = new Float32Array(n1 * n1 * 3);
        this.nrm = new Float32Array(n1 * n1 * 3);
        this.err = new Float32Array(TILES * TILES * this.levels);
        this.heights(-1, -1, n + 1, n + 1);
        this.vertices(0, 0, n, n);
        for (let t = 0; t < TILES * TILES; t++) this.measure(t);
        ridgeGround(this.h, w, 1, this.step, HALF);
        this.idx = n1 * n1 > 65535 ? new Uint32Array(n * n * 6) : new Uint16Array(n * n * 6);

        this.material = this.makeMaterial(false);
        const m = (this.mesh = new Mesh("terrain", scene));
        const vd = new VertexData();
        vd.positions = this.pos;
        vd.normals = this.nrm;
        vd.indices = this.idx;
        vd.applyToMesh(m, true);
        m.setVerticesBuffer(new VertexBuffer(scene.getEngine(), this.looks(), "ground", { updatable: false, size: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true }));
        m.material = this.material;
        m.receiveShadows = q.shadows;
        m.isPickable = false;
        m.freezeWorldMatrix();
        this.detail();
        // (after the camera has moved, before anything is drawn)
        scene.onBeforeActiveMeshesEvaluationObservable.add(() => this.look());
        scene.onBeforeRenderObservable.add(() => {
            this.time += scene.getEngine().getDeltaTime() / 1000;
            // (cutting the ground out of pools takes a `discard`, which stops a phone's GPU from skipping hidden ground early:
            //  only once there is a pool)
            if (POOL_RECTS.n > 0 && !this.pools) {
                const p = (this.pools = this.makeMaterial(true));
                p.forceCompilation(m, () => { m.material = p; if (this.rough) this.rough.material = p; });
            }
        });
    }

    /**
     * A much coarser ground for the picture the sea mirrors (island/seaMirror.ts): every `stride`-th point of this one, from
     * the very same buffers, so it follows whatever is dug or levelled, without the parts that lie wholly under the sea.
     * On layer 0: no camera sees it.
     */
    coarse(stride: number): Mesh {
        const { n, h } = this, n1 = n + 1, w = n + 3, idx: number[] = [];
        const under = (i: number, j: number) => h[(j + 1) * w + i + 1] < -1.5;
        for (let j = 0; j + stride <= n; j += stride) for (let i = 0; i + stride <= n; i += stride) {
            const e = i + stride, f = j + stride;
            if (under(i, j) && under(e, j) && under(i, f) && under(e, f)) continue;
            idx.push(j * n1 + i, j * n1 + e, f * n1 + i, j * n1 + e, f * n1 + e, f * n1 + i);
        }
        const m = (this.rough = new Mesh("groundMirror", this.scene));
        for (const k of [VertexBuffer.PositionKind, VertexBuffer.NormalKind, "ground"]) m.setVerticesBuffer(this.mesh.getVertexBuffer(k)!, false);
        m.setIndices(idx, n1 * n1);
        m.material = this.mesh.material;
        m.receiveShadows = this.mesh.receiveShadows;
        m.isPickable = false;
        m.layerMask = 0;
        m.freezeWorldMatrix();
        return m;
    }

    /** Textures are fetched in the background; the ground shows plain colours until they arrive. */
    async loadTextures(): Promise<void> {
        await loadGroundTextures(this.scene);
    }

    private makeMaterial(pools: boolean): PBRCustomMaterial {
        const m = new PBRCustomMaterial(pools ? "castawayGroundPools" : "castawayGround", this.scene);
        const lean = groundDetail.lean, sun = this.sunDir;
        // (on the planet the ground's textures fit round it a whole number of times, so there is no join anywhere)
        const N = PLANET.on ? PLANET_P : 0, w1 = N ? `${311 / N}` : "0.37", w2 = N ? `${437 / N}` : "0.52", w3 = N ? `${1013 / N}` : "1.21";
        const turn = N ? `mat2(${48 / N}, ${36 / N}, ${-36 / N}, ${48 / N}) * wxz` : "vec2(wxz.x * 0.8 - wxz.y * 0.6, wxz.x * 0.6 + wxz.y * 0.8) * 0.071";
        const rk = (k: number) => (N ? (Math.round((k * N) / (2 * Math.PI)) * 2 * Math.PI) / N : k).toFixed(N ? 6 : 1);
        m.metallic = 0;
        m.roughness = 0.92;
        m.AddAttribute("ground");
        m.Vertex_Definitions("attribute vec4 ground; varying vec4 vGround;");
        m.Vertex_MainEnd("vGround = ground;");
        m.Fragment_Definitions("varying vec4 vGround; float terrRough = 0.92; vec3 terrN = vec3(0.0);" + bedrockGLSL() + (pools ? POOL_GLSL : ""));
        m.AddUniform("detailTex", "sampler2D", null as never);
        if (!lean) m.AddUniform("reliefTex", "sampler2D", null as never);
        m.AddUniform("litterTex", "sampler2D", null as never);
        m.AddUniform("litterMap", "sampler2D", null as never);
        m.AddUniform("causticTex", "sampler2D", null as never);
        m.AddUniform("time", "float", 0);
        m.AddUniform("sunDirW", "vec3", null as never);
        m.AddUniform("rainWet", "float", 0);
        m.AddUniform("uwEyes", "float", 0);
        if (pools) {
            m.AddUniform("poolTex", "sampler2D", null as never);
            m.AddUniform("poolN", "float", 0);
        }
        m.Fragment_Custom_Albedo(`
            ${pools ? "// (no ground inside a pool's basin: its tiled walls and floor are there instead)\n            if (poolN > 0.5 && inPool(vPositionW)) discard;" : ""}
            vec2 wxz = vPositionW.xz;
            // (under the sea, seen from above it: the bottom wavers as the ripples bend the light)
            if (vPositionW.y < -0.05 && vEyePosition.y > 0.0) {
                float bendK = min(-vPositionW.y, 1.5) * 0.045;
                wxz += ${lean ? "vec2(sin(wxz.y * 3.7 + time * 1.7), sin(wxz.x * 3.3 - time * 1.5)) * 1.5" : "vec2(sin(wxz.y * 3.1 + time * 1.7) + sin(wxz.y * 5.3 - wxz.x * 2.0 + time * 2.3), sin(wxz.x * 2.7 - time * 1.5) + sin(wxz.x * 4.9 + wxz.y * 2.4 - time * 2.1))"} * bendK;
            }
            float hgt = vPositionW.y;
            vec3 nW = normalize(vNormalW);
            float slope = 1.0 - nW.y;
            // broad patches, worked out per vertex: nA over some 50 m, nB over some 12 m, bend: hollows 0, ridges 1
            float nA = vGround.y * 2.0 - 1.0, nB = vGround.z * 2.0 - 1.0, bend = vGround.w;
            float eyeD = distance(vEyePosition.xyz, vPositionW);
            // the packed tile twice: close up, and turned and five times as wide (soft up close: its blades of grass would be
            // half a metre long), which breaks up the repeating and gives the ground some shape from afar
            vec2 gX = dFdx(wxz), gY = dFdy(wxz);
            vec3 d1 = texture2D(detailTex, wxz * ${w1}).rgb;
            // (how sharp a picture is read, worked out here: a GPU is slow at one drawn out along the slant)
            float sharp = 0.25 * log2(max(dot(gX, gX) * dot(gY, gY), 1e-16));
            vec3 d2 = textureLod(detailTex, ${turn}, max(${lean ? "3.0" : "3.0 * smoothstep(30.0, 4.0, eyeD)"}, sharp + ${lean ? "6.9" : "6.4"})).rgb;
            // (and the clumps in the grass, for ragged edges between one ground and the next)
            float rag = (d2.g - 0.5) * 3.2 + (d1.g - 0.5) * 0.8;
            float near1 = smoothstep(22.0, 4.0, eyeD);

            // ---- sand: pale and dry up the beach, damp and browner lower down, dark and glossy where the waves wash; streaked
            // and patchy at every size, soft wind ripples where it lies open
            float shore = hgt + nB * 0.35 + (d2.g - 0.5) * 0.7;
            float wet = 1.0 - smoothstep(0.1, 1.05, shore);
            float damp = 1.0 - smoothstep(0.75, 2.3, shore + nA * 0.3);
            float patchy = clamp(0.5 + nA * 0.4 + nB * 0.45 + (d2.g - 0.5) * 1.3, 0.0, 1.0);
            vec3 sand = mix(vec3(0.65, 0.475, 0.275), vec3(0.52, 0.355, 0.185), patchy);
            sand = mix(sand, vec3(0.41, 0.275, 0.145), damp * 0.55);
            sand *= (0.68 + 0.64 * d1.r) * (0.86 + 0.28 * d2.b);
            float rip = wxz.x * ${rk(11)} + wxz.y * ${rk(19)} + nB * 14.0 + nA * 9.0 + (d2.g - 0.5) * 7.0;
            float ripK = smoothstep(-0.45, 0.35, nA + nB * 0.6) * smoothstep(0.36, 0.56, d2.g + nB * 0.12) * (1.0 - wet) * (1.0 - 0.5 * damp) * smoothstep(26.0, 5.0, eyeD) * smoothstep(0.09, 0.02, slope);
            float ripS = sin(rip);
            sand *= 1.0 + ripS * ${lean ? "0.07" : "0.055"} * ripK;
            // what the last high tide left: a broken line of dry seagrass and dark crumbs, and bits of shell all over
            float tide = shore + (d2.r - 0.5) * 0.6 - 1.5;
            float wrack = smoothstep(0.24, 0.0, abs(tide)) * smoothstep(0.5, 0.72, d1.g + (d2.b - 0.5) * 0.7);
            sand = mix(sand, vec3(0.1, 0.07, 0.042) * (0.5 + d1.g), wrack * 0.75 * smoothstep(-0.3, 0.2, nA + nB));
            if (near1 > ${lean ? "0.4" : "0.0"} && hgt > -0.4 && hgt < 4.0) {
                vec2 sc = wxz * ${N ? (Math.round(N * 7) / N).toFixed(6) : "7.0"}, si = floor(sc);
                vec3 sh = fract(sin(vec3(dot(si, vec2(127.1, 311.7)), dot(si, vec2(269.5, 183.3)), dot(si, vec2(419.2, 371.9)))) * 43758.5453);
                vec2 sp = sc - si - 0.25 - 0.5 * sh.xy;
                float sr = length(vec2(sp.x * 1.5 + sp.y * (sh.x - 0.5), sp.y)) + (d1.r - 0.5) * 0.05;
                float shell = step(0.9, sh.z) * smoothstep(0.1, 0.07, sr) * near1;
                sand = mix(sand, mix(vec3(0.72, 0.66, 0.56), vec3(0.2, 0.16, 0.13), step(0.6, sh.x)) * (0.75 + 3.5 * (0.1 - sr)), shell * 0.85);
            }
            // (under the sea it is pale coral sand)
            float sunk = 1.0 - smoothstep(-0.9, -0.1, hgt);
            sand = mix(sand, mix(sand * vec3(0.6, 0.56, 0.52), sand * vec3(1.02, 1.24, 1.8), sunk), wet);

            // ---- grass: lush and yellower patches, dry on the ridges, deep green in the hollows and the forest
            float lush = clamp(0.5 + nA * 0.45 + (0.5 - bend) * 0.9 + nB * 0.25, 0.0, 1.0);
            float jungleMask = smoothstep(10.0, 24.0, hgt + nA * 7.0);
            vec3 green = mix(vec3(0.122, 0.158, 0.034), vec3(0.074, 0.126, 0.024), lush);
            green = mix(green, vec3(0.042, 0.056, 0.02), jungleMask * (0.4 + 0.4 * lush));
            // (its blades from above: brown and dark down between them, the tips pale)
            green *= mix(vec3(0.95, 0.8, 0.75), vec3(1.12, 1.04, 0.95), smoothstep(0.2, 0.8, d1.g)) * max(0.1, 0.1 + 1.25 * d1.g + 0.55 * d2.g);
            // bare earth between the plants, more of it as the ground gets steeper
            vec3 soil = mix(vec3(0.17, 0.118, 0.07), vec3(0.105, 0.077, 0.048), lush) * (0.25 + 0.75 * d1.r + 0.75 * d2.b) * (0.75 + 0.5 * d1.b);
            // how rocky it is here, before the stone's own shape has its say
            float crag = max(smoothstep(0.42, 0.7, slope * 1.95 + nB * 0.13 + max(nA, 0.0) * 0.1 + (bend - 0.5) * 0.35) * smoothstep(1.0, 4.0, hgt), vGround.x);
            float soilMask = smoothstep(0.42, 0.95, slope * 4.2 + nB * 0.34 + rag * 0.6 + (bend - 0.5) * 0.8);
            soilMask = max(soilMask * ${lean ? "0.55" : "0.75"}, smoothstep(0.1, 0.5, crag + rag * 0.2) * 0.85);
            green = mix(green, soil, soilMask);

            // ---- the forest floor: dead leaves over dark earth under the trees, showing through the grass at its edges
            float fall = texture2D(litterMap, wxz * ${(1 / litterSize(TERRAIN_SIZE)).toFixed(9)} + 0.5).r;
            float litter = 0.0;
            if (fall > 0.004) {
                ${lean ? `vec3 lt = textureLod(litterTex, wxz.yx * ${w2}, max(0.0, sharp + ${Math.log2(1024 * +w2).toFixed(3)} + 0.35)).rgb;` : `vec3 lt = textureGrad(litterTex, wxz.yx * ${w2}, gX.yx * ${w2}, gY.yx * ${w2}).rgb;`}
                litter = smoothstep(0.24, 0.5, fall * 1.05 + rag * 0.2 + nB * 0.1 + (lt.g - 0.3) * 0.5);
                vec3 leaf = lt * lt * mix(vec3(1.12, 1.06, 0.98), vec3(0.8, 0.77, 0.76), clamp(0.5 + nB + (d2.b - 0.5), 0.0, 1.0));
                green = mix(mix(green, soil, smoothstep(0.15, 0.6, fall) * 0.7), leaf, litter);
            }
            // the sand gives way to grass raggedly: sandy earth first, then tufts
            float edge = hgt - 3.05 - nA * 0.7 - nB * 0.6 - rag * 1.0;
            float grassMask = smoothstep(-0.35, 0.55, edge);
            vec3 col = mix(mix(sand, soil * 1.5 + sand * 0.25, smoothstep(-0.9, 0.1, edge) * 0.75), green, grassMask);

            // ---- rock: where the ground is steep or marked rocky. Its own high pieces break through first, with earth and grass left
            // in its hollows, so the border is as ragged as the stone is
            float rockMask = crag * 1.25 - 0.12 + nB * 0.12 + (d2.b - 0.5) * 1.1 + (d1.b - 0.5) * 0.5 - (d1.g - 0.5) * 0.3 * (1.0 - crag);
            rockMask = smoothstep(0.36, 0.56, rockMask) * smoothstep(0.03, 0.14, crag);
            vec2 rel = vec2(0.0);
            float rkB = d1.b, lichen = 0.0;
            if (rockMask > 0.004) {
                vec3 sideRel = vec3(0.0);
                ${lean ? "" : `// (laid on from three sides: on a steep face the picture from above alone would be drawn out into streaks)
                vec3 tw = pow(max(abs(nW) - 0.3, 0.0), vec3(2.5)); tw /= tw.x + tw.y + tw.z;
                float gyX = dFdx(vPositionW.y), gyY = dFdy(vPositionW.y);
                rel = (textureGrad(reliefTex, wxz * ${w1}, gX * ${w1}, gY * ${w1}).rg - 0.5) * tw.y;
                if (tw.y < 0.995) {
                    vec2 ux = vec2(wxz.y, vPositionW.y) * ${w1}, uz = vec2(wxz.x, vPositionW.y) * ${w1} + 0.37;
                    vec2 xX = vec2(gX.y, gyX) * ${w1}, xY = vec2(gY.y, gyY) * ${w1}, zX = vec2(gX.x, gyX) * ${w1}, zY = vec2(gY.x, gyY) * ${w1};
                    rkB = d1.b * tw.y + textureGrad(detailTex, ux, xX, xY).b * tw.x + textureGrad(detailTex, uz, zX, zY).b * tw.z;
                    vec2 rx = textureGrad(reliefTex, ux, xX, xY).rg - 0.5, rz = textureGrad(reliefTex, uz, zX, zY).rg - 0.5;
                    sideRel = vec3(rz.x * tw.z, rx.y * tw.x + rz.y * tw.z, rx.x * tw.x);
                }
                // (and its big shapes, from the wide one)
                rel += (textureLod(reliefTex, ${turn}, max(0.0, sharp + 6.0)).rg - 0.5) * mat2(0.8, -0.6, 0.6, 0.8) * 0.75;`}
                ${lean ? "" : `// (chips and grain a third the size, up close)
                if (near1 > 0.0) rkB += (textureLod(detailTex, wxz.yx * ${w3} + vPositionW.y * 0.7, max(0.0, sharp + 10.1)).b - 0.5) * 0.6 * near1;`}
                vec3 rock = bedrock(vPositionW, nB * 0.08 + (d2.b - 0.5) * 0.22, clamp(0.35 + nB * 0.8, 0.0, 1.0));
                float under = rockUnder * smoothstep(0.04, 0.2, slope);
                // (rust and damp stains gathering in the hollows)
                rock = mix(rock, vec3(0.23, 0.14, 0.072), smoothstep(0.52, 0.3, d2.b + nB * 0.12) * 0.5);
                rock *= max(0.12, 2.1 * rkB + 1.0 * d2.b - 0.62) * (0.9 + 0.2 * d1.r) * (1.0 - 0.4 * under);
                float crust = 0.0, orange = 0.0;
                ${lean ? "" : `// lichen: round crusts, pale grey green and a few of them orange, on the open tops
                vec2 lc = wxz * ${N ? (Math.round(N * 2.3) / N).toFixed(6) : "2.3"}, li = floor(lc);
                vec3 lh = fract(sin(vec3(dot(li, vec2(127.1, 311.7)), dot(li, vec2(269.5, 183.3)), dot(li, vec2(419.2, 371.9)))) * 43758.5453);
                vec2 lq = lc - li - 0.36 - 0.28 * lh.xy;
                float lr = length(lq) + (d1.b - 0.5) * 0.25 + (d1.g - 0.5) * 0.16;
                crust = smoothstep(0.26 * lh.z, 0.26 * lh.z - 0.05, lr) * step(0.62, lh.z);
                orange = step(0.86, lh.x) * crust;`}
                float film = smoothstep(0.6, 0.78, d2.g + (d1.g - 0.5) * 0.4 + nB * 0.14);
                lichen = max(crust * mix(1.0, 0.35, smoothstep(14.0, 45.0, eyeD)), film * 0.45) * smoothstep(0.55, 0.85, nW.y);
                vec3 lcol = mix(vec3(0.36, 0.39, 0.29), vec3(0.42, 0.25, 0.07), orange);
                rock = mix(rock, lcol * (0.45 + 0.9 * rkB), lichen * 0.55);
                // moss and thin turf in the hollows and along the borders
                float moss = smoothstep(0.5, 0.95, lush + (0.5 - rkB) * 1.4 + (0.5 - d2.b) * 1.6 + rag * 0.2 - slope - crag * 0.25) * smoothstep(3.0, 7.0, hgt);
                rock = mix(rock, vec3(0.07, 0.088, 0.028) * (0.3 + 1.4 * d1.g), moss * 0.85);
                col = mix(col, rock, rockMask);
                ${lean ? "" : `rel = rel * 2.1 * (1.0 - 0.6 * moss) * rockMask;
                terrN = -vec3(rel.x, 0.0, rel.y) - sideRel * 2.1 * rockMask + vec3(0.0, -0.45 * under * rockMask, 0.0);`}
            }

            // how rough each surface is: dry sand dull, the sea-washed strip glossy, the grass and the forest floor in
            // between, bare rock smoother than either; rain then darkens what soaks it up and leaves a film of water on
            // top, gathering into shiny puddles where the ground is flat
            float dryR = mix(mix(0.96, mix(0.84, 0.9, max(jungleMask, litter)), grassMask), 0.8 - 0.12 * rkB + 0.12 * lichen, rockMask);
            dryR = mix(mix(dryR, 0.9, damp * (1.0 - grassMask) * (1.0 - rockMask)), 0.5 + 0.3 * d1.r, wet);
            // (no shine off the ground once there is water over it: that is the surface's)
            dryR = mix(dryR, 1.0, smoothstep(0.0, -0.12, hgt));
            float soak = rainWet * step(0.0, hgt) * (1.0 - wet);
            float porous = mix(mix(1.0, 0.3 + 0.5 * litter, grassMask), 0.8, rockMask);
            col *= 1.0 - 0.35 * soak * porous;
            float pud = smoothstep(0.55, 0.85, nA * 0.5 + 0.5 + nB * 0.25) * smoothstep(0.06, 0.0, slope) * (1.0 - grassMask);
            float wetR2 = mix(mix(0.4, 0.68, grassMask), 0.22, rockMask);
            terrRough = mix(dryR, min(dryR, mix(wetR2, 0.08, pud)), soak);
            col *= 1.0 - 0.15 * soak * pud;
            ${lean ? "" : `
            // relief: the sand's ripples and the dents trodden and blown into it, and clods in the bare earth
            float openS = (1.0 - grassMask) * (1.0 - rockMask);
            if (openS > 0.01 && eyeD < 40.0) {
                vec2 cu = wxz * ${N ? (Math.round(N * 0.3) / N).toFixed(6) : "0.3"};
                vec2 cX = gX * 0.3, cY = gY * 0.3;
                float c0 = textureGrad(reliefTex, cu, cX, cY).b, cx = textureGrad(reliefTex, cu + vec2(0.006, 0.0), cX, cY).b, cz = textureGrad(reliefTex, cu + vec2(0.0, 0.006), cX, cY).b;
                vec2 dent = vec2(cx - c0, cz - c0) * 1.05 * (1.0 - wet) * smoothstep(40.0, 12.0, eyeD);
                dent += vec2(0.5, 0.866) * cos(rip) * 0.15 * ripK;
                terrN += -vec3(dent.x, 0.0, dent.y) * openS;
                col *= 1.0 + (c0 - 0.5) * 0.1 * openS * (1.0 - wet);
            }
            terrN += -vec3(d1.g - 0.5, 0.0, d1.r - 0.5) * 0.3 * grassMask * (1.0 - rockMask) * near1;`}
            // underwater: red is absorbed first, then green, so the shelf fades to turquoise and blue
            float below = max(-hgt, 0.0);
            // (seen from under the water itself less of it goes: down there your eyes get used to the blue)
            col *= exp(-mix(vec3(0.5, 0.075, 0.05), vec3(0.36, 0.08, 0.055), uwEyes) * below);
            surfaceAlbedo = col;
        `);
        if (!lean) m.Fragment_Before_Lights("normalW = normalize(normalW + terrN);");
        m.Fragment_Custom_MetallicRoughness(`
            metallicRoughness.g = terrRough;
        `);
        m.Fragment_Before_FragColor(`
            if (vPositionW.y < 0.05 && vPositionW.y > -10.0) {
                float d = -vPositionW.y;
                // two sheets of the web sliding over each other, bright only where both are; softer the deeper it is
                vec2 q = vPositionW.xz + vec2(sin(vPositionW.z * 0.7 + time * 0.6), cos(vPositionW.x * 0.6 - time * 0.5)) * 0.12;
                float soft = min(d * 0.35, 2.5);
                ${lean ? "float web = texture2D(causticTex, q * 0.26 + vec2(time * 0.012, -time * 0.009), soft).g;" : `float c1 = texture2D(causticTex, q * 0.29 + vec2(time * 0.021, time * 0.013), soft).r;
                float c2 = texture2D(causticTex, vec2(q.x * 0.6 - q.y * 0.8, q.x * 0.8 + q.y * 0.6) * 0.23 - vec2(time * 0.017, -time * 0.019), soft).r;
                float web = min(c1, c2);`}
                float caustic = web * 5.0 - 0.72;
                float sunAmt = max(-sunDirW.y, 0.0);
                float lit = 1.0 + caustic * 1.1 * sunAmt * exp(-d * 0.14) * smoothstep(0.0, 0.35, d);
            #ifndef IMAGEPROCESSINGPOSTPROCESS
                // (a headset: the colour has been through the film curve and gamma by now, where the same light changes less)
                lit = pow(max(lit, 0.05), 0.4);
            #endif
                finalColor.rgb *= lit;
            }
        `);
        const caustics = causticTexture(this.scene, lean);
        m.onBindObservable.add(() => {
            const e = m.getEffect();
            if (!e) return;
            e.setFloat("time", this.time);
            e.setTexture("causticTex", caustics);
            e.setFloat3("sunDirW", sun.x, sun.y, sun.z);
            bindGroundTextures(this.scene, e, !lean);
            bindLitter(this.scene, e);
            e.setTexture("litterMap", litterMap(this.scene));
            e.setFloat("rainWet", surfaceWet.v);
            e.setFloat("uwEyes", seaEyes.under);
            if (pools) {
                e.setTexture("poolTex", poolRectsTexture(this.scene));
                e.setFloat("poolN", POOL_RECTS.n);
            }
        });
        return m;
    }

    /** the height grid between two vertices (both included; -1 and n + 1 are the extra rows) */
    private heights(i0: number, j0: number, i1: number, j1: number): void {
        const w = this.n + 3, s = this.step;
        for (let j = Math.max(-1, j0); j <= Math.min(this.n + 1, j1); j++)
            for (let i = Math.max(-1, i0); i <= Math.min(this.n + 1, i1); i++) this.h[(j + 1) * w + i + 1] = skirtH(-HALF + i * s, -HALF + j * s);
    }

    /** positions and normals between two vertices, from the height grid */
    private vertices(i0: number, j0: number, i1: number, j1: number): void {
        const { n, step: s, h, pos, nrm } = this, w = n + 3;
        for (let j = Math.max(0, j0); j <= Math.min(n, j1); j++) {
            for (let i = Math.max(0, i0); i <= Math.min(n, i1); i++) {
                const k = (j * (n + 1) + i) * 3, g = (j + 1) * w + i + 1;
                pos[k] = -HALF + i * s; pos[k + 1] = h[g]; pos[k + 2] = -HALF + j * s;
                const nx = h[g - 1] - h[g + 1], nz = h[g - w] - h[g + w], l = Math.hypot(nx, 2 * s, nz);
                nrm[k] = nx / l; nrm[k + 1] = (2 * s) / l; nrm[k + 2] = nz / l;
            }
        }
    }

    /** per vertex: bare rock, two sizes of soft patches, and how the ground bends (a hollow 0, flat 0.5, a ridge 1) */
    private looks(): Uint8Array {
        const { n, step: s, h } = this, w = n + 3, out = new Uint8Array((n + 1) * (n + 1) * 4), N = new Noise2D(4242);
        const fbm = (x: number, z: number, f: number, ox: number, oz: number) => (PLANET.on ? loopNoise(N, x, z, f, 2) : N.fbm(x * f + ox, z * f + oz, 2));
        const r = Math.max(1, Math.round(6 / s));
        const b = (v: number) => Math.round(clamp(v, 0, 1) * 255);
        for (let j = 0; j <= n; j++) {
            for (let i = 0; i <= n; i++) {
                const x = -HALF + i * s, z = -HALF + j * s, g = (j + 1) * w + i + 1, o = (j * (n + 1) + i) * 4;
                if (h[g] < -12) { out[o + 1] = out[o + 2] = out[o + 3] = 128; continue; }
                out[o] = b(rockiness(x, z));
                out[o + 1] = b(0.5 + 0.75 * fbm(x, z, 0.017, 0, 0));
                out[o + 2] = b(0.5 + 0.7 * fbm(x, z, 0.07, 31, -17));
                const i0 = Math.max(0, i + 1 - r), i1 = Math.min(w - 1, i + 1 + r), j0 = Math.max(0, j + 1 - r) * w, j1 = Math.min(w - 1, j + 1 + r) * w;
                out[o + 3] = b(0.5 + (h[g] - (h[(j + 1) * w + i0] + h[(j + 1) * w + i1] + h[j0 + i + 1] + h[j1 + i + 1]) / 4) * 0.55);
            }
        }
        return out;
    }

    /** how far a tile's ground lies from its own coarser grids, at worst */
    private measure(t: number): void {
        const { seg, h, levels, err } = this, w = this.n + 3, ti = t % TILES, tj = (t / TILES) | 0, g0 = (tj * seg + 1) * w + ti * seg + 1;
        let top = -1e9;
        for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) top = Math.max(top, h[g0 + j * w + i]);
        this.peak[t] = top + 0.5;
        for (let l = 1; l < levels; l++) {
            const st = 1 << l;
            let e = err[t * levels + l - 1];
            for (let j = 0; j < seg; j += st) {
                for (let i = 0; i < seg; i += st) {
                    const g = g0 + j * w + i, a = h[g], c = h[g + st], d = h[g + st * w], f = h[g + st * w + st];
                    for (let v = 0; v <= st; v++) {
                        for (let u = 0; u <= st; u++) {
                            // (the two triangles of a cell, cut from +x to +z)
                            const fu = u / st, fv = v / st;
                            const y = fu + fv <= 1 ? a + (c - a) * fu + (d - a) * fv : f + (d - f) * (1 - fu) + (c - f) * (1 - fv);
                            // (the deep sea's floor and walls are hardly seen through the water)
                            const y0 = h[g + v * w + u], q = Math.abs(y0 - y) * (y0 < -6 ? 0.12 : 1);
                            if (q > e) e = q;
                        }
                    }
                }
            }
            err[t * levels + l] = e;
        }
    }

    /** has the camera moved or turned enough to choose the triangles afresh? */
    private look(): void {
        const cam = this.scene.activeCamera;
        if (!cam) return;
        const c = cam.globalPosition, a = this.at, f = cam.getWorldMatrix().m;
        // the way it looks, along the ground (its own z axis: forwards or backwards by the scene's handedness)
        const sg = this.scene.useRightHandedSystem ? -1 : 1, fx = f[8] * sg, fy = Math.abs(f[9]), fz = f[10] * sg, fl = Math.hypot(fx, fz);
        // half the width it sees, along the ground: wider the more it looks up or down, everything when nearly straight down
        const tv = Math.tan((cam.fov || 0.8) / 2), th = Math.max(tv * this.scene.getEngine().getAspectRatio(cam), 1.45), reach = fl - tv * fy;
        const half = reach > 0.25 && c.y < 60 ? Math.min(3.2, Math.atan(th / reach) + 0.3) : 9;
        const turned = half < 3 && (fx * a.dx + fz * a.dz) / (fl || 1) < 0.965;
        // (on the planet the horizon is close, and moves with how high you are)
        if (ridgeVersion() === this.ridge && !turned && half <= a.half + 0.1 && half > a.half - 0.6 && Math.abs(c.x - a.x) + Math.abs(c.y - a.y) + Math.abs(c.z - a.z) < 5) return;
        a.x = c.x; a.y = c.y; a.z = c.z; a.half = half;
        if (fl > 1e-3) { a.dx = fx / fl; a.dz = fz / fl; }
        this.detail();
    }

    /** picks every tile's level of detail, and rebuilds the triangles if any changed */
    private detail(): void {
        this.ridge = ridgeVersion();
        const { seg, step, levels, err, lod, shown, idx, tol } = this, span = seg * step, { x: cx, y: cy, z: cz, dx: vx, dz: vz, half } = this.at;
        const tan = Math.tan(Math.min(half, 1.55)), sin = Math.sin(Math.min(half, 1.57));
        let changed = false;
        for (let t = 0; t < TILES * TILES; t++) {
            const x0 = -HALF + (t % TILES) * span, z0 = -HALF + ((t / TILES) | 0) * span;
            const mx = off(x0 + span / 2 - cx), mz = off(z0 + span / 2 - cz);
            const dx = Math.max(0, Math.abs(mx) - span / 2), dz = Math.max(0, Math.abs(mz) - span / 2), dy = Math.max(0, cy - 45);
            const d = Math.hypot(dx, dy, dz);
            let l = 0;
            while (l + 1 < levels && d > 32 << l && err[t * levels + l + 1] < d * tol) l++;
            // (a little slack before going finer again, so a tile does not flip to and fro)
            const was = lod[t];
            if (was !== 255 && l < was && d * 1.12 > 32 << (was - 1) && err[t * levels + was] < d * 1.12 * tol) l = was;
            if (l !== was) { lod[t] = l; changed = true; }
            // in view? (its circle against the wedge the camera looks along; never for the tiles close by)
            const along = mx * vx + mz * vz, side = Math.abs(mx * vz - mz * vx), r = span * 0.72;
            let see: number = half > 1.5 ? (half > 3 || d < 40 || along > -r ? 1 : 0) : d < 40 || side - along * tan < r / Math.max(0.2, 1 - sin * sin) ** 0.5 ? 1 : 0;
            // (nor what lies wholly behind the curve of the planet)
            if (see && PLANET.on && overHorizon(Math.hypot(dx, dz), this.peak[t])) see = 0;
            // (nor behind a hill)
            if (see && d > 12 && behindLand(x0 + span / 2, z0 + span / 2, r, this.peak[t])) see = 0;
            if (see !== shown[t]) { shown[t] = see; changed = true; }
        }
        if (!changed) return;
        const n1 = this.n + 1;
        let o = 0;
        for (let t = 0; t < TILES * TILES; t++) {
            if (!shown[t]) continue;
            const ti = t % TILES, tj = (t / TILES) | 0, st = 1 << lod[t], base = tj * seg * n1 + ti * seg;
            // the coarser of this tile's grid and its neighbour's, along each edge: the finer side bends to the coarser
            // (the planet's edges meet each other: the neighbour there is the tile on the far side)
            const nb = (i: number, j: number) => {
                if (PLANET.on) { i = (i + TILES) % TILES; j = (j + TILES) % TILES; } else if (i < 0 || j < 0 || i >= TILES || j >= TILES) return st;
                return Math.max(st, 1 << lod[j * TILES + i]);
            };
            const W = nb(ti - 1, tj), E = nb(ti + 1, tj), S = nb(ti, tj - 1), N = nb(ti, tj + 1);
            const at = (i: number, j: number) => {
                if (i === 0) j -= j % W; else if (i === seg) j -= j % E;
                if (j === 0) i -= i % S; else if (j === seg) i -= i % N;
                return base + j * n1 + i;
            };
            for (let j = 0; j < seg; j += st) {
                for (let i = 0; i < seg; i += st) {
                    const a = at(i, j), b = at(i + st, j), c = at(i, j + st), d = at(i + st, j + st);
                    // Babylon (right-handed mode) faces: clockwise seen from above
                    if (a !== b && a !== c && b !== c) { idx[o++] = a; idx[o++] = b; idx[o++] = c; }
                    if (b !== c && b !== d && c !== d) { idx[o++] = b; idx[o++] = d; idx[o++] = c; }
                }
            }
        }
        const m = this.mesh, buf = m.geometry!.getIndexBuffer()!;
        this.scene.getEngine().updateDynamicIndexBuffer(buf, idx.subarray(0, o));
        m.subMeshes[0].indexCount = o;
    }

    /** The ground inside this world rectangle changed (a building site was cut or restored). */
    refresh(x0: number, z0: number, x1: number, z1: number): void {
        ridgeStale();
        const { n, step: s, seg } = this, n1 = n + 1;
        const lo = (v: number) => Math.floor((v + HALF) / s), hi = (v: number) => Math.ceil((v + HALF) / s);
        const i0 = lo(x0), i1 = hi(x1), j0 = Math.max(0, lo(z0) - 1), j1 = Math.min(n, hi(z1) + 1);
        if (i1 < -1 || i0 > n + 1 || j1 < j0) return;
        this.heights(i0, lo(z0), i1, hi(z1));
        this.vertices(i0 - 1, j0, i1 + 1, j1);
        // (whole rows: they lie together in the buffers)
        const from = j0 * n1 * 3, to = (j1 + 1) * n1 * 3;
        const eng = this.scene.getEngine();
        eng.updateDynamicVertexBuffer(this.mesh.getVertexBuffer(VertexBuffer.PositionKind)!.getBuffer()!, this.pos.subarray(from, to), from * 4);
        eng.updateDynamicVertexBuffer(this.mesh.getVertexBuffer(VertexBuffer.NormalKind)!.getBuffer()!, this.nrm.subarray(from, to), from * 4);
        for (let tj = Math.max(0, Math.floor((j0 - 1) / seg)); tj <= Math.min(TILES - 1, Math.floor(j1 / seg)); tj++)
            for (let ti = Math.max(0, Math.floor((i0 - 1) / seg)); ti <= Math.min(TILES - 1, Math.floor((i1 + 1) / seg)); ti++) this.measure(tj * TILES + ti);
        this.detail();
    }
}
