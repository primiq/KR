import { type Camera, Constants, type InternalTexture, Effect, EffectRenderer, EffectWrapper, Matrix, PostProcess, PrePassRenderer, RenderTargetTexture, type Scene, Texture, Vector3 } from "@babylonjs/core";
import type { LensKind } from "../core/quality";

// The picture taken through a real camera lens (flat screens, Settings > Camera lens).
//
//   - Aperture: what the lens is focused on is sharp and the rest melts away, by the thin-lens formula, more so the wider
//     the opening and the closer the subject. It focuses by itself on what is in the middle of the picture, taking a moment.
//   - Exposure: a light meter reads the picture and opens up a little in the shade and closes a little in the glare.
//   - The sun in the picture flares: a soft veil, a star from the aperture's blades and faint ghosts, hidden sun, no flare.
//   - A trace of colour fringing in the corners and of film grain.
//
// One pass on the scene's own light, before bloom and tone mapping. The meter is a single pixel, blended over time, so
// nothing is ever read back from the GPU. The depth comes with the picture (the prepass), at no second drawing of the world.

/** how open each is (the f-number); 0: all in focus */
const STOP: Record<LensKind, number> = { off: 0, light: 0, f8: 8, f4: 4, "f1.8": 1.8 };
/** the lens itself: 45 mm on a 24 mm high sensor (longer than the view's own width, or nothing would ever blur) */
const FOCAL = 45, SENSOR = 24;
/** the meter's idea of a well lit picture (its average log brightness by day) */
const KEY = 0.27;

Effect.ShadersStore["lensMeterFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform highp sampler2D scenePic;
uniform highp sampler2D depthSampler;
uniform vec3 sunUV;       // where the sun is in the picture, z: 1 in front of you
uniform vec3 how;         // the picture's shape (width over height), unused, 1: there is depth
void main(void) {
    // the light: read more in the middle than at the edges
    float sum = 0.0, w = 0.0;
    for (int j = 0; j < 9; j++) for (int i = 0; i < 9; i++) {
        vec2 p = (vec2(float(i), float(j)) + 0.5) / 9.0, c = p - vec2(0.5, 0.45);
        float k = 1.0 - 0.8 * smoothstep(0.1, 0.6, length(c));
        vec3 s = min(texture2D(scenePic, p).rgb, vec3(4.0));
        sum += k * log(max(dot(s, vec3(0.2126, 0.7152, 0.0722)), 0.002)); w += k;
    }
    // the focus: one thing, what you point at (your own hands do not count). Looks spread out round the middle, and the
    // distance most of them agree on wins, those nearest the middle counting most and what is in front a little more than
    // what is behind it. (An average would focus between a small thing and its background, where nothing is)
    float inv = 0.0, best = -1.0;
    if (how.z > 0.5) {
        float V[25];
        for (int i = 0; i < 25; i++) {
            float a = float(i) * 2.39996, r = 0.04 * sqrt(float(i) / 25.0);
            float z = abs(texture2D(depthSampler, vec2(0.5) + vec2(cos(a) / how.x, sin(a)) * r).r);
            V[i] = z <= 0.0 ? 0.0 : z < 0.85 ? -1.0 : 1.0 / z;
        }
        for (int i = 0; i < 25; i++) {
            if (V[i] < 0.0) continue;
            float got = 0.0, v = 0.0;
            for (int j = 0; j < 25; j++) {
                if (V[j] < 0.0 || abs(V[j] - V[i]) > 0.02 + 0.12 * V[i]) continue;
                float k = 1.0 / (1.0 + 0.35 * float(j));
                got += k; v += V[j] * k;
            }
            float score = got * (1.0 + 0.5 * V[i] / (V[i] + 0.3));
            if (score > best) { best = score; inv = v / got; }
        }
    }
    // the sun: how much of it shows (it is far brighter than anything it could be behind)
    float seen = 0.0;
    if (sunUV.z > 0.5 && all(greaterThan(sunUV.xy, vec2(0.0))) && all(lessThan(sunUV.xy, vec2(1.0)))) for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996, r = 0.012 * sqrt(float(i) / 12.0);
        vec3 s = texture2D(scenePic, sunUV.xy + vec2(cos(a) / how.x, sin(a)) * r).rgb;
        seen += smoothstep(1.6, 4.0, dot(s, vec3(0.333))) / 12.0;
    }
    gl_FragColor = vec4(sum / w, best > 0.0 ? inv : 0.05, seen, 1.0);
}`;

// Sunbeams: where the bright sky round the sun shows between leaves, its light hangs in the damp air this side of them. From
// each point of the picture a walk towards the sun counts how much open sky it meets. Worked out from the last picture at a
// quarter of its size (a soft thing, nobody sees it is a frame old), so it costs about as much as one more look per pixel.
Effect.ShadersStore["lensBeamsFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform highp sampler2D depthSampler;
uniform vec3 sunUV;
uniform vec3 how;
void main(void) {
    vec2 go = sunUV.xy - vUV;
    float len = length(go * vec2(how.x, 1.0)), turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float sum = 0.0, all = 0.0;
    for (int i = 0; i < 22; i++) {
        float t = (float(i) + turn) / 22.0;
        vec2 uv = vUV + go * t;
        float k = 1.0 - 0.55 * (1.0 - t);
        all += k;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { sum += k * 0.35; continue; }
        float z = abs(texture2D(depthSampler, uv).r);
        if (z > 0.0 && z < 170.0) continue;
        // (only the sky round the sun is bright enough to throw them)
        float r = length((uv - sunUV.xy) * vec2(how.x, 1.0));
        sum += k * exp(-r * r * 15.0);
    }
    float v = sum / all;
    gl_FragColor = vec4(vec3(min(1.0, v * 1.15) * exp(-len * len * 1.1)), 1.0);
}`;

