// The colour of the clear sky in any direction for any height of the sun, from noon through sunset and the long blue hour to
// the night. Once as a shader (the sky you see, which also lights everything and which the sea mirrors), and once here for
// the haze, the fog and the soft light from above, so that they always agree. Change both together.
//
// (The scattering sky it replaces could only do a high sun: its zenith was too deep a blue, and it went black at sunset.)
import "@babylonjs/materials/sky/sky.fragment";
import { Color3, Effect } from "@babylonjs/core";
import { smoothstep } from "../core/noise";

type V = [number, number, number];
const mix = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const g3 = (v: V) => `vec3(${v.map((x) => x.toFixed(4)).join(",")})`;

const ZENITH: [V, V, V] = [[0.095, 0.265, 0.70], [0.165, 0.245, 0.52], [0.115, 0.215, 0.56]];        // day, low sun, blue hour
const AWAY: [V, V, V] = [[0.62, 0.86, 1.12], [0.56, 0.47, 0.54], [0.26, 0.30, 0.50]];                // the horizon, away from the sun
const TOWARD: [V, V, V] = [[0.86, 1.0, 1.14], [1.55, 0.74, 0.27], [1.65, 0.56, 0.20]];               // and towards it
const NIGHT: V = [0.011, 0.018, 0.041], NIGHT_LOW: V = [0.020, 0.028, 0.043];
const GROUND: V = [0.27, 0.27, 0.17];

/** how bright the sky is once the sun is under the horizon (1 while it is up); s: the sine of the sun's height */
export const skyGlow = (s: number) => Math.exp(5.5 * Math.min(0, s));
/** 0..1: how far the blue hour is on its way */
const deepOf = (s: number) => smoothstep(0.0, -0.28, s);
/** 0..1: how far the sun is up out of the sunset's colours */
const highOf = (s: number) => smoothstep(0.0, 0.46, s);

/** the sky y up (0..1, a sine), `side`: -1 straight away from the sun's compass direction .. 1 towards it */
export function skyAt(y: number, side: number, s: number): Color3 {
    const D = highOf(s), deep = deepOf(s), B = skyGlow(s), pick = (c: [V, V, V]) => mix(mix(c[1], c[0], D), c[2], deep);
    const ts = Math.pow(side * 0.5 + 0.5, 2.4), h = Math.exp(-y * (4.4 + 2.6 * deep));
    const c = mix(pick(ZENITH), mix(pick(AWAY), pick(TOWARD), ts), h), n = 1 - smoothstep(-0.3, 0, s);
    return new Color3(...(c.map((v, i) => v * B * (0.72 + 0.28 * D) + (NIGHT[i] + NIGHT_LOW[i] * h) * n) as V));
}

export const SKY_GLSL = `
vec3 skyPick(vec3 day, vec3 low, vec3 blue, float D, float deep) { return mix(mix(low, day, D), blue, deep); }
vec3 skyColour(vec3 d, vec3 sun) {
    float s = sun.y, y = max(d.y, 0.0), D = smoothstep(0.0, 0.46, s), deep = 1.0 - smoothstep(-0.28, 0.0, s), B = exp(5.5 * min(0.0, s));
    float side = dot(normalize(d.xz + vec2(1e-5)), normalize(sun.xz + vec2(1e-5))), mu = max(dot(d, sun), 0.0), low = 1.0 - D;
    float ts = pow(side * 0.5 + 0.5, 2.4), h = exp(-y * (4.4 + 2.6 * deep));
    vec3 c = mix(skyPick(${ZENITH.map(g3).join(", ")}, D, deep), mix(skyPick(${AWAY.map(g3).join(", ")}, D, deep), skyPick(${TOWARD.map(g3).join(", ")}, D, deep), ts), h);
    // rose over the gold, and the pink belt that stands opposite a sun just gone down
    c += low * (1.0 - 0.6 * deep) * (vec3(0.26, 0.10, 0.11) * ts * exp(-pow((y - 0.20) / 0.17, 2.0)) + vec3(0.13, 0.035, 0.06) * (1.0 - ts) * exp(-pow((y - 0.17) / 0.10, 2.0)));
    // (a clear sky is darkest a quarter turn from the sun)
    c *= 0.90 + 0.14 * dot(d, sun) * dot(d, sun);
    // the glow round the sun, in the haze
    float up = smoothstep(-0.07, 0.03, s);
    c += up * mix(vec3(1.0, 0.56, 0.24), vec3(0.95, 0.93, 0.88), D) * (0.16 * pow(mu, 7.0) + 0.34 * pow(mu, 40.0) + 0.9 * pow(mu, 260.0));
    c = c * B * (0.72 + 0.28 * D) + (${g3(NIGHT)} + ${g3(NIGHT_LOW)} * h) * (1.0 - smoothstep(-0.3, 0.0, s));
    // from below comes the light the ground throws back: green and warm
    return mix(c, ${g3(GROUND)} * (B * (0.3 + 0.7 * D) + 0.03), smoothstep(0.02, 0.35, -d.y));
}`;

/** the sky's colours go in place of the scattering sky's own, before its shader is first compiled (the material round them
 *  stays: the sun's place, the brightness, the picture for a headset) */
export function paintSky(): void {
    const k = "skyPixelShader", src = Effect.ShadersStore[k];
    if (src) Effect.ShadersStore[k] = src.replace("void main(void)", `${SKY_GLSL}\nvoid main(void)`)
        .replace(/float sunfade=[\s\S]*?(?=#ifdef VERTEXCOLOR\s+retColor)/, `
vec3 direction=normalize(vPositionW-cameraPosition);
vec3 retColor=skyColour(direction,normalize(sunPosition))*luminance;
float alpha=1.0;
`).replace("gl_FragColor=color;", `
color.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))-0.5)*(0.0015+0.006*color.g);
gl_FragColor=color;`);
}
