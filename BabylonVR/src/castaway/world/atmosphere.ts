import { planetFlat } from "../render/planetBend";
import { PLANET } from "./planet";
import { Wind } from "../render/foliage";
import { seaEyes } from "../render/materials";
import { type BaseTexture, Color3, HemisphericLight, Scene, CubeMapToSphericalPolynomialTools, DirectionalLight, HDRFiltering, Mesh, MeshBuilder, StandardMaterial, VertexData, type RenderTargetTexture, type ShaderMaterial, Vector3 } from "@babylonjs/core";
import type { SkyMaterial } from "@babylonjs/materials";
import { lerp, smoothstep } from "../core/noise";
import { SPAWN_THETA } from "./island";
import { SkyDeco } from "./skyDeco";

/**
 * Castaway's day: a 25-minute cycle (nights pass faster), the sun's path turned so it rises over the sea ahead of
 * the spawn beach, a cool moon opposite. The physically based sky follows the sun; the image-based lighting it
 * produces is re-captured whenever the sun has moved noticeably, so everything lit by the sky darkens at dusk.
 */
/** the lowest the sky dome's own sun goes (sine of its elevation): see apply */
const SKY_MIN = 0.2;

export class Atmosphere {
    hour = 7;
    dayLength = 1500;
    /** towards the sun */
    readonly sunDir = new Vector3();
    /** the direction sunlight travels (what the lights and the ocean shader want) */
    readonly lightDir = new Vector3();
    day = 1;
    /** in the caves: no sun, moon or sky light, a dim cool fill and dark fog (set by world/caveView) */
    get underground() { return this.ug; }
    set underground(on: boolean) { if (on === this.ug) return; this.ug = on; this.apply(!on); }
    private ug = false;
    private caveFill: HemisphericLight;
    /** weather (world/weather): 0..1 how grey the sky is, a lightning flash, how wet the ground is */
    overcast = 0;
    flash = 0;
    /** 0..1: the sky bleeds dark pink while Mario is being summoned (world/druids) */
    curse = 0;
    /** 0..1: the alien invasion's burning sunrise, whatever the hour (world/invaders) */
    dawn = 0;
    wet = 0;
    /** 0..1: a storm out at sea, darker than any the island gets (weather sets it): black clouds, dim light, dark haze */
    gloom = 0;
    private lastOvercast = 0;
    private lastDusk = 0;
    private clouds: Mesh;
    private cloudMat: StandardMaterial;
    private flashLight: HemisphericLight;
    readonly moon: DirectionalLight;
    private lastCapture = -1e9;
    private stars: Mesh;
    private moonDisc: Mesh;
    private capturing = false;
    /** the clouds, the night sky with its stars and the Milky Way, and the moon */
    readonly deco: SkyDeco;
    private low = 0;
    /** 0..1: how much of the low sun's colours is in the sky (sunrise, sunset), less behind cloud */
    private dusk = 0;
    /** 0..1 how far the eyes are under the sea (eased; set by main) */
    underwater = 0;
    /** 0..1: how deep down in the sea the eyes are (main sets it): the daylight dies away to black */
    deep = 0;
    /**
     * A headset: two lights fewer for every lit pixel. The moon's light is the sun light turned round at night, the lightning
     * is the sky fill light flaring; and the sky lighting is re-captured less often (a stall each time on a headset).
     */
    private lean = false;
    /** re-capture the sky lighting less often (phones and headsets: each one is a short stall there) */
    private slowSky = false;
    beSlowSky() { this.slowSky = true; }
    beLean() {
        this.lean = true;
        this.slowSky = true;
        this.moon.setEnabled(false);
        this.flashLight.setEnabled(false);
    }
    private hzAway = new Color3(0.7, 0.8, 0.92);
    private hzSun = new Color3(0.86, 0.88, 0.9);

