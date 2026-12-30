import {
    type AbstractMesh,
    type BaseTexture,
    BoundingInfo,
    Matrix,
    SubMesh,
    Color3,
    Color4,
    Constants,
    DynamicTexture,
    Effect,
    Mesh,
    ParticleSystem,
    PhysicsMotionType,
    RawTexture,
    Scene,
    ShaderMaterial,
    Texture,
    ToHalfFloat,
    type TransformNode,
    Vector3,
    VertexData,
} from "@babylonjs/core";
import type { Quality } from "../environment";
import type { Grabbable } from "../props";
import { waterProbes } from "../waterProbes";
import { RippleSimulation } from "./ripples";
import { SeaMirror } from "./seaMirror";
import { waterDetailTexture } from "./tileNoise";

/** One Gerstner wave: direction (radians), wavelength (m), amplitude (m), steepness (0..1). */
interface Wave {
    dir: number;
    length: number;
    amp: number;
    steep: number;
}

/** points across the seabed's height map */
const SEABED_N = 256;

const WAVES: Wave[] = [
    { dir: -1.75, length: 34, amp: 0.32, steep: 0.55 },
    { dir: -1.45, length: 21, amp: 0.2, steep: 0.6 },
    { dir: -2.05, length: 13, amp: 0.12, steep: 0.6 },
    { dir: -1.2, length: 8.5, amp: 0.07, steep: 0.55 },
    { dir: -2.4, length: 5.2, amp: 0.04, steep: 0.5 },
    { dir: -0.9, length: 3.1, amp: 0.022, steep: 0.45 },
];

/** Anything that wades and swims: the playground's physics player or Castaway's kinematic one. */
export interface WaterBody {
    readonly position: Vector3;
    readonly waterDepth: number;
    readonly linearVelocity: Vector3;
    water: { surfaceAt(x: number, z: number): number } | null;
}

export interface OceanOptions {
    quality: Quality;
    /** Seabed height (water level is y = 0). */
    seabedAt(x: number, z: number): number;
    /** the sea wraps round a small planet with this radius to its curve (castaway/render/planetBend.ts bends it); none: a flat sea */
    ball?: () => number;
    /** the bottom as it is drawn (its triangles), for the water's colour and edge; none: `seabedAt` */
    drawnBed?(x: number, z: number): number;
    /** Square of the world covered by the seabed texture. */
    seabed: { minX: number; minZ: number; size: number };
    sunDirection: Vector3;
    sunColor: Color3;
    env: BaseTexture;
}

const VERTEX = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float time;
uniform vec4 waveA[NUM_WAVES];
uniform vec4 waveB[NUM_WAVES];
uniform sampler2D seabed;
uniform vec4 seabedRect;
uniform sampler2D ripples;
uniform vec4 rippleRect;
uniform vec3 cameraPos;
uniform vec2 cell;
varying vec3 vPos;
varying vec3 vNormal;
varying float vSeabed;
varying float vCrest;
varying vec2 vRippleUV;
#ifdef BALL
#define PB_SEA
varying vec3 vBent;
varying float vBallR;
#endif

float seabedHeight(vec2 xz) {
    vec2 uv = (xz - seabedRect.xy) / seabedRect.z;
    #ifdef BALL
    uv = fract(uv);
    #endif
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -40.0;
    return texture2D(seabed, uv).r;
}

void main(void) {
    vec4 wp = world * vec4(position, 1.0);
    vec2 xz = wp.xz;
    float sb = seabedHeight(xz);
    float depth = -sb;
    // Waves calm in the shallows and fade towards the horizon (they'd alias anyway).
    float att = 0.12 + 0.88 * smoothstep(0.0, 6.0, depth);
    float eye = distance(xz, cameraPos.xz);
    att *= 1.0 - smoothstep(220.0, 650.0, eye);
    // (how far apart the grid's points are here: a wave shorter than a few of them cannot be drawn, only garbled into
    //  regular streaks, so each fades out where the grid gets too coarse for it; the fine ripples carry on per pixel)
    float gap = max(cell.x, eye * cell.y);
    vec3 p = vec3(xz.x, 0.0, xz.y);
    vec3 n = vec3(0.0, 1.0, 0.0);
    float crest = 0.0;
    for (int i = 0; i < NUM_WAVES; i++) {
        vec4 a = waveA[i]; // dir.x, dir.y, k, amp
        vec4 b = waveB[i]; // omega, Q, phase, 0
        float A = a.w * att * (1.0 - smoothstep(0.16, 0.36, gap * a.z / 6.2832));
        float ph = a.z * dot(a.xy, xz) - b.x * time + b.z;
        float c = cos(ph);
        float s = sin(ph);
        p.x += b.y * A * a.x * c;
        p.z += b.y * A * a.y * c;
        p.y += A * s;
        n.x -= a.x * a.z * A * c;
        n.z -= a.y * a.z * A * c;
        n.y -= b.y * a.z * A * s;
        crest += b.y * a.z * A * s;
    }
    vec2 ruv = (xz - rippleRect.xy) / rippleRect.z;
    if (ruv.x > 0.0 && ruv.y > 0.0 && ruv.x < 1.0 && ruv.y < 1.0) p.y += texture2D(ripples, ruv).r * rippleRect.w;
    // (the last hand's breadth of water breathes up and down the beach, each stretch in its own time. Only drawn: far too little
    //  to matter to anything that wades or floats)
    p.y += 0.045 * (1.0 - smoothstep(0.15, 0.9, depth)) * sin(time * 0.62 + sin(xz.x * 0.11) * 2.0 + sin(xz.y * 0.13) * 2.0);
    vPos = p;
    vNormal = n;
    vSeabed = sb;
    vCrest = crest;
    vRippleUV = ruv;
#ifdef BALL
    vec4 bent = pbBend(vec4(p, 1.0));
    vBent = bent.xyz; vBallR = pbHz.y;
    mat4 vp = viewProjection;   // (bent already: the patch leaves this one alone)
    gl_Position = vp * bent;
#else
    gl_Position = viewProjection * vec4(p, 1.0);
#endif
}`;

export const OCEAN_FRAGMENT = `
precision highp float;
uniform samplerCube envMap;
uniform sampler2D ripples;
uniform sampler2D reflTex;
uniform float useRefl;
uniform vec4 rippleRect;
uniform vec2 rippleTexel;
uniform vec3 cameraPos;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 shallowColor;
uniform vec3 deepColor;
uniform float daylight;
uniform float bio;
uniform float time;
uniform float flash;
uniform float rough;
// 1 when the eye is under the sea surface (measured where the camera is, not per pixel: a wave crest taller than the eye
// is still seen from above)
uniform float camUnder;
uniform vec4 uwFog;      // the water's own colour and how thick it is, for looking about under the sea
uniform vec3 hzAway;
uniform vec3 hzSun;
uniform vec3 hzSunXZ;
varying vec3 vPos;
varying vec3 vNormal;
varying float vSeabed;
varying float vCrest;
varying vec2 vRippleUV;
#ifdef BALL
varying vec3 vBent;      // where the water really is: round the planet
varying float vBallR;    // the radius of the curve
#define SEEN vBent
#else
#define SEEN vPos
#endif

