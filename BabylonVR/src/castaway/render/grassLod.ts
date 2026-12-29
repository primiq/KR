import { PLANET } from "../world/planet";
import { type AbstractMesh, type Material, MaterialPluginBase, PBRMaterial, type MaterialDefines, ShaderLanguage, type UniformBuffer } from "@babylonjs/core";
import { LEAF_CUT } from "./leaves";
import { VELOCITY_FIX } from "./velocity";

/**
 * The grass rings' level of detail, worked out per frame on the GPU from the camera's real distance to each tuft.
 * The rings are nested: every tuft of a farther ring is also a tuft of the ring inside it (the same spot, size and turn),
 * so where one ring hands over to the next nothing new appears: the shared tufts ("keepers") just carry on, drawn by the
 * outer ring from the exact distance the inner one stops drawing them. The inner ring's other tufts thin out ahead of
 * that line, each shrinking away slowly at its own distance, and the keepers are drawn bigger with distance so the
 * sparser far rings still read as a meadow.
 * The rings are only rebuilt every few metres; all of this is per frame, so nothing jumps when they are.
 */
export const GrassMode = { Thin: 0, Keep: 1, Last: 2 } as const;

/**
 * Soft-edged blades, for the devices with one sample a pixel (phones, Low). A cut-out blade is there or not in each pixel, so
 * thin grass blinked with every step and breath of wind. Here a blade's edge, one pixel wide, is mixed with the ground already
 * drawn behind it instead. The grass writes depth and needs no sorting: only the rim of a blade in front of another shows
 * ground where it might have shown grass. (Set after the material's cut-out mode, and before its first use.)
 */
export function softBlades(mat: PBRMaterial, meshes: (AbstractMesh | null | undefined)[]): void {
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.forceDepthWrite = true;
    mat.useRadianceOverAlpha = false;
    mat.useSpecularOverAlpha = false;
    // (after the sky and its clouds, which a blade on the skyline mixes with)
    for (const m of meshes) if (m) m.alphaIndex = 4;
}

