// (first: patches Babylon's lighting snippet before anything compiles a shader)
import "./render/shadowFade";
import "./render/airFog";
import { onlyShownMeshes } from "./render/frameCost";
import { Pace } from "./render/pace";
import { Parade, spare } from "./render/parade";
import "./render/babylonParts";
import { MenuBackdrop } from "./render/menuBackdrop";
import { diagEngine, diagStage, SAFE } from "./ui/diag";
import { setTelemetry, startTelemetry, telemetryOn, track } from "./net/telemetry";
import { SAX as SUB_SAX, SAZ as SUB_SAZ } from "./world/sub";
import { coldAt, inSeaWorld } from "./world/arctic";
import { ArcticView, Snowfall } from "./world/arcticView";
import { GATE, GATE_A, gateDist, NorthGate } from "./world/northgate";
import { XmasVillage } from "./world/xmas";
import { Goals } from "./ui/goals";
import { IceGrottos } from "./world/grotto";
import type { Grotto } from "./world/arctic";
import {
    Color3,
    VertexBuffer,
    CascadedShadowGenerator,
    Constants,
    RawTexture,
    Texture,
    Color4,
    DefaultRenderingPipeline,
    TAARenderingPipeline,
    Engine,
    ColorCurves,
    Effect,
    ImageProcessingConfiguration,
    type Material,
    Mesh,
    MeshBuilder,
    StandardMaterial,
    PBRMaterial,
    Quaternion,
    RenderTargetTexture,
    Scene,
    SSAO2RenderingPipeline,
    UniversalCamera,
    Vector3,
    type WebXRDefaultExperience,
    GlowLayer,
    VertexData,
    AbstractMesh,
    WebXRState,
} from "@babylonjs/core";
/** the game is leaving the page on purpose (a reload for new graphics, joining a friend): no "Leave site?" question */
let leaving = false;
// (loaded up front, not lazily with the sky material, so its sun disc can be taken out below before it is first used)
import "@babylonjs/materials/sky/sky.fragment";
import { createSun } from "../environment";
import { Ocean } from "../island/ocean";
import { POOL_VS, setPoolWater } from "./game/building";
import { createSky } from "../island/sky";
import { paintSky } from "./world/skyLight";
import { Input } from "./core/input";
import { Chat } from "./net/chat";
import * as THREE from "three";
import { planSites, SurfaceSites } from "./world/sites";
import { CaveView } from "./world/caveView";
import { BigWave } from "./world/bigWave";
import { Weather } from "./world/weather";
import { BIO } from "./world/sealife";
import { Cats } from "./world/cats";
import { SkyRoom } from "./world/skyroom";
import { Skydive } from "./world/skydive";
import { Airstrip } from "./world/airstrip";
import { CatHome } from "./world/catroom";
import { HideIsle } from "./world/hideisle";
import { TileTrial } from "./world/tiletrial";
import { Volcano } from "./world/volcano";
import { LATEST, renderWhatsNew } from "./ui/whatsnew";
import { VRPanel } from "./vr/panel";
import { LAVA_BOARD } from "./world/skyroom";
import { FPPaws, PLAYER_COATS } from "./world/cats";
import { HUMAN, CAT, GORILLA } from "./world/player";
import { Narrator } from "./game/narrator";
import { LocationsRoom } from "./world/locationsroom";
import { Town } from "./world/town";
import { LOCATIONS } from "./world/locations";
import { F_LEVEL } from "./world/warp";
import { Campaign } from "./campaign/campaign";
import { Shop } from "./campaign/shop";
import { Museum } from "./campaign/museum";
import { FPGorilla } from "./campaign/gorilla";
import { Mosquito, setListener } from "./campaign/mosquito";
import { lightRoom, ThreeMirror } from "./render/mirror";
import { ScreenStillPlugin } from "./render/velocity";
import { toneMapOwnShaders } from "./render/headsetTone";
import { F_LOUNGE, StructureManager } from "./game/structures";
import { isProbablyHeadset } from "../config";
import { Dolphins } from "./world/dolphins";
import { SEA } from "./world/waves";
import { getOutfit, onOutfitChange, setPlayerOutfit } from "./net/outfit";
import { SKINS } from "./net/playerModel";
import { setupCustomise, setNameLocked } from "./ui/customise";
import { setViewSkin } from "./game/viewmodel";
import { fpArmsPending } from "./game/fpArms";
import { Avatars, playerColor } from "./net/avatars";
import { eraseSaves, exportSaves, guestKey, importSaves, lastSaved, layout, loadChar, loadWorld, migrateWorld, newWorldId, saveChar, saveWorld, setOnSaveProblem } from "./net/save";
import { HOST_LEFT, type PState, Session } from "./net/session";
import { WorldSync } from "./net/sync";
import { cleanCode, fetchPeerjs, isPlanetCode, setTurn, type TransportKind } from "./net/transport";
import { applyChar, applyWorld, captureChar, captureWorld } from "./net/world";
import { getPref, setPref } from "./core/prefs";
import { settings, onSetting, setSetting } from "./core/settings";
import { type Antialias, type LensKind, type GfxCustom, pickQuality } from "./core/quality";
import { Game } from "./game/game";
import { planSprings } from "./game/resources";
import { driveWind, Wind } from "./render/foliage";
import { shades, shadowCasters, shadowEpoch } from "./render/inst";
import { cullRenderTarget } from "../island/cull";
import { drawnGround, ridgeFrame } from "./render/ridge";
import { shadowTurns } from "./render/shadowTurns";
import { CLASSIC, cutBounds, findSpawn, heightAt, setPlanet, SPAWN_THETA, TERRAIN_SIZE } from "./world/island";
import { onPlanet, PLANET, wrap } from "./world/planet";
import { CameraLens } from "./render/lens";
import { bendPass, installPlanet, planetClouds, planetCurve, planetDip, planetFlat, planetFrame, planetMirror } from "./render/planetBend";
import { Waterfall } from "./world/waterfall";
import { Seabed } from "./world/seabed";
import { Desert } from "./world/desert";
import { SandWorm } from "./world/sandworm";
import { Sandstorm } from "./world/sandstorm";
import { inDesert, OASIS_WATER } from "./world/desertField";
import { Player } from "./world/player";
import { Terrain } from "./world/terrain";
import { Atmosphere } from "./world/atmosphere";
import { Vegetation } from "./world/vegetation";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
let lastProgress = performance.now();
/** `f`: 0 to 1 while the island is built (its shaders from 0.92), 1 to 2 for the warm-up behind the loading screen */
function progress(f: number, text: string) {
    // (each part gets the share of the bar it takes in time, so the bar moves steadily instead of leaping to the end and staying)
    const bar = f <= 0.8 ? f * 0.375 : f <= 0.92 ? 0.3 + (f - 0.8) * 2.5 : f <= 1 ? 0.6 + (f - 0.92) * 2.5 : 0.8 + (f - 1) * 0.2;
    $("loading-bar").style.width = `${Math.round(bar * 100)}%`;
    $("loading-text").textContent = text;
    lastProgress = performance.now();
    diagStage(text);
}
/**
 * Something the player should read on the loading screen, under the progress text (a hint when loading is stuck, what
 * happened when the graphics were reset). '' takes it away.
 */
function loadingNote(text: string) {
    let el = document.getElementById("loading-note");
    if (!el) {
        el = document.createElement("p");
        el.id = "loading-note";
        el.style.cssText = "max-width:34em;margin:14px auto 0;font-size:15px;line-height:1.45;opacity:.9";
        $("loading-text").after(el);
    }
    el.textContent = text;
}
// a loading screen that stops moving: usually the browser's graphics have crashed (a driver reset, after switching away
// from the game or taking a screenshot, can leave the whole browser unable to draw until it is closed and opened again).
// Say so, rather than leaving the player looking at a bar that never moves
setInterval(() => {
    const shown = !$("loading").classList.contains("hidden");
    if (shown && performance.now() - lastProgress > 25000) loadingNote("Still loading? If it seems stuck, your browser's graphics have probably crashed. Close every window of this browser and open it again (or try another browser); your island is saved.");
}, 2000);

/** The sun stands over the sea ahead of the spawn beach and a little to the side, mid-morning. */
function sunDirection(): Vector3 {
    const az = SPAWN_THETA + 0.85, el = 0.62;
    // direction the light travels (from the sun towards the island)
    return new Vector3(-Math.cos(az) * Math.cos(el), -Math.sin(el), -Math.sin(az) * Math.cos(el)).normalize();
}

// (the sky's own colours, before its shader is first compiled)
paintSky();

// The sharpening on High darkens what lies round anything bright: a star, a glint or a sunlit leaf got a black rim, and with the
// edge smoothing after it a small star became a black cross. Sharpened colours now stay between those round them.
{
    const k = "sharpenPixelShader", src = Effect.ShadersStore[k];
    if (src) Effect.ShadersStore[k] = src.replace(/void main\(void\)[\s\S]*$/, `void main(void) {
    vec2 px = vec2(1.0) / screenSize;
    vec4 c = texture2D(textureSampler, vUV);
    vec3 a = texture2D(textureSampler, vUV + vec2(0.0, -px.y)).rgb, b = texture2D(textureSampler, vUV + vec2(-px.x, 0.0)).rgb;
    vec3 d = texture2D(textureSampler, vUV + vec2(px.x, 0.0)).rgb, e = texture2D(textureSampler, vUV + vec2(0.0, px.y)).rgb;
    vec3 s = c.rgb * sharpnessAmounts.y + sharpnessAmounts.x * (c.rgb * 4.0 - a - b - d - e);
    gl_FragColor = vec4(clamp(s, min(c.rgb, min(min(a, b), min(d, e))), max(c.rgb, max(max(a, b), max(d, e)))), c.a);
}`);
}

