import { setAir } from "../render/airFog";
import { planetFlat } from "../render/planetBend";
import { PLANET } from "./planet";
import { Wind } from "../render/foliage";
import { seaEyes } from "../render/materials";
import { type BaseTexture, Color3, HemisphericLight, Scene, CubeMapToSphericalPolynomialTools, DirectionalLight, HDRFiltering, Mesh, MeshBuilder, StandardMaterial, VertexData, type RenderTargetTexture, type ShaderMaterial, Vector3 } from "@babylonjs/core";
import type { SkyMaterial } from "@babylonjs/materials";
import { smoothstep } from "../core/noise";
import { SPAWN_THETA } from "./island";
import { SkyDeco } from "./skyDeco";
import { skyAt, skyGlow } from "./skyLight";

/**
 * Castaway's day: a 25-minute cycle (nights pass faster), the sun's path turned so it rises over the sea ahead of
 * the spawn beach, a cool moon opposite. The physically based sky follows the sun; the image-based lighting it
 * produces is re-captured whenever the sun has moved noticeably, so everything lit by the sky darkens at dusk.
 */
/** how bright the sky dome is, over all (the sun is 6.5) */
const SKY_LEVEL = 1;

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
    /** 0..1: how light it is outdoors, the long dusk with it (`day` goes by the sun alone) */
    light = 1;
    /** how bright the sky was when its light was last caught */
    private caught = 1;
    /** 0..1 how far the eyes are under the sea (eased; set by main) */
    underwater = 0;
    /** 0..1: how deep down in the sea the eyes are (main sets it): the daylight dies away to black */
    deep = 0;
    /**
     * A headset: a light fewer for every lit pixel, the lightning is the sky fill light flaring; and the sky lighting is
     * re-captured less often (a stall each time on a headset).
     */
    private lean = false;
    /** re-capture the sky lighting less often (phones and headsets: each one is a short stall there) */
    private slowSky = false;
    beSlowSky() { this.slowSky = true; }
    beLean() {
        this.lean = true;
        this.slowSky = true;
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
        this.moon.diffuse = new Color3(0.52, 0.70, 1.0);
        this.moon.specular = new Color3(0.3, 0.35, 0.5);
        this.moon.intensity = 0;
        // (never lit itself: the sun's light turns round and does the moon's work at night, shadows and all: see apply)
        this.moon.setEnabled(false);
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
        this.deco.update(0, this.hour, this.sunDir, this.day, this.overcast);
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
    private bright = 1;
    private readonly sunShine = Color3.White();
    update(dt: number) {
        const night = this.hour >= 19.5 || this.hour < 5.5;
        this.hour = (this.hour + (dt * 24 * (night ? 1.7 : 0.93)) / this.dayLength) % 24;
        this.apply(false);
        if (!this.ug) this.deco.update(dt, this.hour, this.sunDir, this.day, this.overcast);
    }

    private apply(force: boolean) {
        const a = (this.hour / 24) * Math.PI * 2 - Math.PI / 2;
        const sx = Math.cos(a), sz = -0.3 * Math.sin(a), tc = Math.cos(SPAWN_THETA), ts = Math.sin(SPAWN_THETA);
        this.sunDir.set(sx * tc - sz * ts, Math.sin(a), sx * ts + sz * tc).normalize();
        const sy = this.sunDir.y;
        const day = smoothstep(-0.1, 0.2, sy), low = 1 - smoothstep(0.02, 0.5, sy), glow = skyGlow(sy);
        this.day = day;
        this.light = Math.max(day, 0.8 * glow);
        // the light comes from the sun by day and from the moon by night, and from neither for a while in between, when only
        // the sky lights the land (so the shadows are gone before they turn round)
        this.lightDir.copyFrom(this.sunDir).scaleInPlace(-1);
        this.sun.direction.copyFrom(this.lightDir);
        const warm = new Color3(1.0, 0.47, 0.19), white = new Color3(1.0, 0.92, 0.80);
        this.sun.diffuse = Color3.Lerp(white, warm, low * 0.85);
        this.sun.specular = this.sunShine;
        // a low sun is softer (the light comes through more air), so sunlit and shaded sides are closer together
        // (and golden to the last: it does not fade with the daylight until it touches the sea)
        const gold = 0.42 * (1 - smoothstep(0.1, 0.4, sy));
        this.sun.intensity = 6.5 * Math.max(day, gold) * (1 - 0.35 * low) * smoothstep(-0.035, 0.03, sy);
        const up = smoothstep(0.05, 0.38, -sy);
        this.moon.direction.copyFrom(this.sunDir);
        this.moon.intensity = 1.2 * up;
        // ---- the sky's own light, so places out of the sun never fall to black: the sky dome lights everything as it is seen
        //      (its light is caught now and then, and in between follows how bright the sky has become), and a soft fill adds
        //      what bounces about between the leaves and off the sand and grass. (The cave fill light does this job above
        //      ground: one light fewer for every material.)
        const nightK = 1 - smoothstep(-0.36, -0.06, sy);
        this.bright = glow * (0.6 + 0.4 * day) + 0.05;
        this.scene.environmentIntensity = 1.1 * Math.min(4, Math.max(0.1, this.bright / this.caught));
        const fill = this.caveFill, over = skyAt(0.45, 0, sy), top = Math.max(over.r, over.g, over.b);
        fill.direction.set(0, 1, 0);
        // (half way to white: the sky's blue is in the dome's light already. By night cooler)
        const pale = 0.45 - 0.25 * nightK, tint = 1 - pale;
        fill.diffuse.set(pale + (tint * over.r) / top, pale + (tint * over.g) / top, pale + (tint * over.b) / top);
        fill.groundColor = Color3.Lerp(Color3.Lerp(new Color3(0.82, 0.77, 0.50), new Color3(0.80, 0.56, 0.42), low * day), new Color3(0.26, 0.34, 0.52), nightK);
        fill.intensity = 1.25 * day + 1.25 * Math.sqrt(glow) * (1 - day) + 0.85 * nightK * (0.6 + 0.4 * up);
        // eyes adapt: the dark is lifted a little (not so much that night looks like day)
        // (a headset has no light meter, so its days are held back here)
        this.setExposure((1 + 0.45 * (1 - this.light)) * (this.lean ? 1 - 0.2 * this.light : 1));
        const sm = this.sky.material as SkyMaterial;
        // (its colours come from world/skyLight.ts, by where the sun is)
        sm.sunPosition = this.skySun.copyFrom(this.sunDir).scaleInPlace(100);
        sm.luminance = SKY_LEVEL;
        if (this.sunDisc) {
            this.sunDisc.position = this.sunDir.scale(120);
            this.sunDisc.setEnabled(sy > -0.05);
        }
        const om = this.ocean?.mesh.material as ShaderMaterial | undefined;
        if (this.ocean) { this.ocean.daylight = (0.05 + 0.95 * Math.max(day, 0.5 * glow)) * (1 - 0.6 * this.gloom); this.ocean.flash = this.ug ? 0 : this.flash; }
        if (om) {
            // (the glitter: the sun's, then the moon's)
            om.setVector3("sunDir", sy > -0.045 ? this.lightDir : this.sunDir);
            om.setColor3("sunColor", Color3.Lerp(new Color3(1, 0.86, 0.68), sy > -0.045 ? warm : this.moon.diffuse, sy > -0.045 ? low * 0.8 : 1).scale((sy > -0.045 ? 5 * day * smoothstep(-0.045, 0.02, sy) : 0.16 * up) * (1 - 0.85 * this.overcast)));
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
            const dark = new Color3(0.012, 0.016, 0.03);
            setAir(this.scene, dark, dark, 1, 0, 0);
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
        const byMoon = this.moon.intensity > this.sun.intensity;
        if (byMoon) {
            this.sun.direction.copyFrom(this.moon.direction);
            this.sun.diffuse = this.moon.diffuse;
            this.sun.specular = this.moon.specular;
            this.sun.intensity = this.moon.intensity;
        }
        if (this.lean) this.caveFill.intensity += this.flash * 1.6;
        // light through the leaves (FoliagePlugin): only the sun's, at a little over half its strength
        {
            const d = this.sun.direction, c = this.sun.diffuse, k = (byMoon ? 0.25 : 0.6) * this.sun.intensity;
            Wind.sunDir.set(-d.x, -d.y, -d.z, 0);
            Wind.sunCol.set(c.r * k, c.g * k, c.b * k, 0);
        }
        // ---- the horizon: one colour the far sea, the bottom of the sky and the haze over distant land all fade into (towards
        //      the sun and away from it), so there is no seam where the sea ends; a storm greys it over
        {
            // (the storm's grey: the same as its cloud dome above, whose colour is given in gamma space)
            const g = (0.08 + 0.55 * day) * (1 - 0.35 * ov) * (1 - 0.62 * this.gloom), greyG = new Color3(g * 0.92, g * 0.95, g * 1.02), grey = greyG.toLinearSpace();
            // (the very colours the sky has down there: world/skyLight.ts)
            const away = skyAt(0.03, 0, sy), toSun = skyAt(0.03, 1, sy), hzNight = 1 - this.light;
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
            this.hzAway = Color3.Lerp(away, grey, ov);
            this.hzSun = Color3.Lerp(toSun, grey, ov);
            this.deco.setHorizon(this.hzAway, this.hzSun, this.sunDir);
            if (this.ocean) this.ocean.horizon = { away: this.hzAway, toSun: this.hzSun, sunX: this.sunDir.x, sunZ: this.sunDir.z, grey: ov };
            // the fog is never switched off (that would rebuild every lit shader: a freeze, just as a storm blows up)
            if (this.scene.fogMode !== Scene.FOGMODE_EXP2) this.scene.fogMode = Scene.FOGMODE_EXP2;
            this.scene.fogDensity = 0.0008 + 0.0017 * ov + 0.0012 * this.gloom + 0.0008 * this.desert + 0.0009 * this.cold
                // (round the planet: the air thickens towards its close horizon, less and less so as you climb out of it)
                + (PLANET.on ? 0.0024 * (1 - smoothstep(15, 90, this.scene.activeCamera?.globalPosition.y ?? 0)) : 0);
            // (materials take the fog's colour in gamma space: the sky's own down there, a touch dimmer, so that the far trees and
            //  hills still show against it. Which of it goes where: render/airFog.ts)
            let air = Color3.Lerp(away.scale(0.9).toGammaSpace(), greyG, ov), airSun = Color3.Lerp(toSun.scale(0.9).toGammaSpace(), greyG, ov), clear = 1 - ov;
            const into = (c: Color3, k: number) => { air = Color3.Lerp(air, c, k); airSun = Color3.Lerp(airSun, c, k); clear *= 1 - k; };
            // a sandstorm: thick ochre dust, lit by what daylight gets through it
            if (this.dust > 0.001) {
                const lit = 0.12 + 0.88 * day, dc = new Color3(0.66 * lit, 0.53 * lit, 0.38 * lit);
                this.scene.fogDensity += (this.dustDensity - this.scene.fogDensity) * this.dust;
                into(dc, this.dust);
            }
            // under the sea: thick blue-green water that swallows everything past 20-odd metres (the open sea's empty
            // depths with it), lit from above by the day
            seaEyes.under = this.underwater;
            if (this.underwater > 0.001) {
                const k = this.underwater, lit = (0.12 + 0.88 * day) * (1 - 0.97 * this.deep);
                // (a sunlit lagoon: bright blue all round, not a dark hall; still gone to nothing by the water shell at 34 m)
                const water = new Color3(0.02 + 0.12 * lit, 0.12 + 0.4 * lit, 0.17 + 0.46 * lit);
                this.scene.fogDensity += (0.072 - 0.03 * this.deep - this.scene.fogDensity) * k;
                into(water, k);
            }
            setAir(this.scene, air, airSun, this.sunDir.x, this.sunDir.z, clear);
        }
        if (Math.abs(ov + this.gloom - this.lastOvercast) > (this.slowSky ? 0.35 : 0.15)) { this.lastOvercast = ov + this.gloom; force = true; }
        // (and as it grows dark or light: every so much brighter or darker)
        if (Math.abs(Math.log(this.bright / this.caught)) > (this.slowSky ? 0.9 : 0.4)) force = true;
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
        const bright = this.bright;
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
        this.caught = bright;
        this.capturing = false;
    }

    /** "14:05" */
    get clockText() {
        const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
}