    constructor(
        private readonly scene: Scene,
        private readonly sun: DirectionalLight,
        private readonly sky: Mesh,
        private readonly env: RenderTargetTexture,
        private readonly ocean: { mesh: Mesh; daylight: number; flash: number; horizon: { away: Color3; toSun: Color3; sunX: number; sunZ: number; grey?: number } | null } | null,
        private readonly sunDisc: Mesh | null,
        lite = false,
    ) {
        this.moon = new DirectionalLight("moon", new Vector3(0, -1, 0), scene);
        this.moon.diffuse = new Color3(0.62, 0.74, 1.0);
        this.moon.specular = new Color3(0.3, 0.35, 0.5);
        this.moon.intensity = 0;
        // stars: a few thousand points on the sky sphere (they come out as the light goes)
        this.stars = new Mesh("stars", scene);
        const n = 2600, pos: number[] = [], col: number[] = [];
        let seed = 7;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < n; i++) {
            const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
            pos.push(Math.cos(t) * r * 900, Math.abs(u) * 900 - 40, Math.sin(t) * r * 900);
            const b = 0.35 + rnd() ** 3 * 1.4;
            col.push(b, b, b * (0.9 + rnd() * 0.2), 1);
        }
        const vd = new VertexData();
        vd.positions = pos;
        vd.colors = col;
        vd.indices = Array.from({ length: n }, (_, i) => i);
        vd.applyToMesh(this.stars);
        const sm = new StandardMaterial("starsMat", scene);
        sm.disableLighting = true;
        sm.emissiveColor = Color3.White();
        sm.pointsCloud = true;
        sm.pointSize = 2;
        sm.fogEnabled = false;
        this.stars.material = sm;
        this.stars.infiniteDistance = true;
        this.stars.isPickable = false;
        this.stars.applyFog = false;
        // the moon
        this.moonDisc = MeshBuilder.CreateDisc("moonDisc", { radius: 5, tessellation: 32 }, scene);
        const mm = new StandardMaterial("moonMat", scene);
        mm.disableLighting = true;
        mm.emissiveColor = new Color3(0.85, 0.9, 1.0);
        mm.fogEnabled = false;
        this.moonDisc.material = mm;
        this.moonDisc.infiniteDistance = true;
        this.moonDisc.billboardMode = Mesh.BILLBOARDMODE_ALL;
        this.moonDisc.isPickable = false;
        this.caveFill = new HemisphericLight("caveFill", new Vector3(0, 1, 0), scene);
        this.caveFill.diffuse = new Color3(0.45, 0.55, 0.9);
        this.caveFill.groundColor = new Color3(0.25, 0.22, 0.2);
        this.caveFill.specular = Color3.Black();
        this.caveFill.intensity = 0.3;
        this.caveFill.intensity = 0;
        // the overcast: a grey dome inside the sky that thickens as the weather closes in
        this.clouds = MeshBuilder.CreateSphere("clouds", { diameter: 900, segments: 16, sideOrientation: Mesh.BACKSIDE }, scene);
        this.cloudMat = new StandardMaterial("cloudsMat", scene);
        this.cloudMat.disableLighting = true;
        this.cloudMat.fogEnabled = false;
        this.cloudMat.disableDepthWrite = true;
        this.cloudMat.backFaceCulling = false;
        this.clouds.material = this.cloudMat;
        this.clouds.infiniteDistance = true;
        if (PLANET.on) for (const m of [this.clouds, this.stars, this.moonDisc]) planetFlat(m);
        this.clouds.isPickable = false;
        this.clouds.applyFog = false;
        // (drawn with the sky, before the sea and anything else see-through: its lower half used to be drawn over the sea, so
        // under a storm the whole sea was a flat dark grey)
        this.clouds.alphaIndex = 3.5;
        this.clouds.setEnabled(false);
        this.flashLight = new HemisphericLight("flash", new Vector3(0, 1, 0), scene);
        this.flashLight.diffuse = new Color3(0.8, 0.86, 1);
        this.flashLight.groundColor = new Color3(0.3, 0.32, 0.4);
        this.flashLight.specular = Color3.Black();
        this.flashLight.intensity = 0;
        // (the old point stars and flat moon disc stay built but hidden: SkyDeco draws the night sky now)
        this.stars.setEnabled(false);
        this.moonDisc.setEnabled(false);
        this.deco = new SkyDeco(scene, lite);
        // (the sky box leaves the depth at the far plane, where the horizon haze is drawn: it shows over the sky, never the land)
        if (sky.material) sky.material.disableDepthWrite = true;
        this.apply(true);
        this.deco.update(0, this.hour, this.sunDir, this.day, this.low, this.overcast, this.dusk);
    }

    addHours(h: number) { this.hour = (this.hour + h + 24) % 24; this.apply(true); }

    /** 0..1: how much the desert's haze replaces the sea's (main sets it while you are in the desert) */
    desert = 0;
    /** 0..1: a sandstorm (main sets it), and how thick its dust is where you are (fog density) */
    dust = 0;
    /** 0..1: how far into the cold north you are (a pale, icy haze, thicker) */
    cold = 0;
    dustDensity = 0.3;

    private skySun = new Vector3();
    update(dt: number) {
        const night = this.hour >= 19.5 || this.hour < 5.5;
        this.hour = (this.hour + (dt * 24 * (night ? 1.7 : 0.93)) / this.dayLength) % 24;
        this.apply(false);
        if (!this.ug) this.deco.update(dt, this.hour, this.sunDir, this.day, this.low, this.overcast, this.dusk);
    }

    private apply(force: boolean) {
        const a = (this.hour / 24) * Math.PI * 2 - Math.PI / 2;
        const sx = Math.cos(a), sz = -0.3 * Math.sin(a), tc = Math.cos(SPAWN_THETA), ts = Math.sin(SPAWN_THETA);
        this.sunDir.set(sx * tc - sz * ts, Math.sin(a), sx * ts + sz * tc).normalize();
        const sy = this.sunDir.y;
        const day = smoothstep(-0.1, 0.2, sy), low = 1 - smoothstep(0.02, 0.5, sy);
        this.day = day;
        this.low = low;
        // the light comes from the sun by day and from the moon by night (keeps shadows pointing the right way)
        this.lightDir.copyFrom(this.sunDir).scaleInPlace(-1);
        this.sun.direction.copyFrom(sy > -0.02 ? this.lightDir : this.lightDir.scale(-1));
        const warm = new Color3(1.0, 0.42, 0.14), white = new Color3(1.0, 0.9, 0.76);
        this.sun.diffuse = Color3.Lerp(white, warm, low * 0.9);
        // a low sun is softer (the light comes through more air), so sunlit and shaded sides are closer together
        // (and golden to the last: it does not fade with the daylight until it touches the sea)
        const gold = 0.42 * smoothstep(-0.02, 0.01, sy) * (1 - smoothstep(0.1, 0.4, sy));
        this.sun.intensity = 6.5 * Math.max(day, gold) * (1 - 0.35 * low);
        const my = -sy, up = smoothstep(-0.06, 0.22, my);
        this.moon.direction.copyFrom(this.sunDir);
        this.moon.intensity = 0.4 * (1 - day) * (0.25 + 0.75 * up);
        // (the moon and the lightning stay switched on, at intensity 0 when idle: toggling a light recompiles every lit shader)
        this.scene.environmentIntensity = lerp(0.12, 1, day);
        // ---- the sky's own light, so places out of the sun never fall to black: a soft fill from the whole sky (blue by day,
        //      a warm pink glow at dusk and dawn, a cool moonlit blue at night) with warm light bounced up off the sand and
        //      grass. (The cave fill light does this job above ground: one light fewer for every material.)
        const dusk = smoothstep(-0.16, 0.04, sy) * (1 - smoothstep(0.04, 0.32, sy));
        const nightK = 1 - smoothstep(-0.16, 0.02, sy);
        this.dusk = smoothstep(-0.17, 0.0, sy) * (1 - smoothstep(0.06, 0.42, sy)) * 0.94 * (1 - this.overcast) * (1 - this.gloom);
        const fill = this.caveFill;
        fill.direction.set(0, 1, 0);
        const skyDay = new Color3(0.62, 0.76, 1.0), skyDusk = new Color3(0.95, 0.72, 0.66), skyNight = new Color3(0.42, 0.55, 0.95);
        fill.diffuse = Color3.Lerp(Color3.Lerp(skyDay, skyNight, nightK), skyDusk, dusk);
        fill.groundColor = Color3.Lerp(Color3.Lerp(new Color3(0.42, 0.33, 0.22), new Color3(0.12, 0.13, 0.2), nightK), new Color3(0.5, 0.38, 0.32), 0.6 * dusk);
        fill.intensity = 0.5 * day + 0.7 * dusk + 0.16 * dusk * this.sun.intensity + 0.34 * nightK * (0.55 + 0.45 * up);
        // eyes adapt: the dark is lifted a little (not so much that night looks like day)
        this.setExposure(1 + 0.22 * (1 - day) + 0.15 * dusk);
        const sm = this.sky.material as SkyMaterial;
        // (the scattering sky goes almost black as soon as its sun gets low, long before sunset, while the land is still
        //  in full light. So its sun never sinks below SKY_MIN and its brightness (`luminance`, a plain scale) is turned up
        //  to make up for the low sun: the dome stays lit through sunset. Then it fades to nothing as the real sun goes
        //  under, and the night sky behind it shows)
        const skyY = Math.max(sy, SKY_MIN);
        this.skySun.set(this.sunDir.x, skyY, this.sunDir.z).normalize();
        sm.sunPosition = this.skySun.scale(100);
        sm.luminance = lerp(0.8, 0.165, smoothstep(SKY_MIN, 0.5, skyY)) * (1 - nightK);
        // (the low sun's colours, painted over it in its own shader: see main)
        const sl = Math.hypot(this.sunDir.x, this.sunDir.z) || 1;
        sm.cameraOffset.set(this.dusk, this.sunDir.x / sl, this.sunDir.z / sl);
        // (hazier, so warmer and paler at the horizon, as the sun comes down)
        sm.turbidity = 5 + 9 * low * day;
        if (this.sunDisc) {
            this.sunDisc.position = this.sunDir.scale(120);
            this.sunDisc.setEnabled(sy > -0.05);
        }
        const om = this.ocean?.mesh.material as ShaderMaterial | undefined;
        if (this.ocean) { this.ocean.daylight = (0.05 + 0.95 * day) * (1 - 0.6 * this.gloom); this.ocean.flash = this.ug ? 0 : this.flash; }
        if (om) {
            om.setVector3("sunDir", this.lightDir);
            om.setColor3("sunColor", Color3.Lerp(new Color3(1, 0.86, 0.68), warm, low * 0.8).scale((5 * day + 0.3 * (1 - day) * up) * (1 - 0.85 * this.overcast)));
        }
        if (this.ug) {
            this.sun.intensity = 0;
            if (this.sun.isEnabled()) this.sun.setEnabled(false);
            Wind.sunCol.set(0, 0, 0, 0);
            this.moon.intensity = 0;
            this.scene.environmentIntensity = 0;
            this.caveFill.intensity = 0.3;
            this.caveFill.diffuse.set(0.45, 0.55, 0.9);
            this.caveFill.groundColor.set(0.25, 0.22, 0.2);
            this.setExposure(1);
            if (this.scene.fogMode !== Scene.FOGMODE_EXP2) this.scene.fogMode = Scene.FOGMODE_EXP2;
            this.scene.fogDensity = 0.013;
            this.scene.fogColor = new Color3(0.012, 0.016, 0.03);
            return;
        }
        if (!this.sun.isEnabled()) this.sun.setEnabled(true);
        // ---- the weather: a grey sky lets less sun and sky light through; lightning lights everything up for a moment
        const ov = this.overcast;
        this.sun.intensity *= 1 - 0.85 * ov;
        const gl = this.gloom;
        this.sun.intensity *= 1 - 0.75 * gl;
        // (a sandstorm hides the sun behind the dust)
        this.sun.intensity *= 1 - 0.6 * this.dust;
        this.scene.environmentIntensity *= 1 - 0.3 * this.dust;
        this.moon.intensity *= 1 - ov;
        this.scene.environmentIntensity *= 1 - 0.5 * ov;
        this.scene.environmentIntensity *= 1 - 0.55 * gl;
        // under a storm the sky fill grows a little greyer and stronger: overcast light is soft and even
        this.caveFill.intensity *= 1 + 0.4 * ov;
        const cu = this.curse;
        this.clouds.setEnabled(ov > 0.01 || cu > 0.01);
        if (ov > 0.01 || cu > 0.01) {
            const g = (0.08 + 0.55 * day) * (1 - 0.35 * ov) * (1 - 0.62 * gl) + this.flash * 0.9;
            // grey cloud, or a cursed dark pink
            const pr = 0.55 * (0.35 + 0.65 * day), pg = 0.1 * (0.35 + 0.65 * day), pb = 0.32 * (0.35 + 0.65 * day);
            const k = cu / Math.max(1e-3, cu + ov);
            this.cloudMat.emissiveColor.set(g * 0.92 * (1 - k) + pr * k, g * 0.95 * (1 - k) + pg * k, g * 1.02 * (1 - k) + pb * k);
            this.cloudMat.alpha = Math.min(0.94 + 0.05 * gl, Math.max(ov * 1.05, cu * 0.8));
            this.sun.intensity *= 1 - 0.5 * cu;
        }
        // the alien invasion: a burning orange sky and a low warm light, whatever the hour
        const dw = this.dawn;
        if (dw > 0.001) {
            this.clouds.setEnabled(true);
            const ce = this.cloudMat.emissiveColor;
            ce.set(ce.r + (1.0 * 0.85 - ce.r) * dw, ce.g + (0.32 * 0.85 - ce.g) * dw, ce.b + (0.14 * 0.85 - ce.b) * dw);
            this.cloudMat.alpha = Math.max(this.cloudMat.alpha * (ov > 0.01 || cu > 0.01 ? 1 : 0), dw * 0.9);
            if (!this.sun.isEnabled()) this.sun.setEnabled(true);
            this.sun.diffuse = Color3.Lerp(this.sun.diffuse, new Color3(1.0, 0.55, 0.28), dw * 0.8);
            this.sun.intensity += (2.2 - this.sun.intensity) * dw;
            this.scene.environmentIntensity += (0.6 - this.scene.environmentIntensity) * dw;
        }
        this.flashLight.intensity = this.flash * 1.6;
        // deep under the sea no daylight gets down: only what glows, and the lights you bring
        if (this.deep > 0.001) {
            const k = 1 - 0.97 * this.deep;
            this.sun.intensity *= k; this.moon.intensity *= k; this.caveFill.intensity *= k; this.scene.environmentIntensity *= k;
        }
        if (this.lean) {
            if (this.moon.intensity > this.sun.intensity) {
                this.sun.direction.copyFrom(this.moon.direction);
                this.sun.diffuse = this.moon.diffuse;
                this.sun.intensity = this.moon.intensity;
            }
            this.caveFill.intensity += this.flash * 1.6;
        }
        // light through the leaves (FoliagePlugin): only the sun's, at a little over half its strength
        {
            const d = this.sun.direction, c = this.sun.diffuse, k = (sy > -0.02 ? 0.6 : 0) * this.sun.intensity;
            Wind.sunDir.set(-d.x, -d.y, -d.z, 0);
            Wind.sunCol.set(c.r * k, c.g * k, c.b * k, 0);
        }
        // ---- the horizon: one colour the far sea, the bottom of the sky and the haze over distant land all fade into (towards
        //      the sun and away from it), so there is no seam where the sea ends; a storm greys it over
        {
            // (the storm's grey: the same as its cloud dome above, whose colour is given in gamma space)
            const g = (0.08 + 0.55 * day) * (1 - 0.35 * ov) * (1 - 0.62 * this.gloom), greyG = new Color3(g * 0.92, g * 0.95, g * 1.02), grey = greyG.toLinearSpace();
            // (the sunset glow dies away as the sun sinks below the horizon: once it has gone, the haze is the night's dark blue)
            // (and the daylight haze goes as fast as the sky darkens overhead, not when the sun is far below the horizon)
            const glow = smoothstep(-0.13, 0.03, sy), dg = dusk * glow, hzNight = 1 - smoothstep(-0.08, 0.15, sy);
            const away = Color3.Lerp(Color3.Lerp(new Color3(0.50, 0.72, 0.97), new Color3(0.07, 0.09, 0.17), hzNight), new Color3(0.42, 0.31, 0.42).scale(0.35 + 0.65 * glow), dg);
            const toSun = Color3.Lerp(Color3.Lerp(new Color3(0.72, 0.84, 0.96), new Color3(0.07, 0.09, 0.17), hzNight), new Color3(1.3, 0.62, 0.24).scale(0.3 + 0.7 * glow), dg);
            // (dimmed with the daylight: the night's exposure lift would otherwise make the band glow over a dark sky)
            const dim = 0.45 + 0.55 * Math.max(day, dg);
            // (in the desert: a warm dusty haze by day, the dunes melting into it a kilometre off)
            if (this.desert > 0) {
                const k = this.desert * (1 - hzNight);
                away.copyFrom(Color3.Lerp(away, new Color3(0.86, 0.74, 0.58), k * 0.75));
                toSun.copyFrom(Color3.Lerp(toSun, new Color3(0.97, 0.84, 0.64), k * 0.75));
            }
            // (in the far north: a pale, icy blue-white haze)
            if (this.cold > 0) {
                const k = this.cold * (1 - hzNight) * 0.7;
                away.copyFrom(Color3.Lerp(away, new Color3(0.82, 0.89, 0.95), k));
                toSun.copyFrom(Color3.Lerp(toSun, new Color3(0.92, 0.95, 0.98), k));
            }
            this.hzAway = Color3.Lerp(away, grey, ov).scale(dim);
            this.hzSun = Color3.Lerp(toSun, grey, ov).scale(dim);
            this.deco.setHorizon(this.hzAway, this.hzSun, this.sunDir);
            if (this.ocean) this.ocean.horizon = { away: this.hzAway, toSun: this.hzSun, sunX: this.sunDir.x, sunZ: this.sunDir.z, grey: ov };
            // the fog is never switched off (that would rebuild every lit shader: a freeze, just as a storm blows up)
            if (this.scene.fogMode !== Scene.FOGMODE_EXP2) this.scene.fogMode = Scene.FOGMODE_EXP2;
            this.scene.fogDensity = 0.0008 + 0.0017 * ov + 0.0012 * this.gloom + 0.0008 * this.desert + 0.0009 * this.cold
                // (round the planet: the air thickens towards its close horizon, less and less so as you climb out of it)
                + (PLANET.on ? 0.0038 * (1 - smoothstep(15, 90, this.scene.activeCamera?.globalPosition.y ?? 0)) : 0);
            // (materials take the fog's colour in gamma space, so distant land comes out a deeper blue than the horizon: far islands
            // stay visible against it)
            this.scene.fogColor = Color3.Lerp(Color3.Lerp(away, toSun, 0.35), greyG, ov).scale(dim);
            // a sandstorm: thick ochre dust, lit by what daylight gets through it
            if (this.dust > 0.001) {
                const lit = 0.12 + 0.88 * day, dc = new Color3(0.66 * lit, 0.53 * lit, 0.38 * lit);
                this.scene.fogDensity += (this.dustDensity - this.scene.fogDensity) * this.dust;
                this.scene.fogColor = Color3.Lerp(this.scene.fogColor, dc, this.dust);
            }
            // under the sea: thick blue-green water that swallows everything past 20-odd metres (the open sea's empty
            // depths with it), lit from above by the day
            seaEyes.under = this.underwater;
            if (this.underwater > 0.001) {
                const k = this.underwater, lit = (0.12 + 0.88 * day) * (1 - 0.97 * this.deep);
                // (a sunlit lagoon: bright blue all round, not a dark hall; still gone to nothing by the water shell at 34 m)
                const water = new Color3(0.02 + 0.09 * lit, 0.12 + 0.36 * lit, 0.17 + 0.43 * lit);
                this.scene.fogDensity += (0.056 - 0.014 * this.deep - this.scene.fogDensity) * k;
                this.scene.fogColor = Color3.Lerp(this.scene.fogColor, water, k);
            }
        }
        if (Math.abs(ov + this.gloom - this.lastOvercast) > (this.slowSky ? 0.35 : 0.15)) { this.lastOvercast = ov + this.gloom; force = true; }
        if (Math.abs(this.dusk - this.lastDusk) > (this.slowSky ? 0.4 : 0.15)) { this.lastDusk = this.dusk; force = true; }
        // re-capture the sky lighting every ~20 game minutes (or straight away when time jumps)
        const step = Math.abs(this.hour - this.lastCapture);
        if ((force || step > (this.slowSky ? 1.5 : 0.33)) && !this.capturing) void this.capture();
    }

    /**
     * The exposure, changed only when it has moved noticeably: every change tells every material in the scene to check
     * itself again (about 7 ms on a desktop CPU, far more on a headset), and it drifts a little every frame at dusk.
     */
    private setExposure(e: number) {
        const ip = this.scene.imageProcessingConfiguration;
        if (Math.abs(ip.exposure - e) > 0.012) ip.exposure = e;
    }

    private keepFilter: unknown[] = [];
    private async capture() {
        this.capturing = true;
        this.lastCapture = this.hour;
        try {
            const cube = this.env;
            cube.render();
            cube.sphericalPolynomial = await CubeMapToSphericalPolynomialTools.ConvertCubeMapTextureToSphericalPolynomial(cube as unknown as BaseTexture);
            // (Babylon's filter builds its shader for each run and throws it away after: a fresh compile every time, the
            // stutter every few seconds on phones. A second copy of that shader is kept here, never disposed, so each run
            // finds it already compiled.)
            // (and 64 samples a pixel, Babylon's real-time quality, not the 4096 of its offline default: the sky is a soft
            // gradient, and at 4096 every capture was a long stall on a phone, every few seconds while a storm blew up)
            const f = new HDRFiltering(this.scene.getEngine(), { quality: this.slowSky ? 64 : 256 }), key = cube.gammaSpace ? 1 : 0;
            this.keepFilter[key] ??= (f as unknown as { _createEffect(t: BaseTexture): unknown })._createEffect(cube as unknown as BaseTexture);
            await f.prefilter(cube as unknown as BaseTexture);
        } catch (e) {
            console.warn("sky capture failed", e);
        }
        this.capturing = false;
    }

    /** "14:05" */
    get clockText() {
        const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
}