async function main() {
    const gfx: GfxCustom = (() => { try { return JSON.parse(getPref("castaway.gfx") ?? "{}") as GfxCustom; } catch { return {}; } })();
    const q = pickQuality(getPref("castaway.quality") ?? "auto", gfx);
    // a standalone headset (a Quest): every pixel is drawn twice on a phone-class GPU, so the game is built leaner there from
    // the start (nothing here can be switched later without rebuilding every shader): no post-processing, room for 5 lights
    // not 8 (the moon and the lightning ride on the sun and the sky fill light), two fire lights not three
    const headset = isProbablyHeadset() || params.has("headset");
    // anonymous usage (Settings > Privacy): what kind of device, which quality, which body
    startTelemetry(__CASTAWAY_VERSION__);
    // a newer version released while this page is open: say so (once), never reload by itself
    {
        let said = false;
        const check = async () => {
            if (said || document.hidden) return;
            try {
                const html = await (await fetch(`./index.html?v=${Date.now()}`, { cache: "no-store" })).text();
                const live = /class="version">([^<]*)</.exec(html)?.[1] ?? "";
                const n = +(/v1\.(\d+)/.exec(live)?.[1] ?? 0), mine = +(/v1\.(\d+)/.exec(__CASTAWAY_VERSION__)?.[1] ?? 0);
                if (!n || !mine || n <= mine) return;
                said = true;
                $("version").textContent = `${__CASTAWAY_VERSION__} · a new version is out: reload the page`;
                (window as unknown as { game?: { hud?: { message(t: string): void } } }).game?.hud?.message("A new version of the game is out: reload the page when you like (your game is saved).");
            } catch { /* offline: try again later */ }
        };
        setInterval(() => void check(), 10 * 60_000);
    }
    track("start", { dev: headset ? "headset" : "ontouchstart" in window && navigator.maxTouchPoints > 0 ? "touch" : "desktop", q: q.name, body: getOutfit()[7] === 1 ? "bora" : "classic" });
    {
        const box = $<HTMLInputElement>("telemetry-on");
        box.checked = telemetryOn();
        box.addEventListener("change", () => setTelemetry(box.checked));
    }
    {
        // Settings > Sound and Controls: sliders apply as they move (core/settings.ts holds and stores them)
        const pct = (id: string, k: "master" | "music" | "voice") => { const el = $<HTMLInputElement>(id); el.value = String(Math.round(settings[k] * 100)); el.addEventListener("input", () => setSetting(k, Number(el.value) / 100)); };
        pct("s-master", "master"); pct("s-music", "music"); pct("s-voice", "voice");
        const look = $<HTMLInputElement>("s-look"); look.value = String(Math.round(settings.look * 100)); look.addEventListener("input", () => setSetting("look", Number(look.value) / 100));
        const fov = $<HTMLInputElement>("s-fov"); fov.value = String(settings.fov); fov.addEventListener("input", () => setSetting("fov", Number(fov.value)));
        const inv = $<HTMLInputElement>("s-invert"); inv.checked = settings.invertY; inv.addEventListener("change", () => setSetting("invertY", inv.checked));
        const calm = $<HTMLInputElement>("s-calm"); calm.checked = settings.calm; calm.addEventListener("change", () => setSetting("calm", calm.checked));
    }
    if (headset) { lightRoom.n = 5; StructureManager.POOL = 2; toneMapOwnShaders(); }
    const qSel = $<HTMLSelectElement>("quality");
    qSel.value = getPref("castaway.quality") ?? "auto";
    $("version").textContent = __CASTAWAY_VERSION__;
    // developer mode (the cheats in Settings, the VR playground link): ?dev in the address, or tap the version five times
    let devMode = params.has("dev") || getPref("castaway.dev") === "1";
    const showDev = () => { $("dev-section").classList.toggle("hidden", !devMode); }; // (the VR playground is a development page now: npm run dev, /playground.html)
    showDev();
    {
        let taps = 0, tapT = 0;
        $("version").addEventListener("click", () => {
            const t = performance.now();
            taps = t - tapT < 600 ? taps + 1 : 1; tapT = t;
            if (taps < 5) return;
            taps = 0; devMode = !devMode; setPref("castaway.dev", devMode ? "1" : "0"); showDev();
            $("version").textContent = `${__CASTAWAY_VERSION__}${devMode ? " · developer mode" : ""}`;
        });
    }
    /** saves the game first when one is running (set once it is) */
    let saveBeforeReload = () => {};
    /** switches what it can of a new graphics choice on the spot; false: the island must be built again for it */
    let liveGfx: ((nq: ReturnType<typeof pickQuality>) => boolean) | null = null;
    /** whether a room was being hosted (it is opened again, under the same code, after a reload) */
    let hostingNow = () => false;
    /** apply a graphics choice: on the spot if it can be, else reload and go straight back to this island */
    const applyGfx = (pref: string, custom: GfxCustom): string => {
        setPref("castaway.quality", pref);
        setPref("castaway.gfx", JSON.stringify(custom));
        if (liveGfx?.(pickQuality(pref, custom))) return "Applied.";
        if (liveGfx) { try { sessionStorage.setItem("castaway.resume", hostingNow() ? "host" : "continue"); } catch { /* private mode */ } }
        saveBeforeReload();
        (leaving = true, location.reload());
        return "Restarting…";
    };

    // ---- settings: a graphics preset, and your own mix over it (both take effect on a restart: they decide how the island
    //      is built and which shaders it compiles)
    {
        let pending = qSel.value, custom: GfxCustom = { ...gfx };
        const box = (id: string) => $<HTMLInputElement>(id), sel = (id: string) => $<HTMLSelectElement>(id);
        const show = () => {
            const eff = pickQuality(pending, custom);
            for (const b of document.querySelectorAll<HTMLButtonElement>("#q-seg button")) b.classList.toggle("on", b.dataset.q === pending);
            box("g-shadows").checked = eff.shadows; box("g-reflect").checked = eff.reflect; box("g-bloom").checked = eff.bloom; box("g-ao").checked = eff.ao;
            sel("g-res").value = String(Math.round((1 / eff.scale) * 100) / 100 >= 1 ? 1 : Math.round((1 / eff.scale) * 100) / 100);
            sel("g-grass").value = eff.grassTier;
            sel("g-aa").value = eff.aa;
            sel("g-lens").value = eff.lens;
            $("gfx-note").textContent = Object.keys(custom).length ? "Your own mix over the preset." : "The preset sets everything above; change any of it for your own mix.";
        };
        for (const b of document.querySelectorAll<HTMLButtonElement>("#q-seg button")) b.addEventListener("click", () => { pending = b.dataset.q!; custom = {}; show(); });
        box("g-shadows").addEventListener("change", () => { custom.shadows = box("g-shadows").checked; show(); });
        box("g-reflect").addEventListener("change", () => { custom.reflect = box("g-reflect").checked; show(); });
        box("g-bloom").addEventListener("change", () => { custom.bloom = box("g-bloom").checked; show(); });
        box("g-ao").addEventListener("change", () => { custom.ao = box("g-ao").checked; show(); });
        sel("g-res").addEventListener("change", () => { custom.res = Number(sel("g-res").value); show(); });
        sel("g-grass").addEventListener("change", () => { custom.grass = sel("g-grass").value as GfxCustom["grass"]; show(); });
        sel("g-aa").addEventListener("change", () => { custom.aa = sel("g-aa").value as Antialias; show(); });
        sel("g-lens").addEventListener("change", () => { custom.lens = sel("g-lens").value as LensKind; show(); });
        // (not a graphics setting: it takes effect the next time the mouse is captured)
        box("g-fullscreen").checked = getPref("castaway.fullscreen") === "1";
        box("g-fullscreen").addEventListener("change", () => setPref("castaway.fullscreen", box("g-fullscreen").checked ? "1" : "0"));
        $("gfx-reset").addEventListener("click", () => { custom = {}; show(); });
        $("gfx-apply").addEventListener("click", () => { $("gfx-note").textContent = applyGfx(pending, custom); });
        show();
    }
    // the menu's pages: the main column, multiplayer, settings
    const page = (id: string | null) => {
        $("menu-main").classList.toggle("hidden", !!id);
        for (const p of ["mp-panel", "settings", "whatsnew"]) $(p).classList.toggle("hidden", p !== id);
    };
    // What's new: the updates, newest first; a dot on the button until the newest has been seen
    renderWhatsNew($("wn-list"));
    $("wn-dot").classList.toggle("hidden", getPref("wnSeen") === LATEST);
    $("whatsnew-open").addEventListener("click", () => { page("whatsnew"); setPref("wnSeen", LATEST); $("wn-dot").classList.add("hidden"); });
    for (const b of document.querySelectorAll<HTMLButtonElement>("#menu [data-back]")) b.addEventListener("click", () => page(null));
    $("settings-open").addEventListener("click", () => page("settings"));

    const canvas = $<HTMLCanvasElement>("game");
    let engine: Engine;
    try {
        engine = new Engine(canvas, true, { xrCompatible: true, stencil: true, antialias: true, powerPreference: "high-performance" }, true);
    } catch (e) {
        // (no 3D graphics at all: the browser has turned them off, most often after its graphics crashed)
        $("loading").classList.remove("hidden");
        progress(0, "This browser can't draw 3D graphics right now.");
        loadingNote("Close every window of this browser and open it again (or try another browser). If it keeps happening, check that hardware acceleration is on in the browser's settings.");
        throw e;
    }
    engine.enableOfflineSupport = false;
    // the graphics were reset under the game (by the graphics driver: switching away from fullscreen or a screenshot can
    // do it): save, say so, and start afresh as soon as they are back (rebuilding everything in place is not reliable)
    engine.onContextLostObservable.add(() => {
        try { saveBeforeReload(); } catch { /* best effort */ }
        $("loading").classList.remove("hidden");
        progress(2, "The graphics were reset by your computer.");
        loadingNote("Your game is saved. The game reloads by itself as soon as the graphics are back. If nothing happens, close every window of this browser and open it again.");
        if (document.pointerLockElement) document.exitPointerLock();
    });
    engine.onContextRestoredObservable.add(() => { leaving = true; location.reload(); });
    // (how many pixels per CSS pixel on a high-density screen: high draws them all, up to 2; medium and low one per pixel, more or less)
    const levelOf = (g: typeof q) => g.scale / Math.min(window.devicePixelRatio || 1, g.name === "high" ? 2 : g.name === "medium" ? 1.25 : 1);
    // (and fewer when the graphics card cannot keep up, or the screen is a very big one: render/pace.ts)
    const pace = new Pace(engine, levelOf(q), q.scale !== 1 || params.has("nopace"), q.name === "low" ? 0.8 : 0.6);
    window.addEventListener("resize", () => { pace.fit(); engine.resize(); });

    const scene = new Scene(engine);
    diagEngine(engine, scene);
    // every lit material has room for all the lights that can be on at once (sun, moon, lightning, cave fill, three fire
    // lights, the torch in your hand): the lights are never switched on or off, so no shader ever has to be rebuilt mid-game
    // (set after the material is made: this fires inside its constructor, before its own default of 4 is in place, and a
    // material first compiled for 4 lights is rebuilt later: a freeze mid-game, typically far out at sea)
    const roomForLights = (m: Material) => { const x = m as Material & { maxSimultaneousLights?: number }; if (typeof x.maxSimultaneousLights === "number" && x.maxSimultaneousLights !== lightRoom.n) x.maxSimultaneousLights = lightRoom.n; };
    // (a material made mid-frame, as the three.js mirrors do, is drawn that same frame: catch it before the meshes are picked)
    const newMats: Material[] = [];
    scene.onNewMaterialAddedObservable.add((m) => { newMats.push(m); queueMicrotask(() => roomForLights(m)); });
    scene.onBeforeActiveMeshesEvaluationObservable.add(() => { if (newMats.length) { newMats.forEach(roomForLights); newMats.length = 0; } });
    // Castaway's maths is right-handed (three.js); Babylon runs the same way here so every formula ports unchanged
    scene.useRightHandedSystem = true;
    scene.clearColor = new Color4(0.55, 0.75, 0.95, 1);
    scene.skipPointerMovePicking = true;
    scene.autoClear = false;
    onlyShownMeshes(scene);
    driveWind(scene);

    // ---- the menu comes first: nothing of the island is built until you start a game (single player or a room)
    setupCustomise();
    $("mp-open").addEventListener("click", () => page("mp-panel"));
    const tab = (host: boolean) => {
        $("mp-tab-host").classList.toggle("on", host);
        $("mp-tab-join").classList.toggle("on", !host);
        $("mp-pane-host").classList.toggle("hidden", !host);
        $("mp-pane-join").classList.toggle("hidden", host);
    };
    $("mp-tab-host").addEventListener("click", () => tab(true));
    $("mp-tab-join").addEventListener("click", () => tab(false));
    $<HTMLInputElement>("mp-name").value = getPref("name") ?? "";
    // an invite link: ?join=CODE opens the join tab with the code filled in
    if (params.get("join")) { page("mp-panel"); tab(false); $<HTMLInputElement>("mp-code").value = cleanCode(params.get("join")!); }
    // which world: the island or the small planet, each with its own save (the choice is remembered; a room's code decides
    // for whoever joins it)
    const WORLD_PREF = "castaway.planet", PCVR = "castaway.pcvr";
    const inviteCode = params.get("join") ? cleanCode(params.get("join")!) : "";
    setPlanet(inviteCode ? isPlanetCode(inviteCode) : params.has("planet") || getPref(WORLD_PREF) === "1");
    let saved = loadWorld();
    /** what the world is called in the menus */
    const land = () => (PLANET.on ? "planet" : "island");
    /** the menu's words for the world picked */
    const worldWords = () => {
        const cb = $("continue"), pb = $("play");
        for (const [id, on] of [["world-island", !PLANET.on], ["world-planet", PLANET.on]] as const) { $(id).classList.toggle("on", on); $(id).setAttribute("aria-checked", String(on)); }
        cb.classList.toggle("hidden", !saved);
        if (saved) cb.textContent = `Continue · ${new Date(saved.savedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
        pb.textContent = saved ? `New ${land()}` : "New game";
        $("mp-host").textContent = PLANET.on ? "Host a planet" : "Host a game";
    };
    const pickWorld = (planet: boolean) => { setPlanet(planet); setPref(WORLD_PREF, planet ? "1" : "0"); saved = loadWorld(); worldWords(); };
    $("world-island").addEventListener("click", () => pickWorld(false));
    $("world-planet").addEventListener("click", () => pickWorld(true));
    {
        worldWords();
        // (there is no VR button: in a headset Play goes into VR by itself. A computer cannot tell whether the headset plugged
        //  into it is on your head, so there it is a switch in Settings, shown only where VR works at all)
        const pc = $<HTMLInputElement>("s-pcvr"); pc.checked = getPref(PCVR) === "1"; pc.addEventListener("change", () => setPref(PCVR, pc.checked ? "1" : "0"));
        if (!headset) void navigator.xr?.isSessionSupported("immersive-vr").then((ok) => { $("s-pcvr-row").classList.toggle("hidden", !ok); }).catch(() => {});
    }
    $("loading").classList.add("hidden");
    $("menu").classList.remove("hidden");
    /** which start button was pressed (its action runs once the island is built) */
    let startWith = params.has("go") || params.has("auto") ? "auto" : "";
    // a start button pressed before the game's code had arrived (index.html remembers it)
    const w = window as unknown as { __castawayStart?: string; __castawayReady?: boolean };
    w.__castawayReady = true;
    if (!startWith && w.__castawayStart) startWith = w.__castawayStart;
    // back from a graphics change that needed the island rebuilt: straight back in (and the room opened again)
    {
        let r: string | null = null;
        try { r = sessionStorage.getItem("castaway.resume"); sessionStorage.removeItem("castaway.resume"); } catch { /* private mode */ }
        if (!startWith && saved && (r === "continue" || r === "host")) startWith = r === "host" ? "mp-host" : "continue";
    }
    if (!startWith) {
        await new Promise<void>((res) => {
            const ids = ["continue", "play", "mp-host", "mp-join"];
            let armed = 0;
            const h = (e: Event) => {
                const id = (e.currentTarget as HTMLElement).id;
                e.stopImmediatePropagation(); e.preventDefault();
                if (id === "mp-join" && cleanCode($<HTMLInputElement>("mp-code").value).length < 5) { $("mp-status").textContent = "Enter the 5-letter room code"; $("mp-status").classList.add("err"); return; }
                // a new island over a saved one: a second press confirms, as in Castaway
                if (id === "play" && saved && Date.now() > armed) {
                    armed = Date.now() + 4000;
                    const pb = $("play"); pb.textContent = `Tap again: erase saved ${land()}`;
                    setTimeout(() => { if (Date.now() >= armed) pb.textContent = `New ${land()}`; }, 4100);
                    return;
                }
                startWith = id;
                for (const b of ids) $(b).removeEventListener("click", h, true);
                res();
            };
            for (const b of ids) $(b).addEventListener("click", h, true);
        });
    }
    if (startWith === "mp-join") { setPlanet(isPlanetCode(cleanCode($<HTMLInputElement>("mp-code").value))); saved = loadWorld(); }
    $("world-pick").classList.add("hidden");
    if (PLANET.on) installPlanet(engine);
    $("menu").classList.add("hidden");
    $("loading").classList.remove("hidden");
    progress(0.05, "Painting the sky…");
    await nextFrame();
    const SUN = sunDirection();
    const { skybox, env } = await createSky(scene, SUN, q.tier, false);
    {
        planetFlat(skybox);
    }
    const { sun, shadows, sunMesh } = createSun(scene, SUN.clone(), 6.5, q.tier, q.name === "high" ? 90 : 60);
    sun.diffuse = new Color3(1, 0.9, 0.76);
    // (no shadows: no shadow map at all, else every lit pixel still looks up an empty one. Switching them on rebuilds the island)
    if (!q.shadows) { sun.shadowEnabled = false; shadows.dispose(); }
    // (high: three rings, evenly finer towards you, of 1536 points each: four of 2048 took half of every frame under the trees)
    if (q.shadows && q.name === "high") { shadows.numCascades = 3; shadows.mapSize = 1536; }
    // medium: lighter shadows than high (two cascades, softer filtering, over a shorter distance)
    // (each cascade draws only the casters that can reach it, not every caster on the island four times over)
    // (after the number of cascades is set: changing that makes a new shadow map, which would draw every caster again)
    if (q.shadows && q.name === "medium") { shadows.numCascades = 2; shadows.mapSize = 1536; shadows.filteringQuality = CascadedShadowGenerator.QUALITY_MEDIUM; shadows.shadowMaxZ = 45; }
    if (q.shadows) cullRenderTarget(shadows.getShadowMap()!, scene, true, undefined, (on) => { bendPass.flat = on; });
    if (q.shadows) {
        const map = shadows.getShadowMap()!, layer = (n: number) => () => { for (const m of shades) m.layerMask = n; };
        map.onBeforeBindObservable.add(layer(0x0fffffff));
        map.onAfterUnbindObservable.add(layer(0));
    }
    // (the far rings of shadow take turns: render/shadowTurns.ts)
    if (q.shadows && !new URLSearchParams(location.search).has("allshadows")) shadowTurns(shadows);
    scene.environmentIntensity = 1;

    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.0;
    ip.contrast = 1.08;       // (more of it crushed the shade under the trees to black)
    // (hardly any extra colour: the light and the pigments are lifelike already, and more of it made the greens and the sky neon)
    ip.colorCurvesEnabled = true;
    const curves = new ColorCurves();
    curves.globalSaturation = 6;
    ip.colorCurves = curves;
    /** under the sea: the picture goes blue-green and a little less saturated (eased in and out with `uwK`) */
    let uwK = 0, nightEyes = 0;
    const daySat = () => (lavaLook ? 6 + 14 * uwK : 6 - 4 * uwK);
    // (a shell of water round the eyes: nothing past ~34 m shows, not the sky, not the far empty sea floor; the fog fades
    //  everything nearer into the same colour, so there is no edge to see)
    const uwShell = MeshBuilder.CreateSphere("uwShell", { diameter: 68, segments: 12, sideOrientation: Mesh.BACKSIDE }, scene);
    const uwMat = new StandardMaterial("uwShellMat", scene);
    uwMat.disableLighting = true; uwMat.fogEnabled = false; uwMat.backFaceCulling = false;
    uwShell.material = uwMat; uwShell.isPickable = false; uwShell.infiniteDistance = false; uwShell.alwaysSelectAsActiveMesh = true;
    uwShell.metadata = { keepUnderground: true };
    // (the light comes from above: the water brighter overhead, darker below)
    {
        const P = uwShell.getVerticesData(VertexBuffer.PositionKind)!, c = new Float32Array((P.length / 3) * 4);
        for (let i = 0; i < P.length / 3; i++) { const y = P[i * 3 + 1] / 34, k = y > 0 ? 1 + 0.45 * y : 1 + 0.55 * y; c.set([k * (1 + 0.25 * Math.max(0, y)), k, k, 1], i * 4); }
        uwShell.setVerticesData(VertexBuffer.ColorKind, c);
    }
    // the deep past the reef's edge, seen from above: a wide shallow bowl of blue under everything the shallows let you see.
    // (nothing was drawn down there: looking out through clear water you saw some far place's floor, brown, with a hard edge)
    const deepBowl = MeshBuilder.CreateSphere("deepBowl", { diameter: 800, segments: 16, slice: 0.5, sideOrientation: Mesh.DOUBLESIDE }, scene);
    deepBowl.rotation.x = Math.PI; deepBowl.scaling.y = 0.12;
    const deepMat = new StandardMaterial("deepBowlMat", scene);
    deepMat.disableLighting = true; deepMat.fogEnabled = false; deepMat.backFaceCulling = false;
    deepBowl.material = deepMat; deepBowl.isPickable = false; deepBowl.alwaysSelectAsActiveMesh = true;
    deepBowl.setEnabled(false);
    const deepBelow = (on: boolean) => {
        if (deepBowl.isEnabled() !== on) deepBowl.setEnabled(on);
        if (!on) return;
        const e = scene.activeCamera!.globalPosition, lit = 0.06 + 0.94 * clock.day;
        deepBowl.position.set(e.x, -1.6, e.z);
        deepMat.emissiveColor.set(0.03 * lit, 0.3 * lit, 0.42 * lit);
    };
    // a surfaced submarine: your eyes are under the waterline but the top of the window is above it. The view stays the
    // air's, and this bowl (open at the waterline, round your eyes) tints just what is seen below the water, murky
    // blue-green; through the top of the window you see the world above as it is
    const subBowl = MeshBuilder.CreateSphere("subBowl", { diameter: 18, segments: 16, slice: 0.5, sideOrientation: Mesh.DOUBLESIDE }, scene);
    subBowl.rotation.x = Math.PI;
    const subBowlMat = new StandardMaterial("subBowlMat", scene);
    subBowlMat.disableLighting = true; subBowlMat.fogEnabled = false; subBowlMat.backFaceCulling = false; subBowlMat.alpha = 0.78;
    subBowl.material = subBowlMat; subBowl.isPickable = false; subBowl.alwaysSelectAsActiveMesh = true; subBowl.alphaIndex = 1000;
    subBowl.metadata = { keepUnderground: true };
    subBowl.setEnabled(false);
    // (and the waterline round the hull, its own waterline shape left open: looking up from under the water outside the
    //  hull you see the sea's surface from below, tinted, while inside the hull it is all air)
    const subRing = new Mesh("subRing", scene);
    {
        const N = 40, R = 9, wx = SUB_SAX * 0.866, wz = SUB_SAZ * 0.866, pos: number[] = [], idx: number[] = [];
        for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(c * wx, 0, s * wz, c * R, 0, s * R); }
        for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.applyToMesh(subRing);
    }
    subRing.material = subBowlMat; subRing.isPickable = false; subRing.alwaysSelectAsActiveMesh = true; subRing.alphaIndex = 1000;
    subRing.metadata = { keepUnderground: true };
    subRing.setEnabled(false);
    const subWaterline = (on: boolean) => {
        const sb = game.subs.mine;
        if (!sb) on = false;
        if (subBowl.isEnabled() !== on) subBowl.setEnabled(on);
        const e = scene.activeCamera!.globalPosition, sea = sb ? player.surfaceAt(sb.x, sb.z) : 0;
        // (the ring only with your eyes under the waterline: from above, the sea's own surface is there to see)
        const ring = on && e.y < sea;
        if (subRing.isEnabled() !== ring) subRing.setEnabled(ring);
        if (!on || !sb) return;
        const lit = (0.12 + 0.88 * clock.day) * (1 - 0.97 * clock.deep);
        subBowl.position.set(sb.x, sea, sb.z);
        subRing.position.set(sb.x, sea, sb.z); subRing.rotation.y = sb.yaw;
        subBowlMat.emissiveColor.set(0.02 + 0.06 * lit, 0.13 + 0.26 * lit, 0.17 + 0.32 * lit);
    };
    uwShell.setEnabled(false);
    if (PLANET.on) { planetFlat(uwShell); planetFlat(deepBowl); }
    /**
     * Under water: a blue grade and a haze close round you. Under the volcano's lava (`lava` 0..1: 1 with your head under, a
     * glow growing with the heat while you swim on top), the same, burning orange.
     */
    let lavaLook = false;
    const underwaterLook = (dt: number, under: boolean, lava = 0) => {
        const was = uwK, want = lava > 0 ? lava : under ? 1 : 0;
        if ((lava > 0) !== lavaLook) { lavaLook = lava > 0; uwK = Math.min(uwK, 0.4); }
        uwK += (want - uwK) * Math.min(1, dt * (want > uwK ? 6 : 3));
        uwShell.setEnabled(uwK > 0.5);
        if (uwShell.isEnabled()) {
            uwShell.position.copyFrom(scene.activeCamera!.globalPosition);
            // (in lava you see a few metres, not the sea's thirty)
            if (lavaLook) { uwMat.emissiveColor.set(0.8, 0.42, 0.06); uwShell.scaling.setAll(0.1); } else { uwMat.emissiveColor.copyFrom(scene.fogColor); uwShell.scaling.setAll(1); }
        }
        if (Math.abs(uwK - was) < 1e-4 && (uwK < 1e-3 || uwK > 0.999)) return;
        curves.globalHue = lavaLook ? 34 : 192;
        curves.globalDensity = (lavaLook ? 38 : 16) * uwK;
        curves.globalSaturation = daySat() - nightEyes * (1 - uwK);
        clock.underwater = lavaLook ? 0 : uwK;
    };

    progress(0.2, PLANET.on ? "Rounding the planet…" : "Raising the island…");
    await nextFrame();
    const terrain = new Terrain(scene, q, SUN);
    void terrain.loadTextures();

    progress(0.35, "Filling the lagoon…");
    await nextFrame();
    const bedSeat = new Float64Array(3);
    const ocean = new Ocean(scene, {
        quality: q.tier,
        seabedAt: heightAt,
        drawnBed: (x, z) => (drawnGround(x, z, bedSeat) ? bedSeat[0] : heightAt(x, z)),
        ball: PLANET.on ? planetCurve : undefined,
        seabed: { minX: -TERRAIN_SIZE / 2, minZ: -TERRAIN_SIZE / 2, size: TERRAIN_SIZE },
        sunDirection: SUN,
        sunColor: new Color3(1, 0.86, 0.68).scale(5),
        env,
    });
    // the sea is one huge see-through mesh centred on the camera: sorted by distance it came last and was drawn over
    // everything see-through in front of it (torch flames, glass...). It goes right after the sky's layers instead.
    ocean.mesh.alphaIndex = 4;
    // pools: the sea's own water, a gentle swell of its own, over a tiled basin (its depth only colours it: a pool stays clear)
    {
        const white = RawTexture.CreateRTexture(new Uint8Array([255]), 1, 1, scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
        setPoolWater(ocean.makeLake("poolSea", POOL_VS, ["seeDepth"], [], (e) => {
            e.setTexture("lakeMask", white);
            e.setFloat4("lakeRect", -1e5, -1e5, 2e5, 0);
            e.setFloat("seeDepth", 0.75);
            e.setFloat("useRefl", 0);
            e.setColor3("shallowColor", new Color3(0.1, 0.66, 0.72));
            e.setColor3("deepColor", new Color3(0.02, 0.22, 0.38));
        }));
    }

    progress(0.5, "Planting palms…");
    await nextFrame();
    const spawn = findSpawn();
    const springSpots = planSprings(spawn);
    const sitePlan = planSites(spawn, springSpots);
    const vegetation = new Vegetation(scene, q, [{ x: spawn.x, z: spawn.z, r: 7 }, ...springSpots, ...sitePlan.map((p) => ({ x: p.x, z: p.z, r: p.r }))]);

    progress(0.8, "Waking the wind…");
    await nextFrame();
    let desertSurface: ((x: number, z: number) => number | null) | null = null;
    let poolAt: ((x: number, z: number) => number | null) | null = null;
    let desertRef: Desert | null = null;
    const player = new Player(spawn.x, spawn.z, spawn.yaw, vegetation.colliders);
    // (in the desert, the oasis pond is the only water)
    // (a pool's water first, wherever it is; in the desert, the oasis pond is the only other water)
    player.surfaceAt = (x, z) => poolAt?.(x, z) ?? (inDesert(x, z) ? (desertSurface?.(x, z) ?? -1e3) : ocean.surfaceAt(x, z));
    player.lakeAt = (x, z) => inDesert(x, z) || (poolAt?.(x, z) ?? null) !== null;
    ocean.bindPlayer(player);

    const camera = new UniversalCamera("cam", player.eye.clone(), scene);
    camera.inputs.clear();
    // (Castaway's 10 cm near plane: depth precision goes with it, and a closer one let the door plates and trims of the secret
    //  rooms, a centimetre or two apart, flicker on GPUs with a shallower depth buffer)
    camera.minZ = 0.1;
    camera.maxZ = 1600;
    camera.fov = (settings.fov * Math.PI) / 180;
    onSetting((k) => { if (k === 'fov') camera.fov = (settings.fov * Math.PI) / 180; });
    scene.activeCamera = camera;

    let started = false;

    /** warming up before Play (the world runs, the controls do not: see prewarm); warmed: done */

    let warming = false, warmed = false;
    /** the board with the tabs (Bag, Craft, Map, Chat, Multiplayer, Graphics): the menu in a headset and on every screen */
    let boardRef: VRPanel | null = null;
    const input = new Input(canvas, (locked) => {
        if (locked) { $("menu").classList.add("hidden"); $("hud").classList.remove("hidden"); }
        // (the mouse let go, Escape: the board opens on its Multiplayer tab, as the menu does in a headset)
        else if (input.enabled && !game.uiBlocking && !vrActive() && boardRef) { boardRef.flat = true; boardRef.open("menu"); }
        else if (input.enabled && !game.uiBlocking && !vrActive()) { $("menu").classList.remove("hidden"); $("hud").classList.add("hidden"); input.enabled = false; inGameMenu(); }
    });
    // (the shared environment's flat sun disc faced one way only and read as an ellipse: SkyDeco draws a round sun instead)
    sunMesh.setEnabled(false);
    const clock = new Atmosphere(scene, sun, skybox, env, ocean, null, q.name !== "high");
    // the far north: drift ice, icebergs, the Arctic (built only when you are up there)
    const arctic = new ArcticView(scene, () => clock.sunDir, () => clock.day, headset);
    const snowfall = new Snowfall(scene);
    // the ice wall far inland, its gate, the signs to it; and the Christmas village through the gate
    const northGate = new NorthGate(scene, arctic.bergMaterial);
    const xmas = new XmasVillage(scene, arctic.bergMaterial);
    xmas.night = () => Math.max(0, Math.min(1, 1 - clock.day * 1.4));
    xmas.say = (t) => game.hud.message(t);
    { const sm = scene.getMeshByName("arcticSnow"); if (sm) sm.metadata = { ...(sm.metadata ?? {}), keepUnderground: true }; }
    let xmasGoing = false;
    /** through the gate, into the village (or back out of it to the front of the gate) */
    const xmasGo = (into: boolean) => {
        if (xmasGoing) return;
        xmasGoing = true;
        game.hud.fade(true);
        setTimeout(() => {
            if (into) { xmas.enter(player); caves.hideWorld(true); }
            else {
                xmas.leave(player); caves.hideWorld(false);
                const k = 9;
                player.teleport(GATE.x - Math.cos(GATE_A) * k, heightAt(GATE.x - Math.cos(GATE_A) * k, GATE.z - Math.sin(GATE_A) * k), GATE.z - Math.sin(GATE_A) * k, GATE.yaw);
            }
            game.hud.fade(false); game.sfx.creak(); xmasGoing = false;
        }, 450);
    };
    // ---- Settings > Developer: flying and the time of day (no keys for them any more)
    let devStorm: (() => boolean) | null = null;
    const devTools = {
        storm: () => devStorm?.() ?? false,
        flying: () => (player.mode === "fly") !== input.flyToggle,
        fly: () => { input.flyToggle = !input.flyToggle; devLabel(); },
        time: (h: number) => { input.timeDelta += h; },
    };
    const devLabel = () => { $("dev-fly").textContent = `Flying: ${devTools.flying() ? "on" : "off"}`; };
    $("dev-fly").addEventListener("click", () => devTools.fly());
    $("dev-time-back").addEventListener("click", () => { devTools.time(-1); $("dev-note").textContent = "Time moved back an hour."; });
    $("dev-time-fwd").addEventListener("click", () => { devTools.time(1); $("dev-note").textContent = "Time moved on an hour."; });
    $("dev-storm").addEventListener("click", () => { $("dev-note").textContent = devTools.storm() ? "A sandstorm is blowing over the desert." : "No sandstorm now."; });
    $("settings-open").addEventListener("click", devLabel);
    if (headset) clock.beLean();
    else if (input.touch) clock.beSlowSky();
    if (params.has("hour")) clock.hour = parseFloat(params.get("hour")!);
    progress(0.82, "Washing the castaway ashore…");
    await nextFrame();
    const game = new Game({ scene, camera, player, vegetation, input, spawn, springSpots, shadows: q.shadows, clock });
    // (no sea inside a submarine's hull)
    ocean.holes = game.subs.holes;
    // (and none drawn over a raft's deck when a wave rises over the logs)
    ocean.boxes = game.boats.holes;
    // ruined huts and shipwrecks with chests, and the caves under the island
    const sites = new SurfaceSites(game.ugRoot as unknown as THREE.Scene, sitePlan, vegetation.colliders, q.shadows);
    game.under.sites = sites;
    const caves = new CaveView(scene, game, clock, q.shadows);
    // impostors, on every device: the far palms, jungle trees, bushes and islet palms as pictures, and the middle and far
    // grass as cards of clumps (render/impostor.ts), so the whole island stays in view. Baked a few seconds after loading,
    // so they never hold up the start. Settings > Graphics > Far trees switches them off.
    {
        // (PC on Medium and High: big pictures, trees from 190 / 140 m to 720 m. Phones, tablets, headsets and Low: small
        //  pictures and lighter grass cards, trees from where the 3D ones stopped to 450 m)
        const full = !headset && !input.touch && (q.tier === "high" || q.tier === "medium");
        const apply = () => void vegetation.setImpostors(getPref("castaway.impostors") !== "0",
            full ? (q.tier === "high" ? 190 : 140) : q.treeCull, full ? 720 : 450, full ? (q.tier === "high" ? 128 : 96) : 64, !full);
        setTimeout(apply, full ? 3000 : 6000);
        const box = document.getElementById("g-imp") as HTMLInputElement | null;
        if (box) {
            box.checked = getPref("castaway.impostors") !== "0";
            box.addEventListener("change", () => { setPref("castaway.impostors", box.checked ? "1" : "0"); apply(); });
        }
    }
    // first steps for a new player (a card on the HUD; gone once done or closed)
    const goals = new Goals({
        count: (id) => game.inv.count(id as never),
        built: (...kinds) => game.structures.list.some((s) => kinds.includes(s.kind)),
        afloat: () => game.boats.list.length > 0 || game.inv.count("raft") + game.inv.count("boat") > 0,
        farm: () => [...game.farm.beds.values()].some((b) => b.crop >= 0 && !game.farm.theirs?.(b.i + 0.5, b.j + 0.5)),
        touch: input.touch,
    });
    goals.onDone = (title, last) => { game.sfx.craft(); game.hud.message(last ? `You know the ropes now. The ${land()}, and the sea, are yours!` : `Done: ${title}`); };
    // the ice grottos: a hole in the foot of some big bergs, under the water; a treasure chest inside
    const grottos = new IceGrottos(scene, arctic.bergMaterial, game.natureRoot as unknown as THREE.Object3D, game.deepSea);
    grottos.say = (t) => game.hud.message(t);
    (window as unknown as { grottos: IceGrottos }).grottos = grottos;
    let grottoGoing = false;
    const grottoGo = (g: Grotto | null) => {
        if (grottoGoing) return;
        grottoGoing = true;
        game.hud.fade(true);
        setTimeout(() => { if (g) grottos.enter(g, player); else grottos.leave(player); game.hud.fade(false); game.sfx.splash(0.6); grottoGoing = false; }, 400);
    };
    // the mountain stream and its waterfall (the new island only)
    // the sea floor: rocks, kelp, seagrass, corals and shells (only near the sea; nothing of it exists inland)
    const seabed = new Seabed(scene, clock, q);
    const waterfall = CLASSIC ? null : new Waterfall(scene, game.natureRoot, clock, q.name === "low");
    // the sea's own surface for things far out (whales, ships, dolphins)
    SEA.surface = (x, z) => ocean.surfaceAt(x, z);
    const dolphins = new Dolphins(game.natureRoot, (x, z) => ocean.surfaceAt(x, z));
    if (params.has("nodolphins")) dolphins.enabled = false;
    if (params.has("dolphintest")) { dolphins.wait = 1; dolphins.rate = 0.08; }
    // the secret room behind the odd door in the hut, and the skydive from its cloud door
    progress(0.85, "Hiding the secret room…");
    await nextFrame();
    const sky = new SkyRoom(game.natureRoot as unknown as THREE.Scene);
    let skyHidden = false;
    game.under.sky = sky;
    sky.muted = () => game.sfx.muted;
    const dive = new Skydive(game.natureRoot as unknown as THREE.Scene);
    game.dive = dive;
    dive.say = (t) => game.hud.message(t);
    dive.wind = (v) => game.sfx.setWind(v);
    dive.onChute = () => game.sfx.boing(0.25);
    sky.skydiving = () => dive.active;
    sky.onDoorOpen = () => { game.sfx.creak(); game.sfx.setWind(0.5); game.hud.message("The door swings open onto the open sky..."); };
    sky.onJump = () => { sky.depart(); dive.start(player, spawn.x, spawn.z, Math.PI); };
    { const e = sites.doorExit(); sky.exitTo = { x: e.x, y: heightAt(e.x, e.z), z: e.z, yaw: e.yaw }; }
    // the airstrip island (through the secret room's west door): cars, balloons and the spiral tower
    const air = new Airstrip(game.natureRoot as unknown as THREE.Scene, q.shadows, q.name === "low" ? 0 : 1);
    game.under.air = air;
    air.sfx = { engine: (v) => game.sfx.engine(v), boing: (v) => game.sfx.boing(v), crash: (v) => game.sfx.crash(v) };
    const carCam = new THREE.PerspectiveCamera();
    // the cat house (the paw-print door): everyone who goes through it is a cat
    const camProxy = { set near(v: number) { camera.minZ = v; }, get near() { return camera.minZ; }, updateProjectionMatrix() { /* (Babylon reads minZ every frame) */ } };
    const cat = new CatHome(game.natureRoot as unknown as THREE.Scene, q.shadows, camProxy as unknown as THREE.PerspectiveCamera);
    game.under.cat = cat;
    // the cat's own paws in front of the camera: a three.js rig that follows the Babylon camera, drawn by its own mirror
    const pawHolder = new THREE.Scene(), pawRig = new THREE.Group();
    pawRig.matrixAutoUpdate = false;
    pawHolder.add(pawRig);
    let paws = new FPPaws(PLAYER_COATS[0], q.shadows);
    pawRig.add(paws.root);
    const pawMirror = new ThreeMirror(scene, pawHolder, null, false, { tag: { keepUnderground: true } });
    const catMode = (on: boolean) => {
        pawRig.remove(paws.root);
        paws = new FPPaws(PLAYER_COATS[game.netId % PLAYER_COATS.length], q.shadows);
        pawRig.add(paws.root);
        paws.root.visible = on && !vrActive();
    };
    game.under.onCat = catMode;
    // other players carrying a torch light the ground round them too
    game.structures.remoteTorches = () => {
        const out: { id: number; x: number; y: number; z: number }[] = [];
        if (sync) for (const a of sync.avatars.positions) { const st = sync.session.states.get(a.id); if (st?.item === "torch") out.push({ id: a.id, x: a.x, y: a.y + 1.55, z: a.z }); }
        return out;
    };
    progress(0.87, "Stocking the shop and the museum…");
    await nextFrame();
    // ---- Banana or Salmon: the narrator and the co-op campaign behind the yellow door in the secret room
    const narrator = new Narrator();
    narrator.ctx = () => game.sfx.context; narrator.duck = (k) => game.sfx.setDuck(k); narrator.muted = () => game.sfx.muted;
    const camp = new Campaign(game.natureRoot as unknown as THREE.Scene, narrator, game.sfx, player); game.under.camp = camp;
    camp.addMission(new Shop(game.natureRoot as unknown as THREE.Scene)); camp.addMission(new Museum(game.natureRoot as unknown as THREE.Scene));
    // the gorilla's own arms ride on the camera, like the cat's paws
    const fpGor = new FPGorilla(); fpGor.root.visible = false; pawRig.add(fpGor.root);
    // the narrator is a mosquito that flies around you (its voice comes from where it is)
    const mozzie = new Mosquito(game.natureRoot as unknown as THREE.Scene);
    mozzie.group.userData.babylonTag = { keepUnderground: true };
    narrator.source = () => (mozzie.group.visible ? mozzie.pos : null);
    mozzie.clamp = (p) => {
        const sp = player.cave as any; if (!sp?.push) return;
        const o = { x: 0, z: 0, nx: 0, nz: 0 };
        sp.push(p.x - sp.ox, p.z - sp.oz, 0.08, p.y - sp.oy, 0.05, o); p.x = o.x + sp.ox; p.z = o.z + sp.oz;
        p.y = Math.max(p.y, sp.floor(p.x, p.z, p.y) + 0.1); p.y = Math.min(p.y, sp.ceiling(p.x, p.z, p.y) - 0.1);
    };
    // the WebAudio listener follows the Babylon camera (through a three.js stand-in)
    const earCam = new THREE.PerspectiveCamera(); earCam.matrixAutoUpdate = false;
    const eyeT = new THREE.Vector3();
    camp.send = (e) => sync?.session.sendEvent(e);
    camp.myId = () => sync?.session.myId ?? 0;
    camp.owner = () => !sync || sync.session.isHost;
    camp.others = () => {
        const out: { id: number; name: string; x: number; y: number; z: number; yaw: number; flags: number; hand: THREE.Vector3 | null }[] = [];
        if (sync) for (const a of sync.avatars.positions) {
            const st = sync.session.states.get(a.id); if (!st) continue;
            const r = st.v && st.v.r ? st.v.r : null;
            out.push({ id: a.id, name: a.name, x: a.x, y: a.y, z: a.z, yaw: st.yaw, flags: st.flags, hand: r ? new THREE.Vector3(a.x + r[0], a.y + r[1], a.z + r[2]) : null });
        }
        return out;
    };
    camp.say = (t) => game.hud.message(t);
    camp.fade = (on, text) => game.hud.fade(on, text ?? "");
    camp.haptic = (v) => game.vr.haptic?.(v);
    camp.inVR = () => vrActive();
    camp.carryAt = (out) => {
        if (vrMode?.handPos(out)) return;
        const d = player.look, dy = Math.max(-0.4, Math.min(0.4, d.y));
        if (camp.species === "c") out.set(player.pos.x + d.x * 0.3, player.pos.y + 0.05, player.pos.z + d.z * 0.3);
        else out.set(player.eye.x + d.x * 0.85, player.eye.y - 0.55 + dy * 0.5, player.eye.z + d.z * 0.85);
    };
    camp.onEmote = () => { game.swings++; if (camp.species === "c") paws.swing(); };
    camp.onBeat = () => fpGor.thump();
    camp.onBody = (sp) => {
        player.body = sp === "g" ? GORILLA : sp === "c" ? CAT : HUMAN; player.climbing = false;
        camera.minZ = sp === "c" ? 0.04 : 0.1;
        catMode(sp === "c");
        fpGor.root.visible = sp === "g" && !vrActive();
        vrMode?.setGorilla(sp === "g");
    };
    progress(0.89, "Tuning the monitors…");
    await nextFrame();
    // Locations, Locations: the monitor room (the levels themselves come with the baked map data)
    const locs = new LocationsRoom(game.natureRoot as unknown as THREE.Scene); game.under.locs = locs;
    locs.say = (t) => game.hud.message(t);
    game.under.onLocs = () => narrator.say("loc_choose", { interrupt: true });
    // each real place is built the first time somebody goes there; while you are in one the island is switched off
    const towns = LOCATIONS.map((l, i) => (l.status === "ready" ? new Town(game.natureRoot as unknown as THREE.Scene, l, i, q.shadows, q.name === "low") : null));
    for (const t of towns) if (t) { t.group.userData.babylonTag = { town: true }; t.sfx = { chirp: (v) => game.sfx.chirp(v), cricket: (v) => game.sfx.cricket(v), setHum: (v) => game.sfx.setHum(v) }; }
    locs.onVisit = (_l, i) => {
        const t = towns[i]; if (!t) return;
        narrator.stop(); game.hud.fade(true, LOCATIONS[i].name);
        setTimeout(() => { locs.leave(player); t.enter(player); game.under.town = t; caves.hideWorld(true); game.hud.fade(false); game.sfx.creak(); }, 450);
    };
    game.under.onTownExit = () => {
        const t = game.under.town; if (!t) return;
        t.leave(player); game.under.town = null; caves.hideWorld(false); locs.enter(player, t.index);
    };
    /** which special place a player is in, from their state flags ('' = none of these) */
    const placeOf = (f: number) => (f & 131072 ? `L${(f >> 18) & 15}` : f & 65536 ? "R" : "");
    /** a campaign cat (not the cat house) */
    const campCat = () => camp.active && (camp.flags & 32768) !== 0;
    let mouseSend = 0;
    // Hideaway Isle (hide and seek, the green door) and the Chamber of Tiles (the copper door)
    const hide = new HideIsle(game.natureRoot as unknown as THREE.Scene, q.shadows);
    game.under.hide = hide;
    hide.say = (t) => game.hud.message(t);
    hide.myId = () => sync?.session.myId ?? 0;
    hide.send = (e) => sync?.session.sendEvent(e);
    hide.others = () => {
        const out: { id: number; name: string; x: number; y: number; z: number; flags: number }[] = [];
        if (sync) for (const a of sync.avatars.positions) { const st = sync.session.states.get(a.id); if (st) out.push({ id: a.id, name: a.name, x: a.x, y: a.y, z: a.z, flags: st.flags }); }
        return out;
    };
    const trial = new TileTrial(game.natureRoot as unknown as THREE.Scene);
    game.under.trial = trial;
    // The Desert (the sand door in the secret room): dunes that keep your footprints round an oasis, far off at z ~ 20 km
    desertSurface = (x, z) => desert.surface(x, z);
    const desert = new Desert(scene, headset || q.name === "low", vegetation.colliders, () => sun.direction, ocean);
    game.under.desert = desert;
    desertRef = desert;
    // the desert's sandstorms: the host says when; out in one you see a few metres and wade against it; a building shelters you
    const storm = new Sandstorm(scene, headset || q.name === "low");
    desert.storm = storm;
    storm.onChange = (on, left) => sync?.session.sendEvent({ k: "sz", on: on ? 1 : 0, l: +left.toFixed(2) });
    storm.onTurn = (on) => { if (desert.active) game.hud.message(on ? "A sandstorm is blowing in! Get inside a building." : "The sandstorm has passed."); };
    let stormWind = 0;
    // the sand worms: far out in the dunes now and then one bursts out ahead of you and dives back in further on
    const worm = new SandWorm(scene);
    desert.worm = worm;
    worm.onStart = (w) => sync?.session.sendEvent({ k: "sw", ax: Math.round(w.ax), az: Math.round(w.az), bx: Math.round(w.bx), bz: Math.round(w.bz), h: +w.h.toFixed(1) });
    worm.sfx = { rumble: (d, v) => game.sfx.rumble(d, v), roar: (v) => game.sfx.roar(v), dive: (v) => game.sfx.sandDive(v) };
    worm.shake = (k) => { if (k > 0.02) { player.shake(k); game.vr.haptic?.(Math.min(1, k)); } };
    // (Settings > Developer: start or stop one now; the host's word, as always)
    devStorm = () => {
        if (sync && !sync.session.isHost) { game.hud.message("Only the host can call up a sandstorm"); return storm.on; }
        const on = !storm.on; storm.remote(on, on ? 22 : 0); storm.onChange?.(on, storm.left);
        return on;
    };
    poolAt = (x, z) => game.building.poolWater(x, z);
    game.sand = desert;
    // (digging under a palm or a rock: it settles with the sand)
    desert.works.onGround = (x0, z0, x1, z1) => { vegetation.reseat(x0, z0, x1, z1); desert.groundDug(x0, z0, x1, z1); };
    // every dawn the ground near water greens: the host says when, so everybody's green is the same
    desert.onDawn = () => { if (!sync || sync.session.isHost) { desert.green(); sync?.session.sendEvent({ k: "sg" }); } };
    desert.onGreened = () => { if (desert.active) game.hud.message("The sand by the water has turned green overnight. Saplings will take there now."); };
    // Floris Lava (the red door): climb out of a volcano before the lava gets you, then fly away as it blows
    const lava = new Volcano(scene);
    game.under.lava = lava;
    lava.placeBoard(LAVA_BOARD.x, LAVA_BOARD.y, LAVA_BOARD.z, LAVA_BOARD.ry);
    lava.say = (t) => game.hud.message(t);
    lava.myId = () => sync?.session.myId ?? 0;
    lava.myName = () => sync?.session.name || "You";
    lava.send = (e) => sync?.session.sendEvent(e);
    lava.others = () => hide.others();
    lava.sfx = {
        press: () => game.sfx.tilePress(), geyser: (d) => game.sfx.geyser(d), blub: (v) => game.sfx.blub(v), rumble: (d, v) => game.sfx.rumble(d, v),
        eruption: () => game.sfx.eruption(), rotor: (v, r) => game.sfx.setRotor(v, r), burn: () => { game.sfx.death(); game.sfx.sizzle(1); }, win: () => game.sfx.tileWin(), tick: () => game.sfx.tileTick(false),
    };
    lava.shake = (k) => { player.shake(k); game.vr.haptic?.(Math.min(1, k)); };
    {
        // (a red flash when the lava gets you)
        const fl = document.createElement("div");
        fl.style.cssText = "position:fixed;inset:0;background:radial-gradient(ellipse at center, rgba(255,120,30,0.35), rgba(160,20,0,0.85));opacity:0;pointer-events:none;z-index:4;transition:opacity 1.2s ease-out";
        document.body.appendChild(fl);
        lava.flash = (k) => { fl.style.transition = "none"; fl.style.opacity = String(Math.min(1, k)); requestAnimationFrame(() => { fl.style.transition = "opacity 1.6s ease-out"; fl.style.opacity = "0"; }); };
    }
    lava.goHome = () => { lava.leave(player); sky.enter(player, "lava"); };
    trial.say = (t) => game.hud.message(t);
    trial.myId = () => sync?.session.myId ?? 0;
    trial.myName = () => sync?.session.name || "You";
    trial.send = (e) => sync?.session.sendEvent(e);
    trial.others = () => hide.others();
    trial.die = () => { game.stats.hurt(9999, "fall"); if (game.stats.dead) { game.stats.deathCause = "You fell into the pit."; return true; } return false; };
    trial.sfx = { tick: (f: boolean) => game.sfx.tileTick(f), go: () => game.sfx.tileGo(), seal: () => game.sfx.tileSeal(), drop: () => game.sfx.tileDrop(), fall: () => game.sfx.tileFall(), win: () => game.sfx.tileWin(), lose: () => game.sfx.tileLose(), press: () => game.sfx.tilePress(), crack: () => game.sfx.tileCrack() };
    cat.onSqueak = () => game.sfx.meow(0.35);
    cat.onCatch = () => { game.hud.message(`You caught the mouse! (${cat.caught})`); sync?.session.sendEvent({ k: "mc", n: sync.session.name }); };
    cat.onBonk = (id) => {
        game.sfx.meow(0.35); game.vr.haptic?.(0.7);
        if (id !== null && id !== (sync?.session.myId ?? 0)) sync?.session.sendEvent({ k: "mh", t: id, n: sync.session.name });
        else game.hud.message("Bonk!");
    };
    game.onPounce = () => paws.swing();
    game.onMeow = () => { sync?.session.sendEvent({ k: "mw", x: +player.pos.x.toFixed(1), z: +player.pos.z.toFixed(1) }); };
    progress(0.9, "Waking the cats…");
    await nextFrame();
    // the island's cats
    const cats = params.has("nocats") ? null : new Cats(game.natureRoot, vegetation.colliders, q.shadows, () => game.fauna.animals);
    if (cats) {
        cats.onMeow = (v) => game.sfx.meow(v);
        cats.beds = () => game.structures.list.filter((s) => s.kind === "cat_bed");
    }
    // showers and storms
    const weather = new Weather(scene, q.name, clock, ocean);
    // the giant wave at the end of a trip too far out (world/boat.ts moves it; this draws it)
    const bigWave = new BigWave(scene);
    game.weather = weather;
    weather.onLightning = (d) => { setTimeout(() => game.sfx.thunder(d), (d / 343) * 1000); };
    if (params.has("weather")) {
        const k = ["clear", "rain", "storm"].indexOf(params.get("weather")!) as 0 | 1 | 2;
        if (k >= 0) {
            weather.set(k, 1e6);
            if (params.has("instant")) { weather.overcast = [0, 0.72, 1][k]; weather.rain = [0, 0.55, 1][k]; weather.wind = [1, 1.9, 4.2][k]; weather.rough = [0, 0.25, 1][k]; weather.wet = k ? 1 : 0; weather.apply(); }
        }
    }
    game.farm.onGround = (x0, z0, x1, z1) => vegetation.regrow(x0, z0, x1, z1);
    game.building.onTerrain = (x0, z0, x1, z1) => {
        terrain.refresh(x0, z0, x1, z1);
        game.farm.tidy();
        vegetation.reseat(x0, z0, x1, z1);
        desertRef?.terrainChanged(x0, z0, x1, z1);
        game.resources.pickups.reseat(x0, z0, x1, z1, game.building.ground);
        game.structures.reseat(x0, z0, x1, z1, game.building.ground);
        vegetation.update(player.pos.x, player.pos.z, true);
    };
    for (const p of game.building.pieces) if (p.cut) { const b = cutBounds(p.cut); terrain.refresh(b.x0, b.z0, b.x1, b.z1); }
    vegetation.update(spawn.x, spawn.z, true);

    // ---- shadows follow the set of casters (trees felled, pieces built)
    let casterCount = -1, casterEpoch = -1;
    const syncCasters = () => {
        if (!q.shadows || (casterCount === shadowCasters.size && casterEpoch === shadowEpoch.n)) return;
        casterCount = shadowCasters.size; casterEpoch = shadowEpoch.n;
        const list = shadows.getShadowMap()!.renderList!;
        list.length = 0;
        for (const m of shadowCasters) list.push(m as Mesh);
    };

    // ---- the sea mirrors the island, the trees, the clouds, the moon and the stars (medium and high quality; off in a headset)
    const gfxNow = { reflect: q.reflect };
    // (only what matters for it, in its lighter shapes, and only every second or third frame: island/seaMirror.ts)
    const seaRefl = headset ? null : ocean.enableReflection(q.name === "high" ? 0.5 : 0.25, q.name === "high" ? 2 : 3, q.name === "high" ? 0.02 : 0.03, (m) => {
        const n = m.name;
        if (/^(grass|flower|crop_|soil|fern|bigLeaf|pebbles|stump|trunkShadow|dryFronds|pickup_|sea_|rain)/.test(n) || n === "oasisLake" || n === "seaShafts" || n === "seaSnow" || n === "fallsPool" || n === "falls") return true;
        // (you are in it too: the mirror-only copy of you, not the head-less one you see your legs with)
        const md = m.metadata as { viewModel?: boolean; fpBody?: boolean } | null;
        return !!md?.viewModel || !!md?.fpBody;
    });
    if (seaRefl) { seaRefl.onPass = planetMirror; terrain.coarse(4); seaRefl.setGround(terrain.mesh); }
    let seaReflOn = !!seaRefl;
    // ---- a soft glow round the deep sea life's lights (flat screens only, and only down in the dark: off, it costs nothing)
    let glow: GlowLayer | null = null, glowScan = 0;
    const glowMeshes = new Set<AbstractMesh>();
    const deepGlow = (deep: number) => {
        const want = !headset && !params.has("noglow") && deep > 0.12;
        if (want && !glow) {
            glow = new GlowLayer("deepGlow", scene, { mainTextureRatio: 0.5, blurKernelSize: 48, camera });
            // (each light's glow fades with it: its colour times how faded in it is)
            glow.customEmissiveColorSelector = (m, _s, mat, out) => {
                // (a submarine's hull: drawn black, so no glow shows through it)
                if (!(m.metadata as { deepGlow?: boolean } | null)?.deepGlow || !(mat instanceof StandardMaterial)) { out.set(0, 0, 0, 1); return; }
                const sm = mat, a = sm.alpha;
                out.set(sm.emissiveColor.r * a, sm.emissiveColor.g * a, sm.emissiveColor.b * a, 1);
            };
        }
        if (!glow) return;
        // (only the sea life's own glowing parts, the unlit ones the mirror draws for it, and the subs' solid hulls to hide them)
        if (want && --glowScan <= 0) {
            glowScan = 60;
            for (const m of scene.meshes) {
                const md = m.metadata as { deepGlow?: boolean; glowBlock?: boolean } | null;
                if (glowMeshes.has(m) || !m.material) continue;
                const lightPart = md?.deepGlow && m.material instanceof StandardMaterial, blocker = md?.glowBlock && !m.material.needAlphaBlending() && m.material.alpha >= 1;
                if (!lightPart && !blocker) continue;
                glowMeshes.add(m); glow.addIncludedOnlyMesh(m as Mesh);
            }
        }
        glow.intensity = 1.2 * Math.min(1, (deep - 0.12) / 0.3);
        glow.isEnabled = want && glowMeshes.size > 0;
    };

    // ---- post processing (flat screens; the headset gets a lighter chain)
    // (none in a headset: each eye would be drawn to a texture and copied again. The tone mapping, colour grading and the
    //  comfort vignette are worked out in the materials themselves instead)
    // TAA (temporal anti-aliasing, flat screens): each frame is drawn from a slightly shifted point inside the pixel and
    // blended with the frames before, moved by how each pixel moved (the prepass's motion vectors; the material plugins
    // that move vertices put theirs right, render/velocity.ts). Far grass, fronds and the far trees' pictures stop
    // shimmering as you walk, which no single-frame smoothing can do. It runs first, on the scene's own colours, before
    // bloom and the tone mapping; so it is made before the main chain, and the chain is attached again after it whenever
    // it is switched back on (a pipeline switched on goes to the end of the camera's list).
    // TAA is switched off: on real GPUs it made grass and trees flicker in colour while moving and cost a whole extra
    // geometry pass (the prepass for motion vectors). Kept wired up behind TAA_ON for a later attempt.
    const TAA_ON = false as boolean;
    const taa = headset || SAFE || !TAA_ON ? null : new TAARenderingPipeline("taa", scene, [camera]);
    if (taa && !taa.isSupported) { taa.dispose(); }
    const taaOk = !!taa && taa.isSupported;
    if (taa && taaOk) {
        taa.samples = 8;
        // (how much of each new frame goes in: Babylon's 0.05 kept so much of the past that thin grass washed out to a green
        // haze, worst on a phone's smaller screen; 0.15 to 0.2 still smooths the edges and steadies the shimmer)
        taa.factor = input.touch ? 0.2 : 0.15;
        taa.disableOnCameraMove = false;
        taa.reprojectHistory = true;
        // (the history kept within the colours round each pixel this frame: no ghost trails behind things that move by
        // themselves, like the sea, which writes no motion of its own)
        taa.clampHistory = true;
        taa.isEnabled = false;
        // (your own hands and what they hold move with the camera: no motion on the screen, which their materials are told,
        // render/velocity.ts; else their edges trailed a pale rim as you turned)
        let n = 0;
        const still = new WeakSet<Material>();
        scene.onBeforeRenderObservable.add(() => {
            if (++n % 30 || !taa.isEnabled) return;
            for (const m of scene.meshes) {
                const mat = m.material;
                if (!mat || still.has(mat) || !(m.metadata as { viewModel?: boolean } | null)?.viewModel) continue;
                still.add(mat);
                if (mat instanceof PBRMaterial || mat instanceof StandardMaterial) new ScreenStillPlugin(mat);
            }
        });
    }
    const pipeline = headset ? null : new DefaultRenderingPipeline("castawayPipeline", true, scene, [camera]);
    // the camera's lens (render/lens.ts): aperture and focus, exposure, the sun's flare; first in the chain, on the scene's own light
    const lens = pipeline && !SAFE ? new CameraLens(scene, camera) : null;
    // smoothing the edges (Graphics tab): multisampling for the geometry's edges, FXAA for what it cannot reach (the
    // cut-out edges of grass and leaves), or both; or TAA. (4 samples: 8 of them, of a picture this deep in colour, was half a gigabyte of memory on a 4K screen, for
    // edges FXAA has already smoothed)
    function setAA(aa: Antialias) {
        if (!pipeline) return;
        if (SAFE) aa = "off";
        if (aa === "taa" && !taaOk) aa = "fxaa";
        const most = engine.getCaps().maxMSAASamples || 4;
        pipeline.samples = aa === "max" || aa === "msaa" ? Math.min(4, most) : 1;
        if (lens) lens.samples = pipeline.samples;
        pipeline.fxaaEnabled = aa === "fxaa" || aa === "max";
        if (taa && taaOk && taa.isEnabled !== (aa === "taa")) {
            const pm = scene.postProcessRenderPipelineManager;
            taa.isEnabled = aa === "taa";
            // (keep TAA first: the main chain and the ambient occlusion go back on after it)
            if (aa === "taa") for (const name of ["castawayPipeline", "ssao"]) {
                if (!pm.supportedPipelines.some((p) => p._name === name)) continue;
                pm.detachCamerasFromRenderPipeline(name, camera);
                pm.attachCamerasToRenderPipeline(name, camera);
            }
        }
    }
    if (pipeline) {
        setAA(q.aa);
        pipeline.bloomEnabled = q.bloom;
        pipeline.bloomThreshold = 1.7;
        pipeline.bloomWeight = 0.3;
        pipeline.bloomKernel = 64;
        // (a touch of sharpening on high, gentler with the edges smoothed: sharpening brings the jaggies back)
        pipeline.sharpenEnabled = q.name === "high";
        if (pipeline.sharpenEnabled) pipeline.sharpen.edgeAmount = q.aa === "max" || q.aa === "taa" ? 0.1 : 0.2;
        pipeline.imageProcessing.vignetteEnabled = true;
        pipeline.imageProcessing.vignetteWeight = 0.9;
    } else {
        // (the vignette stays on, weight 0 until the comfort vignette needs it: switching it would rebuild every shader)
        scene.imageProcessingConfiguration.vignetteEnabled = true;
        scene.imageProcessingConfiguration.vignetteWeight = 0;
    }
    let ssao: SSAO2RenderingPipeline | null = null;
    const setAO = (on: boolean) => {
        if (on && !ssao && !headset && !params.has("nossao")) {
            // (its depth and normals are for the picture on the screen only. Babylon also drew them for every other render
            //  target, the sea's mirror and the far trees' pictures among them, into three more textures each that stayed)
            const plain = (t: unknown) => { if (t instanceof RenderTargetTexture) t.noPrePassRenderer = true; };
            scene.textures.forEach(plain);
            scene.onNewTextureAddedObservable.add(plain);
            ssao = new SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.5, blurRatio: params.has("blur1") ? 1 : 0.5 }, [camera]);
            ssao.radius = 1.6;
            ssao.totalStrength = 1.0;
            ssao.samples = 16;
            ssao.maxZ = 120;
            return;
        }
        if (!ssao) return;
        const pm = scene.postProcessRenderPipelineManager;
        if (on) pm.attachCamerasToRenderPipeline("ssao", camera); else pm.detachCamerasFromRenderPipeline("ssao", camera);
    };
    setAO(q.ao);
    lens?.set(q.lens);
    if (lens) {
        const LOW = new Color3(1, 0.62, 0.34), HIGH = new Color3(1, 0.95, 0.86);
        scene.onBeforeCameraRenderObservable.add((c) => {
            if (c !== camera || !lens.on) return;
            const s = clock.sunDir, L = lens.light, out = !player.cave && !game.under.active, dip = planetDip();
            // (round a planet the sky is let down to its horizon, the sun with it)
            const y = Math.max(-1, Math.min(1, s.y * (1 + dip) - dip)), k = Math.sqrt(1 - y * y) / Math.max(1e-4, Math.hypot(s.x, s.z));
            L.sun.set(s.x * k, y, s.z * k);
            const up = Math.max(0, Math.min(1, s.y * 2.4));
            L.r = 1; L.g = LOW.g + (HIGH.g - LOW.g) * up; L.b = LOW.b + (HIGH.b - LOW.b) * up;
            L.flare = out && !player.underwater && s.y > -0.03 ? 1 - Math.min(1, clock.overcast * 1.3) : 0;
            // (thickest early and late, when the light comes in low through damp air)
            L.beams = L.flare * (0.75 + 1.5 * Math.max(0, 1 - Math.abs(s.y) * 1.5));
            L.follow = out && !player.underwater ? clock.day : 0;
            lens.update();
        });
    }
    // ---- graphics changes in the middle of a game: what can be switched on the spot is; the rest needs the island rebuilt
    {
        let cur = { ...q };
        liveGfx = (nq) => {
            const rebuild = nq.name !== cur.name || nq.terrainSegments !== cur.terrainSegments || nq.bushes !== cur.bushes || nq.grass !== cur.grass
                || nq.treeCull !== cur.treeCull || nq.palmDetail !== cur.palmDetail || nq.grassTier !== cur.grassTier || (nq.shadows && !q.shadows);
            if (rebuild) return false;
            if (nq.scale !== cur.scale) { pace.reset(levelOf(nq), nq.scale !== 1); engine.resize(); }
            if (pipeline) pipeline.bloomEnabled = nq.bloom;
            if (nq.aa !== cur.aa) { setAA(nq.aa); if (pipeline?.sharpenEnabled) pipeline.sharpen.edgeAmount = nq.aa === "max" || nq.aa === "taa" ? 0.1 : 0.2; }
            if (nq.ao !== cur.ao) setAO(nq.ao);
            if (nq.lens !== cur.lens) lens?.set(nq.lens);
            gfxNow.reflect = nq.reflect;
            if (nq.shadows !== cur.shadows) sun.shadowEnabled = nq.shadows;
            cur = { ...nq };
            return true;
        };
    }

    // ---- the board: one menu for every device
    const board = new VRPanel(scene, game);
    boardRef = board;
    board.flat = true;
    game.hud.boardMode = true;
    game.menuBoard = (tab) => { board.flat = true; board.toggle(tab); };
    // (the mouse wheel scrolls the crafting list while the board is up on a screen)
    window.addEventListener("wheel", (e) => { if (board.flat && game.hud.inventoryOpen) board.scroll(Math.sign(e.deltaY), 0.12); }, { passive: true });
    {
        // (while it is up on a screen, the HUD and the touch controls step aside)
        const st = document.createElement("style");
        st.textContent = "body.board-open #hud{visibility:hidden}";
        document.head.appendChild(st);
    }
    progress(0.91, "Looking for a headset…");
    await nextFrame();
    // ---- VR
    let xr: WebXRDefaultExperience | null = null;
    let levelT = 0, lastLevel = "";
    let vrMode: import("./vr/vr").CastawayVR | null = null;
    const vrActive = () => !!vrMode?.active;
    if (navigator.xr && (await navigator.xr.isSessionSupported("immersive-vr").catch(() => false))) {
        try {
            // (a headset draws a little under its recommended resolution: about a third fewer pixels, hardly softer)
            // (no controller models: you see your own hands, vr/vr.ts)
            xr = await (await import("./vr/xrParts")).startXR(scene, { disableDefaultUI: true, disableTeleportation: true, optionalFeatures: true, inputOptions: { doNotLoadControllerMeshes: true }, outputCanvasOptions: { canvasOptions: { framebufferScaleFactor: headset ? 0.8 : 1 } } });
            // the pointer you aim at the menus with: bright red, and a red dot where it lands (the grey one was hard to see)
            {
                const ps = xr.pointerSelection;
                if (ps) {
                    ps.laserPointerDefaultColor = new Color3(1, 0.08, 0.05); ps.laserPointerPickedColor = new Color3(1, 0.35, 0.25);
                    ps.selectionMeshDefaultColor = new Color3(1, 0.1, 0.05); ps.selectionMeshPickedColor = new Color3(1, 0.4, 0.3);
                    ps.displayLaserPointer = true; ps.displaySelectionMesh = true;
                    // (the laser and its dot draw after the menu board, which has its own pass so walls never hide it:
                    //  otherwise the board covered them. Pass 2 keeps the depth of what came before, so the dot sits on the board)
                    scene.setRenderingAutoClearDepthStencil(2, false, false, false);
                    scene.onNewMeshAddedObservable.add((m) => { if (m.name === "laserPointer" || m.name === "gazeTracker") m.renderingGroupId = 2; });
                }
            }
            const { CastawayVR } = await import("./vr/vr");
            vrMode = new CastawayVR(scene, xr, game, player, input, pipeline, board);
            vrMode.elbows = () => mirrorAv?.fpElbows ?? null;
            // (out of VR in a headset, with its own button or ours: the menu, whose Resume goes back in)
            let inside = false;
            xr.baseExperience.onStateChangedObservable.add((st) => {
                if (st === WebXRState.IN_XR) inside = true;
                else if (st === WebXRState.NOT_IN_XR && inside) { inside = false; if (headset && started && !leaving) openMainMenu(); }
            });
        } catch (e) {
            console.warn("VR unavailable", e);
        }
    }

    /** draws your reflection in the sky room's mirror (the room's avatars when in a room, a private set when solo) */
    let mirrorAv: Avatars | null = null;
    // ---- frame loop
    let last = performance.now();
    // ---- the flat-screen camera's orientation: rebuilt from where you look (yaw, then pitch) and nothing else, just before
    //      every frame is drawn, so it can never pick up a roll (the horizon always level). The headset's camera is its own.
    const lookQ = new Quaternion(), upY = new Vector3(0, 1, 0);
    const flatLook = () => {
        if (!Number.isFinite(player.pitch)) player.pitch = 0;
        if (!Number.isFinite(player.yaw)) player.yaw = 0;
        player.pitch = Math.max(-1.52, Math.min(1.52, player.pitch));
        const sr = player.shakeRot;
        Quaternion.RotationYawPitchRollToRef(player.yaw + sr.y, player.pitch + sr.x, Math.max(-0.03, Math.min(0.03, sr.z)), lookQ);
        if (!camera.rotationQuaternion) camera.rotationQuaternion = lookQ.clone(); else camera.rotationQuaternion.copyFrom(lookQ);
        camera.rotation.set(0, 0, 0);
        camera.cameraRotation.set(0, 0);
        if (!camera.upVector.equals(upY)) camera.upVector.copyFrom(upY);
    };
    scene.onBeforeCameraRenderObservable.add((cam) => {
        if (cam === camera && started && !vrActive() && !air.driving) flatLook();
    });
    scene.onBeforeRenderObservable.add(() => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        // (also while warming up, before Play: the world runs round you, controls off, so that everything is built and
        //  compiled before you can move: see prewarm)
        if (started || warming) {
            input.poll();
            if (input.timeDelta) { clock.addHours(input.timeDelta); input.timeDelta = 0; }
            clock.update(dt);
            vrMode?.beforePlayer(dt);
            game.preUpdate();
            // the airstrip: keep people from being stranded there, then drive the cars
            if (!air.active && air.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
            if (air.active && !air.contains(player.pos.x, player.pos.z)) { air.leave(player); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            if (!cat.active && cat.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
            if (cat.active && !cat.contains(player.pos.x, player.pos.z)) { cat.leave(player, HUMAN); catMode(false); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            if (!hide.active && hide.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
            if (hide.active && !hide.contains(player.pos.x, player.pos.z)) { hide.leave(player); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            if (!trial.active && trial.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
            if (trial.active && !trial.contains(player.pos.x, player.pos.z)) { trial.leave(player); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            if (!lava.active && lava.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
            // the ice gate: walk up to its doors and you go through; walk back out of the village's gate to return
            if (!xmas.active && !game.under.active && !game.boats.on && player.mode === "walk" && gateDist(player.pos.x, player.pos.z) < 3.4) xmasGo(true);
            if (xmas.active && xmas.atExitGate(player.pos.x, player.pos.z)) xmasGo(false);
            if (!xmas.active && !xmasGoing && xmas.contains(player.pos.x, player.pos.z)) player.teleport(GATE.x - Math.cos(GATE_A) * 9, heightAt(GATE.x - Math.cos(GATE_A) * 9, GATE.z - Math.sin(GATE_A) * 9), GATE.z - Math.sin(GATE_A) * 9, GATE.yaw);
            xmas.update(dt);
            if (started) goals.update(dt);
            {
                const g = grottos.update(dt, player.pos, player.mode === "swim", game.under.active || xmas.active || !inSeaWorld(player.pos.x, player.pos.z));
                if (g) grottoGo(g);
                if (grottos.wantsOut(player.pos.x, player.pos.y, player.pos.z)) grottoGo(null);
                // (back from a reload inside one: out on the island's beach)
                if (!grottos.active && !grottoGoing && grottos.contains(player.pos.x, player.pos.z)) player.teleport(0, heightAt(0, 0) + 0.5, 0, 0);
            }
            if (lava.active && !lava.contains(player.pos.x, player.pos.z)) { lava.leave(player); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            // (jump to climb back out of the helicopter before it takes off)
            if (lava.seated && input.jumpQueued) { if (lava.getOut()) input.jumpQueued = false; }
            if (!camp.active && camp.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
            if (camp.active && !camp.contains(player.pos.x, player.pos.z)) { camp.leave(); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            for (const t of towns) {
                if (!t) continue;
                if (!t.active && t.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
                if (t.active && !t.contains(player.pos.x, player.pos.z)) { t.leave(player); if (game.under.town === t) game.under.town = null; caves.hideWorld(false); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            }
            if (!locs.active && locs.contains(player.pos.x, player.pos.z) && sky.exitTo) { const e = sky.exitTo; player.teleport(e.x, e.y, e.z, e.yaw); }
            if (locs.active && !locs.contains(player.pos.x, player.pos.z)) { locs.leave(player); player.teleport(player.pos.x, heightAt(player.pos.x, player.pos.z), player.pos.z, player.yaw); }
            if (air.driving && game.stats.dead) air.exitCar(player);
            if (air.active) air.pre(dt, { gas: Math.max(-1, Math.min(1, input.move.y)), steer: Math.max(-1, Math.min(1, input.move.x)), hand: input.jumpHeld, boost: input.wantsSprint }, player, vrActive());
            game.subsPre(dt);
            // (a menu open stops the controls (they read nothing then), not the body: it keeps falling, riding, being carried)
            if (!game.bodyFrozen) player.update(dt, input);
            else input.consumeLook();
            // (right round the planet: over the line where the map joins up, on to its other side)
            if (onPlanet(player.pos.x, player.pos.z)) {
                const dx = wrap(player.pos.x) - player.pos.x, dz = wrap(player.pos.z) - player.pos.z;
                if (dx || dz) { player.pos.x += dx; player.pos.z += dz; player.eye.x += dx; player.eye.z += dz; }
            }
            vrMode?.afterPlayer(dt);
            if (air.driving && !vrActive()) {
                // the third-person chase camera behind the car
                air.post(dt, carCam, player);
                camera.position.set(carCam.position.x, carCam.position.y, carCam.position.z);
                camera.rotationQuaternion = new Quaternion(carCam.quaternion.x, carCam.quaternion.y, carCam.quaternion.z, carCam.quaternion.w);
            } else if (!vrActive()) {
                camera.position.set(player.eye.x, player.eye.y + player.shakeY, player.eye.z);
                flatLook();
                const cp = Math.cos(player.pitch);
                player.look.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
            }
            game.update(dt, true);
            if (!vrActive()) { board.flat = true; board.update(dt); }
            else board.flat = false;
            document.body.classList.toggle("board-open", !vrActive() && game.hud.inventoryOpen);
            game.under.sites?.update(dt);
            hide.update(dt, player, now / 1000);
            if (sync) sync.avatars.three.labelsOff = hide.active;
            game.sfx.setDeaf(hide.deaf);
            trial.update(dt, player, now / 1000);
            lava.update(dt, player, clock.day);
            camp.update(dt, now / 1000);
            locs.update(dt);
            game.under.town?.update(dt, now / 1000, clock.sunDir.y, player);
            if (sync) { const mine = placeOf((locs.active ? 65536 : 0) | (game.under.town?.active ? 131072 | (game.under.town.index << 18) : 0)); sync.avatars.three.hideIf = (f) => { if ((f & F_LEVEL) !== 0) return true; const p = placeOf(f); return p !== mine && (p !== "" || mine !== ""); }; }
            mozzie.group.visible = camp.active || locs.active;
            narrator.update(dt);
            {
                const ctx = game.sfx.context;
                earCam.matrix.fromArray(camera.getWorldMatrix().m as unknown as number[]); earCam.matrixWorldNeedsUpdate = true;
                if (ctx && mozzie.group.visible) setListener(ctx, earCam);
                eyeT.set(player.eye.x, player.eye.y, player.eye.z);
                mozzie.update(dt, eyeT, player.yaw, narrator.narrating, camp.species === "c" && camp.where !== "choice", ctx, game.sfx.muted || !narrator.voiceOn);
            }
            fpGor.root.visible = camp.active && camp.species === "g" && camp.where !== "choice" && !vrActive();
            if (fpGor.root.visible) fpGor.update(dt, Math.hypot(player.vel.x, player.vel.z));
            if (cats && !game.under.active) cats.update(dt, player.pos.x, player.pos.z, player.pos.y);
            dive.update(dt, player, input.move, game.stats.dead);
            const sy = sync;
            if (sy) dive.updateRemote(sy.avatars.positions.map((a) => { const st = sy.session.states.get(a.id); return { id: a.id, x: a.x, y: a.y, z: a.z, yaw: st?.yaw ?? 0, flags: st?.flags ?? 0 }; }));
            sky.update(dt, player, (x, z) => heightAt(x, z));
            // (the secret room is closed all round: nothing outside it is drawn while you are in it)
            if (sky.active !== skyHidden) { skyHidden = sky.active; caves.hideForRoom(skyHidden); }
            {
                // the desert: shown while you are in it (no sea, no island grass there; its own pond to swim in, its own haze)
                const was = desert.active, walkers: { id: number | string; x: number; y: number; z: number; run: boolean }[] = [];
                if (!player.cave) walkers.push({ id: "me", x: player.pos.x, y: player.pos.y, z: player.pos.z, run: player.sprinting });
                if (sync) for (const a of sync.avatars.positions) { const st = sync.session.states.get(a.id); walkers.push({ id: a.id, x: a.x, y: a.y, z: a.z, run: !!st && (st.flags & 1) !== 0 }); }
                desert.night = 1 - clock.day;
                // (the eye that is drawing: in a headset that is the headset's camera, not the screen one, which stays behind)
                desert.update(dt, player.pos, walkers, (scene.activeCamera ?? camera).globalPosition, clock.hour);
                worm.update(dt, player.pos, desert.active && !player.cave && !game.stats.dead, player.look);
                {
                    const eye = scene.activeCamera?.globalPosition ?? camera.globalPosition;
                    const sh = desert.active && game.sheltered(dt);
                    const dk = storm.update(dt, clock.hour, !sync || sync.session.isHost, desert.active && !player.cave, sh, eye, clock.day);
                    clock.dust = dk;
                    clock.dustDensity = 0.3 * (1 - storm.shelter) + 0.035 * storm.shelter;
                    player.slow = dk * (1 - storm.shelter);
                    // (and outdoors by day the faintest breeze, coming and going in slow gusts: hardly there, the owner found more of it tiring)
                    const outside = !game.under.active && !player.cave && !player.underwater && inSeaWorld(player.pos.x, player.pos.z);
                    const breeze = outside ? 0.1 * (0.05 + 0.045 * Math.sin(now / 5300) * Math.sin(now / 1900 + 1.3)) * (0.45 + 0.55 * clock.day) : 0;
                    const w = Math.max(dk * (0.35 - 0.25 * storm.shelter), breeze);
                    if (Math.abs(w - stormWind) > 0.0006) { stormWind = w; game.sfx.setWind(w); }
                }
                if (desert.active !== was) { ocean.mesh.setEnabled(!desert.active); vegetation.setGrassDetail(desert.active ? 3 : 0); ocean.setMirrorLevel(desert.active ? OASIS_WATER : 0); }
                clock.desert += ((desert.active ? 1 : 0) - clock.desert) * Math.min(1, dt * 2);
                if (!desert.active && clock.desert < 1e-3) clock.desert = 0;
            }
            bigWave.update(dt, game.boats.wave, clock.day, clock.flash);
            // you, as everybody else sees you: a private copy only mirrors draw (the secret room's mirror, the sea), and a
            // head-less one the camera draws, so you see your body and legs when you look down (in a headset, your arms too)
            {
                const held = game.equipped, pose = vrMode?.pose() ?? null;
                const me: PState = { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw, pitch: player.pitch, spd: game.walkSpeed, item: held ? held.id : "", swing: game.swings, flags: (player.sprinting && !game.boats.atHelm ? 1 : 0) | (player.mode === "swim" ? 2 : 0) | (game.stats.dead ? 4 : 0) | (game.isSleeping ? 8 : 0) | (game.drinking ? 32 : 0) | (game.subs.mine ? 64 : 0), hp: game.stats.health, arm: game.armorCode };
                if (pose) { me.v = pose; me.yaw = pose.h[3]; me.pitch = pose.h[4]; }
                if (game.lounger) { me.flags |= F_LOUNGE; me.yaw = game.loungeYaw; me.v = null; }
                const mirrorOn = sky.active || (seaReflOn && !game.under.active);
                const fpOn = !game.stats.dead && !game.isSleeping && player.mode !== "swim" && !game.warp.inLevel && !game.invaders.seated && !game.under.cat?.active && !game.under.camp?.active && !game.under.air?.driving && !game.subs.mine && !game.dive?.active && !game.slide.riding;
                if (mirrorOn || fpOn || mirrorAv) {
                    mirrorAv ??= sync?.avatars ?? new Avatars(scene, false);
                    const myId = sync?.session.myId ?? 0;
                    mirrorAv.mirrorSelf(mirrorOn, me, myId, dt, sync?.session.players.get(myId)?.name);
                    // (in a headset: under the head and hands as they are drawn this frame, not a frame ahead of them)
                    let fpMe = me;
                    if (pose && vrMode) {
                        const sh = vrMode.drawnHeadShift();
                        if (sh.lengthSquared() < 1) {
                            const back = (h: number[] | 0) => (h ? [h[0] - sh.x, h[1] - sh.y, h[2] - sh.z, h[3], h[4], h[5], h[6]] : 0);
                            fpMe = { ...me, x: me.x + sh.x, y: me.y + sh.y, z: me.z + sh.z, v: { h: pose.h, r: back(pose.r), l: back(pose.l) } };
                        }
                    }
                    mirrorAv.fpSelf(fpOn, fpMe, myId, dt, !!pose);
                }
            }
            {
                // the cat house: the host keeps the mouse and the ball going; everybody in it simulates the same toys
                const host = !sync || sync.session.isHost;
                if (cat.active || (host && sync)) {
                    const list: { id: number; x: number; z: number; y: number }[] = [];
                    if (cat.active) list.push({ id: sync?.session.myId ?? 0, x: player.pos.x, y: player.pos.y, z: player.pos.z });
                    if (sync) for (const a of sync.avatars.positions) { const st = sync.session.states.get(a.id); if (st && (st.flags & 16)) list.push({ id: a.id, x: a.x, y: a.y, z: a.z }); }
                    cat.update(dt, list, host);
                    // the mouse in my paws (or flying after a throw): tell the others where it is
                    mouseSend -= dt;
                    if (sync && (cat.landed || (cat.mouseMine && mouseSend <= 0))) { sync.session.sendEvent({ k: "mt", r: cat.exportThrow() }); mouseSend = 0.08; }
                    cat.landed = false;
                }
                const wantCat = cat.active || campCat();
                if (vrMode && vrMode.catOn !== wantCat) vrMode.setCat(wantCat, PLAYER_COATS[game.netId % PLAYER_COATS.length]);
                cat.ghost = cat.active && player.climbing;
                paws.root.visible = (cat.active || campCat()) && !vrActive();
                if (cat.active || campCat()) paws.update(dt, Math.hypot(player.vel.x, player.vel.z), player.vel.y, player.sprinting);
            }
            waterfall?.update(dt, player.pos.x, player.pos.z, game.under.active);
            // usage reporting: which level the player is in (levels have no single entry point, so it is looked up here every 2 s)
            if ((levelT -= dt) < 0) {
                levelT = 2;
                const where = game.warp.inLevel ? "warp" : xmas.active ? "xmas" : grottos.active ? "grotto" : lava.active ? "lava" : desert.active ? "desert" : trial.active ? "tiles" : hide.active ? "hide" : cat.active ? "cats"
                    : camp.active ? "campaign" : game.under.town?.active ? "town" : locs.active ? "locations" : air.active ? "airstrip" : dive.active ? "skydive" : sky.active ? "sky" : "";
                if (where !== lastLevel) { lastLevel = where; if (where) track("level", { n: where }); }
            }
            {
                const onIsland = !game.under.active && inSeaWorld(player.pos.x, player.pos.z) && player.pos.y < 120;
                // (in a surfaced sub the top of the window is above the water: see subWaterline)
                const subSplit = !!game.subs.mine && game.subs.mine.depth < 1.2;
                subWaterline(subSplit);
                deepBelow(!PLANET.on && onIsland && !player.cave && !player.underwater && heightAt(player.pos.x, player.pos.z) < 12);
                underwaterLook(dt, player.underwater && !lava.active && !subSplit, lava.active ? (lava.submerged ? 1 : lava.heat * 0.45) : 0);
                // the deep: the further down the eyes, the less daylight (black past ~45 m); its life comes out round you
                {
                    const e = player.eye, down = onIsland && player.underwater ? player.surfaceAt(e.x, e.z) - e.y : 0;
                    const want = Math.max(0, Math.min(1, (down - 10) / 35));
                    clock.deep += (want - clock.deep) * Math.min(1, dt * 1.5);
                    game.deepSea.update(dt, e, clock.deep);
                    deepGlow(clock.deep);
                }
                {
                    const c = camera.globalPosition;
                    arctic.update(dt, c, !onIsland || PLANET.on);
                    northGate.update(c, !onIsland || PLANET.on);
                    clock.cold = onIsland ? coldAt(c.x, c.z) : 0;
                    // (up there it snows: lightly always, hard when the weather turns)
                    const w = game.weather, snowK = Math.min(1, Math.max(0, (clock.cold - 0.3) / 0.5)) * (player.underwater ? 0 : 1);
                    if (w) w.snowy = Math.min(1, clock.cold * 2.6);
                    // (and gently, always, in the Christmas village)
                    snowfall.update(dt, c, xmas.active ? 0.45 : snowK * (0.3 + 0.7 * Math.max(w?.overcast ?? 0, w?.rain ?? 0)), 0.35 + 0.65 * clock.day, xmas.active ? 0.25 : (w?.wind ?? 1) * 0.5);
                }
                // (the specks: lit by the day, dim in the deep, bright in a floodlight's beam; none inside a sub)
                seabed.snowDim = Math.max(0.03, (0.3 + 0.7 * clock.day) * (1 - 0.97 * clock.deep));
                seabed.lamp.set(game.subLamp);
                seabed.hulls = game.subs.holes;
                seabed.update(dt, player.pos.x, player.pos.z, camera.position, player.underwater, onIsland && (player.underwater || heightAt(player.pos.x, player.pos.z) < 8));
            }
            dolphins.update(dt, player.pos.x, player.pos.z, player.yaw, game.under.active);
            game.boats.raftHoles(player.pos);
            // (boats under way leave a wake in the ripples, like a player wading)
            game.boats.wake((x, z, r, k) => ocean.ripples.addDrop(x, z, r, k));
            ocean.bio = BIO.value;
            if (seaRefl) {
                // (paused, not drawn at all, where the sea cannot be seen: in a headset, underground, out in the far places)
                const want = gfxNow.reflect && !vrActive() && !game.under.active && !sky.active && ((Math.abs(player.pos.x) < 2000 && Math.abs(player.pos.z) < 2000) || desert.active)
                    // (nor when there is no water on the screen: looking inland, down in the jungle; while warming up it is always on)
                    && ((warming && !started) || ocean.waterInView());
                if (want !== seaReflOn) { seaReflOn = want; ocean.reflectOn = want; seaRefl.active = want; }
            }
            clock.curse = game.druids.curse;
            // waking up on the beach after the wreck: the world swims into focus
            canvas.style.filter = (camp.nightVision && !vrActive() ? "brightness(1.45) contrast(1.08) saturate(0.6) sepia(0.25) hue-rotate(55deg)" : "") + (game.eyeBlur > 0.05 ? ` blur(${game.eyeBlur.toFixed(1)}px)` : "");
            Wind.push[0].set(player.pos.x, player.pos.y, player.pos.z, 0.9);
        } else {
            // the menu: a slow look along the beach
            const t = now / 1000;
            camera.position.set(spawn.x, heightAt(spawn.x, spawn.z) + 2.2, spawn.z);
            camera.rotationQuaternion = null;
            camera.rotation.set(-0.05, spawn.yaw + Math.sin(t * 0.05) * 0.6, 0);
        }
        caves.update();
        if (PLANET.on) {
            const c = scene.activeCamera ?? camera;
            planetClouds(started ? dt : 0, clock.day, clock.overcast);
            planetFrame(c.position, !player.cave && onPlanet(c.position.x, c.position.z));
        }
        // (outdoors, with your eyes above the ground and the sea, nothing deep down shows: caverns, the deep and what lives there)
        {
            const e = (scene.activeCamera ?? camera).position;
            ThreeMirror.buried = started && !player.cave && !player.underwater && !game.under.active && !sky.active && !xmas.active && e.y > 0.3 && e.y > heightAt(e.x, e.z) + 0.3 && inSeaWorld(e.x, e.z) ? -12 : -1e9;
        }
        // (what the hills hide is not drawn; not from inside a cave, whose way out looks out from under the ground)
        ridgeFrame((scene.activeCamera ?? camera).position, !player.cave && !game.under.active && !sky.active && !new URLSearchParams(location.search).has("noridge"));
        // the paws ride on the camera
        pawRig.matrix.fromArray(camera.getWorldMatrix().m as unknown as number[]);
        pawRig.matrixWorldNeedsUpdate = true;
        pawMirror.sync();
        vegetation.update(player.pos.x, player.pos.z);
        vegetation.setGrassLight(0.35 + 0.65 * clock.light);
        // (by moonlight the eye sees little colour)
        nightEyes = player.cave || game.under.active || sky.active || clock.underground ? 0 : 27 * Math.max(0, Math.min(1, (0.6 - clock.light) / 0.45));
        const want = daySat() - nightEyes * (1 - uwK);
        if (Math.abs(curves.globalSaturation - want) > 0.2) curves.globalSaturation = want;
        syncCasters();
    });
    // ---- behind the open menu (the board on a flat screen: solid, over most of the screen) the world is a still picture,
    //      taken as the menu opens: each frame runs the game but draws only that and the board (render/menuBackdrop.ts)
    const backdrop = new MenuBackdrop(scene, camera);
    engine.runRenderLoop(() => {
        if (!backdrop.frame(board.flat && game.hud.inventoryOpen && !vrActive(), board.flatLayer)) scene.render();
    });
    // ---- less CPU per frame (the WebGL counterpart of WebGPU's snapshot rendering, which needs WebGPU: Quest's browser
    //      has no WebGPU for headsets). Most of the ~1500 meshes are thin-instance hosts at the origin that never move (the
    //      vegetation tiles and their far copies and pictures, the mirror's buckets, the grass): their world matrices are
    //      frozen, so the frame stops re-checking each one, and they are culled by their bounding sphere alone. A sweep
    //      every couple of seconds catches the ones made since (islets, new buckets). A host that is ever moved, parented or
    //      turned is left alone.
    {
        let n = 0;
        const still = (m: AbstractMesh) => !m.parent && m.position.x === 0 && m.position.y === 0 && m.position.z === 0
            && m.scaling.x === 1 && m.scaling.y === 1 && m.scaling.z === 1 && m.billboardMode === 0
            && (m.rotationQuaternion ? m.rotationQuaternion.w === 1 : m.rotation.x === 0 && m.rotation.y === 0 && m.rotation.z === 0);
        scene.onAfterRenderObservable.add(() => {
            if (++n % 120) return;
            for (const m of scene.meshes) {
                if (m.isWorldMatrixFrozen || !(m as Mesh).hasThinInstances || !still(m)) continue;
                m.freezeWorldMatrix();
                m.cullingStrategy = AbstractMesh.CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY;
            }
        });
    }

    // ---- shaders: the first frames compile hundreds of them (a long freeze with nothing on screen): it happens here instead,
    //      behind the loading bar, while the render loop draws under it and the bar follows how many meshes are ready
    {
        const t0 = performance.now();
        let bestOk = -1, tBest = t0;
        scene.materials.forEach(roomForLights);
        for (;;) {
            // (the hidden ones too: the island's far-away versions, the rain, the lightning... else they compile, a freeze each,
            // the first time they show; not thin-instanced meshes with no instances yet, which would compile a broken shader)
            const ms = scene.meshes.filter((m) => m.subMeshes?.length && m.material && !(m instanceof Mesh && m.hasThinInstances && m.thinInstanceCount === 0));
            const ok = ms.filter((m) => m.isReady(true)).length;
            progress(0.92 + 0.08 * (ok / Math.max(1, ms.length)), `Preparing the ${land()}… ${Math.round((100 * ok) / Math.max(1, ms.length))}%`);
            // (all of them: the last few are often the ones that would show first far out at sea; unless it stalls)
            if (ok > bestOk) { bestOk = ok; tBest = performance.now(); }
            if ((ok >= ms.length && !fpArmsPending()) || performance.now() - tBest > 6000 || performance.now() - t0 > 60000) {
                if (ok < ms.length) console.warn("castaway: not ready after warm-up:", ms.filter((m) => !m.isReady(true)).map((m) => m.name).slice(0, 20).join(", "));
                break;
            }
            await new Promise((r) => setTimeout(r, 100));
        }
        progress(1, "Ready");
    }

    // ---- saving: the world belongs to the host (or the solo player); each player's character is saved per world
    let wid = newWorldId();
    let sync: WorldSync | null = null;
    let noSave = false;
    /** playing on a friend's island (joined their room): it is theirs, so it is never saved over your own */
    let guestWorld = false;
    const nameEl = $<HTMLInputElement>("mp-name");
    const myName = () => { const n = nameEl.value.trim().slice(0, 14) || `Castaway ${Math.floor(10 + Math.random() * 90)}`; setPref("name", nameEl.value.trim()); return n; };
    const charId = () => (sync && !sync.session.isHost ? guestKey(wid, myName()) : wid);
    /** your look changed (customise screen): the first-person hands and everybody else in the room */
    const applyOutfit = () => {
        const o = getOutfit();
        setViewSkin(SKINS[o[2]]);
        if (!sync) { setPlayerOutfit(0, o); return; }
        const id = sync.session.myId, me = sync.session.players.get(id);
        setPlayerOutfit(id, o);
        if (me) me.look = o;
        sync.session.sendEvent({ k: "lk", l: o });
    };
    onOutfitChange(applyOutfit);
    applyOutfit();
    const doSave = () => {
        if (!started || game.stats.dead || noSave) return;
        if (!guestWorld && (!sync || sync.session.isHost)) saveWorld({ v: 1, layout: layout(), wid, hour: clock.hour, world: captureWorld(game), savedAt: Date.now() });
        saveChar(charId(), captureChar(game));
    };
    saveBeforeReload = doSave;
    // a save that could not be written (storage full) or had to fall back to the backup: say so, once
    setOnSaveProblem((msg) => { game.hud.message(msg); $("save-note").textContent = msg; $("save-note").dataset.problem = "1"; });
    // Settings > Your island: when it was last saved, and the save as a file to keep or move to another browser
    setInterval(() => {
        if (!lastSaved || !$("settings").offsetParent) return;
        const t = new Date(lastSaved);
        if (!$("save-note").dataset.problem) $("save-note").textContent = `Your ${land()} saves by itself. Last saved at ${t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`;
    }, 2000);
    $("save-export").addEventListener("click", () => {
        doSave();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([exportSaves()], { type: "application/json" }));
        a.download = `castaway-save-${new Date().toISOString().slice(0, 10)}.json`;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
    $("save-import").addEventListener("click", () => $<HTMLInputElement>("save-file").click());
    $<HTMLInputElement>("save-file").addEventListener("change", async (e) => {
        const f = (e.target as HTMLInputElement).files?.[0];
        if (!f) return;
        if (started && !confirm(`Importing replaces the ${land()} you are playing. Continue?`)) return;
        const err = importSaves(await f.text());
        if (err) { $("save-note").textContent = err; return; }
        leaving = true; location.reload();
    });
    hostingNow = () => !!sync?.session.isHost;
    setInterval(doSave, 30000);
    window.addEventListener("pagehide", doSave);
    document.addEventListener("visibilitychange", () => { if (document.hidden) doSave(); });
    const freshChar = () => { game.stats.reset(); game.inv.clear(); game.worn.clear(); game.inv.add("rock", 1); game.setBedByNid(null); game.villagers?.unpack(null); game.hud.select(0); };
    const loadSaved = (): boolean => {
        if (!saved) return false;
        try {
            wid = saved.wid;
            clock.hour = saved.hour;
            applyWorld(game, migrateWorld(saved));
            const ch = loadChar(wid);
            if (ch) applyChar(game, ch);
            return true;
        } catch (e) {
            // a damaged save must never lock the player out: keep a copy, then start fresh
            console.error("Could not load the saved island", e);
            try { localStorage.setItem("castaway.bjs.broken", JSON.stringify(saved)); } catch { /* full */ }
            eraseSaves();
            (leaving = true, location.reload());
            return false;
        }
    };

    // ---- menus
    $("loading").classList.add("hidden");
    document.body.classList.remove("prestart");
    const contBtn = $("continue"), playBtn = $("play");
    let armed = 0;
    /**
     * The first few seconds of play still compile and load what the warm-up could not see (the sea's reflection, shadows,
     * what is round you): keep the loading screen up over them, with the game running behind it, until it draws smoothly.
     */
    let settled = false;
    const settle = () => {
        // (warmed up before Play was offered: nothing left to wait for)
        if (warmed) settled = true;
        if (settled) { input.enabled = true; return; }
        settled = true;
        input.enabled = false;
        $("loading").classList.remove("hidden");
        progress(1.8, "Almost there…");
        const t0 = performance.now();
        let smooth = 0;
        const recent: number[] = [];
        const obs = scene.onAfterRenderObservable.add(() => {
            const dt = engine.getDeltaTime();
            // (smooth for this device: a slow machine's frames are all slow, a stall is several times its usual frame)
            recent.push(dt); if (recent.length > 30) recent.shift();
            const usual = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)];
            smooth = dt < Math.max(100, usual * 1.6) ? smooth + 1 : 0;
            if ((smooth >= 20 && performance.now() - t0 > 600) || performance.now() - t0 > 20000) {
                scene.onAfterRenderObservable.remove(obs);
                $("loading").classList.add("hidden");
                input.enabled = true;
            }
        });
    };
    // (a tab closed by mistake, Ctrl+W while crouching forward, say, where the keys could not be kept: ask first)
    window.addEventListener("beforeunload", (e) => { if (started && !leaving) { e.preventDefault(); e.returnValue = ""; } });
    // (how long each frame takes, and how much of that is the game's own code: too slow, and it draws fewer pixels)
    {
        let at = 0, script = 0;
        engine.onBeginFrameObservable.add(() => {
            const now = performance.now();
            if (at && started && !vrActive() && !document.hidden) pace.frame(now - at, script);
            at = now;
        });
        engine.onEndFrameObservable.add(() => { script = performance.now() - at; });
    }
    /** does Play go into VR? */
    const wantVR = () => !!vrMode && (headset || getPref(PCVR) === "1");
    const begin = (inVR = false) => {
        diagStage("playing");
        track("play", { vr: inVR });
        started = true;
        setTimeout(fetchPeerjs, 15000);
        setNameLocked(true);
        settle();
        game.sfx.init();
        $("menu").classList.add("hidden");
        $("ready").classList.add("hidden");
        $("hud").classList.remove("hidden");
        if (inVR) return;
        input.requestLock();
        if (input.touch && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    };
    let asking = false;
    /** every Play and Resume: in a headset the browser is asked for VR right here (it only allows that on a press), and the
     *  game starts once you have said yes. If it cannot, you can try again or play on the flat screen. */
    const start = async () => {
        if (asking) return;
        if (!wantVR() || vrActive()) { begin(vrActive()); return; }
        asking = true;
        game.sfx.init();
        try { await vrMode!.enter(); begin(true); }
        catch (e) {
            console.warn("VR did not start", e);
            $("ready-text").textContent = "VR did not start. Press Play to try again, and allow VR when the browser asks.";
            $("ready-flat").classList.remove("hidden"); $("menu").classList.add("hidden"); $("ready").classList.remove("hidden");
        }
        asking = false;
    };
    /** the Multiplayer page, said for a game in progress: open this island, or visit a friend's */
    const mpWords = () => {
        if (!started) return;
        $("mp-host-help").textContent = `Invite friends to this ${land()}: you get a 5-letter code (the same one each time you host it). They see everything you have built and can help.`;
        $("mp-host").textContent = `Host this ${land()}`;
        $("mp-join-help").textContent = "Visit a friend with their code. Yours is saved first and comes back when you leave.";
    };
    const inGameMenu = () => {
        mpWords();
        contBtn.classList.remove("hidden");
        contBtn.textContent = "Resume";
        $("quit-menu").classList.remove("hidden");
        if (armed < Date.now()) playBtn.textContent = `New ${land()}`;
    };
    worldWords();
    contBtn.addEventListener("click", () => {
        if (started) { void start(); return; }
        if (loadSaved()) void start();
    });
    playBtn.addEventListener("click", () => {
        if (started || saved) {
            // starting over: confirm with a second press, then wipe the saves
            if (Date.now() > armed) {
                armed = Date.now() + 4000;
                playBtn.textContent = `Tap again: erase ${started ? "this" : "saved"} ${land()}`;
                setTimeout(() => { if (Date.now() >= armed) playBtn.textContent = `New ${land()}`; }, 4100);
                return;
            }
            noSave = true;
            eraseSaves();
            if (started) { (leaving = true, location.reload()); return; }
            noSave = false;
        }
        void start();
    });
    /**
     * Before Play is offered: the game runs for real round you (your own spot, the sea's reflection, the shadows, the
     * plants and animals near you, the open sea's islets...) behind the loading screen, with the controls off, until it
     * draws smoothly: everything that builds or compiles on first sight does it now, not in your first seconds of play.
     */
    const prewarm = (then: () => void) => {
        if (warmed) { then(); return; }
        warming = true;
        input.enabled = false;
        game.sfx.init();   // (the sound is set up too; it starts on the click)
        $("loading").classList.remove("hidden");
        progress(1, "Getting everything ready…");
        const t0 = performance.now();
        // (phones and tablets, and safe mode: straight to waiting for smooth frames, no look round, no menu. Drawing every
        //  direction at once froze phones on the first frame)
        let smooth = 0, phase = SAFE || input.touch || q.tier === "mobile" ? 2 : 0, phaseT = 0;
        const recent: number[] = [];
        // (first a slow look all round, so everything in every direction has been drawn once; then the menu board opened
        //  for a moment, so its first real opening is quick; then wait for the frames to run smoothly)
        const yaw0 = player.yaw, pitch0 = player.pitch, SPIN = 2400;
        // (meanwhile what is not to be seen yet is made and drawn once too: everything you can hold or drop, every tree's stump
        //  and cut wood, each far-off shape: render/parade.ts. A bit of it each frame)
        const make = (function* () { yield* game.warm(); if (wantVR()) yield* vrMode!.warm(); })(), parade = new Parade(scene, input.touch || headset ? 4 : 40, !!seaRefl || q.shadows);
        let made = false;
        const obs = scene.onAfterRenderObservable.add(() => {
            const dt = engine.getDeltaTime(), el = performance.now() - t0;
            for (const t1 = performance.now(); !made && performance.now() - t1 < spare(scene);) made = !!make.next().done;
            if (phase === 0) {
                if (el < SPIN) { player.yaw = yaw0 + (el / SPIN) * Math.PI * 2; player.pitch = -0.2 + 0.25 * Math.sin(el / 380); smooth = 0; return; }
                player.yaw = yaw0; player.pitch = pitch0;
                if (!vrActive()) game.hud.setInventory(true, "craft");
                phase = 1; phaseT = el; smooth = 0; return;
            }
            if (phase === 1) {
                if (el - phaseT < 900) { smooth = 0; return; }
                game.hud.setInventory(false);
                phase = 2; smooth = 0; return;
            }
            // (smooth for this device: no stall, a frame of twice its usual time, for a good while, and at least a few
            //  seconds in so the slower things (the sky's lighting, the far plants, the sea's reflection) have come in. A
            //  frame a little late now and then does not count against it: one used to start the wait over, and a slow
            //  phone sat out the whole 25 seconds)
            recent.push(dt); if (recent.length > 60) recent.shift();
            const usual = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)];
            smooth = dt < Math.max(34, usual * 2) ? smooth + 1 : 0;
            // (the bar only ever goes forward: by the clock, up to the last few percent, which wait for the smooth frames)
            const k = Math.min(0.97, 1 - Math.exp(-el / 2200));
            progress(1 + k, `Getting everything ready… ${Math.round(k * 100)}%`);
            if ((made && parade.done && smooth >= 45 && el > 3000) || el > (params.has("warmall") ? 1e9 : 25000)) {
                scene.onAfterRenderObservable.remove(obs);
                parade.stop();
                warmed = true;
                $("loading").classList.add("hidden");
                then();
            }
        });
    };
    // the island is built: one more click starts it (pointer lock, fullscreen, audio and VR all need a click)
    const ready = (text = `Your ${land()} is ready.`) => prewarm(() => readyNow(text));
    const readyNow = (text: string) => {
        diagStage("ready screen");
        if (params.has("go")) { begin(); return; }
        $("ready-text").textContent = text;
        $("ready-flat").classList.add("hidden");
        $("menu").classList.add("hidden");
        $("ready").classList.remove("hidden");
    };
    $("ready-play").addEventListener("click", () => void start());
    $("ready-flat").addEventListener("click", () => begin());
    /** the main menu over the game (Resume, New island, Multiplayer, Character, Settings, Save & back to the main menu) */
    const openMainMenu = () => {
        game.hud.setInventory(false);
        input.uiOpen = false;
        inGameMenu();
        input.enabled = false;
        $("menu").classList.remove("hidden");
        $("hud").classList.add("hidden");
        if (document.pointerLockElement) document.exitPointerLock();
    };
    // (the menu button opens the board, as everywhere)
    $("btn-menu")?.addEventListener("click", () => { board.flat = true; board.open("menu"); });
    $("quit-menu").addEventListener("click", () => {
        doSave();
        noSave = true;
        try { sync?.session.close(); } catch { /* already gone */ }
        const u = new URL(location.href);
        for (const k of ["join", "go", "planet"]) u.searchParams.delete(k);
        leaving = true; location.assign(u.toString());
    });

    // ---- multiplayer
    const netKind: TransportKind = params.get("net") === "local" ? "local" : "peer";
    const codeEl = $<HTMLInputElement>("mp-code"), statusEl = $("mp-status");
    const say = (html: string, err = false) => { statusEl.innerHTML = html; statusEl.classList.toggle("err", err); };
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const chat = new Chat((text) => { sync?.sendChat(text); chat.add("You", "#ffffff", text); }, () => sync?.sendPing(game.vr.active ? game.vr.eye : player.eye, game.vr.active ? game.vr.dir : player.look));
    const chip = $("mp-chip");
    const pingDot = (ms?: number) => (ms === undefined ? "#888" : ms < 90 ? "#6fd36f" : ms < 200 ? "#e8c34a" : "#e85d4a");
    const renderChip = () => {
        if (!sync) return;
        const s = sync.session;
        const others = s.others.map((p) => p.name).join(", ");
        const ms = s.isHost ? undefined : s.pings.get(s.myId);
        const dot = ms === undefined ? "" : ` <span style="color:${pingDot(ms)}">●</span> ${ms} ms`;
        chip.innerHTML = `<b>${s.code}</b> · ${s.players.size} player${s.players.size === 1 ? "" : "s"}${dot}${others ? `<br>${esc(others)}` : "<br>tap for players &amp; invite"}`;
    };
    const panel = document.createElement("div");
    panel.id = "mp-players";
    panel.className = "hidden";
    $("hud").appendChild(panel);
    const renderPanel = () => {
        if (!sync || panel.classList.contains("hidden")) return;
        const s = sync.session;
        const rows = [...s.players.values()].map((p) => {
            const ms = p.id === 0 && s.isHost ? 0 : s.pings.get(p.id);
            const you = p.id === s.myId;
            const kick = s.isHost && !you ? `<button data-kick="${p.id}">Kick</button>` : "";
            return `<div class="pl"><i style="background:${playerColor(p.id)}"></i><span>${esc(p.name)}${you ? " (you)" : ""}${p.id === 0 ? " · host" : ""}</span><em style="color:${pingDot(ms)}">${ms === undefined ? "…" : ms + " ms"}</em>${kick}</div>`;
        }).join("");
        panel.innerHTML = `<div class="pt">Room <b>${s.code}</b></div>${rows}<div class="pb"><button data-act="copy">Copy invite link</button><button data-act="leave">Leave</button></div>`;
    };
    const inviteUrl = (code: string) => `${location.origin}${location.pathname}?join=${code}${netKind === "local" ? "&net=local" : ""}`;
    const copyInvite = () => {
        if (!sync) return;
        const code = sync.session.code;
        navigator.clipboard?.writeText(inviteUrl(code)).then(() => game.hud.message("Invite link copied"), () => game.hud.message(`Room code ${code}: tell your friend to choose Join and type it`));
    };
    panel.addEventListener("click", (ev) => {
        const b = (ev.target as HTMLElement).closest("button");
        if (!b || !sync) return;
        ev.stopPropagation();
        if (b.dataset.kick) { sync.session.kick(+b.dataset.kick); renderPanel(); renderChip(); }
        else if (b.dataset.act === "copy") copyInvite();
        else if (b.dataset.act === "leave") leave();
    });
    setInterval(() => { renderPanel(); renderChip(); }, 1000);
    chip.addEventListener("click", () => { if (!sync) return; panel.classList.toggle("hidden"); renderPanel(); });
    const mpIdle = () => {
        chip.classList.add("hidden");
        panel.classList.add("hidden");
        chat.setActive(false);
        $("mp-open").textContent = "Multiplayer";
        $<HTMLButtonElement>("mp-host").disabled = false;
        $<HTMLButtonElement>("mp-join").disabled = false;
    };
    const leave = () => {
        if (!sync) return;
        // (a guest's character on a friend's island is saved under that island while still in the room)
        if (guestWorld) doSave();
        const s = sync.session, w = sync;
        w.onLost = null;
        s.close();
        w.detach();
        w.avatars.clear();
        sync = null;
        mpIdle();
        // off a friend's island: back to the main menu, where Continue brings your own island back (your character on
        // theirs is kept for next time)
        if (guestWorld) { noSave = true; (leaving = true, location.reload()); return; }
        game.hud.message(`You left the room. Your ${land()} is yours alone again.`);
    };
    const attach = (session: Session, snap?: unknown) => {
        if (sync) { sync.detach(); sync.avatars.clear(); }
        sync = new WorldSync(game, session, scene, q.shadows, clock, (x, z) => ocean.surfaceAt(x, z));
        sync.onChat = (name, id, text) => chat.add(name, playerColor(id), text);
        sync.vrPose = () => vrMode?.pose() ?? null;
        sync.onLost = (why, fatal) => { void lostHost(session, why, fatal); };
        if (snap) sync.applySnapshot(snap);
        chip.classList.remove("hidden");
        chat.setActive(true);
        const j = session.onJoin, l = session.onLeave;
        session.onJoin = (p) => { j?.(p); renderChip(); };
        session.onLeave = (p) => { l?.(p); renderChip(); };
        renderChip();
        $("mp-open").textContent = session.isHost ? `Hosting · ${session.code}` : `In room ${session.code}`;
        $<HTMLButtonElement>("mp-host").disabled = true;
        $<HTMLButtonElement>("mp-join").disabled = true;
        return sync;
    };
    /** The host vanished (or we dropped). First try the same room again, then the lowest-numbered remaining player takes over under the same code. */
    const lostHost = async (old: Session, why: string, fatal = false) => {
        mpIdle();
        if (fatal || old.kicked) { game.hud.message(why); sync = null; return; }
        const ids = [...old.players.keys()].filter((i) => i !== 0).sort((a, b) => a - b);
        game.hud.message("Connection lost. Trying to reconnect…");
        // (the host said goodbye: no point trying their room again, straight to who takes over)
        const hostGone = why === HOST_LEFT;
        for (let i = 0; i < (hostGone ? 0 : 4); i++) {
            try {
                const { session, snap, hour } = await Session.join(netKind, old.code, old.name, true);
                clock.hour = hour;
                attach(session, snap);
                game.hud.message("Reconnected.");
                return;
            } catch (e) {
                if (/different version|full/i.test((e as Error)?.message ?? "")) break;
                await sleep(800);
            }
        }
        // (the room lives on with whoever is left, under the same code, so the one who dropped can come straight back;
        //  only with nobody else ever here does it close)
        if (!ids.length) { game.hud.message(`${why}. You are playing solo now.`); sync = null; return; }
        if (ids[0] === old.myId) {
            game.hud.message("The host left. You are the new host…");
            for (let i = 0; i < 10; i++) {
                try {
                    attach(await Session.host(netKind, old.name, old.pvp, old.wid, old.code));
                    game.hud.message("You are now hosting. Friends are reconnecting.");
                    return;
                } catch { /* the code is taken: the host may be there after all */ }
                try {
                    const { session, snap } = await Session.join(netKind, old.code, old.name, true);
                    attach(session, snap);
                    game.hud.message("Reconnected.");
                    return;
                } catch { await sleep(1500); }
            }
        } else {
            game.hud.message("The host left. Reconnecting…");
            await sleep(2200 + Math.random() * 600);
            for (let i = 0; i < 8; i++) {
                try {
                    const { session, snap } = await Session.join(netKind, old.code, old.name);
                    attach(session, snap);
                    game.hud.message("Reconnected.");
                    return;
                } catch { await sleep(1500); }
            }
        }
        game.hud.message("Could not reconnect. You are playing solo now.");
        sync = null;
    };
    // closing the page (or the browser): tell the room at once, rather than leaving a ghost standing there for a while
    window.addEventListener("pagehide", () => { sync?.session.bye(); });
    const doHost = async () => {
        const b = $<HTMLButtonElement>("mp-host");
        b.disabled = true;
        say("Opening a room…");
        try {
            if (!started && saved) loadSaved();
            // the same island gets the same room code every time it is hosted (if it is free), so friends can come back
            // with the code they already have
            const roomKey = `castaway.room.${wid}`, kept = getPref(roomKey) ?? undefined, old = kept && isPlanetCode(kept) === PLANET.on ? kept : undefined, pvp = $<HTMLInputElement>("mp-pvp").checked;
            let session: Session;
            try { session = await Session.host(netKind, myName(), pvp, wid, old); }
            catch (e) { if (!old) throw e; session = await Session.host(netKind, myName(), pvp, wid); }
            track("mp", { as: "host" });
            setPref(roomKey, session.code);
            guestWorld = false;
            attach(session);
            say(`Room code <b>${session.code}</b><br>Friends open this page, tap Multiplayer, and enter it.`);
            if (started) game.hud.message(`Your ${land()} is open to friends: room code ${session.code}. They tap Multiplayer and enter it.`);
            if (!started) ready(`Room ${session.code} is open. Friends tap Multiplayer and enter this code.`);
            return null;
        } catch (e) {
            const m = `${(e as Error)?.message ?? e}`;
            say(m, true);
            b.disabled = false;
            return m;
        }
    };
    const doJoin = async (raw: string) => {
        const code = cleanCode(raw);
        if (code.length < 5) { say("Enter the 5-letter room code", true); return "Enter the 5-letter room code"; }
        // (a room on the other kind of world: this page has built the wrong one, so it starts again with the right one)
        if (isPlanetCode(code) !== PLANET.on) {
            if (vrActive()) return `That room is ${PLANET.on ? "an island" : "a planet"}. Leave VR and join it from the main menu.`;
            if (started && !guestWorld) doSave();
            noSave = true;
            const u = new URL(location.href);
            for (const k of ["go", "auto", "host", "planet"]) u.searchParams.delete(k);
            u.searchParams.set("join", code);
            leaving = true; location.assign(u.toString());
            return null;
        }
        const b = $<HTMLButtonElement>("mp-join");
        b.disabled = true;
        say("Joining…");
        // (your own island is saved first: joining a friend puts theirs in its place until you leave)
        if (started && !guestWorld) doSave();
        try {
            const { session, snap, hour } = await Session.join(netKind, code, myName());
            track("mp", { as: "join" });
            clock.hour = hour;
            wid = session.wid || wid;
            guestWorld = true;
            const s = attach(session, snap);
            const ch = loadChar(guestKey(wid, myName()));
            if (ch) applyChar(game, ch);
            else { freshChar(); s.spawnOffset(spawn); }
            say("Connected!");
            if (!started) ready(`Connected to room ${session.code}.`);
            return null;
        } catch (e) {
            const m = `${(e as Error)?.message ?? e}`;
            say(m, true);
            b.disabled = false;
            return m;
        }
    };
    {
        const vm = vrMode;
        board.menuActions = {
            status: () => (sync ? `${sync.session.isHost ? "Hosting" : "In"} room ${sync.session.code} · ${[...sync.session.players.values()].map((p) => p.name).join(", ")}` : "Playing solo. Host a room and share its code, or type a friend's code and join."),
            host: async () => (sync ? "You are already in a room" : (await doHost()) ?? `Room ${sync!.session.code} is open`),
            join: async (code) => (sync ? "Leave this room first" : (await doJoin(code)) ?? "Connected!"),
            leave: () => leave(),
            save: () => doSave(),
            // (in a headset: back to the screen; on a screen: the main menu, with Character, Settings and Save & quit)
            exitVR: () => { if (vm?.active) void vm.exit(); else openMainMenu(); },
            gfx: () => ({ pref: getPref("castaway.quality") ?? "auto", custom: { ...gfx } }),
            gfxPreview: (pref, custom) => pickQuality(pref, custom),
            dev: devMode ? devTools : undefined,
            applyGfx: (pref, custom) => game.hud.message(applyGfx(pref, custom) === "Applied." ? "Graphics applied." : `Rebuilding the ${land()} for that…`),
            chat: (t) => { if (sync) { sync.sendChat(t); chat.add("You", "#ffffff", t); } else game.hud.message("Host or join a room to chat"); },
            pingAt: (x, z) => { if (sync) sync.pingAt(x, z); else game.hud.message("Pings are for rooms with friends"); },
            players: () => {
                if (!sync) return null;
                const s = sync.session;
                return `Room ${s.code}\n\n` + [...s.players.values()].map((p) => `${p.name}${p.id === s.myId ? " (you)" : ""}${p.id === 0 ? "  · host" : ""}  -  ${Math.round(s.states.get(p.id)?.hp ?? (p.id === s.myId ? game.stats.health : 0))} hp`).join("\n");
            },
        };
    }
    $("mp-host").addEventListener("click", () => void doHost());
    $("mp-join").addEventListener("click", () => void doJoin(codeEl.value));
    {
        const turn = (getPref("castaway.turn") ?? "").split("|");
        const [tu, tn, tp] = [$<HTMLInputElement>("mp-turn"), $<HTMLInputElement>("mp-turn-user"), $<HTMLInputElement>("mp-turn-pass")];
        [tu.value, tn.value, tp.value] = [turn[0] ?? "", turn[1] ?? "", turn[2] ?? ""];
        const apply = () => { setTurn({ urls: tu.value.trim(), username: tn.value.trim(), credential: tp.value }); setPref("castaway.turn", [tu.value.trim(), tn.value.trim(), tp.value].join("|")); };
        apply();
        for (const el of [tu, tn, tp]) el.addEventListener("change", apply);
    }
    if (params.get("join") && params.has("auto")) void doJoin(codeEl.value);
    if (params.has("host") && params.has("auto")) void doHost();
    if (params.has("go") && !params.has("auto")) begin();
    // the start button that was pressed in the menu: the island is built now, carry it out
    switch (startWith) {
        case "continue": if (loadSaved()) ready(); break;
        case "play": if (saved) eraseSaves(); ready(); break;
        case "mp-host": void doHost(); break;
        case "mp-join": void doJoin(codeEl.value); break;
    }

    // multiplayer runs every frame (also while a menu is open)
    scene.onAfterRenderObservable.add(() => sync?.update(Math.min(0.05, engine.getDeltaTime() / 1000)));
    // a hidden tab stops rendering: keep the room in step anyway (a host who alt-tabs must not freeze everyone else)
    setInterval(() => { if (document.hidden) sync?.update(0.1); }, 100);

    Object.assign(window as unknown as Record<string, unknown>, { Wind, lens, scene, engine, game, setViewSkin, player, sites, caves, heightAt, weather, cats, sky, dive, air, cat, vegetation, terrain, ocean, input, clock, camera, getSync: () => sync, doSave, camp, narrator, mozzie, locs, towns, waterfall, seabed, desert, lava, board, Avatars });
}

/** something stopped the game from starting: say so where it can be seen, in words a player can act on */
function cannotStart(why: string) {
    document.getElementById("menu")?.classList.add("hidden");
    document.getElementById("loading")?.classList.remove("hidden");
    const el = document.getElementById("loading-text");
    if (el) el.textContent = why;
    const bar = document.querySelector<HTMLElement>("#loading .bar");
    if (bar) bar.style.display = "none";
}
// (no WebGL 2: nothing can be drawn at all)
if (!document.createElement("canvas").getContext("webgl2")) cannotStart("This browser can't run the game's 3D graphics (WebGL 2). Try an up-to-date Chrome, Edge, Firefox or Safari, or the Quest's own browser.");
else main().catch((e) => {
    console.error(e);
    cannotStart(`Something went wrong while starting the game (${e?.message ?? e}). Reload the page to try again.`);
});
