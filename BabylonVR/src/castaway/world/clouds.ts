// The clouds' shapes and the light in them, worked out a little at a time and kept in a round picture of the whole sky.
//
// A real cloud takes a hundred looks through the air for every pixel: far too much for every frame, least of all on a phone.
// But clouds hardly change from one second to the next. So the whole sky is worked out once in a while, a strip a frame, into
// a picture (each point of it a direction), and the sky then only reads that picture, for less than the flat clouds it had
// before cost. The clouds stand over the land: the reader works out where on the deck of clouds it is looking, moves that by
// how far you and the wind have gone since the picture was made, and looks there. The next picture is faded in while the one
// after it is on its way, so nothing ever jumps.
//
// In the picture: R how much of the sun's (or the moon's) own light reaches the eye, G the light of the open sky, A how solid.
import { Constants, EffectRenderer, EffectWrapper, RawTexture3D, RenderTargetTexture, type Scene, Texture, type Vector3 } from "@babylonjs/core";
import { cloudTexture } from "../../island/tileNoise";

/** how the deck curves down to the horizon (as if the world were round): shared by the maker and the reader of the picture */
const CURVE = 0.11;
/** how thick the layer the heaps stand in is, in heights of its base over the ground */
const THICK = 0.62;

/** reading the picture: `cloudLook(map, p)`, p a place on the deck; `deckAt(d)`: the place on the deck in a direction */
export const CLOUD_READ_GLSL = `
vec2 deckAt(vec3 d) { return d.xz / (d.y + ${CURVE}); }
vec4 cloudLook(sampler2D map, vec2 p) {
    float s = dot(p, p), y = max(0.0, (sqrt(1.0 + s * ${(1 - CURVE * CURVE).toFixed(4)}) - ${CURVE} * s) / (1.0 + s));
    vec2 xz = p * (y + ${CURVE});
    xz *= min(1.0, 1.0 / max(1e-4, length(xz)));
    return texture2D(map, 0.5 + 0.49 * xz / (1.0 + y));
}`;

