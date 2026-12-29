import { type AbstractMesh, type Material, MaterialPluginBase, type MaterialDefines, type Scene, ShaderLanguage } from "@babylonjs/core";
import { PLANET } from "../world/planet";

/** the two distances a level of a LodField is drawn between, on every copy (inst.ts fills it in) */
export const LOD_BAND = "lodBand";
/** where one level starts to give way to the next, as a share of the distance where it is gone */
export const LOD_FADE = 0.78;
const fading = new WeakSet<Material>();
/** does this material dissolve between levels? */
export const fades = (m: Material | null) => !!m && fading.has(m);

/**
 * A tree, a bush or its far shape or picture (inst.ts LodField) no longer swaps for the next one in a single frame: over the
 * last fifth of its distance it dissolves, pixel by pixel, while the next one appears in exactly the pixels it leaves (the
 * same dither, opposite sides of the same fraction), worked out every frame from how far off the tree really is. The last
 * level dissolves into nothing the same way, so nothing jumps into being at the edge of the draw distance either.
 * Meshes without the band (a felled tree, the oasis) are drawn as ever.
 */
export class LodFadePlugin extends MaterialPluginBase {
    constructor(material: Material) {
        super(material, "LodFade", 260, { LODFADE: false });
        fading.add(material);
        this._enable(true);
    }
    override prepareDefines(defines: MaterialDefines, _scene: Scene, mesh: AbstractMesh): void { defines["LODFADE"] = mesh.isVerticesDataPresent(LOD_BAND); }
    override getClassName(): string { return "LodFadePlugin"; }
    override isCompatible(shaderLanguage: ShaderLanguage): boolean { return shaderLanguage === ShaderLanguage.GLSL; }
    override getAttributes(attributes: string[], _scene: Scene, mesh: AbstractMesh): void { if (mesh.isVerticesDataPresent(LOD_BAND)) attributes.push(LOD_BAND); }
    override getCustomCode(shaderType: string): { [point: string]: string } | null {
        if (shaderType === "fragment") return {
            CUSTOM_FRAGMENT_DEFINITIONS: "#ifdef LODFADE\nvarying vec2 vLodFade;\n#endif\n",
            // (x: how much of the one before is still there, y: how much of this one is)
            CUSTOM_FRAGMENT_MAIN_BEGIN: `#ifdef LODFADE
{
    float lDith = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (lDith < vLodFade.x || lDith >= vLodFade.y) discard;
}
#endif
`,
        };
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_DEFINITIONS: `#ifdef LODFADE\nattribute vec2 ${LOD_BAND};\nvarying vec2 vLodFade;\n#endif\n`,
            CUSTOM_VERTEX_MAIN_END: `#ifdef LODFADE
{
    vec2 lO = finalWorld[3].xz;
${PLANET.on ? "    lO = pbNear(lO, lO);\n" : ""}    float lD = distance(lO, vEyePosition.xz);
    vec2 lB = max(${LOD_BAND}, vec2(0.001));
    vLodFade = clamp((lB - lD) / (lB * ${(1 - LOD_FADE).toFixed(3)}), 0.0, 1.0);
}
#endif
`,
        };
    }
}
