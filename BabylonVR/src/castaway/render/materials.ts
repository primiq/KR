import { type BaseTexture, Color3, Constants, type Effect, PBRMaterial, RawTexture, type Scene, StandardMaterial, Texture } from "@babylonjs/core";
import { PBRCustomMaterial } from "@babylonjs/materials";
import groundDetailJpg from "../assets/ground/ground_detail.jpg?url";
import groundReliefJpg from "../assets/ground/ground_relief.jpg?url";
import groundLitterJpg from "../assets/ground/ground_litter.jpg?url";
import { PLANET, PLANET_P } from "../world/planet";
import { FoliagePlugin } from "./foliage";

/** GLSL value noise in [-1, 1] (stands in for three's mx_noise_float in Castaway's node materials). */
export const NOISE_GLSL = `
float cHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    float n = mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
                  mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y), f.z);
    return n * 2.0 - 1.0;
}
float cHash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

/** 0..1 how wet the rain has left everything out of doors (weather.ts sets it): the ground and rocks darken and shine */
export const surfaceWet = { v: 0 };

const cache = new Map<string, unknown>();
function once<T>(key: string, make: () => T): T {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key) as T;
}

/** Vertex-coloured, double-sided, wind-blown plant material. */
export function foliageMaterial(scene: Scene, name: string, amp: number, push = false, storm = 1): PBRMaterial {
    return once(`fol:${name}`, () => {
        const m = new PBRMaterial(name, scene);
        m.metallic = 0;
        m.roughness = 0.82;
        m.backFaceCulling = amp <= 0;
        m.twoSidedLighting = true;
        m.albedoColor = new Color3(1, 1, 1);
        if (amp > 0) {
            // (no translucency: Babylon's adds the same light to every surface whatever its colour, so it greened the palm trunks
            //  and washed out the leaves; Castaway's foliage has none either)
            new FoliagePlugin(m, amp, push, storm, name === "palm" || name === "jungle", name === "jungle",
                name === "palm" ? 0.55 : name === "jungle" ? 1 : name === "bush" ? 0.8 : name === "fern" || name === "bigLeaf" ? 0.9 : name.startsWith("grass") ? 1 : 0);
            // (no sheen: on thin grass blades seen against a low sun it turned whole meadows frosty white. The light through
            //  the leaves, FoliagePlugin, gives the glow instead)
        }
        return m;
    });
}

/** the ground's and the rocks' two packed textures (scripts/build-ground.py), shared by the terrain and every stone;
 *  and the forest floor's picture, the terrain's alone.
 *  `lean`: a small GPU (the low preset, phones, headsets): no relief on either, fewer texture reads */
export const groundDetail = { lean: false };
/** how far under the sea the eyes are, 0 or 1 with a moment between (atmosphere.ts sets it): the sea floor keeps more of its own colour then */
export const seaEyes = { under: 0 };
let ground: { detail: Texture; relief: Texture; litter: Texture } | null = null;
let groundWait: RawTexture | null = null;
export async function loadGroundTextures(scene: Scene): Promise<void> {
    if (ground) return;
    const tex = (url: string) => {
        const t = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
        // (three measurements side by side, not a colour)
        t.gammaSpace = false;
        t.anisotropicFilteringLevel = groundDetail.lean ? 4 : 8;
        return t;
    };
    ground = { detail: tex(groundDetailJpg), relief: tex(groundReliefJpg), litter: tex(groundLitterJpg) };
}
/** the same two textures for a material plugin to bind itself */
export function groundTextures(scene: Scene): { detail: BaseTexture; relief: BaseTexture } {
    if (!ground) void loadGroundTextures(scene);
    groundWait ??= RawTexture.CreateRGBATexture(new Uint8Array([128, 128, 128, 255]), 1, 1, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
    return { detail: ground!.detail.isReady() ? ground!.detail : groundWait, relief: ground!.relief.isReady() ? ground!.relief : groundWait };
}
/** sets `detailTex` and `reliefTex` for a material (called from its onBind): plain grey, which changes nothing, until they arrive */
export function bindGroundTextures(scene: Scene, e: Effect, relief: boolean): void {
    if (!ground) void loadGroundTextures(scene);
    groundWait ??= RawTexture.CreateRGBATexture(new Uint8Array([128, 128, 128, 255]), 1, 1, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
    e.setTexture("detailTex", ground!.detail.isReady() ? ground!.detail : groundWait);
    if (relief) e.setTexture("reliefTex", ground!.relief.isReady() ? ground!.relief : groundWait);
}

/** sets `litterTex`, the forest floor's picture (a colour, still as the eye sees it: the shader makes light of it) */
export function bindLitter(scene: Scene, e: Effect): void {
    if (!ground) void loadGroundTextures(scene);
    e.setTexture("litterTex", ground!.litter.isReady() ? ground!.litter : groundWait);
}

/**
 * The colour of the bedrock, one and the same for the ground, the ledges standing out of it and the boulders lying on it: the beds
 * it was laid down in, from a hand to a metre thick and all tilted one way, each its own colour. `p`: the place, `warp`: about -0.5
 * to 0.5, how the beds wander there, `cool`: 0 to 1, greyer. The dark line under a hard bed comes back in `under`.
 */
export const bedrockGLSL = () => `
float rockUnder = 0.0;
vec3 bedrock(vec3 p, float warp, float cool) {
    float bed = 6.2832 * (p.y * 0.42 + ${PLANET.on ? `p.x * ${(30 / PLANET_P).toFixed(7)} - p.z * ${(22 / PLANET_P).toFixed(7)}` : "p.x * 0.036 - p.z * 0.026"} + warp);
    float band = sin(bed) * 0.45 + sin(bed * 3.0 + 1.0) * 0.4 + sin(bed * 7.0 + 2.0) * 0.3;
    rockUnder = smoothstep(0.8, 0.98, sin(bed * 6.0 + warp * 9.0));
    vec3 c = mix(vec3(0.15, 0.128, 0.108), vec3(0.4, 0.32, 0.22), clamp(0.5 + band * 0.85, 0.0, 1.0));
    return mix(c, vec3(0.27, 0.262, 0.25), cool * 0.45);
}
`;

/**
 * The island's rocks, two quite different stones. Boulders (stone): weathered warm grey stone in broken slabs with dark
 * cracks, speckled with grains, moss and lichen on the tops and a dark wet band at the waterline, from the ground's packed
 * textures laid on from three sides in world space.
 * `ore`: a charcoal iron-rich rock with rusty stains, threaded with veins of polished metal (brassy, silvery, with a hint of
 * a tarnished rainbow sheen) that mirror the sky, and tiny crystals in them that glint as you move.
 */
export function rockMaterial(scene: Scene, ore = false, local = false): PBRCustomMaterial {
    return once(`rock:${ore}:${local}`, () => {
        const m = new PBRCustomMaterial(ore ? "oreRock" : local ? "rockLocal" : "rock", scene);
        const lean = groundDetail.lean;
        // (`local`: worked out on the mesh's own coordinates, for something that moves (a furnace on a raft): the stone goes
        //  with it instead of sliding over it)
        if (local) { m.Vertex_Definitions("varying vec3 vLocP; varying vec3 vLocN;"); m.Vertex_MainEnd("vLocP = positionUpdated; vLocN = normalUpdated;"); }
        m.metallic = 0;
        m.roughness = ore ? 0.6 : 0.82;
        m.AddUniform("detailTex", "sampler2D", null as never);
        m.AddUniform("reliefTex", "sampler2D", null as never);
        m.AddUniform("rockWet", "float", 0);
        // (worked out once, with the colour, and used again further down)
        m.Fragment_Definitions((local ? "varying vec3 vLocP; varying vec3 vLocN;\n" : "") + "float rockRough = 0.82; float rockMetal = 0.0; vec3 rockN = vec3(0.0);\n" + (ore ? "" : bedrockGLSL()) + (ore ? NOISE_GLSL + `
