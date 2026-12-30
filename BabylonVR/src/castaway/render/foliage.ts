import { type Material, MaterialPluginBase, type MaterialDefines, type Scene, ShaderLanguage, type UniformBuffer, Vector4 } from "@babylonjs/core";
import { barkTexture, leavesAreSmall } from "./leaves";
import { VELOCITY_FIX } from "./velocity";

/** where the bark's coordinates sit in a plant's texture coordinates: past the right edge of the leaf picture (which gives its
 *  solid white corner there), scaled down so the leaf picture's mip levels never notice */
export const BARK_UV = 1.5, BARK_SCALE = 0.02;

/** Shared clock and inputs for every foliage material. */
export const Wind = {
    time: 0,
    /** weather wind: 1 = a breeze; 2-4 = storm (bends further, thrashes) */
    strength: 1,
    /** up to four things pushing through the plants: (x, feet y, z, radius); radius 0 = unused */
    push: [0, 1, 2, 3].map(() => new Vector4(0, -1e4, 0, 0.01)),
    /** the last tree hit: (x, z, time, strength) */
    shake: new Vector4(0, 0, -100, 0),
    /** the sun for light shining through leaves: (direction towards the sun, 0) and (colour x strength, 0); atmosphere sets it */
    sunDir: new Vector4(0, 1, 0, 0),
    sunCol: new Vector4(0, 0, 0, 0),
};
let driven: Scene | null = null;
export function driveWind(scene: Scene) {
    if (driven === scene) return;
    driven = scene;
    scene.onBeforeRenderObservable.add(() => (Wind.time += scene.getEngine().getDeltaTime() / 1000));
}
/** A tree being chopped: its leaves shiver for a moment. */
export function shakeFoliage(x: number, z: number, strength = 1) {
    Wind.shake.set(x, z, Wind.time, strength);
}

/**
 * Every plant its own shade: a gentle drift from yellower to bluer green from one part of the island to the next, and a
 * little of its own on top, worked out from where it stands (so a tree, its far version and its picture all agree).
 */
export const FOL_TINT = `
vec3 folTint(vec2 p, float k) {
    float w = 0.6 * sin(p.x * 0.083 + 1.7 * sin(p.y * 0.051)) * sin(p.y * 0.067 + 1.1) + 0.5 * sin(p.x * 1.71 + p.y * 2.93);
    float l = sin(p.x * 2.37 - p.y * 1.33);
    return vec3(1.0 + k * (0.24 * w + 0.07 * l), 1.0 + k * (0.05 * w + 0.09 * l), 1.0 + k * (0.05 * l - 0.16 * w));
}
`;

/**
 * Sunlight that comes through a leaf: gold-green, brightest looking towards the sun, and a soft glow on the whole side of a plant that
 * faces away from it (leaves are thin: the far side of a crown is never as dark as a wall). N: the way it faces, V: to the eye.
 */
export const FOL_GLOW = `
vec3 folGlow(vec3 N, vec3 V, vec3 S) {
    float b = pow(max(dot(-V, S), 0.0), 4.0) * (0.35 + 0.65 * (1.0 - abs(dot(N, S))));
    float w = 0.17 * smoothstep(-0.35, 0.8, -dot(N, S)) * clamp(S.y * 4.0, 0.0, 1.0);
    return vec3(1.12, 1.1, 0.62) * (b + w);
}
`;

/**
 * Castaway's foliage wind as a Babylon material plugin: per-vertex `sway` (how far that part bends) and `flutter`
 * (both packed into the vertex colour's alpha by meshFromThree)
 * (leaf flicker) weights from the plant generators, gusts travelling across the island, leaves shivering on a tree
 * that was just hit, and grass / bushes bending away from people walking through them. Runs in world space after
 * (thin-)instancing, so every copy moves differently.
 */
export class FoliagePlugin extends MaterialPluginBase {
    constructor(
        material: Material,
        private readonly amp: number,
        private readonly push = false,
        private readonly storm = 1,
        private readonly bark = false,
        private readonly jungle = false,
        private readonly tint = 0,
    ) {
        super(material, "Foliage", 200, { FOLIAGE: false, FOLIAGE_PUSH: false, FOLIAGE_BARK: false, FOLIAGE_LEAN: false, FOLIAGE_JUNGLE: false });
        this._enable(true);
        driveWind(material.getScene());
    }