const MAKE = `
precision highp float;
varying vec2 vUV;
uniform highp sampler2D noiseTex;
uniform highp sampler3D billow;
uniform vec3 toLight;
uniform vec4 deck;        // where the deck stands over you (x, z), how little cloud there is, the clouds' own slow change
// how far inside a heap of cloud a place on the deck is
float heap(vec2 p, float need) { return textureLod(noiseTex, p * 0.082 + deck.w, SMOOTHED).r - need; }
// how thick the cloud is there (y: 0 the flat base .. 1 the top of the layer): heaps that narrow as they rise, billows bitten out
float body(vec3 p, float in0, float fine) {
    float core = clamp((in0 - p.y * p.y * 0.26) * 3.6, 0.0, 1.0) * smoothstep(0.0, 0.10, p.y + 0.02);
    if (core <= 0.0) return 0.0;
    vec3 q = vec3(p.x, p.y * ${THICK} - deck.w * 3.0, p.z);
    float b = textureLod(billow, q * 0.78, 0.0).r, b2 = 0.42;
    if (fine > 0.0) b2 = mix(b2, textureLod(billow, q * 2.6 + 0.37, 0.0).r * (1.0 - FINEST) + textureLod(billow, q * 6.7, 0.0).g * FINEST, fine);
    b = b * 0.95 + b2 * 0.42 - 0.13;
    // (torn and wispy low down, firm rounded heads above)
    float bite = b * mix(1.20, 1.02, p.y);
    return clamp((core - bite) / 0.24, 0.0, 1.0);
}
void main(void) {
    vec2 v = (vUV - 0.5) / 0.49;
    float r2 = dot(v, v);
    if (r2 > 1.06) { gl_FragColor = vec4(0.0); return; }
    vec3 d = vec3(2.0 * v.x, max(0.0, 1.0 - r2), 2.0 * v.y) / (1.0 + r2);
    vec2 dir = d.xz / (d.y + ${CURVE});
    // the weather across the sky: banks where the clouds crowd together, and wide spells of clear blue between
    float bank = textureLod(noiseTex, (dir + deck.xy) * 0.021 + vec2(0.13, 0.0), 0.0).b;
    float need = deck.z - 0.005 + (0.5 - bank) * 0.62;
    float along = sqrt(1.0 + dot(dir, dir)) * ${THICK} / float(STEPS), k = 12.0;
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5, near = 1.0 - smoothstep(2.0, 6.5, length(dir));   // (finer than a step out there, they would only be noise)
    vec3 go = vec3(toLight.x, toLight.y / ${THICK}, toLight.z);
    float clear = 1.0, sun = 0.0, sky = 0.0;
    for (int i = 0; i < STEPS; i++) {
        float h = (float(i) + 0.5 + turn * JITTER * near) / float(STEPS);
        vec3 p = vec3(dir * (1.0 + h * ${THICK}) + deck.xy, h).xzy;
        float in0 = heap(p.xz, need), c = body(p, in0, near);
        if (c <= 0.004) continue;
        // how much cloud the light came through to get here
        float t = 0.035, thick = 0.0;
        for (int j = 0; j < LIGHTS; j++) {
            vec3 q = p + go * t;
            if (q.y > 1.0) break;
            thick += body(q, heap(q.xz, need), j < 2 ? near : 0.0) * t * GAIN;
            t *= 2.0;
        }
        thick *= k;
        // (light scatters on inside a cloud: it dies away slower than straight through, and a thin edge lets it by)
        float lit = 0.60 * exp(-thick) + 0.40 * exp(-thick * 0.17);
        float a = clear * (1.0 - exp(-c * along * k));
        sun += a * lit;
        // (the open sky's light comes from above, and reaches little of the inside and the base)
        sky += a * mix(0.62, 1.0, smoothstep(0.0, 0.85, h)) * mix(1.0, 0.80, smoothstep(0.1, 0.5, in0) * (1.0 - h));
        clear -= a;
        if (clear < 0.015) break;
    }
    gl_FragColor = vec4(sun, sky, 0.0, 1.0 - clear);
}`;

// High ice cloud, made once: fine combed fibres in loose patches, their ends drawn out and curling a little (R), and a thin
// even veil (G). It repeats, so every wave in it goes a whole number of times across.
const WISPS = `
precision highp float;
varying vec2 vUV;
float hs(vec2 c, vec2 n) { c = mod(c, n); vec3 p = fract(vec3(c.xyx) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float ns(vec2 p, vec2 n) {
    p *= n; vec2 i = floor(p), g = p - i; g = g * g * g * (g * (g * 6.0 - 15.0) + 10.0);
    return mix(mix(hs(i, n), hs(i + vec2(1.0, 0.0), n), g.x), mix(hs(i + vec2(0.0, 1.0), n), hs(i + 1.0, n), g.x), g.y);
}
void main(void) {
    vec2 u = vUV;
    vec2 w = vec2(ns(u, vec2(3.0)) + 0.5 * ns(u, vec2(7.0)), ns(u + 0.31, vec2(3.0)) + 0.5 * ns(u + 0.57, vec2(6.0))) - 0.75;
    vec2 a = u + w * vec2(0.09, 0.055);
    // (combed across at a slant)
    a.y += a.x;
    float f = 0.0, amp = 0.5; vec2 n = vec2(5.0, 19.0);
    for (int i = 0; i < 5; i++) { f += amp * ns(a + float(i) * 0.137, n); amp *= 0.56; n = floor(n * vec2(2.0, 1.9)); }
    float patches = ns(u + w * 0.05, vec2(4.0, 5.0)) * 0.6 + ns(a, vec2(6.0, 13.0)) * 0.4;
    float hair = smoothstep(0.46, 0.92, f + (patches - 0.5) * 0.6);
    float veil = ns(a, vec2(4.0, 9.0)) * 0.55 + ns(a, vec2(9.0, 26.0)) * 0.28 + ns(a, vec2(22.0, 61.0)) * 0.17;
    gl_FragColor = vec4(hair * smoothstep(0.42, 0.8, patches), smoothstep(0.35, 0.85, veil), 0.0, 1.0);
}`;