float rockVein(vec3 wp, float wob) {
    // seams running through the rock, and nuggets where they swell
    float v = abs(cNoise(wp * 1.7 + 7.0) + wob * 0.22);
    float seam = 1.0 - smoothstep(0.05, 0.13, v);
    float nug = smoothstep(0.68, 0.8, cNoise(wp * 2.2 + 13.0) * 0.5 + 0.5 + wob * 0.05);
    return max(seam, nug);
}
` : ""));
        m.Fragment_Custom_Albedo(`
            vec3 wp = ${local ? "(vLocP + vec3(0.0, 2.0, 0.0))" : "vPositionW"};
            vec3 nW = normalize(${local ? "vLocN" : "vNormalW"});
            vec3 bw = max(abs(nW) - 0.3, 0.0); bw /= (bw.x + bw.y + bw.z);
            vec2 px = wp.zy * 0.43 + 0.37, py = wp.xz * 0.43, pz = wp.xy * 0.43 + 0.71;
            // r and g: fine grains, b: the stone's slabs (light) and cracks (dark)
            vec3 t = texture2D(detailTex, px).rgb * bw.x + texture2D(detailTex, py).rgb * bw.y + texture2D(detailTex, pz).rgb * bw.z;
            // big soft patches: one slanting look at the cloudy channel
            float cloud = (texture2D(reliefTex, wp.xz * 0.17 + wp.y * vec2(0.11, -0.13)).b - 0.5) * 2.4;
            float grain = t.r - 0.5, slab = t.b;
            ${ore ? `
            // charcoal host rock with rusty stains
            vec3 col = mix(vec3(0.07, 0.066, 0.062), vec3(0.125, 0.112, 0.1), slab) * (0.35 + 1.3 * slab) * (1.0 + grain * 0.7);
            col = mix(col, vec3(0.24, 0.1, 0.035) * (0.5 + slab), smoothstep(0.05, 0.6, cloud + slab - 0.5) * 0.6);
            // the veins: brass to silver, with a thin-film rainbow where the metal has tarnished
            float vein = rockVein(wp, (slab - 0.5) * 2.0 + cloud * 0.4);
            vec3 metal = mix(vec3(0.95, 0.72, 0.36), vec3(0.84, 0.84, 0.86), smoothstep(-0.3, 0.5, cloud));
            vec3 film = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + cloud * 0.8 + dot(nW, vec3(0.3, 0.6, 0.2))));
            metal = mix(metal, metal * film * 1.3, smoothstep(0.1, 0.6, -cloud) * 0.35) * (0.75 + 0.5 * slab);
            col = mix(col, metal, vein);
            rockMetal = vein * 0.85;
            rockRough = mix(0.8, 0.24 + 0.2 * (t.g - 0.4), vein);
            ` : `
            // the bedrock's own beds and colours, weathered: rust and damp in the hollows, browner towards the foot
            vec3 col = bedrock(wp, cloud * 0.04, clamp(0.5 + cloud, 0.0, 1.0)) * 1.12;
            col *= (0.05 + 1.75 * slab) * (1.0 + grain * 0.5) * (1.0 - 0.45 * rockUnder * (1.0 - nW.y * nW.y));
            col = mix(col, col * vec3(0.85, 0.7, 0.54), smoothstep(0.35, -0.5, nW.y + cloud * 0.5) * 0.6);
            // pale lichen in blotches on the sunny side
            float lichen = smoothstep(0.1, 0.45, cloud * 0.7 + (t.g - 0.5) + (slab - 0.5) * 0.8 - 0.12) * smoothstep(0.0, 0.7, nW.y);
            col = mix(col, vec3(0.36, 0.37, 0.27) * (0.5 + slab), lichen * 0.35);
            rockRough = 0.9 - 0.16 * slab;`}
            float moss = smoothstep(0.66, 0.95, nW.y + (0.5 - slab) * 0.75) * smoothstep(-0.05, 0.5, cloud + (t.g - 0.5) * 0.7);
            col = mix(col, vec3(0.085, 0.125, 0.02) * (0.25 + 1.5 * t.g), moss * ${ore ? "0.4" : "0.8"});
            rockRough = mix(rockRough, 0.95, moss * ${ore ? "0.4" : "0.8"});
            // dark and wet where the sea reaches, and all over after rain
            float shore = ${local ? "0.0" : "1.0 - smoothstep(0.0, 1.0, wp.y)"};
            col *= 1.0 - 0.45 * shore;
            col *= 1.0 - 0.38 * rockWet;
            rockRough = mix(rockRough, 0.32, shore);
            // (rain: a film of water over the whole stone, glossier still in its hollows)
            rockRough = mix(rockRough, min(rockRough, mix(0.16, 0.3, slab)), rockWet);
            ${lean ? "" : `
            // the relief of the slabs and cracks, from the same three sides
            vec2 rx = texture2D(reliefTex, px).rg - 0.5, ry = texture2D(reliefTex, py).rg - 0.5, rz = texture2D(reliefTex, pz).rg - 0.5;
            rockN = -(vec3(0.0, rx.y, rx.x) * bw.x + vec3(ry.x, 0.0, ry.y) * bw.y + vec3(rz.x, rz.y, 0.0) * bw.z) * (1.0 - 0.6 * moss) * ${ore ? "1.3" : "1.7"};`}
            surfaceAlbedo = col;
        `);
        // (`local`: its relief is worked out in the mesh's own axes and it may be turned: left out there)
        if (!lean && !local) m.Fragment_Before_Lights("normalW = normalize(normalW + rockN);");
        m.Fragment_Custom_MetallicRoughness(`
            metallicRoughness.r = rockMetal;
            metallicRoughness.g = rockRough;
        `);
        if (ore) {
            // tiny crystals in the veins: a pin-prick of light that comes and goes as you move
            m.Fragment_Before_FragColor(`
                if (rockMetal > 0.05) {
                    vec3 cp = floor(vPositionW * 22.0);
                    float h = fract(sin(dot(cp, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
                    vec3 vd = normalize(vEyePosition.xyz - vPositionW);
                    float tw = pow(max(0.0, sin(dot(vd, vec3(17.0, 23.0, 19.0)) + h * 40.0)), 24.0);
                    finalColor.rgb += vec3(1.0, 0.92, 0.75) * tw * step(0.93, h) * rockMetal * 1.6;
                }
            `);
        }
        m.onBindObservable.add(() => {
            const e = m.getEffect();
            if (!e) return;
            bindGroundTextures(scene, e, true);
            e.setFloat("rockWet", local ? 0 : surfaceWet.v);
        });
        return m;
    });
}

/**
 * Timber: boards with dark gaps and grain, worked out on whichever plane each face lies in (walls stand boards up,
 * slabs lay them along the floor) so pieces line up whichever way they are turned.
 */
function plankMaterial(scene: Scene, name: string, base: Color3, alt: Color3, wall: boolean, local = false): PBRCustomMaterial {
    const m = new PBRCustomMaterial(name, scene);
    m.metallic = 0;
    m.roughness = 0.9;
    // (`local`: worked out on the mesh's own coordinates, for something that moves (a boat's deck): the boards go with it)
    if (local) { m.Vertex_Definitions("varying vec3 vLocP; varying vec3 vLocN;"); m.Vertex_MainEnd("vLocP = positionUpdated; vLocN = normalUpdated;"); }
    m.Fragment_Definitions((local ? "varying vec3 vLocP; varying vec3 vLocN;\n" : "") + NOISE_GLSL);
    m.Fragment_Custom_Albedo(`
        vec3 wp = ${local ? "vLocP" : "vPositionW"}; vec3 nW = normalize(${local ? "vLocN" : "vNormalW"});
        float ax = abs(nW.x), ay = abs(nW.y);
        // board direction: across a wall face, along x on floors
        float u = ay > 0.6 ? wp.x * ${wall ? "3.3" : "2.2"} : (ax > 0.6 ? wp.z : wp.x) * ${wall ? "3.3" : "2.2"};
        float along = ay > 0.6 ? wp.z : wp.y;
        float id = floor(u);
        float rnd = fract(sin(id * 12.9898) * 43758.5453);
        float f = fract(u);
        float gap = smoothstep(0.0, 0.05, f) * smoothstep(1.0, 0.95, f);
        float grain = cNoise(vec3(u * 8.0, along * 2.5, id));
        float knot = smoothstep(0.82, 0.95, cNoise(vec3(u * 2.0, along * 1.4, id * 3.0)));
        vec3 col = mix(vec3(${base.r}, ${base.g}, ${base.b}), vec3(${alt.r}, ${alt.g}, ${alt.b}), rnd) * (0.9 + grain * 0.12) * (0.5 + gap * 0.5) * (1.0 - knot * 0.35);
        surfaceAlbedo = col;
    `);
    return m;
}

/** the boat's deck: the floor planks, fixed to the boat as it sails */
export function deckMaterial(scene: Scene): PBRCustomMaterial {
    return once("deckWood", () => plankMaterial(scene, "planksDeck", Color3.FromHexString("#c08c58").toLinearSpace(), Color3.FromHexString("#a87a48").toLinearSpace(), false, true));
}

/** a raft's walls: the wall planks, fixed to the raft as it sails */
export function deckWallMaterial(scene: Scene): PBRCustomMaterial {
    return once("deckWallWood", () => plankMaterial(scene, "planksDeckWall", Color3.FromHexString("#d2a06a").toLinearSpace(), Color3.FromHexString("#bd8b56").toLinearSpace(), true, true));
}

export interface WoodMats { wall: PBRCustomMaterial; slab: PBRCustomMaterial; beam: PBRMaterial; pile: PBRMaterial }
export function woodMaterials(scene: Scene): WoodMats {
    return once("wood", () => {
        const lin = (h: string) => Color3.FromHexString(h).toLinearSpace();
        const beam = new PBRMaterial("beam", scene);
        beam.albedoColor = lin("#7d5530");
        beam.roughness = 0.9;
        beam.metallic = 0;
        const pile = new PBRMaterial("pile", scene);
        pile.albedoColor = lin("#5c4128");
        pile.roughness = 1;
        pile.metallic = 0;
        return {
            wall: plankMaterial(scene, "planksWall", lin("#d2a06a"), lin("#bd8b56"), true),
            slab: plankMaterial(scene, "planksSlab", lin("#c08c58"), lin("#a87a48"), false),
            beam,
            pile,
        };
    });
}

/** Dressed stone laid in courses with recessed lime mortar, worked out in world space so courses run on between pieces. */
function masonryMaterial(scene: Scene, paving: boolean): PBRCustomMaterial {
    const m = new PBRCustomMaterial(paving ? "paving" : "masonry", scene);
    m.metallic = 0;
    m.roughness = 0.93;
    m.Fragment_Definitions(NOISE_GLSL);
    m.Fragment_Custom_Albedo(`
        vec3 wp = vPositionW; vec3 nW = normalize(vNormalW);
        float ax = abs(nW.x), ay = abs(nW.y);
        vec2 uv0 = ay > 0.6 ? wp.xz : (ax > 0.6 ? wp.zy : wp.xy);
        float rowH = ${paving ? "0.62" : "0.34"};
        float row = floor(uv0.y / rowH);
        float len = ${paving ? "0.75" : "0.42"} + cHash2(vec2(row, 3.1)) * ${paving ? "0.35" : "0.3"};
        float u = uv0.x / len + cHash2(vec2(row, 7.7));
        float colI = floor(u);
        float fx = fract(u), fy = fract(uv0.y / rowH);
        float wob = cNoise(vec3(uv0 * 9.0, 2.0)) * 0.012;
        float edge = min(min(fx, 1.0 - fx) * len, min(fy, 1.0 - fy) * rowH) + wob;
        float joint = 1.0 - smoothstep(0.008, 0.022, edge);
        float dome = smoothstep(0.0, 0.09, edge);
        float id = cHash2(vec2(colI, row));
        float grit = cNoise(vec3(uv0 * 22.0, id * 9.0));
        float mott = cNoise(vec3(uv0 * 3.2, id * 4.0));
        float pick = id * 3.0;
        vec3 stone = mix(vec3(0.36, 0.32, 0.25), vec3(0.23, 0.2, 0.16), smoothstep(0.0, 1.0, pick));
        stone = mix(stone, vec3(0.45, 0.41, 0.31), smoothstep(2.0, 3.0, pick));
        stone = mix(stone, vec3(0.31, 0.25, 0.17), cHash2(vec2(row, colI + 17.0)) * 0.35);
        stone *= (0.88 + mott * 0.12) * (0.93 + grit * 0.09);
        float lichen = smoothstep(0.55, 0.85, mott + grit * 0.3) * smoothstep(0.2, 0.9, nW.y + 0.4);
        stone = mix(stone, vec3(0.2, 0.23, 0.08), lichen * 0.25);
        stone *= 0.78 + dome * 0.22;
        vec3 mortar = vec3(0.48, 0.44, 0.33) * (0.62 + grit * 0.1);
        surfaceAlbedo = mix(stone, mortar, joint);
    `);
    return m;
}
export function stoneMaterials(scene: Scene) {
    return once("stone", () => ({ wall: masonryMaterial(scene, false), slab: masonryMaterial(scene, true) }));
}

/** Window glass: clear straight on, catching the sky at a slant. */
export function glassMaterial(scene: Scene): PBRMaterial {
    return once("glass", () => {
        const m = new PBRMaterial("glass", scene);
        m.albedoColor = new Color3(0.85, 0.95, 0.96);
        m.metallic = 0;
        m.roughness = 0.04;
        m.alpha = 0.18;
        m.backFaceCulling = false;
        m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        m.indexOfRefraction = 1.5;
        return m;
    });
}

/** The green / red see-through preview of something about to be placed. */
export function ghostMaterial(scene: Scene, name: string): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    m.disableLighting = true;
    m.emissiveColor = new Color3(0.3, 1, 0.54);
    m.alpha = 0.42;
    m.backFaceCulling = false;
    m.zOffset = -2;
    m.disableDepthWrite = true;
    m.alphaMode = Constants.ALPHA_COMBINE;
    return m;
}
export function setGhostOk(m: StandardMaterial, ok: boolean) {
    m.emissiveColor.set(ok ? 0.3 : 1, ok ? 1 : 0.35, ok ? 0.54 : 0.3);
}

/** Plain PBR colour (sRGB hex). */
export function solid(scene: Scene, hex: string, roughness = 0.9, metallic = 0): PBRMaterial {
    return once(`solid:${hex}:${roughness}:${metallic}`, () => {
        const m = new PBRMaterial(`c${hex}`, scene);
        m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
        m.roughness = roughness;
        m.metallic = metallic;
        return m;
    });
}

/** Unlit glowing colour (flames, embers, lamps). */
export function glow(scene: Scene, hex: string, alpha = 1): StandardMaterial {
    return once(`glow:${hex}:${alpha}`, () => {
        const m = new StandardMaterial(`g${hex}`, scene);
        m.disableLighting = true;
        m.emissiveColor = Color3.FromHexString(hex);
        m.alpha = alpha;
        if (alpha < 1) {
            m.alphaMode = Constants.ALPHA_ADD;
            m.disableDepthWrite = true;
        }
        m.backFaceCulling = false;
        return m;
    });
}

/** Castaway's fish: vertex-coloured, with a side-to-side tail beat (the tail weight rides in the colour alpha, see sealife). */
export function fishMaterial(scene: Scene, amp: number): PBRCustomMaterial {
    return once(`fish:${amp.toFixed(3)}`, () => {
        const m = new PBRCustomMaterial(`fish${amp.toFixed(2)}`, scene);
        m.metallic = 0.15;
        m.roughness = 0.4;
        m.AddUniform("fishTime", "float", 0);
        m.Vertex_Before_PositionUpdated(`
            #ifdef VERTEXCOLOR
            float wig = fract(color.a) / 0.66;
            positionUpdated.x += sin(fishTime * 11.0 + positionUpdated.x * 3.1 + positionUpdated.z * 2.3) * wig * ${amp.toFixed(4)};
            #endif
        `);
        m.onBindObservable.add(() => m.getEffect()?.setFloat("fishTime", performance.now() / 1000));
        return m;
    });
}