// small ripples, foam lace and patchy noise (tileNoise.ts), with mip levels: smooth in the distance, no sparkle
uniform sampler2D detail;
uniform mat4 reflVP;

// how fast water takes each colour out of the light on its way down to the bottom and back up, per metre of depth
// (world/terrain.ts and world/seabed.ts do the same to what they draw)
#ifdef LAKE
const float SCATTER = 0.24;    // (a pond or a pool is cloudier than the sea)
#else
const float SCATTER = 0.1;
#endif
const vec3 SOAK = vec3(0.5, 0.075, 0.05);
#ifndef LAKE
uniform sampler2D seabed;
uniform vec4 seabedRect;
float bedAt(vec2 xz) {
    vec2 uv = (xz - seabedRect.xy) / seabedRect.z;
    #ifndef BALL
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -40.0;
    #endif
    return texture2D(seabed, uv).r;
}
#endif
#ifdef LAKE
uniform sampler2D lakeMask;
uniform vec4 lakeRect;
#endif
// cut-outs: the inside of a submarine's hull (centre, yaw / half sizes, on), so no sea shows in it
uniform vec4 holeA[4];
uniform vec4 holeB[4];
// boxes: the decks of rafts (same layout), so a wave rising over the logs is not drawn across the deck
uniform vec4 boxA[8];
uniform vec4 boxB[8];
vec3 hsBehind = vec3(-1.0);
void main(void) {
    for (int i = 0; i < 8; i++) {
        if (boxB[i].w < 0.5) continue;
        vec3 d = vPos - boxA[i].xyz;
        float c = cos(boxA[i].w), s = sin(boxA[i].w);
        vec3 q = abs(vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c)) / boxB[i].xyz;
        if (max(q.x, max(q.y, q.z)) < 1.0) discard;
    }
    for (int i = 0; i < 4; i++) {
        if (holeB[i].w < 0.5) continue;
        vec3 d = vPos - holeA[i].xyz;
        float c = cos(holeA[i].w), s = sin(holeA[i].w);
        vec3 q = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c) / holeB[i].xyz;
        if (dot(q, q) < 1.0) discard;
    }
#ifdef LAKE
    // (a lake: only where the water has got to)
    if (texture2D(lakeMask, (vPos.xz - lakeRect.xy) / lakeRect.z).r < 0.5) discard;
#endif
#ifdef LAKE
    float bedY = vSeabed;
#else
    // (per pixel, from the ground as it is drawn: the water's edge and its colour follow the real sand)
    float bedY = bedAt(vPos.xz);
#endif
    vec3 N = normalize(vNormal);
    // Interactive ripples: normal from the simulated height gradient.
    vec2 ruv = vRippleUV;
    if (ruv.x > 0.0 && ruv.y > 0.0 && ruv.x < 1.0 && ruv.y < 1.0) {
        float hl = texture2D(ripples, ruv - vec2(rippleTexel.x, 0.0)).r;
        float hr = texture2D(ripples, ruv + vec2(rippleTexel.x, 0.0)).r;
        float hd = texture2D(ripples, ruv - vec2(0.0, rippleTexel.y)).r;
        float hu = texture2D(ripples, ruv + vec2(0.0, rippleTexel.y)).r;
        float cell = rippleRect.z * rippleTexel.x;
        N = normalize(N + vec3(-(hr - hl), 0.0, -(hu - hd)) * rippleRect.w * 2.5 / (2.0 * cell));
    }
    vec3 toCam = cameraPos - SEEN;
    float dist = length(toCam);
    vec3 V = toCam / dist;
#ifdef LAKE
    bool under = cameraPos.y < vPos.y;
#else
    bool under = camUnder > 0.5;
#endif
    // wind ripples on top of the swell: three sheets of them, each a third of the size of the last and sliding its own way.
    // The finest is only there close to you, where you can make single ripples out
    vec2 q = vPos.xz;
    vec4 d1 = texture2D(detail, q * 0.071 + vec2(time * 0.0105, time * 0.017));
    vec4 d2 = texture2D(detail, vec2(q.y, -q.x) * 0.0213 + vec2(-time * 0.0052, time * 0.0034));
    vec2 slope = (d1.rg - 0.5) * 0.3 + (vec2(-d2.g, d2.r) + vec2(0.5, -0.5)) * 0.2;
    float nearK = 1.0 - smoothstep(6.0, 45.0, dist);
#ifdef FINE
    if (nearK > 0.0) {
#else
    if (nearK > 0.0 && under) {       // (from below there is little else to work out, and the window of sky needs a torn edge)
#endif
        vec4 d3 = texture2D(detail, vec2(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8) * 0.231 + vec2(time * 0.031, -time * 0.023));
        slope += (d3.rg - 0.5) * 0.42 * nearK;
    }
    // (patches of ruffled and of smoother water, as gusts leave them)
    slope *= 0.5 + 1.0 * d2.a;
    N = normalize(N + vec3(slope.x, 0.0, slope.y));
    // far off, each pixel holds many waves: their mean is a flat, slightly rough mirror, not one random wave facing you
    float farK = smoothstep(25.0, 260.0, dist);
    N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.85 * farK));
#ifdef BALL
    float facing;            // how much the water there faces you, waves aside
    {
        // (out there the water leans away from you, round the planet)
        vec2 o = vPos.xz - cameraPos.xz;
        float r = max(length(o), 0.01), t = min(r / vBallR, 3.14159), a = dot(N.xz, o / r), c = cos(t), s = sin(t);
        N = vec3(N.xz + o / r * (a * c + N.y * s - a), N.y * c - a * s).xzy;
        facing = dot(V, vec3(o / r * s, c).xzy);
        if (facing < -0.12 && !under) discard;   // the far side, seen through the planet
    }
