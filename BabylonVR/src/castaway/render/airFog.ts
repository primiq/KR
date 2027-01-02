import { type Color3, type Scene, ShaderStore } from "@babylonjs/core";
import { pbrPixelShader } from "@babylonjs/core/Shaders/pbr.fragment";
import { defaultPixelShader } from "@babylonjs/core/Shaders/default.fragment";

/**
 * Fog that is the air itself: what lies far off melts into the very sky behind it.
 *
 * Babylon's fog is one flat colour whichever way you look. The sky is not: blue away from the sun, bright and warm towards it,
 * deeper the higher you look, so far trees stood against it as dull grey cut-outs. Here every pixel's fog is worked out for the
 * direction it is seen in, and the air first turns things blue, then pale, as real air does (blue light scatters most).
 *
 * The fog's own numbers carry what it needs, so no material has a uniform more: this game only uses the fog mode that ignores
 * `fogStart` and `fogEnd`. They hold the colour towards the sun (three times 8 bits) and the sun's compass direction (plus 8 for
 * every 64th of how clear the sky is). Must run before any shader compiles: main.ts imports it first.
 */
const AIR = `#ifdef FOG
{
float fog=CalcFogFactor();
#ifdef PBR
fog=toLinearSpace(fog);
#endif
highp float afP=vFogInfos.y,afQ=vFogInfos.z,afK=floor(afQ/8.0);
vec3 afSun=vec3(floor(afP/65536.0),mod(floor(afP/256.0),256.0),mod(afP,256.0))/255.0;afSun*=afSun*2.0;
float afA=afQ-afK*8.0;
vec3 afD=normalize(vPositionW-vEyePosition.xyz);
float afT=max(dot(normalize(afD.xz+vec2(1e-5)),vec2(cos(afA),sin(afA))),0.0);
vec3 afUp=mix(vec3(1.0),vec3(0.20,0.38,0.74),(1.0-exp(-4.4*max(afD.y,0.0)))*afK/64.0);
#ifndef PBR
afSun=pow(afSun,vec3(1.0/2.2));afUp=pow(afUp,vec3(1.0/2.2));
#endif
color.rgb=mix(mix(vFogColor,afSun,afT*afT)*afUp,color.rgb,pow(vec3(fog),mix(vec3(1.0),vec3(0.80,0.98,1.25),afK/64.0)));
}
#endif
`;
for (const s of [pbrPixelShader, defaultPixelShader]) {
    const src = s.shader.replace(/#include<fogFragment>(\(color,finalColor\))?/, (_, pbr) => (pbr ? AIR.replace(/color\.rgb/g, "finalColor.rgb") : AIR));
    if (src === s.shader) console.warn(`airFog: Babylon's ${s.name} changed, the fog keeps one flat colour`);
    ShaderStore.ShadersStore[s.name] = src;
}

const byte = (v: number) => Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, v) / 2)));

/** the air just now. `away`, `toSun`: its colour away from the sun and towards it (gamma space); (sx, sz): where the sun is;
 *  `clear` 0..1: how much of the blue sky is to be seen through it (none in a storm, in dust, under water, in a cave) */
export function setAir(scene: Scene, away: Color3, toSun: Color3, sx: number, sz: number, clear: number): void {
    scene.fogColor = away;
    const s = toSun.toLinearSpace();
    scene.fogStart = byte(s.r) * 65536 + byte(s.g) * 256 + byte(s.b);
    scene.fogEnd = Math.round(64 * Math.min(1, Math.max(0, clear))) * 8 + (Math.atan2(sz, sx) + Math.PI * 2) % (Math.PI * 2);
}