export class GrassLodPlugin extends MaterialPluginBase {
    /** the outer rings draw clumps (vegetation.ts makeGrassCards): each of their spots stands for the four of the ring
     *  inside, so that ring does not thin out towards its edge any more; all of it cross-fades into the clumps instead */
    static clumps = false;
    /** r0: where this ring starts (0: at your feet); r1: where it ends; rf: the outer edge of the last ring */
    /** `tall`: how much of the growth with distance goes into height (1: all of it; grass cards, wide already: little) */
    constructor(material: Material, private readonly r0: number, private readonly r1: number, private readonly rf: number, private readonly mode: number, private readonly tall = 1) {
        super(material, "GrassLod", 150, { GRASSLOD: false, GRASSSOFT: false });
        this._enable(true);
    }
    override prepareDefines(defines: MaterialDefines): void { defines["GRASSLOD"] = true; defines["GRASSSOFT"] = (this._material as PBRMaterial).transparencyMode === PBRMaterial.PBRMATERIAL_ALPHABLEND; }
    override getClassName(): string { return "GrassLodPlugin"; }
    override isCompatible(shaderLanguage: ShaderLanguage): boolean { return shaderLanguage === ShaderLanguage.GLSL; }
    override getUniforms() {
        return { ubo: [{ name: "grassRing", size: 4, type: "vec4" }, { name: "grassTall", size: 1, type: "float" }, { name: "grassClump", size: 1, type: "float" }], vertex: "#ifdef GRASSLOD\nuniform vec4 grassRing;\nuniform float grassTall;\nuniform float grassClump;\n#endif\n" };
    }
    override bindForSubMesh(ub: UniformBuffer): void {
        ub.updateFloat4("grassRing", this.r0, this.r1, this.rf, this.mode);
        ub.updateFloat("grassTall", this.tall);
        ub.updateFloat("grassClump", GrassLodPlugin.clumps ? 1 : 0);
    }
    override getCustomCode(shaderType: string): { [point: string]: string } | null {
        if (shaderType === "fragment") return {
            CUSTOM_FRAGMENT_DEFINITIONS: "#ifdef GRASSLOD\nvarying float vGrassFade;\n#endif\n",
            // the hand-over between two rings is a cross-fade, not a swap: over a band before the line the outgoing tuft (or
            // clump) dissolves pixel by pixel while the incoming one appears in exactly the pixels it leaves (the same
            // dither, opposite sides of the same fraction). Without it, every clump crossing the line changed at once:
            // with the cards (a near clump of 3 tufts becoming a picture of 12) that read as turf popping up everywhere.
            CUSTOM_FRAGMENT_MAIN_BEGIN: `#ifdef GRASSLOD
{
    float gDith = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (vGrassFade >= 0.0 ? gDith >= vGrassFade : gDith < -vGrassFade - 1.0) discard;
}
#endif
`,
            CUSTOM_FRAGMENT_UPDATE_ALPHA: `#ifdef GRASSSOFT
    alpha = clamp((alpha - ${LEAF_CUT}) / max(fwidth(alpha), 0.02) + 0.5, 0.0, 1.0);
    if (alpha < 0.06) discard;
#endif
`,
        };
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_DEFINITIONS: "#ifdef GRASSLOD\nvarying float vGrassFade;\n#endif\n",
            // (up in the jungle the ground is darker: the grass goes with it)
            CUSTOM_VERTEX_MAIN_END: `
#if defined(GRASSLOD) && defined(VERTEXCOLOR)
    vColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.84, 0.78), smoothstep(9.0, 24.0, finalWorld[3].y));
${PLANET.on ? `    {
        // (the planet: tall tufts have dried to straw at the tips, short ones are fresh and deep green)
        float gT = length(finalWorld[1].xyz) / max(0.01, length(finalWorld[0].xz)), up = clamp(position.y * 2.0, 0.0, 1.0);
        vColor.rgb *= mix(vec3(0.84, 0.97, 0.8), vec3(1.0), smoothstep(0.65, 1.1, gT));
        float gL = dot(vColor.rgb, vec3(0.3, 0.6, 0.1));
        vColor.rgb = mix(vColor.rgb, vec3(1.42, 1.12, 0.56) * gL, smoothstep(1.05, 1.8, gT) * (0.25 + 0.6 * up));
    }
` : ""}#endif
`,
            CUSTOM_VERTEX_UPDATE_WORLDPOS: `
#ifdef GRASSLOD
{
    vec3 gO = finalWorld[3].xyz;
${PLANET.on ? "    gO.xz = pbNear(gO.xz, gO.xz);\n" : ""}    float gD = distance(gO.xz, vEyePosition.xz);
    float r0 = grassRing.x, r1 = grassRing.y, rf = grassRing.z, mode = grassRing.w;
    // the cross-fade bands: the last fifth before a ring's inner line (it fades in) and its outer line (its keepers fade
    // out). Both sides of a line work it out from the same tuft and the same distance, so they always add up to one.
    float bIn = r0 * 0.2, bOut = r1 * 0.2;
    float k = (r0 <= 0.0 || gD >= r0 - bIn) ? 1.0 : 0.0;
    // vGrassFade: >= 0, drawn where the dither is below it; < 0, drawn where it is at or above (-fade - 1): the fade-in
    float fade = 1.0;
    // (incoming: drawn where the dither is at or above the outgoing keeper's own fraction, (r0 - gD) / band)
    if (r0 > 0.0 && gD < r0) fade = -((r0 - gD) / bIn) - 1.0;
    if (grassClump > 0.5 && mode < 0.5) {
        // (clumps beyond: every tuft of this ring carries on to its outer line and fades out there like a keeper)
        k *= gD < r1 ? 1.0 : 0.0;
        if (gD > r1 - bOut) fade = (r1 - gD) / bOut;
    } else if (mode < 0.5 || mode > 1.5) {
        // thinning out: each tuft has its own point in the band where it shrinks away, over a good stretch of the band
        float share = 1.0 - smoothstep(mode > 1.5 ? r1 * 0.75 : r1 * 0.6, r1, gD);
        float gH = fract(sin(dot(floor(gO.xz * 8.0), vec2(12.9898, 78.233))) * 43758.5453) * 0.6 + 0.2;
        k *= smoothstep(gH - 0.2, gH + 0.2, share);
    } else {
        // a keeper: drawn to its ring's outer line, fading out over the last stretch while the next ring fades in
        k *= gD < r1 ? 1.0 : 0.0;
        if (gD > r1 - bOut) fade = (r1 - gD) / bOut;
    }
    vGrassFade = fade;
    // (bigger with distance, so a sparser far ring still reads as a meadow; with clumps it is not sparser, so less)
    float grow = (grassClump > 0.5 ? 0.5 : 1.6) * smoothstep(8.0, rf, gD);
    vec3 gk = vec3(k * (1.0 + grow), k * (1.0 + grow * grassTall), k * (1.0 + grow));
    worldPos.xyz = gO + (worldPos.xyz - gO) * gk;
}
#endif
${VELOCITY_FIX}`,
        };
    }
}