#endif
    if (under) N = -N;

    float NdV = max(dot(N, V), 0.0);
    float inv = 1.0 - NdV, inv2 = inv * inv;
    float fresnel = 0.02 + 0.98 * inv2 * inv2 * inv;
    // (a rough sea never gets to be a full mirror at a glancing angle: you look into the faces of its waves)
    fresnel = mix(fresnel, 0.02 + 0.6 * inv2 * inv2, farK);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.05 * farK;
    vec3 refl = textureCube(envMap, R).rgb;
    // (that picture is the clear sky alone: the haze along the horizon goes over it, and the grey of an overcast)
    if (hzSunXZ.z > 0.5) {
        float low = 1.0 - smoothstep(0.0, 0.16, R.y);
        refl = mix(refl, mix(hzAway, hzSun, pow(max(dot(normalize(R.xz + vec2(1e-5)), hzSunXZ.xy), 0.0), 2.0)), max(low * 0.85, 0.93 * (hzSunXZ.z - 1.0)));
        // (with no mirror picture, in a headset, that haze alone would lie on the water like milk: the faces of real waves show
        //  you the darker sky higher up)
        if (useRefl < 0.5) refl *= mix(0.62, 1.0, max(farK, hzSunXZ.z - 1.0));
    }
    // the planar reflection (the island, the trees, the clouds, the moon and stars), when it is on: sampled where this point
    // is on screen, nudged by the waves (less far away, where the ripples are smaller than a pixel)
    if (useRefl > 0.5 && !under) {
        // (where this point was on the screen when the mirror picture was taken: it is not redrawn every frame, and would
        //  otherwise slide about as you turn)
        #ifdef BALL
        vec4 rc = reflVP * vec4(vBent.x, -0.1 - vBent.y, vBent.z, 1.0);
#else
        vec4 rc = reflVP * vec4(vPos, 1.0);
#endif
        // (ripples smear a mirror image mostly up and down: three looks along that line, as far apart as the water is ruffled)
        vec2 suv = rc.xy / rc.w * 0.5 + 0.5 + N.xz * vec2(0.09, 0.14) / (1.0 + dist * 0.03);
        float smear = 0.022 / (1.0 + dist * 0.012);
        vec2 edge = smoothstep(vec2(-0.12), vec2(-0.02), suv) * smoothstep(vec2(1.12), vec2(1.02), suv);
#ifdef FINE
        vec3 pr = texture2D(reflTex, clamp(suv, 0.002, 0.998)).rgb * 0.4 + texture2D(reflTex, clamp(suv + vec2(0.0, smear), 0.002, 0.998)).rgb * 0.3
            + texture2D(reflTex, clamp(suv - vec2(0.0, smear), 0.002, 0.998)).rgb * 0.3;
#else
        vec3 pr = texture2D(reflTex, clamp(suv, 0.002, 0.998)).rgb;
#endif
        // (the mirror picture only holds for water below the eye: a wave face above the horizon would show the reflection
        // of whatever is under the sea plane there, so it fades back to the sky's own reflection)
        edge *= smoothstep(-0.01, 0.06, V.y);
        #ifdef BALL
        // (one flat picture cannot tell what a round sea mirrors right out at its horizon: the sky does, there)
        edge *= smoothstep(0.03, 0.16, facing);
#endif
        refl = mix(refl, pr, edge.x * edge.y);
        // (a touch more mirror-like than bare Fresnel, so you can still make yourself and the palms out in calm water)
        fresnel = max(fresnel, 0.05 * smoothstep(0.05, 0.7, max(vPos.y - bedY, 0.0)) * edge.x * edge.y);
    }

    vec3 L = -sunDir, col;
    float alpha, lip = 1.0;
    if (under) {
        // looking up at the surface from below: straight overhead the sky comes in, squeezed into a round bright window;
        // further out the surface is a perfect mirror, and what it mirrors is the blue water
        float cosT2 = 1.0 - 1.769 * (1.0 - NdV * NdV);
        vec3 T = -V * 1.33 - N * (sqrt(max(cosT2, 0.0)) - 1.33 * NdV);
        T.y = max(T.y, 0.04);
        T = normalize(T);
        float open = smoothstep(0.0, 0.3, cosT2);
        vec3 sky = textureCube(envMap, T).rgb * vec3(0.62, 0.92, 1.0) + sunColor * (pow(max(dot(T, L), 0.0), 260.0) * 2.2 + pow(max(dot(T, L), 0.0), 22.0) * 0.12);
        // (further off the ripples melt into each other)
        slope *= 1.0 / (1.0 + dist * 0.12);
        vec3 deepBlue = uwFog.rgb * (0.92 + 0.6 * slope.x + 0.6 * slope.y + 0.5 * max(dot(N, L), 0.0));
        // (over the shallows it mirrors the sunlit sand, wavering, paler where the ripples lean that way)
        float bedD = max(-bedY, 0.0);
        deepBlue = mix(deepBlue, vec3(0.38, 0.37, 0.34) * (vec3(0.45 * daylight) + sunColor * 0.15) * exp(-vec3(0.36, 0.08, 0.055) * (2.0 * bedD + 0.5)), exp(-bedD * 0.16) * (0.55 + 1.6 * (slope.x + slope.y)));
        col = mix(deepBlue, sky, open * 0.85) + vec3(0.55, 0.62, 0.78) * flash * 0.12;
        alpha = 0.97;
    }
    // (and from above all the rest: none of it is worked out while you are down there)
    else {
    // Sun glitter: a sharp core plus a broad sheen.
    vec3 H = normalize(L + V);
    float NdH = max(dot(N, H), 0.0);
#ifndef FINE
    // (the fine ripples are looked up only where there is a glint for them to break up: without them the moon lay on the water in blobs)
    if (NdH > 0.955 && nearK > 0.0) {
        vec4 d3 = texture2D(detail, vec2(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8) * 0.231 + vec2(time * 0.031, -time * 0.023));
        NdH = max(dot(normalize(N + vec3(d3.r - 0.5, 0.0, d3.g - 0.5) * 0.42 * nearK), H), 0.0);
    }
#endif
    // (needle-sharp glints on single ripples near you; in the distance a broad sheen carries the sun's path)
    float coreK = 1.0 / (1.0 + dist * dist * 0.00012);
#ifdef FINE
    float needle = 22.0;
#else
    float needle = 7.0;     // (coarser ripples: at full strength the noon sun lay at your feet in white blobs)
#endif
    vec3 spec = sunColor * (pow(NdH, 1600.0) * needle * coreK + pow(NdH, 180.0) * (0.45 + 1.0 * (1.0 - coreK)));

    // Water body: absorption by depth, plus light scattered through wave crests.
    float depth = max(vPos.y - bedY, 0.0);
    // (how far the look goes through the water: straight down it is the depth, at a slant up to half as far again)
    float flat2 = 1.0 - V.y * V.y, down = max(0.66, sqrt(1.0 - flat2 * 0.565));
    float path = depth / down;
    // the water's own light: next to nothing in the shallows, a little green further out, a clean dark blue over the deep.
    // (the turquoise of a lagoon is not its water's: it is pale sand seen through water that has kept back the red)
    vec3 body = mix(shallowColor, deepColor, 1.0 - exp(-depth * 0.16));
    float sss = pow(max(dot(V, normalize(vec3(-L.x, 0.25, -L.z))), 0.0), 3.0) * clamp(vCrest * 2.5 + 0.2, 0.0, 1.0);
    body += shallowColor * sss * 0.12 * length(sunColor);
    body *= 0.4 * daylight + 0.6 * max(dot(N, L), 0.0) * length(sunColor) * 0.18;

    // clear: the share of the bottom's light that gets through the haze of the water, the rest is the body's
    float clear = exp(-path * SCATTER);
    // What stands behind the surface is drawn as if the light came up through it in a straight line. Close by and in the
    // shallows that is near enough. Seen at a slant it is not: real water bends your look down to the bottom right below, and
    // you never see the far edge of a shelf, or a weed standing against the deep. So the further the straight look would have
    // strayed from the bent one, the more the water shows the bottom that lies below it, worked out here
    float side = sqrt(flat2);
    float stray = depth * (side / max(V.y, 0.03) - side * 0.75 / down);
    float own = smoothstep(1.0, 5.0, stray);
#ifdef LAKE
    own = 0.0;     // (a pool's tiles, a pond's mud: drawn as they are)
#endif
    vec3 lightB = vec3(0.45 * daylight) + sunColor * 0.2;
    vec3 sand = vec3(0.56, 0.54, 0.47);
#ifndef LAKE
    // (weed and reef on it, dark and uneven)
    float reef = smoothstep(0.52, 0.72, d2.a * 0.6 + d1.a * 0.4) * smoothstep(1.0, 2.2, depth) * 0.36;
    sand = mix(sand, vec3(0.1, 0.105, 0.06), reef);
#endif
    vec3 bottom = sand * lightB * exp(-SOAK * depth);
    // (a headset draws no mirror picture, and its film curve bleaches light colours: a little deeper there comes out the same)
    if (useRefl < 0.5) bottom *= vec3(0.5, 0.78, 0.88);
    float through = (1.0 - fresnel) * clear;
    alpha = 1.0 - through * (1.0 - own);
    // (divided by how solid the water is, as it is blended by that: the mirrored light and the glints keep their full strength)
    col = (refl * fresnel + body * (1.0 - fresnel) * (1.0 - clear) + bottom * through * own + spec) / max(alpha, 0.02);
    // a storm: under a grey sky the sea reflects one flat grey and the swell vanishes into it. Shade it by its own shape
    // instead (the tops lighter, the steep sides dark, the crests lighter still), so you can see how big the waves are
    float storm = clamp((rough - 0.3) / 1.1, 0.0, 1.0);
    if (storm > 0.0) {
        vec3 Ng = normalize(vNormal);
        vec3 gloom = mix(vec3(0.012, 0.035, 0.045), vec3(0.12, 0.18, 0.2), smoothstep(0.6, 0.98, Ng.y));
        gloom += vec3(0.05, 0.09, 0.1) * clamp(vCrest * 1.6, 0.0, 1.0);
        gloom *= 0.25 + 0.75 * daylight;
        col = mix(col, gloom + spec * 0.3, 0.65 * storm);
    }

    // Foam: thin lines of it wash in along the depth contours, breaking up into lace behind them, thicker at the very edge;
    // and streaks on the steepest crests.
    // (two sizes of bubbles over each other, torn by the slow noise, so it froths and thins instead of lying like a net)
    vec4 fm = texture2D(detail, q * 0.19 + vec2(time * 0.006, -time * 0.004) + N.xz * 0.05);
#ifdef FINE
    float froth = texture2D(detail, vec2(q.y, -q.x) * 0.67 + N.xz * 0.1 - vec2(time * 0.011, 0.0)).b;
#else
    // (the small bubbles only by the shore, where you stand next to them)
    float froth = bedY > -1.2 && dist < 30.0 ? texture2D(detail, vec2(q.y, -q.x) * 0.67 + N.xz * 0.1 - vec2(time * 0.011, 0.0)).b : 0.3 + 0.5 * d1.a * fm.b;
#endif
    float lace = smoothstep(0.32, 0.85, fm.b * 0.62 + froth * 0.5 + (fm.a - 0.5) * 0.7);
    float still = -bedY;                            // depth of the still water: the lines follow the shape of the shore
    float wob = (d2.a - 0.5) * 2.6 + (fm.a - 0.5) * 0.9;
    // thin lines run in and fade behind themselves, broken into arcs, and a last hem of bubbles lies along the edge
    float ph = fract(still * 1.1 + time * 0.085 + wob);
    float line = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.14, ph)), wash = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.5, ph));
    float arcs = smoothstep(0.35, 0.65, d2.b * 0.5 + d1.a * 0.5 + 0.12 * sin(time * 0.3 + wob * 4.0));
    float zone = (1.0 - smoothstep(0.2, 1.1, still)) * smoothstep(-0.3, 0.06, still) * arcs;
