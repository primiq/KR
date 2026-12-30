import { Color3, type Material, MaterialPluginBase, type MaterialDefines, PBRMaterial, type Scene, ShaderLanguage } from "@babylonjs/core";

/** what a held or cut thing is made of, close up */
export type Grain = "wood" | "stone" | "cord" | "bark" | "cut";
const DEF: Record<Grain, string> = { wood: "GRAIN_WOOD", stone: "GRAIN_STONE", cord: "GRAIN_CORD", bark: "GRAIN_BARK", cut: "GRAIN_CUT" };

/**
 * The fine grain of things seen from a hand's breadth: whittled wood with its fibres, checks and grime, chipped stone with its
 * crystals and pits, twisted cord, bark, and freshly cut timber. All of it is worked out in the shape's own space (metres,
 * y along the wood), so there are no seams, no pictures to load and no edge to it however close it comes. Each also leans the
 * light a little by its height. `cut` is timber through and through: uv is the place across the trunk from its heart, in
 * metres, so the rings show round on a stump's top and as long flames on the sloping face of a notch.
 */
export class GrainPlugin extends MaterialPluginBase {
    /** (set before the plugin's code is read, which is when it is made) */
    constructor(material: Material, private readonly grain: Grain) {
        super(material, "Grain", 214, { GRAIN: false, GRAIN_WOOD: false, GRAIN_STONE: false, GRAIN_CORD: false, GRAIN_BARK: false, GRAIN_CUT: false });
        this._enable(true);
    }
    override prepareDefinesBeforeAttributes(defines: MaterialDefines): void { if (this.grain === "cut") { defines["_needUVs"] = true; defines["MAINUV1"] = true; } }
    override prepareDefines(defines: MaterialDefines): void {
        defines["GRAIN"] = true;
        defines[DEF[this.grain]] = true;
        if (this.grain === "cut") defines["MAINUV1"] = true;
    }
    override getClassName(): string { return "GrainPlugin"; }
    override isCompatible(shaderLanguage: ShaderLanguage): boolean { return shaderLanguage === ShaderLanguage.GLSL; }
    override getCustomCode(shaderType: string): { [point: string]: string } | null {
        if (shaderType === "vertex") return {
            CUSTOM_VERTEX_DEFINITIONS: "#ifdef GRAIN\nvarying vec3 vGr;\n#endif\n",
            CUSTOM_VERTEX_MAIN_END: "#ifdef GRAIN\nvGr = position;\n#endif\n",
        };
        if (shaderType !== "fragment") return null;
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef GRAIN
varying vec3 vGr;
float grH = 0.0;
float grRough = 0.0;
float grHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float grN(vec3 p) {
    vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(grHash(i), grHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(grHash(i + vec3(0.0, 1.0, 0.0)), grHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
        mix(mix(grHash(i + vec3(0.0, 0.0, 1.0)), grHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(grHash(i + vec3(0.0, 1.0, 1.0)), grHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
#endif
`,
            CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
#ifdef GRAIN
{
    vec3 q = vGr + 7.0;
#ifdef GRAIN_WOOD
    // fibres, the slow figure of the rings, dry checks along the grain, and hands' grime in the low places
    float fib = grN(q * vec3(520.0, 16.0, 520.0)), fin = grN(q * vec3(1300.0, 60.0, 1300.0));
    float fig = abs(fract(q.x * 120.0 + 2.2 * grN(q * vec3(38.0, 7.0, 38.0))) - 0.5) * 2.0;
    float chk = 1.0 - smoothstep(0.0, 0.05, abs(grN(q * vec3(210.0, 9.0, 210.0) + 3.0) - 0.5));
    chk *= smoothstep(0.5, 0.72, grN(q * vec3(60.0, 14.0, 60.0) + 11.0));
    float dirt = grN(q * 34.0), worn = smoothstep(0.55, 0.85, grN(q * vec3(70.0, 24.0, 70.0) + 5.0));
    float s = 0.7 + 0.3 * fib + 0.16 * fin + 0.16 * fig - 0.62 * chk - 0.3 * smoothstep(0.5, 0.85, dirt);
    surfaceAlbedo *= s * mix(vec3(1.0), vec3(1.16, 1.2, 1.26), worn);
    grH = (0.5 * fib + 0.3 * fin) * 0.0007 - 0.0011 * chk;
    grRough = 0.12 * fib - 0.2 * worn;
#endif
#ifdef GRAIN_BARK
    float br = grN(q * vec3(230.0, 34.0, 230.0)), bf = grN(q * vec3(700.0, 190.0, 700.0));
    float cr = 1.0 - smoothstep(0.0, 0.16, abs(br - 0.5));
    surfaceAlbedo *= 0.72 + 0.5 * bf - 0.45 * cr;
    grH = 0.0018 * smoothstep(0.0, 0.3, abs(br - 0.5)) + 0.0006 * bf;
#endif
#ifdef GRAIN_STONE
    // clouds of colour, then the crystals: some dark, a few bright and glassy, and small pits
    float cl = grN(q * 38.0), gr1 = grN(q * 260.0), gr2 = grN(q * 820.0), vein = 1.0 - smoothstep(0.0, 0.035, abs(grN(q * vec3(30.0, 44.0, 30.0) + 4.0) - 0.5));
    float pit = smoothstep(0.7, 0.86, grN(q * 170.0 + 9.0)), sp = smoothstep(0.74, 0.86, gr2);
    float s = 0.66 + 0.3 * cl + 0.3 * gr1 + 0.24 * (gr2 - 0.4) - 0.42 * pit - 0.3 * smoothstep(0.3, 0.16, gr2) + 0.22 * vein;
    surfaceAlbedo *= s * mix(vec3(1.06, 1.0, 0.9), vec3(0.95, 1.0, 1.05), cl);
    grH = 0.0016 * cl + 0.0009 * gr1 + 0.0004 * gr2 - 0.0012 * pit;
    grRough = -0.32 * sp;
#endif
#ifdef GRAIN_CORD
    // strands twisted round each other, hairy with fibre
    float an = atan(vGr.z, vGr.x), tw = abs(sin(an * 9.0 + vGr.y * 640.0)), fr = grN(vec3(an * 60.0 + vGr.y * 2600.0, vGr.y * 700.0, 3.0));
    float dk = grN(q * 60.0);
    surfaceAlbedo *= (0.42 + 0.5 * smoothstep(0.0, 0.5, tw) + 0.36 * fr) * mix(vec3(0.72, 0.66, 0.6), vec3(1.05), dk);
    grH = 0.0011 * tw + 0.0005 * fr;
#endif
#ifdef GRAIN_CUT
    vec2 c = vMainUV1;
    float wob = grN(vec3(c * 7.0, vGr.y * 0.9)) + 0.4 * grN(vec3(c * 22.0, vGr.y * 2.0));
    float r = length(c) + 0.022 * wob, k = r * 105.0, w = fwidth(k), up = abs(normalize(vNormalW).y);
    // (a year's ring: pale early wood, then a thin dark line, wide years and narrow ones)
    float yr = fract(k + 1.4 * grN(vec3(floor(k * 0.25), 1.0, 2.0))), ring = smoothstep(0.35, 0.9, yr) * (1.0 - smoothstep(0.92, 1.0, yr)) * clamp(1.4 - w * 1.6, 0.0, 1.0);
    float fib = grN(vec3(c * 330.0, vGr.y * 11.0)), fin = grN(vec3(c * 900.0, vGr.y * 60.0));
    // (cracks from the heart outwards, on a sawn or broken end only)
    float an = atan(c.y, c.x), ck = 1.0 - smoothstep(0.0, 0.05 + 0.006 / max(length(c), 0.02), abs(sin(an * 2.5 + 3.0 * grN(vec3(c * 9.0, 5.0))))), ends = smoothstep(0.75, 0.95, up);
    ck *= ends * smoothstep(0.03, 0.1, length(c)) * smoothstep(0.45, 0.7, grN(vec3(an * 1.6, 4.0, length(c) * 5.0)));
    float fl = mix(0.34, 0.16, ends);
    vec3 heart = mix(vec3(0.8, 0.62, 0.5), vec3(1.0), smoothstep(0.05, 0.24, r));
    surfaceAlbedo *= heart * (0.86 + fl * (fib - 0.3) + 0.14 * fin) * (1.0 - vec3(0.24, 0.32, 0.4) * ring) * (1.0 - 0.7 * ck);
    grH = 0.0022 * fib * (1.0 - 0.6 * ends) + 0.0007 * fin - 0.0008 * ring - 0.004 * ck;
#endif
    surfaceAlbedo = clamp(surfaceAlbedo, 0.0, 1.0);
}
#endif
`,
            CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
#ifdef GRAIN
metallicRoughness.g = clamp(metallicRoughness.g + grRough, 0.2, 1.0);
#endif
`,
            CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
#ifdef GRAIN
{
    vec3 gx = dFdx(vPositionW), gy = dFdy(vPositionW), g1 = cross(gy, normalW), g2 = cross(normalW, gx);
    float gd = dot(gx, g1);
    vec3 gg = sign(gd) * (dFdx(grH) * g1 + dFdy(grH) * g2);
    // (far off, where a pixel covers many grains, the height only flickers: let go of it)
    float gl = length(gg), gm = abs(gd) * 1.1;
    if (gl > gm) gg *= gm / gl;
    normalW = normalize(abs(gd) * normalW - gg);
}
#endif
`,
        };
    }
}
export function dressGrain(p: PBRMaterial, grain: Grain) { new GrainPlugin(p, grain); }

const made = new Map<string, PBRMaterial>();
/** a plain colour with a grain (the headset's long tools, a stump's top, chips) */
export function grained(scene: Scene, hex: string, roughness: number, grain: Grain): PBRMaterial {
    const k = `${hex}:${roughness}:${grain}`;
    let m = made.get(k);
    if (!m || m.getScene() !== scene) {
        m = new PBRMaterial(`grain_${grain}`, scene);
        m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
        m.metallic = 0; m.roughness = roughness;
        dressGrain(m, grain);
        made.set(k, m);
    }
    return m;
}