Effect.ShadersStore["lensFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform highp sampler2D depthSampler;
uniform highp sampler2D meter;
uniform vec4 lens;        // blur across per unit of 1/m (pixels), the most blur (pixels), how far to follow the meter, time
uniform vec4 sunUV;       // where the sun is in the picture, 1: in front of you, how strong
uniform vec3 sunCol;
uniform vec2 texel;
uniform float blades;
#ifdef FOCUS
uniform sampler2D beams;
uniform float beamK;
#endif
// how blurred something z metres off is (radius in pixels, < 0: nearer than the focus)
float coc(float z, float focus) {
    if (z <= 0.0) return min(lens.x * focus, lens.y);
    // (a little either side of the focus is as sharp: the whole of what you look at, not one slice of it)
    float c = lens.x * (focus - 1.0 / z), slack = lens.x * (0.09 * focus + 0.006);
    c = sign(c) * max(0.0, abs(c) - slack);
    // (your hands and what they hold are always sharp, and the ground at your feet melts away only gently)
    return c >= 0.0 ? min(c, lens.y) : max(c * 0.5, -lens.y * 0.75) * smoothstep(0.85, 1.7, z);
}
vec3 pic(vec2 uv) { return min(texture2D(textureSampler, uv).rgb, vec3(24.0)); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(void) {
    vec4 m = texture2D(meter, vec2(0.5));
    vec2 mid = vUV - 0.5;
    float aspect = texel.y / texel.x;
    vec3 col;
    // fringing: red and blue land a little apart, only out towards the corners
    float off = dot(mid, mid);
    col = pic(vUV);
    if (off > 0.09) { vec2 fr = mid * (off - 0.09) * 0.0065; col.r = pic(vUV - fr).r; col.b = pic(vUV + fr).b; }
#ifdef FOCUS
    float z0 = abs(texture2D(depthSampler, vUV).r), c0 = coc(z0, m.g), far0 = z0 <= 0.0 ? 1e5 : z0;
    // is anything blurred round here at all? (most of the picture is not, and stops here)
    float big = abs(c0);
    for (int i = 0; i < 4; i++) {
        float a = float(i) * 1.5708 + 0.5;
        big = max(big, -coc(abs(texture2D(depthSampler, vUV + vec2(cos(a), sin(a)) * lens.y * 0.7 * texel).r), m.g));
    }
    if (big > 0.9) {
        // out over the widest disc that can reach this pixel (a small one needs few looks), each sample counts if its own disc comes this far
        float many = clamp(floor(big * big * 1.6 + 5.0), 7.0, float(TAPS)), tot = 1.0, turn = hash(gl_FragCoord.xy) * 6.2832;
        vec3 acc = col;
        for (int i = 1; i <= TAPS; i++) {
            if (float(i) > many) break;
            float r = big * sqrt((float(i) - 0.25) / many), a = float(i) * 2.39996 + turn;
            // (the opening is not quite round: its blades show in the blurred highlights)
            vec2 uv = vUV + vec2(cos(a), sin(a)) * r * texel;
            float z = abs(texture2D(depthSampler, uv).r), c = abs(coc(z, m.g));
            if ((z <= 0.0 ? 1e5 : z) > far0) c = min(c, abs(c0) * 2.0);       // (what is behind does not spill over the front)
            float k = smoothstep(r - 1.0, r + 0.5, c);
            vec3 s = pic(uv);
            k *= 1.0 + 0.6 * smoothstep(1.2, 5.0, dot(s, vec3(0.333)));         // (bright spots open into discs)
            acc += mix(acc / tot, s, clamp(k, 0.0, 1.0)); tot += 1.0;
        }
        col = mix(col, acc / tot, smoothstep(0.9, 1.6, big));
    }
#endif
    // the meter: up to two thirds of a stop either way
    col *= mix(1.0, clamp(pow(${KEY.toFixed(3)} / exp(m.r), 0.35), 0.66, 1.5), lens.z);
    // the brightest of it rolls off gently, as film does, and keeps the light's own warmth (it burnt out to plain white, half
    // the sky with it when the sun stood low), only the sun itself and its glints stay beyond that, for the glow round them
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722)), over = max(0.0, lum - 0.75);
    col *= mix(1.0, (0.75 + over / (1.0 + 0.5 * over) + 0.5 * max(0.0, lum - 9.0)) / max(lum, 0.001), step(0.75, lum));
    col = mix(col, vec3(dot(col, vec3(0.333))) * mix(vec3(1.0), sunCol, 0.55) * 1.08, smoothstep(0.5, 1.5, lum) * 0.85 * sunUV.w);
#ifdef FOCUS
    // sunbeams, on what stands this side of the sky, more the further off it is (there is more air in between)
    if (beamK > 0.002) col += sunCol * texture2D(beams, vUV).r * beamK * (z0 <= 0.0 || z0 > 170.0 ? 0.25 : 0.4 + 0.6 * smoothstep(1.0, 22.0, z0));
#endif
    // the sun in the picture
    float vis = m.b * sunUV.w * sunUV.z;
    if (vis > 0.004) {
        vec2 d = (vUV - sunUV.xy) * vec2(aspect, 1.0);
        float r = length(d), an = atan(d.y, d.x);
        float veil = 0.05 / (1.0 + 26.0 * r * r) + 0.012 / (0.02 + r);
        float star = pow(abs(cos(an * blades * 0.5 + 0.4)), 90.0) * 0.05 / (0.03 + r) * exp(-r * 5.5);
        vec3 fl = sunCol * (veil + star);
        // faint ghosts on the line through the middle, each a dim disc in its own tint
        vec2 ax = -(sunUV.xy - 0.5);
        for (int i = 0; i < 4; i++) {
            float t = i == 0 ? 0.45 : i == 1 ? 0.8 : i == 2 ? 1.25 : 1.7, sz = i == 0 ? 0.022 : i == 1 ? 0.045 : i == 2 ? 0.03 : 0.085;
            float q = length((vUV - 0.5 - ax * t) * vec2(aspect, 1.0)) / sz;
            fl += (i == 0 ? vec3(0.9, 0.7, 0.4) : i == 1 ? vec3(0.35, 0.75, 0.5) : i == 2 ? vec3(0.4, 0.55, 0.95) : vec3(0.6, 0.45, 0.8)) * 0.014 * (0.55 + 0.45 * q * q) * (1.0 - smoothstep(0.88, 1.0, q));
        }
        col += fl * vis;
    }
    // grain, finer than the eye settles on
    col *= 1.0 + (hash(gl_FragCoord.xy + fract(lens.w) * 713.0) - 0.5) * 0.028;
    gl_FragColor = vec4(col, 1.0);
}`;

export class CameraLens {
    private pp: PostProcess | null = null;
    private meter: RenderTargetTexture | null = null;
    private draw: EffectRenderer | null = null;
    private wrap: EffectWrapper | null = null;
    private kind: LensKind = "off";
    private t = 0; private first = true; private ready = false;
    private readonly dir = new Vector3();
    private readonly at = new Vector3(0.5, 0.5, 0);
    /** set every frame: towards the sun, its colour and how bright it is; how much the meter counts (0: not in caves or by night) */
    readonly light = { sun: new Vector3(0, 1, 0), r: 1, g: 0.95, b: 0.85, flare: 0, follow: 0, /** how thick the beams of sunlight hang in the air (0: none) */ beams: 0 };
    private beams: RenderTargetTexture | null = null;
    private beamWrap: EffectWrapper | null = null;

    constructor(private readonly scene: Scene, private readonly camera: Camera) {}

    get on() { return this.kind !== "off"; }
    /** the first in the camera's chain (it carries the picture's own smoothing samples) */
    set samples(n: number) { this.n = n; if (this.pp) this.pp.samples = n; }
    private n = 1;
    private drawn = false;
    private pic: InternalTexture | null = null;
    private met: { depth: Texture | null; rate: number; pull: number } = { depth: null, rate: 1, pull: 1 };

    set(kind: LensKind): void {
        if (kind === this.kind) return;
        const wasFocus = STOP[this.kind] > 0, focus = STOP[kind] > 0;
        this.kind = kind;
        if (this.pp && (kind === "off" || wasFocus !== focus)) { this.pp.dispose(this.camera); this.pp = null; }
        if (kind === "off" || this.pp) return;
        const scene = this.scene, engine = scene.getEngine();
        if (!this.meter) {
            this.meter = new RenderTargetTexture("lensMeter", 1, scene, { generateMipMaps: false, type: Constants.TEXTURETYPE_HALF_FLOAT, samplingMode: Texture.NEAREST_SAMPLINGMODE, generateDepthBuffer: false });
            this.draw = new EffectRenderer(engine);
            this.wrap = new EffectWrapper({ engine, name: "lensMeter", fragmentShader: Effect.ShadersStore["lensMeterFragmentShader"], useShaderStore: false, uniformNames: ["sunUV", "how"], samplerNames: ["scenePic", "depthSampler"] });
            this.wrap.onApplyObservable.add(() => {
                const e = this.wrap!.effect;
                e._bindTexture("scenePic", this.pic);
                e.setTexture("depthSampler", this.met.depth);
                e.setVector3("sunUV", this.at);
                e.setFloat3("how", engine.getAspectRatio(this.camera), this.met.rate, this.met.depth ? 1 : 0);
                // (blended over what it read before, the focus quicker than the light)
                engine.setAlphaConstants(this.met.rate, this.met.pull, this.met.rate, 1);
                engine.setAlphaMode(Constants.ALPHA_INTERPOLATE);
            });
            scene.onAfterRenderCameraObservable.add((c) => { if (c === this.camera) this.read(); });
        }
        this.first = true; this.ready = false; this.pic = null;
        const pp = new PostProcess("lens", "lens", ["lens", "sunUV", "sunCol", "texel", "blades", "beamK"], ["depthSampler", "meter", "beams"], 1, null, Texture.BILINEAR_SAMPLINGMODE, engine, false,
            `${focus ? "#define FOCUS\n" : ""}#define TAPS 40`, engine.getCaps().textureHalfFloatRender ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE);
        pp.samples = this.n;
        if (focus) {
            scene.enablePrePassRenderer();
            // (asks the prepass for the depth, whether or not ambient occlusion is on)
            (pp as unknown as { _prePassEffectConfiguration: unknown })._prePassEffectConfiguration = { enabled: true, name: "lens", texturesRequired: [Constants.PREPASS_DEPTH_TEXTURE_TYPE] };
        }
        pp.onApply = (e) => {
            // (the prepass lends its picture when this is first after it, and then `inputTexture` is empty: without this the
            //  meter never read anything, and the lens stayed focused on the horizon)
            this.pic = ((pp as unknown as { _forcedOutputTexture: { texture: InternalTexture | null } | null })._forcedOutputTexture ?? pp.inputTexture)?.texture ?? null;
            const w = pp.width, h = pp.height, stop = STOP[this.kind];
            // (thin lens: the blur's width on the sensor is focal² / stop · |1/focus - 1/distance|)
            const k = stop ? ((FOCAL * FOCAL) / stop / 1000 / SENSOR) * h * 0.5 : 0, L = this.light;
            e.setFloat4("lens", this.ready ? k : 0, Math.min(24, h * 0.0125), this.ready ? L.follow : 0, (this.t = (this.t + 0.0173) % 1));
            e.setFloat4("sunUV", this.at.x, this.at.y, this.at.z, this.ready ? L.flare : 0);
            e.setFloat3("sunCol", L.r, L.g, L.b);
            e.setFloat2("texel", 1 / w, 1 / h);
            e.setFloat("blades", 7);
            e.setTexture("meter", this.meter!);
            if (focus) {
                e.setTexture("depthSampler", this.depth());
                if (!this.beams || Math.abs(this.beams.getSize().width - (w >> 2)) > 1 || Math.abs(this.beams.getSize().height - (h >> 2)) > 1) {
                    this.beams?.dispose(); this.drawn = false;
                    this.beams = new RenderTargetTexture("lensBeams", { width: Math.max(1, w >> 2), height: Math.max(1, h >> 2) }, scene, { generateMipMaps: false, type: Constants.TEXTURETYPE_UNSIGNED_BYTE, samplingMode: Texture.BILINEAR_SAMPLINGMODE, generateDepthBuffer: false });
                    this.beams.wrapU = this.beams.wrapV = Texture.CLAMP_ADDRESSMODE;
                }
                e.setTexture("beams", this.beams);
                e.setFloat("beamK", this.drawn ? L.beams : 0);
            }
        };
        this.pp = pp;
        // (first in the chain: before bloom and tone mapping)
        this.camera.attachPostProcess(pp, 0);
        scene.prePassRenderer?.markAsDirty();
    }

    private depth(): Texture | null {
        const p = this.scene.prePassRenderer as PrePassRenderer | null, i = p ? p.getIndex(Constants.PREPASS_DEPTH_TEXTURE_TYPE) : -1;
        return i < 0 ? null : p!.getRenderTarget().textures[i] as Texture;
    }

    /** once a frame, before it is drawn */
    update(): void {
        if (!this.pp) return;
        const c = this.camera, s = this.light.sun;
        this.dir.copyFrom(c.globalPosition).addInPlaceFromFloats(s.x * 900, s.y * 900, s.z * 900);
        const vp = c.getTransformationMatrix(), w = this.dir.x * vp.m[3] + this.dir.y * vp.m[7] + this.dir.z * vp.m[11] + vp.m[15];
        const p = Vector3.TransformCoordinates(this.dir, vp as Matrix);
        this.at.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, w > 0 ? 1 : 0);
    }

    /** after the picture is done: the meter looks at it (for the next one) */
    private read(): void {
        const pp = this.pp, m = this.meter, w = this.wrap, d = this.draw;
        if (!pp || !this.pic || !m || !w || !d || !w.effect.isReady() || !m.renderTarget) return;
        const engine = this.scene.getEngine(), dt = Math.min(0.1, engine.getDeltaTime() / 1000), depth = STOP[this.kind] ? this.depth() : null;
        this.met = { depth, rate: this.first ? 1 : 1 - Math.exp(-dt * 3.2), pull: this.first ? 1 : 1 - Math.exp(-dt * 9) };
        this.first = false; this.ready = true;
        d.render(w, m);
        engine.setAlphaMode(Constants.ALPHA_DISABLE);
        // (only while the sun is in the picture, or little way out of it)
        const s = this.at, b = this.beams;
        this.drawn = false;
        if (!depth || !b?.renderTarget || this.light.beams < 0.002 || s.z < 0.5 || s.x < -0.5 || s.x > 1.5 || s.y < -0.4 || s.y > 1.6) return;
        if (!this.beamWrap) {
            this.beamWrap = new EffectWrapper({ engine, name: "lensBeams", fragmentShader: Effect.ShadersStore["lensBeamsFragmentShader"], useShaderStore: false, uniformNames: ["sunUV", "how"], samplerNames: ["depthSampler"] });
            this.beamWrap.onApplyObservable.add(() => {
                const e = this.beamWrap!.effect;
                e.setTexture("depthSampler", this.met.depth);
                e.setVector3("sunUV", this.at);
                e.setFloat3("how", engine.getAspectRatio(this.camera), 0, 0);
            });
        }
        if (!this.beamWrap.effect.isReady()) return;
        d.render(this.beamWrap, b);
        this.drawn = true;
    }
}