#ifdef LAKE
    zone = 0.0;
#endif
    // (the edge itself wanders: the last few centimetres of water are gone in one place and still there in the next)
    float hem = depth - 0.17 * smoothstep(0.25, 0.8, fm.a * 0.6 + d1.a * 0.4) - 0.012;
    float shore = (1.0 - smoothstep(0.012, 0.09 + 0.05 * sin(time * 0.62 + wob * 3.0), hem)) * smoothstep(-0.02, 0.01, hem);
    float edge0 = clamp(shore * (0.22 + 0.95 * lace) + zone * (line * (0.35 + 0.65 * lace) + wash * lace * 0.85), 0.0, 1.0);
    // (a storm whips the sea white: whitecaps on every big crest, and they still show at night)
    float foam = clamp(edge0 + smoothstep(0.7 - 0.4 * storm, 1.0, vCrest) * lace * (0.8 + 0.7 * storm), 0.0, 1.0);
    vec3 foamCol = vec3(0.9, 0.93, 0.97) * (vec3(0.45 * daylight) + sunColor * 0.2);
    float fk = foam * 0.85, solid = mix(alpha, 1.0, fk);
    col = mix(col * alpha, max(foamCol, vec3(0.18 * storm)), fk) / max(solid, 0.02);
    alpha = solid;
    // the swell readable in the gloom: crests a shade lighter than the troughs
    col += vec3(0.03, 0.07, 0.075) * storm * clamp(vCrest * 1.4 + 0.35, 0.0, 1.2);
    // lightning lights the sea up for a moment (the surface, the foam, and the sky in it)
    col += vec3(0.55, 0.62, 0.78) * flash * (0.12 + fresnel * 1.2 + foam * 0.7);
    // Bioluminescence (Castaway's glowing nights): the breaking water and foam light up blue
    col += vec3(0.12, 0.62, 1.0) * bio * (foam * 1.6 + smoothstep(0.45, 1.0, vCrest) * 0.5 + shore * 0.4) * (0.7 + 0.3 * sin(time * 2.3 + vPos.x * 0.7 + vPos.z * 0.5));

    alpha = max(alpha, storm);
#ifndef LAKE
    // (it thins out to nothing over the last of the sand, unevenly, instead of ending at the straight sides of the ground's triangles)
    lip = smoothstep(-0.012, 0.03, hem) * smoothstep(0.0, 0.012, depth);