    override prepareDefines(defines: MaterialDefines): void {
        defines["FOLIAGE"] = true;
        defines["FOLIAGE_PUSH"] = this.push;
        defines["FOLIAGE_BARK"] = this.bark;
        defines["FOLIAGE_JUNGLE"] = this.jungle;
        defines["FOLIAGE_LEAN"] = this.bark && leavesAreSmall();
    }

    override getClassName(): string {
        return "FoliagePlugin";
    }

    override isCompatible(shaderLanguage: ShaderLanguage): boolean {
        return shaderLanguage === ShaderLanguage.GLSL;
    }

    override getSamplers(samplers: string[]): void { samplers.push("folBark"); }

    override getUniforms() {
        return {
            ubo: [
                { name: "folA", size: 4, type: "vec4" },
                { name: "folShake", size: 4, type: "vec4" },
                { name: "folPush0", size: 4, type: "vec4" },
                { name: "folPush1", size: 4, type: "vec4" },
                { name: "folPush2", size: 4, type: "vec4" },
                { name: "folPush3", size: 4, type: "vec4" },
                { name: "folSun", size: 4, type: "vec4" },
                { name: "folSunC", size: 4, type: "vec4" },
            ],
            fragment: "#ifdef FOLIAGE\nuniform vec4 folSun;\nuniform vec4 folSunC;\n#endif\n",
            vertex: "#ifdef FOLIAGE\nuniform vec4 folA;\nuniform vec4 folShake;\nuniform vec4 folPush0;\nuniform vec4 folPush1;\nuniform vec4 folPush2;\nuniform vec4 folPush3;\n#endif\n",
        };
    }

    override bindForSubMesh(ub: UniformBuffer): void {
        ub.updateFloat4("folA", Wind.time, this.amp, (Wind.strength - 1) * this.storm, this.tint);
        const s = Wind.shake;
        ub.updateFloat4("folShake", s.x, s.y, s.z, s.w);
        const p = Wind.push;
        ub.updateFloat4("folPush0", p[0].x, p[0].y, p[0].z, p[0].w);
        ub.updateFloat4("folPush1", p[1].x, p[1].y, p[1].z, p[1].w);
        ub.updateFloat4("folPush2", p[2].x, p[2].y, p[2].z, p[2].w);
        ub.updateFloat4("folPush3", p[3].x, p[3].y, p[3].z, p[3].w);
        const sd = Wind.sunDir, sc = Wind.sunCol;
        ub.updateFloat4("folSun", sd.x, sd.y, sd.z, 0);
        ub.updateFloat4("folSunC", sc.x, sc.y, sc.z, 0);
        if (this.bark) ub.setTexture("folBark", barkTexture(this._material.getScene(), this.jungle));
    }

