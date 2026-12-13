import { ShaderStore } from "@babylonjs/core";
import { lightFragment } from "@babylonjs/core/Shaders/ShadersInclude/lightFragment";

/**
 * Shadows fade out with distance instead of stopping dead where the last shadow cascade ends.
 *
 * Babylon's cascaded shadows simply end at `shadowMaxZ` (45 to 90 m here). Past that line nothing is shadowed, while just
 * before it a low sun throws the crown of a far tree onto open ground as a dark blob, its thin trunk lost at that range:
 * seen from out at sea it looked like broken, floating shadows. This patches Babylon's shared lighting snippet (GLSL,
 * every material) so a cascaded shadow eases to nothing over the last 40% of its range. It must run before any shader
 * using it compiles; importing this module first (main.ts) does that.
 */
const ANCHOR = "}\n#elif defined(SHADOWCLOSEESM{X})";
const FADE = `
{float csmFar{X}=viewFrustumZ{X}[SHADOWCSMNUM_CASCADES{X}-1];shadow=mix(shadow,1.0,smoothstep(csmFar{X}*0.6,csmFar{X}*0.97,abs(vPositionFromCamera{X}.z)));}
`;
if (lightFragment.shader.includes(ANCHOR)) {
    ShaderStore.IncludesShadersStore[lightFragment.name] = lightFragment.shader.replace(ANCHOR, "}" + FADE + "#elif defined(SHADOWCLOSEESM{X})");
} else {
    console.warn("shadowFade: Babylon's lightFragment changed, shadows keep their hard edge");
}