/** round cells in a small repeating block of air: how far each point is from the middle of the nearest (0..1), at two sizes */
function billows(scene: Scene): RawTexture3D {
    const N = 32, data = new Uint8Array(N * N * N * 4);
    let s = 1291;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const cells = (n: number) => {
        const p = new Float32Array(n * n * n * 3), out = new Float32Array(N * N * N);
        for (let i = 0; i < p.length; i++) p[i] = rnd();
        for (let z = 0, at = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, at++) {
            const fx = (x / N) * n, fy = (y / N) * n, fz = (z / N) * n, cx = Math.floor(fx), cy = Math.floor(fy), cz = Math.floor(fz);
            let best = 9;
            for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
                const q = (((cz + k + n) % n) * n * n + ((cy + j + n) % n) * n + ((cx + i + n) % n)) * 3;
                const dx = cx + i + p[q] - fx, dy = cy + j + p[q + 1] - fy, dz = cz + k + p[q + 2] - fz, d = dx * dx + dy * dy + dz * dz;
                if (d < best) best = d;
            }
            out[at] = Math.min(1, Math.sqrt(best));
        }
        return out;
    };
    const a = cells(4), b = cells(8);
    for (let i = 0; i < a.length; i++) { data[i * 4] = 255 * (0.68 * a[i] + 0.32 * b[i]); data[i * 4 + 1] = 255 * b[i]; data[i * 4 + 3] = 255; }
    const t = new RawTexture3D(data, N, N, N, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = t.wrapR = Texture.WRAP_ADDRESSMODE;
    return t;
}

type Shot = { map: RenderTargetTexture; x: number; z: number };

export class CloudMaker {
    /** the picture on show, the one fading in over it, and how far that has come (0..1) */
    shown: Shot;
    next: Shot;
    mix = 1;
    /** 0..1: there is a picture at all (they fade in when the first is done) */
    have = 0;
    readonly noise;
    readonly wisps: RenderTargetTexture;
    private making: Shot;
    private row = 0;
    private busy = false;
    private rush = true;
    private wispsDone = false;
    private readonly draw: EffectRenderer;
    private readonly make: EffectWrapper;
    private readonly comb: EffectWrapper;
    private readonly size: number;
    private last = { x: 1e9, z: 0, lx: 0, ly: 0, lz: 0, need: 0 };
    private want = { x: 0, z: 0, lx: 0, ly: 1, lz: 0, need: 0.6, turn: 0 };