    override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "fragment") {
            // (always the same code, switched by defines: the injection points are read once, before this plugin's fields are set)
            // bark on trunks, limbs and roots (their texture coordinates say so, see BARK_UV): cracks and plates from a picture
            // (render/leaves.ts barkTexture) that lean the surface, so the light picks them out, and stay with the trunk when it
            // is felled. Over it, slowly varying, pale lichen, damp and moss at the foot
            return {
                CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef FOLIAGE_BARK
#ifdef FOLIAGE_JUNGLE
#define FOL_JK 1.0
#else
#define FOL_JK 0.0
#endif
// (x, y: where on the bark, z: how high up the trunk, w: 1 on bark, 0 on leaves)
varying vec4 vFolLoc;
uniform sampler2D folBark;
#endif
#ifdef FOLIAGE
${FOL_GLOW}
#endif
`,
                CUSTOM_FRAGMENT_UPDATE_ALPHA: `
#ifdef FOLIAGE_BARK
{
    vec2 bU = vFolLoc.xy * vec2(1.0, mix(0.8, 0.625, FOL_JK));
    vec2 bX = dFdx(bU), bY = dFdy(bU);
    vec3 bP = dFdx(vPositionW), bQ = dFdy(vPositionW);
    if (vFolLoc.w > 0.5) {
        vec4 bt = textureGrad(folBark, bU, bX, bY);
#ifdef FOLIAGE_LEAN
        // (small GPUs: one look at the picture, the broad blotches from a pair of waves)
        float blot = 0.5 + 0.2 * sin(vFolLoc.z * 1.7 + 3.0 * sin(vFolLoc.x * 3.1416));
#else
        // (the same picture again, stretched long: its blotches, for what grows on the bark)
        vec2 bS = vec2(1.0, 0.31);
        float blot = textureGrad(folBark, bU * bS + vec2(0.37, 0.61), bX * bS, bY * bS).a;
#endif
        vec2 slope = (bt.rg - 0.502) * 4.0;
        vec3 q1 = cross(bQ, normalW), q2 = cross(normalW, bP);
        vec3 bT = q1 * bX.x + q2 * bY.x, bB = q1 * bX.y + q2 * bY.y;
        float bM = inversesqrt(max(max(dot(bT, bT), dot(bB, bB)), 1e-20));
        normalW = normalize(normalW - (bT * slope.x + bB * slope.y) * bM);
        float h = bt.b;
        vec3 bc = surfaceAlbedo * mix(0.36, 1.2, smoothstep(0.08, 0.8, h));
        // older wood: some stretches redder and darker, some bleached
        bc *= mix(vec3(0.8, 0.74, 0.68), vec3(1.16, 1.15, 1.13), smoothstep(0.3, 0.7, blot * 0.6 + bt.a * 0.4));
        // lichen: pale grey-green crusts on what stands out
        float li = smoothstep(0.54, 0.64, blot * 0.55 + bt.a * 0.45) * smoothstep(0.35, 0.7, h);
        bc = mix(bc, vec3(0.3, 0.315, 0.25) * (0.6 + 0.6 * h), li * mix(0.35, 0.6, FOL_JK));
        // moss and damp at the foot, more where the blotches say so
        float foot = 1.0 - smoothstep(0.25, mix(0.9, 2.3, FOL_JK), vFolLoc.z + (blot - 0.5) * 2.2);
        bc *= mix(1.0, 0.72, foot);
        bc = mix(bc, vec3(0.05, 0.078, 0.02) * (0.55 + 0.9 * h), foot * smoothstep(0.38, 0.6, bt.a * 0.5 + blot * 0.5) * mix(0.35, 0.75, FOL_JK));
        surfaceAlbedo = bc;
    }
}
#endif
`,
                // sunlight shining through the leaves: looking towards the sun, a frond, a canopy, a bush or the grass glows
                // green-gold, most at its thin edges and where it faces away from the sun (the bark stays solid)
                CUSTOM_FRAGMENT_BEFORE_FOG: `
#ifdef FOLIAGE
{
    float leafK = 1.0;
#ifdef FOLIAGE_BARK
    leafK = 1.0 - step(0.5, vFolLoc.w);
#endif
    finalColor.rgb += surfaceAlbedo * folSunC.rgb * folGlow(normalize(vNormalW), normalize(vEyePosition.xyz - vPositionW), folSun.xyz) * leafK;
}
#endif
`,
                // the shine is on the side of a leaf you see: from below, looking up at the sun, there is none (the normals of a
                // crown's cards point out of the crown, so there it skimmed straight past them and burnt them out to white)
                CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
#ifdef FOLIAGE
{
    float folSee = smoothstep(-0.05, 0.4, dot(normalW, viewDirectionW));
#ifdef SPECULARTERM
    finalSpecularScaled *= folSee;
#endif
#ifdef REFLECTION
    finalRadianceScaled *= folSee;
#endif
}
#endif
`,
                // leaves are waxy and a little glossy, bark is dry and dull: the light skims off a frond and sinks into a trunk
                CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
#ifdef FOLIAGE
{
    float folRough = 0.62;
#ifdef FOLIAGE_BARK
    folRough = mix(0.62, 0.93, step(0.5, vFolLoc.w));
#endif
    metallicRoughness.g = folRough;
}
#endif
`,
            };
        }
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_MAIN_END: `
#ifdef FOLIAGE_BARK
#ifdef UV1
    vFolLoc = vec4((uv - vec2(${BARK_UV.toFixed(1)})) * ${(1 / BARK_SCALE).toFixed(1)}, position.y, step(1.2, uv.x));
#else
    vFolLoc = vec4(0.0);
#endif
#ifdef VERTEXCOLOR
    // (each tree's bark a little lighter or darker, greyer or browner than the next)
    {
        float bV = fract(sin(dot(floor(finalWorld[3].xz * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
        vColor.rgb *= mix(vec3(1.0), mix(vec3(0.82, 0.76, 0.7), vec3(1.14, 1.16, 1.18), bV), vFolLoc.w);
    }
#endif
#endif
#if defined(FOLIAGE) && defined(VERTEXCOLOR)
    // (the leaves only: bark, flowers and berries are redder than green)
    if (folA.w > 0.0) vColor.rgb *= mix(vec3(1.0), folTint(finalWorld[3].xz, folA.w), step(vColor.r, vColor.g));
#endif
`,
            CUSTOM_VERTEX_DEFINITIONS: `
#ifdef FOLIAGE_BARK
varying vec4 vFolLoc;
#endif
#ifdef FOLIAGE
${FOL_TINT}
vec3 folPushOne(vec3 p, vec4 u, float give) {
    // (an unused slot has a tiny radius: smoothstep with its edges the wrong way round is undefined in GLSL)
    if (u.w <= 0.2) return vec3(0.0);
    vec2 v = p.xz - u.xz;
    float d = max(length(v), 0.05);
    float nearF = 1.0 - smoothstep(0.12, u.w, d);
    float legs = 1.0 - smoothstep(0.3, 1.7, p.y - u.y);
    float w = nearF * legs * give * smoothstep(-0.4, 0.1, p.y - u.y);
    return vec3(v.x / d * w * 0.32, -w * 0.12, v.y / d * w * 0.32);
}
#endif
`,
            CUSTOM_VERTEX_UPDATE_WORLDPOS: `
#ifdef FOLIAGE
{
    float t = folA.x, amp = folA.y, wk = folA.z;
#ifdef VERTEXCOLOR
    float sway = floor(color.a) / 100.0, flutter = fract(color.a);
#else
    float sway = 0.0, flutter = 0.0;
#endif
    vec3 p = worldPos.xyz;
    float gust = (sin(t * 0.8 + p.x * 0.04 + p.z * 0.03) * 0.5 + 0.5) * 0.7 + 0.3;
    float osc = sin(t * 1.7 + p.x * 0.3 + p.z * 0.2);
    float bend = gust * sway * amp * (wk + 1.0);
    float thrash = sin(t * 2.9 + p.x * 0.5 + p.z * 0.37) * (sin(t * 0.53 + p.z * 0.05) * 0.4 + 0.6) * sway * wk * 0.16 * amp;
    float fl = sin(t * 4.2 + p.x * 1.3 + p.z * 1.1) * flutter * (wk * 0.6 + 1.0) * 0.18 * amp;
    vec3 o = p + vec3(bend + osc * sway * 0.04 * amp + fl + thrash, fl * 0.5 - bend * wk * 0.04, bend * 0.35 + fl + thrash * 0.5);
    float age = t - folShake.z;
    float env = exp(-age * 3.2) * step(0.0, age) * folShake.w;
    float sh = env * (1.0 - smoothstep(2.0, 6.0, length(p.xz - folShake.xy))) * sway;
    o += vec3(sin(t * 31.0 + p.y * 2.0) * sh * 0.14, 0.0, sin(t * 27.0 + p.x) * sh * 0.12);
#ifdef FOLIAGE_PUSH
    float give = min(sway * 2.0, 1.0);
    o += folPushOne(p, folPush0, give) + folPushOne(p, folPush1, give) + folPushOne(p, folPush2, give) + folPushOne(p, folPush3, give);
#endif
    worldPos.xyz = o;
    vPositionW = o;
}
#endif
${VELOCITY_FIX}`,
        };
    }
}