#endif
    }

    // Blend into the sky at the horizon.
    vec3 horizon = textureCube(envMap, normalize(vec3(-V.x, 0.02, -V.z))).rgb;
    // (given a horizon colour, the same one the sky's horizon haze and the fog use, so there is no seam where the sea ends)
    if (hzSunXZ.z > 0.5) horizon = mix(hzAway, hzSun, pow(max(dot(normalize(-V.xz + vec2(1e-5)), hzSunXZ.xy), 0.0), 2.0));
    // (from a low eye the last few hundred metres are only a few pixels tall: the haze starts early enough to be a soft
    //  band there, and is complete before the water's edge)
    float haze = smoothstep(40.0, 640.0, dist);
    haze = 1.0 - (1.0 - haze) * (1.0 - haze * 0.6);
    col = mix(col, horizon, haze);
    alpha = mix(alpha, 1.0, haze);
    // (from below it fades into the water like everything else down there, instead of running on as a grey ceiling)
    if (under) { float g = uwFog.a * dist; col = mix(uwFog.rgb, col, exp(-g * g)); }
    // (the sunlit bottom behind the water, for headsets: see render/headsetTone.ts)
    if (!under) hsBehind = vec3(0.56, 0.54, 0.47) * exp(-SOAK * max(vPos.y - bedY, 0.0)) * (vec3(0.45 * daylight) + sunColor * 0.2);

    gl_FragColor = vec4(col, alpha * lip);
}`;

export class Ocean {
    readonly mesh: Mesh;
    readonly ripples: RippleSimulation;
    private readonly waves: Wave[];
    private readonly waveA: Float32Array;
    private readonly waveB: Float32Array;
    private time = 0;
    private props: Grabbable[] = [];
    private player: WaterBody | null = null;
    private readonly splash: ParticleSystem;
    private readonly wasWet = new Map<Grabbable, boolean>();
    private readonly probeLast = new Map<TransformNode, Vector3>();
    private playerWasWet = false;
    private underwater = false;
    private readonly uwC = new Color3();
    private readonly lightDir = new Vector3();
    private readonly lightCol = new Color3();
    /** 1 by day; lower at night so the water's own glow fades with the light (Castaway's day / night) */
    daylight = 1;
    /** 0..1: the sea glows where it breaks (Castaway's bioluminescent nights) */
    bio = 0;
    /** the planar reflection, when turned on (enableReflection) */
    private reflection: SeaMirror | null = null;
    private readonly detail: RawTexture;
    /** the grid's spacing: at least this many metres, and this share of the distance */
    private readonly cell: [number, number];
    /** the seabed's heights as they went into its texture (see waterInView) */
    private bed!: Float32Array;
    /** a lightning flash (0..1): the sea lights up with the sky */
    flash = 0;
    /** the colour the far sea fades into (looking away from the sun, towards it, and where the sun is): null, the sky's own */
    horizon: { away: Color3; toSun: Color3; sunX: number; sunZ: number; grey?: number } | null = null;
    /** the reflection can be paused (in a headset, underground...) without throwing it away */
    reflectOn = true;
    /** submarines' hulls cut out of the surface: 4 x (x, y, z, yaw), then 4 x (half sizes, on) */
    holes: number[] = new Array(32).fill(0);
    /** boxes kept clear of the sea (raft decks): centres + yaw, then half sizes + on (8 of each) */
    boxes: number[] = new Array(64).fill(0);

    /**
     * Mirror the scene in the sea: a reduced-size HDR render (island/seaMirror.ts), reflected about sea level, refreshed
     * every `refreshRate` frames. Without it the sea reflects only the sky's cube map.
     */
    enableReflection(ratio: number, refreshRate: number, smallest: number, skip: (m: AbstractMesh) => boolean) {
        this.reflection = new SeaMirror(this.scene, this.mesh, ratio, refreshRate, smallest, skip);
        return this.reflection;
    }

    private lakeSeen = -100;
    private seenAt = -100;
    private look = 0;
    /**
     * Could any water be on screen now? A fan of lines from the eye over the island's height map: where the ground hides
     * the sea (looking inland, down in the jungle) the mirror picture need not be drawn at all. Errs on the side of yes.
     */
    waterInView(): boolean {
        const f = this.scene.getFrameId();
        if (f - this.lakeSeen < 3) return true;
        if (!this.mesh.isEnabled()) return false;
        if (this.seaSeen()) this.seenAt = f;
        return f - this.seenAt < 20;
    }
    private seaSeen(): boolean {
        const cam = this.scene.activeCamera;
        if (!cam) return true;
        const { minX, minZ, size } = this.opts.seabed, e = cam.globalPosition, n = SEABED_N, bed = this.bed;
        const ball = this.opts.ball?.() ?? 0;
        if (e.x < minX || e.z < minZ || e.x > minX + size || e.z > minZ + size) return true;
        // the view's spread, sideways and up and down (from the corners and the edges' middles)
        const w = cam.getWorldMatrix().m, pr = cam.getProjectionMatrix().m, tx = 1 / pr[0], ty = 1 / pr[5], fw = this.scene.useRightHandedSystem ? -1 : 1;
        const fx = w[8] * fw, fz = w[10] * fw, az0 = Math.atan2(fz, fx);
        let lo = 0, hi = 0, eLo = 9, eHi = -9;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
            const a = i * tx, b = j * ty;
            const x = fx + w[0] * a + w[4] * b, y = w[9] * fw + w[1] * a + w[5] * b, z = fz + w[2] * a + w[6] * b, h = Math.hypot(x, z);
            if (h < 0.35 * Math.abs(y)) return true;      // (looking nearly straight up or down)
            const s = y / h;
            if (s < eLo) eLo = s; if (s > eHi) eHi = s;
            let da = Math.atan2(z, x) - az0;
            if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
            if (da < lo) lo = da; if (da > hi) hi = da;
        }
        const top = 0.35 + this.rough * 3, RAYS = 30, off = (this.look = (this.look + 0.382) % 1);
        for (let k = 0; k < RAYS; k++) {
            const a = az0 + lo + ((hi - lo) * (k + off)) / RAYS, dx = Math.cos(a), dz = Math.sin(a);
            let ridge = -1e9;
            for (let r = 0.5; r < 700; r += Math.max(1.5, r * 0.05)) {
                const u = ((e.x + dx * r - minX) / size) * n, v = ((e.z + dz * r - minZ) / size) * n;
                // (round a planet: the map goes on from its far edge, and everything drops away with the distance)
                const drop = ball ? (r * r) / (2 * ball) : 0;
                if (ball && r > 260) break;
                const h = ball ? bed[((Math.floor(v) + n) % n) * n + ((Math.floor(u) + n) % n)] : u < 0 || v < 0 || u >= n || v >= n ? -40 : bed[(v | 0) * n + (u | 0)];
                if (h < top) {
                    const s = (top - drop - e.y) / r;
                    if (s >= ridge && s > eLo - 0.06 && s < eHi + 0.06) return true;
                }
                // (a little lower than it is: the map is coarse, and the shore must not hide behind its own beach)
                const g = (h - drop - 0.7 - e.y) / r;
                if (g > ridge) ridge = g;
            }
        }
        return false;
    }

    constructor(
        private readonly scene: Scene,
        private readonly opts: OceanOptions,
    ) {
        const q = opts.quality;
        this.waves = WAVES.slice(0, q === "high" ? 6 : q === "medium" ? 5 : 4);
        const n = this.waves.length;
        this.waveA = new Float32Array(n * 4);
        this.waveB = new Float32Array(n * 4);
        this.setWaves(0);

        // Rings of points round the camera, close together near you and further apart in proportion to the distance, so every
        // part of the sea gets about the same detail on screen; in sectors, so the ones behind you are not drawn.
        const [segs, near, grow] = q === "high" ? [192, 0.36, 1.034] : q === "medium" ? [144, 0.46, 1.044] : [108, 0.56, 1.057];
        // (round a planet: as far as can be seen from however high)
        const outer = opts.ball ? 230 : 760, radii: number[] = [];
        for (let r = near * 0.5, d = near; r < outer; r += d) { radii.push(r); d = Math.max(near, r * (grow - 1)); }
        radii.push(outer);
        this.cell = [near, Math.max((2 * Math.PI) / segs, grow - 1)];
        const positions: number[] = [0, 0, 0], indices: number[] = [], SECT = 6, per = segs / SECT, starts: number[] = [];
        radii.forEach((r, i) => {
            // (every other ring turned half a step: no spokes)
            for (let k = 0; k < segs; k++) { const a = ((k + (i & 1) * 0.5) / segs) * Math.PI * 2; positions.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
        });
        const at = (i: number, k: number) => 1 + i * segs + (k % segs);
        for (let s = 0; s < SECT; s++) {
            starts.push(indices.length);
            // (the far rings first: the sea is see-through, so what is drawn later covers what was before it, and a near crest must
            //  cover the waves behind it)
            for (let i = radii.length - 2; i >= -1; i--) {
                for (let k = s * per; k < (s + 1) * per; k++) {
                    if (i < 0) { indices.push(0, at(0, k), at(0, k + 1)); continue; }
                    const a = at(i, k), b = at(i, k + 1), c = at(i + 1, k), d = at(i + 1, k + 1);
                    if (i & 1) indices.push(a, c, d, a, d, b); else indices.push(a, c, b, b, c, d);
                }
            }
        }
        starts.push(indices.length);
        const vd = new VertexData();
        vd.positions = positions;
        vd.indices = indices;
        this.mesh = new Mesh("ocean", scene);
        vd.applyToMesh(this.mesh);
        this.mesh.isPickable = false;
        // (bounds with room for the biggest waves; one part for each sector)
        const TALL = 25;
        this.mesh.doNotSyncBoundingInfo = true;
        this.mesh.subMeshes = [];
        for (let s = 0; s < SECT; s++) {
            const sm = new SubMesh(0, 0, positions.length / 3, starts[s], starts[s + 1] - starts[s], this.mesh, undefined, false);
            const lo = new Vector3(0, -TALL, 0), hi = new Vector3(0, TALL, 0);
            for (let k = 0; k <= per; k++) {
                const a = ((s * per + k + 0.5) / segs) * Math.PI * 2, x = Math.cos(a) * outer, z = Math.sin(a) * outer;
                lo.x = Math.min(lo.x, x); lo.z = Math.min(lo.z, z); hi.x = Math.max(hi.x, x); hi.z = Math.max(hi.z, z);
            }
            sm.setBoundingInfo(new BoundingInfo(lo.addInPlaceFromFloats(-8, 0, -8), hi.addInPlaceFromFloats(8, 0, 8)));
        }
        this.mesh.setBoundingInfo(new BoundingInfo(new Vector3(-outer, -TALL, -outer), new Vector3(outer, TALL, outer)));
        this.detail = waterDetailTexture(scene, q === "mobile" ? 256 : 512, q === "mobile" ? 4 : 8);

        this.ripples = new RippleSimulation(scene, q === "mobile" ? 128 : 256, q === "mobile" ? 24 : 32);

        Effect.ShadersStore["oceanVertexShader"] = VERTEX;
        Effect.ShadersStore["oceanFragmentShader"] = OCEAN_FRAGMENT;
        const mat = new ShaderMaterial(
            "oceanMat",
            scene,
            { vertex: "ocean", fragment: "ocean" },
            {
                attributes: ["position"],
                uniforms: ["world", "viewProjection", "uwFog", "time", "waveA", "waveB", "seabedRect", "rippleRect", "rippleTexel", "cameraPos", "sunDir", "sunColor", "shallowColor", "deepColor", "daylight", "bio", "useRefl", "hzAway", "hzSun", "hzSunXZ", "flash", "rough", "camUnder", "cell", "reflVP", "holeA", "holeB", "boxA", "boxB"],
                samplers: ["seabed", "ripples", "envMap", "reflTex", "detail"],
                defines: [`#define NUM_WAVES ${n}`, ...(opts.ball ? ["#define BALL"] : []), ...(q === "mobile" ? [] : ["#define FINE"])],
                needAlphaBlending: true,
            },
        );
        mat.backFaceCulling = false;
        mat.setTexture("seabed", this.createSeabedTexture());
        mat.setTexture("envMap", opts.env);
        mat.setColor3("sunColor", opts.sunColor);
        mat.setVector3("sunDir", opts.sunDirection.normalizeToNew());
        mat.setColor3("shallowColor", new Color3(0.01, 0.2, 0.23));
        mat.setColor3("deepColor", new Color3(0.003, 0.045, 0.1));
        mat.onBindObservable.add(() => {
            const cam = scene.activeCamera!;
            const e = mat.getEffect()!, set = mat as unknown as { _vectors3?: Record<string, Vector3>; _colors3?: Record<string, Color3> };
            this.bindCommon(e, set._vectors3?.sunDir, set._colors3?.sunColor);
            e.setArray4("waveA", this.waveA as unknown as number[]);
            e.setArray4("waveB", this.waveB as unknown as number[]);
            e.setVector3("cameraPos", cam.globalPosition);
            e.setFloat4("seabedRect", opts.seabed.minX, opts.seabed.minZ, opts.seabed.size, 0);
            const r = this.ripples;
            // (no ripples at the moment: their square is put out of the way, so no pixel looks them up)
            const rip = r.enabled && !r.still;
            e.setFloat4("rippleRect", rip ? r.origin.x : 1e6, r.origin.y, r.worldSize, rip ? 1 : 0);
            e.setFloat2("rippleTexel", 1 / r.size, 1 / r.size);
            e.setTexture("ripples", r.texture);
            e.setFloat2("cell", this.cell[0], this.cell[1]);
            e.setArray4("holeA", this.holes.slice(0, 16));
            e.setArray4("holeB", this.holes.slice(16, 32));
            e.setArray4("boxA", this.boxes.slice(0, 32));
            e.setArray4("boxB", this.boxes.slice(32, 64));
        });
        this.mesh.material = mat;

        this.splash = this.createSplashSystem();
        // (Castaway has no physics engine: the observable only exists once Havok is set up)
        scene.onBeforePhysicsObservable?.add(() => this.physicsStep());
        scene.onBeforeRenderObservable.add(() => this.frame());
    }

    /** the sea's look, shared by every water surface drawn with its shader (the light, the sky, the reflection) */
    private bindCommon(e: Effect, sunDir?: Vector3, sunColor?: Color3) {
        e.setFloat("time", this.time);
        e.setFloat("daylight", this.daylight);
        e.setFloat("bio", this.bio);
        e.setFloat("flash", this.flash);
        e.setFloat("rough", this.rough);
        e.setFloat("camUnder", this.underwater ? 1 : 0);
        this.scene.fogColor.toLinearSpaceToRef(this.uwC);
        e.setFloat4("uwFog", this.uwC.r, this.uwC.g, this.uwC.b, this.scene.fogMode ? this.scene.fogDensity : 0);
        if (sunDir) {
            // (once the sun is under the horizon the light on the water is the moon's, straight across the sky from it)
            const y = -sunDir.y, moon = y < -0.05, l = this.lightDir.copyFrom(sunDir).scaleInPlace(moon ? -1 : 1);
            e.setVector3("sunDir", l);
            if (sunColor) {
                const c = this.lightCol.copyFrom(sunColor);
                if (moon) { const m = Math.max(c.r, c.g, c.b) * Math.min(1, (-0.05 - y) / 0.08); c.set(0.46 * m, 0.57 * m, 0.75 * m); }
                else if (y < 0.02) c.scaleToRef(Math.max(0, (y + 0.05) / 0.07), c);
                e.setColor3("sunColor", c);
            }
        }
        const hz = this.horizon;
        if (hz) { e.setColor3("hzAway", hz.away); e.setColor3("hzSun", hz.toSun); }
        e.setFloat3("hzSunXZ", hz?.sunX ?? 0, hz?.sunZ ?? 0, hz ? 1 + (hz.grey ?? 0) : 0);
        const rf = this.reflection;
        const on = !!rf && this.reflectOn && rf.drawn;
        e.setFloat("useRefl", on ? 1 : 0);
        e.setTexture("reflTex", rf?.texture ?? this.ripples.texture);
        e.setMatrix("reflVP", rf?.viewProjection ?? Matrix.IdentityReadOnly);
        e.setTexture("detail", this.detail);
    }

    /**
     * A lake (or pond, or channel) drawn just like the sea: its own vertex shader (`vertex`: the surface, its seabed and
     * small waves, through the same varyings) with the sea's own fragment shader, discarding wherever `lakeMask` is dry.
     */
    makeLake(name: string, vertex: string, uniforms: string[], samplers: string[], bind: (e: Effect) => void): ShaderMaterial {
        Effect.ShadersStore[`${name}VertexShader`] = vertex;
        const sea = this.mesh.material as unknown as { _vectors3?: Record<string, Vector3>; _colors3?: Record<string, Color3>; _textures?: Record<string, BaseTexture> };
        const mat = new ShaderMaterial(name, this.scene, { vertex: name, fragment: "ocean" }, {
            attributes: ["position"],
            uniforms: ["world", "viewProjection", "uwFog", "time", "cameraPos", "sunDir", "sunColor", "shallowColor", "deepColor", "daylight", "bio", "useRefl", "hzAway", "hzSun", "hzSunXZ", "flash", "rough", "rippleRect", "rippleTexel", "lakeRect", "reflVP", ...uniforms],
            samplers: ["ripples", "envMap", "reflTex", "detail", "lakeMask", ...samplers],
            defines: ["#define LAKE", ...(this.opts.quality === "mobile" ? [] : ["#define FINE"])],
            needAlphaBlending: true,
        });
        mat.backFaceCulling = false;
        mat.setTexture("envMap", this.opts.env);
        mat.onBindObservable.add(() => {
            const e = mat.getEffect(); if (!e) return;
            this.bindCommon(e, sea._vectors3?.sunDir, sea._colors3?.sunColor);
            this.lakeSeen = this.scene.getFrameId();
            // (and the sky it reflects: re-captured through the day, dark at night)
            const env = sea._textures?.envMap; if (env) e.setTexture("envMap", env);
            e.setVector3("cameraPos", this.scene.activeCamera!.globalPosition);
            e.setFloat4("rippleRect", 0, 0, 1, 0);
            e.setFloat2("rippleTexel", 1, 1);
            e.setTexture("ripples", this.ripples.texture);
            bind(e);
        });
        return mat;
    }

    /** the reflection mirrors about this height (the sea's level; the oasis pond's in the desert) */
    setMirrorLevel(y: number) { if (this.reflection) this.reflection.level = y; }

    /** Height of the water surface at (x, z) (Gerstner swell; ripples are cosmetic). */
    private rough = 0;
    /** weather: 0 = a calm day, 1 = a storm (the long swells grow most), more out in a gale at sea */
    get roughness() { return this.rough; }
    set roughness(r: number) {
        if (Math.abs(r - this.rough) < 0.004) return;
        this.rough = r;
        this.setWaves(r);
    }
    private setWaves(r: number) {
        const n = this.waves.length;
        this.waves.forEach((w, i) => {
            const k = (2 * Math.PI) / w.length;
            const omega = Math.sqrt(9.81 * k);
            const amp = w.amp * (1 + r * (2.6 - i * 0.3));
            this.waveA.set([Math.cos(w.dir), Math.sin(w.dir), k, amp], i * 4);
            this.waveB.set([omega, Math.min(1, w.steep * (1 + r * 0.4)) / (k * amp * n), i * 1.7, 0], i * 4);
        });
    }

    surfaceAt(x: number, z: number): number {
        const depth = -this.opts.seabedAt(x, z);
        const att = 0.12 + 0.88 * smoothstep(0, 6, depth);
        // Gerstner waves move points horizontally, so solve for the point that ends up above (x, z).
        let px = x;
        let pz = z;
        for (let iter = 0; iter < 3; iter++) {
            let dx = 0;
            let dz = 0;
            for (let i = 0; i < this.waves.length; i++) {
                const a = this.waveA;
                const b = this.waveB;
                const A = a[i * 4 + 3] * att;
                const ph = a[i * 4 + 2] * (a[i * 4] * px + a[i * 4 + 1] * pz) - b[i * 4] * this.time + b[i * 4 + 2];
                const c = Math.cos(ph);
                dx += b[i * 4 + 1] * A * a[i * 4] * c;
                dz += b[i * 4 + 1] * A * a[i * 4 + 1] * c;
            }
            px = x - dx;
            pz = z - dz;
        }
        let y = 0;
        for (let i = 0; i < this.waves.length; i++) {
            const a = this.waveA;
            const b = this.waveB;
            const ph = a[i * 4 + 2] * (a[i * 4] * px + a[i * 4 + 1] * pz) - b[i * 4] * this.time + b[i * 4 + 2];
            y += a[i * 4 + 3] * att * Math.sin(ph);
        }
        return y;
    }

    bindProps(props: Grabbable[]): void {
        this.props = props;
    }

    bindPlayer(player: WaterBody): void {
        this.player = player;
        player.water = this;
    }

    setInteractive(on: boolean): void {
        this.ripples.enabled = on;
    }

    // ---------------------------------------------------------------------------

    private createSeabedTexture(): RawTexture {
        const { minX, minZ, size: world } = this.opts.seabed, at = this.opts.drawnBed ?? this.opts.seabedAt;
        const bed = this.bed = new Float32Array(SEABED_N * SEABED_N);
        for (let j = 0; j < SEABED_N; j++) for (let i = 0; i < SEABED_N; i++) bed[j * SEABED_N + i] = this.opts.seabedAt(minX + ((i + 0.5) / SEABED_N) * world, minZ + ((j + 0.5) / SEABED_N) * world);
        // (finer for the picture: about the spacing of the ground's own points)
        const size = this.opts.drawnBed ? (this.opts.quality === "mobile" ? 512 : 1024) : SEABED_N, data = new Uint16Array(size * size);
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) data[j * size + i] = ToHalfFloat(at(minX + ((i + 0.5) / size) * world, minZ + ((j + 0.5) / size) * world));
        const t = RawTexture.CreateRTexture(data, size, size, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_HALF_FLOAT);
        t.wrapU = t.wrapV = this.opts.ball ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
        return t;
    }

    private createSplashSystem(): ParticleSystem {
        const dot = new DynamicTexture("splashDot", 32, this.scene, false);
        const ctx = dot.getContext();
        const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.5, "rgba(230,245,255,0.6)");
        g.addColorStop(1, "rgba(220,240,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 32, 32);
        dot.update();
        dot.hasAlpha = true;
        const ps = new ParticleSystem("splash", this.opts.quality === "mobile" ? 300 : 900, this.scene);
        ps.particleTexture = dot;
        ps.emitter = Vector3.Zero();
        ps.createSphereEmitter(0.25, 0.3);
        ps.color1 = new Color4(0.95, 0.98, 1, 0.9);
        ps.color2 = new Color4(0.75, 0.9, 1, 0.7);
        ps.colorDead = new Color4(0.8, 0.9, 1, 0);
        ps.minSize = 0.03;
        ps.maxSize = 0.11;
        ps.minLifeTime = 0.5;
        ps.maxLifeTime = 1.1;
        ps.minEmitPower = 1.5;
        ps.maxEmitPower = 4;
        ps.gravity = new Vector3(0, -9.81, 0);
        ps.emitRate = 0;
        ps.manualEmitCount = 0;
        ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
        ps.start();
        return ps;
    }

    /** Throw up spray at a point; `energy` ~ impact speed in m/s. */
    splashAt(p: Vector3, energy: number): void {
        this.splash.emitter = p.clone();
        this.splash.minEmitPower = 0.8 + energy * 0.25;
        this.splash.maxEmitPower = 1.5 + energy * 0.6;
        this.splash.manualEmitCount = Math.min(220, Math.round(15 + energy * 25));
        this.ripples.addDrop(p.x, p.z, 0.25 + energy * 0.08, -0.05 * Math.min(energy, 8));
    }

    private physicsStep(): void {
        const dt = Math.min(0.1, (this.scene.deltaTime ?? 16) / 1000) || 1 / 60;
        for (const g of this.props) {
            const body = g.aggregate.body;
            // Held props are ANIMATED, so this also skips anything in a hand.
            if (body.getMotionType() !== PhysicsMotionType.DYNAMIC) {
                this.wasWet.set(g, false);
                continue;
            }
            const c = body.getObjectCenterWorld();
            const ext = g.mesh.getBoundingInfo().boundingBox.extendSizeWorld;
            const surface = this.surfaceAt(c.x, c.z);
            const half = Math.max(0.02, ext.y);
            const submerged = Math.min(1, Math.max(0, (surface - (c.y - half)) / (2 * half)));
            const wet = submerged > 0;
            const vel = body.getLinearVelocity();
            if (wet && !this.wasWet.get(g) && vel.y < -2.5) this.splashAt(new Vector3(c.x, surface, c.z), -vel.y);
            this.wasWet.set(g, wet);
            if (!wet) continue;

            const mass = body.getMassProperties().mass ?? 1;
            const volume = 8 * ext.x * ext.y * ext.z * 0.75;
            const matName = g.mesh.material?.name ?? "";
            // Metals and gems sink; everything else floats (buoyancy capped so light props don't rocket up).
            const sinks = matName === "gold" || matName === "chrome" || g.mesh.name === "diamond";
            const lift = sinks ? mass * 9.81 * 0.35 * submerged : Math.min(1000 * volume * submerged * 9.81, mass * 9.81 * 2.4 * submerged + mass * 9.81 * 0.2);
            const drag = vel.scale(-mass * 2.2 * submerged);
            // Gentle drift with the dominant swell.
            const drift = new Vector3(this.waveA[0], 0, this.waveA[1]).scaleInPlace(mass * 0.25 * submerged);
            body.applyForce(new Vector3(drag.x + drift.x, lift + drag.y, drag.z + drift.z), c);
            body.setAngularVelocity(body.getAngularVelocity().scaleInPlace(1 - Math.min(0.5, dt * 2.5 * submerged)));

            // Wake.
            const speed = Math.hypot(vel.x, vel.z) + Math.abs(vel.y) * 0.5;
            if (speed > 0.25 && Math.abs(c.y - surface) < half + 0.1) this.ripples.addDrop(c.x, c.z, Math.max(ext.x, ext.z) * 1.3, -0.015 * Math.min(speed, 5));
        }
    }

    private frame(): void {
        const dt = Math.min(0.1, (this.scene.deltaTime ?? 16) / 1000) || 1 / 60;
        this.time += dt;
        const cam = this.scene.activeCamera;
        if (!cam) return;
        const cp = cam.globalPosition;
        this.mesh.position.x = cp.x;
        this.mesh.position.z = cp.z;

        // Player wading and splashing.
        const player = this.player;
        if (player) {
            const p = player.position;
            this.ripples.follow(p.x, p.z);
            const depth = player.waterDepth;
            const wet = depth > 0.02;
            const v = player.linearVelocity;
            if (wet && !this.playerWasWet && v.y < -2.5) this.splashAt(new Vector3(p.x, this.surfaceAt(p.x, p.z), p.z), -v.y * 1.4);
            this.playerWasWet = wet;
            if (wet && depth < 2.4) {
                const speed = Math.hypot(v.x, v.z);
                this.ripples.addDrop(p.x, p.z, 0.45, -0.012 - 0.03 * Math.min(speed, 4));
                if (speed > 3.5 && Math.random() < 0.3) this.splashAt(new Vector3(p.x, this.surfaceAt(p.x, p.z), p.z), speed * 0.4);
            }
        }

        // Hands and controllers.
        for (const probe of waterProbes) {
            const pos = probe.node.absolutePosition;
            const last = this.probeLast.get(probe.node) ?? pos.clone();
            const surface = this.surfaceAt(pos.x, pos.z);
            const vel = pos.subtract(last).scaleInPlace(1 / dt);
            const crossed = (last.y - surface) * (pos.y - surface) < 0;
            if (Math.abs(pos.y - surface) < probe.radius + 0.06 || crossed) {
                const speed = vel.length();
                this.ripples.addDrop(pos.x, pos.z, probe.radius * 2.5 + 0.05, -0.025 * Math.min(speed, 4) - 0.004);
                if (crossed && Math.abs(vel.y) > 2) this.splashAt(new Vector3(pos.x, surface, pos.z), Math.abs(vel.y) * 0.6);
            }
            this.probeLast.set(probe.node, pos.clone());
        }

        this.ripples.step();

        // Underwater: thick blue fog.
        const under = cp.y < this.surfaceAt(cp.x, cp.z) - 0.03;
        if (under !== this.underwater) {
            this.underwater = under;
            const s = this.scene;
            s.fogMode = under ? Scene.FOGMODE_EXP2 : Scene.FOGMODE_NONE;
            s.fogDensity = 0.11;
            s.fogColor = new Color3(0.03, 0.22, 0.28);
        }
    }
}

function smoothstep(a: number, b: number, x: number): number {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}
