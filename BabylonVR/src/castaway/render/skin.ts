import { Constants, type Material, MaterialPluginBase, type MaterialDefines, type PBRMaterial, type Scene, ShaderLanguage, Texture, type UniformBuffer } from "@babylonjs/core";
import reliefUrl from "../assets/hands/hand_relief.webp?url";
import reliefSmallUrl from "../assets/hands/hand_relief_s.webp?url";
import toneUrl from "../assets/hands/hand_tone.webp?url";
import toneSmallUrl from "../assets/hands/hand_tone_s.webp?url";
import { groundDetail } from "./materials";
import { Wind } from "./foliage";

/** the painted skin of the first-person hands (scripts/build-hand-skin.py says what each channel holds) */
let maps: { relief: Texture; tone: Texture } | null = null;
export function loadSkinMaps(scene: Scene) {
    if (maps) return maps;
    const lean = groundDetail.lean;
    const tex = (url: string) => {
        const t = new Texture(url, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
        t.gammaSpace = false;
        t.wrapU = t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        t.anisotropicFilteringLevel = lean ? 1 : 8;
        return t;
    };
    return (maps = { relief: tex(lean ? reliefSmallUrl : reliefUrl), tone: tex(lean ? toneSmallUrl : toneUrl) });
}
export const skinMapsReady = () => !!maps && maps.relief.isReady() && maps.tone.isReady();

/**
 * Real skin over a plain material in the player's skin colour: creases, veins, nails and pores from the painted relief;
 * redder where blood shows, paler palms and nails; and light that sinks in and comes out red just past where the sun stops
 * reaching (what keeps skin from looking like plastic). Set on a three material as `userData.skin`; render/mirror.ts adds it.
 */
export class SkinPlugin extends MaterialPluginBase {
    constructor(material: Material) {
        super(material, "Skin", 215, { SKINMAPS: false });
        this._enable(true);
        loadSkinMaps(material.getScene());
    }
    override prepareDefinesBeforeAttributes(defines: MaterialDefines): void { defines["SKINMAPS"] = true; defines["_needUVs"] = true; defines["MAINUV1"] = true; }
    override prepareDefines(defines: MaterialDefines): void { defines["SKINMAPS"] = true; defines["MAINUV1"] = true; }
    override getClassName(): string { return "SkinPlugin"; }
    override isCompatible(shaderLanguage: ShaderLanguage): boolean { return shaderLanguage === ShaderLanguage.GLSL; }
    override isReadyForSubMesh(): boolean { return skinMapsReady(); }
    override getSamplers(samplers: string[]): void { samplers.push("skRelief", "skTone"); }
    override getUniforms() {
        return {
            ubo: [{ name: "skSun", size: 4, type: "vec4" }, { name: "skSunCol", size: 4, type: "vec4" }],
            fragment: "#ifdef SKINMAPS\nuniform vec4 skSun;\nuniform vec4 skSunCol;\n#endif\n",
        };
    }
    override bindForSubMesh(ub: UniformBuffer): void {
        const s = Wind.sunDir, c = Wind.sunCol;
        ub.updateFloat4("skSun", s.x, s.y, s.z, 0);
        ub.updateFloat4("skSunCol", c.x, c.y, c.z, 0);
        ub.setTexture("skRelief", maps!.relief);
        ub.setTexture("skTone", maps!.tone);
    }
    override getCustomCode(shaderType: string) {
        if (shaderType !== "fragment") return null;
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef SKINMAPS
uniform sampler2D skRelief;
uniform sampler2D skTone;
vec3 skN, skR, skT;
#endif
`,
            CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
#ifdef SKINMAPS
skR = texture2D(skRelief, vMainUV1).rgb;
skT = texture2D(skTone, vMainUV1).rgb;
{
    vec3 base = surfaceAlbedo;
    float deep = clamp((0.42 - dot(base, vec3(0.2126, 0.7152, 0.0722))) / 0.36, 0.0, 1.0);
    float nail = clamp((skT.b - 0.6) / 0.35, 0.0, 1.0), palm = clamp(skT.b * 2.0, 0.0, 1.0) * (1.0 - nail);
    vec3 c = mix(base, mix(base * vec3(1.06, 1.0, 0.98), base * 0.4 + vec3(0.40, 0.216, 0.128), deep), palm);
    c = mix(c, base * 0.45 + vec3(0.341, 0.22, 0.176) * (1.0 - 0.45 * deep), nail);
    c *= exp((skT.r * 2.0 - 1.0) * vec3(0.08, -0.32, -0.30));
    surfaceAlbedo = clamp(c * skT.g * 1.25, 0.0, 1.0);
}
#endif
`,
            CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
#ifdef SKINMAPS
metallicRoughness.g = skR.b;
#endif
`,
            CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
#ifdef SKINMAPS
{
    // (the picture's own directions over the skin, from how it lies on the screen: right for both hands, one a mirror image)
    vec3 p1 = dFdx(vPositionW), p2 = dFdy(vPositionW); vec2 u1 = dFdx(vMainUV1), u2 = dFdy(vMainUV1);
    float dt = u1.x * u2.y - u2.x * u1.y, sg = dt < 0.0 ? -1.0 : 1.0;
    vec3 sT = (p1 * u2.y - p2 * u1.y) * sg, sB = (p2 * u1.x - p1 * u2.x) * sg;
    vec2 t = skR.rg * 2.0 - 1.0;
    skN = normalW;
    normalW = normalize(normalW * sqrt(max(0.1, 1.0 - dot(t, t))) + sT * t.x * inversesqrt(max(dot(sT, sT), 1e-20)) - sB * t.y * inversesqrt(max(dot(sB, sB), 1e-20)));
}
#endif
`,
            CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
#ifdef SKINMAPS
{
    float l = dot(skN, skSun.xyz), w = max(0.0, (l + 0.4) / 1.4);
    finalDiffuse += surfaceAlbedo * skSunCol.rgb * vec3(0.26, 0.06, 0.025) * max(0.0, w * w - max(l, 0.0) * 0.6);
}
#endif
`,
        };
    }
}
export function dressSkin(p: PBRMaterial) { new SkinPlugin(p); }
