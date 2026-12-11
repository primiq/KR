import { type Material, MaterialPluginBase, type MaterialDefines, ShaderLanguage } from "@babylonjs/core";

// TAA's motion vectors for vertices a material plugin moves in CUSTOM_VERTEX_UPDATE_WORLDPOS.
//
// Babylon works out a vertex's screen position this frame and last frame (the prepass velocity TAA reprojects its history
// with) BEFORE that hook runs, from the unmoved vertex. Anything a plugin then moves (a far tree's picture turned to face
// you, grass growing with distance, wind) would get the wrong motion and smear as you walk. Appended at the end of such a
// plugin's world-position code, this re-derives both from where the vertex really ends up: last frame's position is the
// unmoved vertex as it was last frame, plus this frame's displacement (the plugins' moves change little in one frame).
export const VELOCITY_FIX = `
#if defined(PREPASS) && (defined(PREPASS_VELOCITY) || defined(PREPASS_VELOCITY_LINEAR)) && !defined(BONES_VELOCITY_ENABLED)
{
    vec4 velBase = finalWorld * vec4(positionUpdated, 1.0);
    vCurrentPosition = viewProjection * worldPos;
    vPreviousPosition = previousViewProjection * (finalPreviousWorld * vec4(positionUpdated, 1.0) + vec4(worldPos.xyz - velBase.xyz, 0.0));
}
#endif
`;

/**
 * Your own hands and what they hold: they move with the camera, so on the screen they barely move at all. They are skinned
 * on the CPU straight into world space (render/mirror.ts), so Babylon would read them as standing still in the world and
 * TAA would drag their edges round as you turn. This tells it they did not move on the screen.
 */
export class ScreenStillPlugin extends MaterialPluginBase {
    constructor(material: Material) {
        super(material, "ScreenStill", 900, { SCREENSTILL: false });
        this._enable(true);
    }
    override prepareDefines(defines: MaterialDefines): void { defines["SCREENSTILL"] = true; }
    override getClassName(): string { return "ScreenStillPlugin"; }
    override isCompatible(shaderLanguage: ShaderLanguage): boolean { return shaderLanguage === ShaderLanguage.GLSL; }
    override getCustomCode(shaderType: string): { [point: string]: string } | null {
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_MAIN_END: `
#if defined(SCREENSTILL) && defined(PREPASS) && (defined(PREPASS_VELOCITY) || defined(PREPASS_VELOCITY_LINEAR))
vPreviousPosition = vCurrentPosition;
#endif
`,
        };
    }
}