    constructor(private readonly scene: Scene, private readonly lite: boolean) {
        const engine = scene.getEngine(), size = (this.size = lite ? 1024 : 2048);
        this.noise = cloudTexture(scene, lite ? 256 : 512);
        const pic = (name: string, w: number, h: number, mips: boolean) => {
            const t = new RenderTargetTexture(name, { width: w, height: h }, scene, { generateMipMaps: mips, type: Constants.TEXTURETYPE_UNSIGNED_BYTE, samplingMode: mips ? Texture.TRILINEAR_SAMPLINGMODE : Texture.BILINEAR_SAMPLINGMODE, generateDepthBuffer: false });
            t.gammaSpace = false; t.noPrePassRenderer = true;
            return t;
        };
        const shot = (n: string): Shot => { const map = pic(n, size, size, false); map.wrapU = map.wrapV = Texture.CLAMP_ADDRESSMODE; return { map, x: 0, z: 0 }; };
        this.shown = shot("cloudsA"); this.next = shot("cloudsB"); this.making = shot("cloudsC");
        this.wisps = pic("cloudWisps", lite ? 512 : 1024, lite ? 512 : 1024, true);
        this.wisps.wrapU = this.wisps.wrapV = Texture.WRAP_ADDRESSMODE;
        this.wisps.anisotropicFilteringLevel = lite ? 2 : 8;
        const block = billows(scene);
        this.draw = new EffectRenderer(engine);
        this.make = new EffectWrapper({ engine, name: "cloudMake", fragmentShader: MAKE, useShaderStore: false, uniformNames: ["toLight", "deck"], samplerNames: ["noiseTex", "billow"],
            defines: lite ? ["#define STEPS 30", "#define LIGHTS 4", "#define GAIN 1.2", "#define SMOOTHED 0.9", "#define JITTER 0.3", "#define FINEST 0.0"] : ["#define STEPS 46", "#define LIGHTS 5", "#define GAIN 1.0", "#define SMOOTHED 1.9", "#define JITTER 0.6", "#define FINEST 0.34"] });
        this.make.onApplyObservable.add(() => {
            const e = this.make.effect, l = this.last;
            e.setTexture("noiseTex", this.noise);
            e.setTexture("billow", block);
            e.setFloat3("toLight", l.lx, l.ly, l.lz);
            e.setFloat4("deck", this.making.x, this.making.z, l.need, this.want.turn);
        });
        this.comb = new EffectWrapper({ engine, name: "cloudComb", fragmentShader: WISPS, useShaderStore: false });
        // (the pictures are lost with the graphics context: start afresh)
        engine.onContextRestoredObservable.add(() => { this.wispsDone = false; this.have = 0; this.rush = true; this.busy = false; this.row = 0; this.last.x = 1e9; });
    }

    /** once a frame. x, z: how far the deck has gone over you; light: where it comes from; need: how little cloud there is */
    update(dt: number, x: number, z: number, light: Vector3, need: number): void {
        const engine = this.scene.getEngine(), w = this.want, l = this.last;
        // (from a light right on the horizon the shadows would run on for ever)
        const y = Math.max(0.16, light.y), k = Math.sqrt(1 - y * y) / Math.max(1e-4, Math.hypot(light.x, light.z));
        w.x = x; w.z = z; w.lx = light.x * k; w.ly = y; w.lz = light.z * k; w.need = need;
        if (!this.wispsDone && this.comb.effect.isReady() && this.wisps.renderTarget) { this.draw.render(this.comb, this.wisps); this.wispsDone = true; }
        if (this.have > 0) this.have = Math.min(1, this.have + dt * 1.5);
        if (!this.make.effect.isReady() || !this.noise.isReady()) return;
        if (!this.busy) {
            const turned = 1 - (w.lx * l.lx + w.ly * l.ly + w.lz * l.lz), gone = Math.hypot(x - l.x, z - l.z);
            // (a new one when the old no longer fits; much sooner when the time was moved on or you woke somewhere else)
            this.rush = !this.have || turned > 0.03 || gone > 0.8;
            if (!this.rush && gone < 0.03 && turned < 0.0004 && Math.abs(need - l.need) < 0.01) { this.mix = Math.min(1, this.mix + dt * 0.4); return; }
            this.busy = true; this.row = 0;
            // (the clouds' own change goes with the time there is between pictures)
            Object.assign(l, { x, z, lx: w.lx, ly: w.ly, lz: w.lz, need });
            this.making.x = x; this.making.z = z;
            w.turn = (w.turn + 0.0002) % 1;
        }
        const S = this.size, rows = Math.ceil(S / (this.rush ? 16 : this.lite ? 110 : 160)), n = Math.min(rows, S - this.row);
        engine.enableScissor(0, this.row, S, n);
        this.draw.render(this.make, this.making.map);
        engine.disableScissor();
        this.row += n;
        if (this.have) this.mix = Math.max(this.mix, Math.min(1, this.row / S));
        if (this.row < S) return;
        // done: it fades in over the one on show, while the one after it is made
        const free = this.shown;
        this.shown = this.next; this.next = this.making; this.making = free;
        this.busy = false;
        this.mix = this.have ? 0 : 1;
        this.have = Math.max(this.have, 0.01);
    }
}
