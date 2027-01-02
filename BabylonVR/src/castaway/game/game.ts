import { near as nearBy, PLANET } from "../world/planet";
import { type Node, type Scene, Vector3 } from "@babylonjs/core";
import type { Input } from "../core/input";
import { clamp } from "../core/noise";
import { Hud } from "../ui/hud";
import { bedCell, findSpawn, heightAt } from "../world/island";
import { flatAim } from "../render/planetBend";
import { OpenSea } from "../world/opensea";
import { clothPlane, CLOTH_H, CLOTH_W } from "./flag";
import { ICE_R0, inSeaWorld } from "../world/arctic";
import { Gulls } from "../world/gulls";
import { Penguins } from "../world/penguins";
import { type Line, Speech } from "../ui/speech";
import { type Seen, Villagers } from "../world/villagers";
import type { Desert } from "../world/desert";
import { groundAt } from "../world/desertField";
import type { Player } from "../world/player";
import type { Vegetation, Zone } from "../world/vegetation";
import { Sfx } from "./audio";
import { BuildingSystem, CELL, PIECE_INFO, PIECES, type Piece, type PieceKind, RAIL_H, STONE_COST } from "./building";
import { Inventory } from "./inventory";
import { ARMOR_SLOTS, type GatherKind, GATHER_ITEM, GATHER_LABEL, ITEMS, type ItemId, type PlaceKind } from "./items";
import { BENCH_REACH, COAL_BURN, MAX_FUEL, type Recipe, craft } from "./recipes";
import { type HitFx, Resources, type Target } from "./resources";
import { Stats } from "./survival";
import { DRUM_R, DRUM_TOP, LOUNGER, type PlaceAim, STRUCT_NAME, type Structure, StructureManager } from "./structures";
import { ViewModel } from "./viewmodel";
import { Fishing } from "./fishing";
import { type Animal, Fauna, type FaunaTarget } from "./fauna";
import * as THREE from "three";
import { ThreeMirror } from "../render/mirror";
import { PBRMaterial, Color3 } from "@babylonjs/core";
import { MapView, type MapMarkers } from "../ui/map";
import { Underground, type UgTarget } from "./underground";
import { Birds, Flamingos, Footprints, type Walker } from "./nature";
import { Turtles } from "./turtles";
import { Saplings } from "./saplings";
import { Stalkers } from "./stalker";
import { Offshore } from "../world/offshore";
import { Druids } from "../world/druids";
import { Shrines } from "../world/shrines";
import { Calendar } from "../world/calendar";
import { KINDS as FOUND, Reef } from "../world/reef";
import { PLANS, Projects, TOP, TOWER } from "../world/projects";
import { druidMaterial } from "../world/druidView";
import { Warp } from "../world/warp";
import { Invaders } from "../world/invaders";
import { CHORDS, Guitar } from "./guitar";
import { Flute, NOTE_NAMES } from "./flute";
import { Drum } from "./drum";
import { Slide } from "../world/slide";
import { type Boat, Boats, type RaftAim } from "../world/boat";
import { RACK, type Sub, Subs } from "../world/sub";
import { type DeepChest, DeepSea } from "../world/deepsea";
import { Butterflies } from "../world/butterflies";
import { skyMirrorMaterial } from "../world/skyView";
import type { Skydive } from "../world/skydive";
import { Twins } from "./twins";
import { type Door, Doors } from "./doors";
import { type FrameAim, type Painting, Paintings } from "./paintings";
import { Painter } from "../ui/painter";
import type { Weather } from "../world/weather";
import { FISH_WIGGLE, SeaLife } from "../world/sealife";
import { deckMaterial, deckWallMaterial, fishMaterial, glassMaterial } from "../render/materials";
import { Flowers } from "../world/flowers";
import { Farm } from "./farm";
import { type Bed, CROPS } from "../world/crops";
import { isProbablyHeadset } from "../../config";
import { FLOWERS } from "../world/flowerKinds";

export interface GameOpts {
    scene: Scene;
    /** the node the first-person hands hang from (the flat-screen camera) */
    camera: Node;
    player: Player;
    vegetation: Vegetation;
    input: Input;
    spawn: { x: number; z: number; yaw: number };
    springSpots: Zone[];
    shadows: boolean;
    /** day / night: the hour now (0..24) and a way to set it (sleeping) */
    clock: { hour: number; day?: number; dawn?: number };
}

const HOLD_TIME = 0.9;
const STEP = Math.PI / 8;

/** Survival gameplay, ported from Castaway: gathering, crafting, building, stations, eating, drinking, inventory, death. */
/** how much dug sand (m³) makes one Sand in your pockets */
const SAND_PER = 0.06;

export class Game {
    readonly inv = new Inventory();
    readonly stats = new Stats();
    readonly sfx = new Sfx();
    readonly hud: Hud;
    readonly resources: Resources;
    readonly view: ViewModel;
    readonly structures: StructureManager;
    readonly building: BuildingSystem;
    readonly player: Player;
    /** armor worn: head, chest, legs */
    readonly worn = new Inventory(3, 0);
    readonly fishing: Fishing;
    readonly fauna: Fauna;
    /** the caves (and the chests in the huts and wrecks on the surface); three.js graphs under `ugRoot`, drawn by main */
    readonly under: Underground;
    readonly ugRoot = new THREE.Group();
    /** footprints in the sand, birds, flamingos and nesting turtles (three.js, drawn by natureMirror) */
    readonly prints = new Footprints();
    readonly birds: Birds;
    readonly flamingos = new Flamingos();
    readonly turtles: Turtles;
    /** three.js things drawn by natureMirror (main adds the island cats here too) */
    readonly natureRoot = new THREE.Scene();
    /** wild flowers to pick, and the ones people plant */
    readonly flowers: Flowers;
    /** the beds of soil people make, and what grows in them */
    readonly farm: Farm;
    private natureMirror: ThreeMirror;
    private walkers: Walker[] = [];
    /** saplings people plant, growing into trees */
    readonly saplings: Saplings;
    /** night things: the Stalker in the trees, and the twins on the beach */
    readonly stalkers: Stalkers;
    readonly twins: Twins;
    /** the speech bubbles, villagers' and twins' */
    private sayAll: (dt: number) => void;
    /** whales and passing ships far out at sea (the host decides when) */
    readonly offshore: Offshore;
    /** the stone circle on the hilltop, and Mario */
    readonly druids: Druids;
    /** the planet's little villagers (null on the island) */
    readonly villagers: Villagers | null = null;
    /** the planet's old beacons (null on the island) */
    readonly shrines: Shrines | null = null;
    /** what lies on the planet's sea floor, and the lights dropped there (null on the island) */
    readonly reef: Reef | null = null;
    /** what the village builds together (null on the island) */
    readonly projects: Projects | null = null;
    /** the planet's calendar: flower days, rain days, lantern nights (null on the island) */
    readonly calendar: Calendar | null = PLANET.on ? new Calendar() : null;
    /** Mario's warp pipe and the secret level */
    readonly warp: Warp;
    private pipeHinted = false;
    /** the blue stones' call: the alien invasion, fought from laser cannons round the circle */
    readonly invaders: Invaders;
    private ivEye = new THREE.Vector3();
    /** the guitar: a click strums the chord (R changes it); in VR the strings are real */
    readonly guitar: Guitar;
    /** the flute: blow it (hold the button), the finger buttons or keys 1-8 are the notes */
    readonly flute: Flute;
    /** the flute note button held on a touch screen (-1: none) */
    private fluteKey = -1;
    private fluteHinted = false;
    /** the drum you are playing, and every drum's sound */
    readonly drum: Drum;
    private guitarHinted = false;
    /** the giant water slide on the far side */
    readonly slide: Slide;
    /** the cloud door's skydive (set by main) */
    dive: Skydive | null = null;
    /** boats on the sea, and the storm out past the reef */
    readonly boats: Boats;
    /** submarines: glass bubbles for four, with a hatch on top */
    readonly subs: Subs;
    /** the deep sea past the reef: its glowing life and its treasure chests */
    readonly deepSea: DeepSea;
    /** the islets and wrecks out on the open sea */
    readonly openSea: OpenSea;
    private gulls: Gulls;
    private penguins: Penguins;
    /** butterflies fluttering about by day */
    readonly butterflies: Butterflies;
    /** the floodlights of the nearest submarine that has them on (ahead, astern): they borrow the fire light pool */
    private subLights = [{ x: 0, y: 0, z: 0, power: 0, range: 42 }, { x: 0, y: 0, z: 0, power: 0, range: 30 }];
    private subLightK = 0;
    /** the nearest lit submarine's front floodlight (x, y, z, dx, dy, dz, how bright): it lights up the drifting specks */
    readonly subLamp = new Float32Array(7);
    private pokeWas = false;
    /** (VR) the left stick up / down while driving a submarine */
    subRise = 0;
    /** (VR) the left stick left / right while driving a submarine: slide sideways */
    subStrafe = 0;
    private subAim: { ok: boolean; why: string; x: number; z: number; yaw: number } | null = null;
    private boatAim: { ok: boolean; why: string; x: number; z: number; yaw: number } | null = null;
    private boatTurn = 0;
    /** seconds since the giant wave hit (-1: not happening) */
    wreckT = -1;
    /** the desert's sand round the oasis (set by main): dig it, heap it, pour it */
    sand: Desert | null = null;
    private sandAcc = 0;
    private sandProbe = new Map<string, { x: number; y: number; z: number; cd: number }>();
    /** how blurred the view is while your eyes open (px; main puts it on the canvas) */
    eyeBlur = 0;
    private wreckStage = 0;
    /** the beach you began on */
    private beach: { x: number; z: number } | null = null;
    private wakeAt = { x: 0, z: 0, yaw: 0 };
    private wreckRaft = false;
    private wreckSub = false;
    private lidsEl: HTMLElement | null = null;
    private ivDir = new THREE.Vector3();
    /** doors hung in doorways, and pictures on the walls (with the paint editor) */
    readonly doors: Doors;
    readonly paintings: Paintings;
    readonly painter = new Painter();
    /** the picture this player is painting (multiplayer: nobody else can open it meanwhile) */
    paintingNid: string | null = null;
    private frameAim: FrameAim | null = null;
    /** showers and storms (the host decides; see world/weather). Set by main. */
    weather: Weather | null = null;
    /** schools of fish, and the glowing sea on some nights (the host decides at dusk) */
    readonly sealife: SeaLife;
    bioTonight = false;
    private bioHour = -1;
    private roofT = 0;
    private roofed = false;
    /** switch the presentation between the island and the caves (set by main) */
    onUnderground: ((on: boolean) => void) | null = null;
    private faunaMirror: ThreeMirror;
    readonly map: MapView;
    private fishPrompt: string | null = null;
    private deathMark: { x: number; z: number } | null = null;
    /** multiplayer: friends and pings for the map (set by net/sync) */
    mapExtras: { friends?: () => { x: number; z: number; name: string; color: string }[]; pings?: () => { x: number; z: number; name: string; color: string; age: number }[] } = {};
    /** VR: aim comes from the hand, not the head; the VR rig fills this in every frame */
    readonly vr = { active: false, eye: new Vector3(), dir: new Vector3(0, 0, -1), tip: null as Vector3 | null, handL: null as Vector3 | null, handR: null as Vector3 | null, head: null as Vector3 | null, headDir: null as Vector3 | null, haptic: null as null | ((strength: number) => void), paint: null as null | ((p: Painting, done: (data: string | null) => void) => void) };
    /** multiplayer glue (set by net/sync) */
    netId = 0;
    net: {
        hitPlayer?: (id: number, dmg: number) => void;
        hitAnimal?: (idx: number, dmg: number, px: number, pz: number) => void;
        hurtRemote?: (target: number, dmg: number, fx: number, fz: number, by: string) => void;
        /** everyone the animals might go after (multiplayer host) */
        targets?: () => FaunaTarget[];
        rayPlayer?: (eye: Vector3, dir: Vector3, reach: number) => { id: number; name: string; dist: number } | null;
        /** is another player lying on the lounger here? */
        lyingOn?: (x: number, z: number) => boolean;
        inUse?: (s: Structure) => string | null;
        /** a raft engine switched on or off (everybody sees it, and the raft moves for whoever is aboard) */
        engine?: (nid: string, on: boolean) => void;
        slept?: () => void;
        died?: () => void;
        /** the host tells everybody whether the sea glows tonight; clients just follow */
        bio?: (on: boolean) => void;
        bioRemote?: boolean;
        /** washed up after the wreck: ask the host for fine weather */
        calm?: () => void;
    } = {};
    /** bumps on every swing so other players can animate it */
    swings = 0;

    private input: Input;
    private spawn: GameOpts["spawn"];
    private clock: GameOpts["clock"];
    private dir = new Vector3();
    private eye = new Vector3();
    private eatCd = 0;
    private vrCd = 0;
    /** the sun lounger you are lying on, and the way it faces (your body faces its foot end) */
    lounger: Structure | null = null;
    loungeYaw = 0;
    private loungeT = 0;
    /** a headset swing in progress: what the tool's head touches is hit; if nothing, the old aim when it ends */
    private vrSwingT = 0;
    private seaCd = 0;
    private drinkCd = 0;
    private hurtCd = 0;
    private stepDist = 0;
    private airVy = 0;
    private wasGround = true;
    private wasSwim = false;
    private wasUnder = false;
    private airWarned = false;
    private deathHandled = false;
    private assist: number;
    private placeYaw = 0;
    private lastHeld: ItemId | null = null;
    private pieceIdx = 0;
    private hold: { target: object; t: number } | null = null;
    private openS: Structure | null = null;
    private bed: Structure | null = null;
    private sleeping = false;
    /** drinking at a spring this frame (avatars show it) */
    drinking = false;
    private torchPlace = false;
    /** a torch out in placing mode (not carried) */
    get torchPlacing() { return this.torchPlace; }

    get armorPct() { let t = 0; for (const s of this.worn.slots) if (s) t += ITEMS[s.id].armor?.def ?? 0; return Math.min(75, t); }
    get armorCode() { let c = 0; for (const s of this.worn.slots) c = c * 10 + (s ? ITEMS[s.id].armor?.tier ?? 0 : 0); return c; }
    get equipped() { return this.under?.cat?.active ? undefined : this.inv.slots[this.hud.selected]; }
    get equippedDef() { const e = this.equipped; return e ? ITEMS[e.id] : null; }
    /** how fast your avatar is walking (for its legs): standing still at a boat's wheel, however fast the boat goes */
    get walkSpeed() { return this.boats.atHelm || this.subs.mine ? 0 : Math.hypot(this.player.vel.x, this.player.vel.z); }
    /** true while I sit at a submarine's controls (VR: the sticks drive it) */
    get subHelm() { return !!this.subs.mine && this.subs.seat === 0; }
    get uiBlocking() { return this.hud.inventoryOpen || this.map.open || this.stats.dead || this.sleeping || this.painter.open; }
    /** the body stops only when you are dead or asleep: with a menu or the map open it carries on (falling, riding a boat or a sub) */
    get bodyFrozen() { return this.stats.dead || this.sleeping; }
    get isSleeping() { return this.sleeping; }
    get openStruct() { return this.openS; }
    get bedNid() { return this.hasBed ? this.bed!.nid : null; }
    setBedByNid(nid: string | null) { this.bed = nid ? this.structures.list.find((q) => q.nid === nid) ?? null : null; }
    private get hasBed() { return !!this.bed && this.structures.list.includes(this.bed); }

    constructor(o: GameOpts) {
        this.player = o.player;
        this.input = o.input;
        this.spawn = o.spawn;
        this.clock = o.clock;
        this.assist = o.input.touch ? 1.4 : 1;
        this.inv.add("rock", 1);
        this.worn.accepts = (slot, id) => ITEMS[id].armor?.slot === ARMOR_SLOTS[slot];
        this.hud = new Hud(this.inv, this.worn);
        this.resources = new Resources(o.scene, o.vegetation, o.springSpots, o.shadows);
        this.view = new ViewModel(o.scene, o.camera);
        this.structures = new StructureManager(o.scene, o.vegetation.colliders, o.shadows);
        if (PLANET.on) this.structures.makeHearth();
        this.building = new BuildingSystem(o.scene, o.vegetation.colliders, o.shadows);
        this.structures.ceilingAt = (x, y, z) => {
            const e = new Vector3(x, y + 0.4, z), hit = this.building.findPiece(e, new Vector3(0, 1, 0), 4.5);
            if (hit && (hit.piece.kind === "roof" || hit.piece.kind === "floor" || hit.piece.kind === "foundation")) return e.y + hit.dist;
            // (under a raft's upper floor)
            return this.boats?.raftCeiling(x, y, z) ?? null;
        };
        // (boats' decks count as ground for setting things down: a drum on deck)
        this.structures.ground = (x, z, y) => Math.max(this.building.ground(x, z, y), this.boats ? this.boats.ground(x, z, y ?? 1e9) : -1e9);
        this.structures.touchesBuilding = (x, z, r, y) => this.building.touches(x, z, r, y) || !!this.boats?.raftTouches(x, z, r, y);
        // (the posts of railings on rafts too: a torch on a raft's railing sails with it)
        this.structures.railPosts = () => this.boats ? [...this.building.railPosts(), ...this.boats.raftRailPosts()] : this.building.railPosts();
        this.structures.railPostAt = (x, z, y) => this.building.railPostAt(x, z, y) || !!this.boats?.raftRailPosts().some((o) => Math.abs(o.x - x) < 0.06 && Math.abs(o.z - z) < 0.06 && Math.abs(o.y - y) < 0.08);
        this.building.blockedByStructures = this.structures.blockedBox;
        this.structures.onEmber = (x, y, z) => this.resources.burst(new Vector3(x, y, z), "ember", 1, 1.5);
        this.view.onHit = () => this.swingHit();
        {
            // Castaway's wildlife runs on three.js objects; ThreeMirror draws them with Babylon
            const holder = new THREE.Scene();
            this.fauna = new Fauna(holder, o.vegetation.colliders, o.shadows, o.spawn, o.shadows ? 1 : 0.7);
            const fur = new PBRMaterial("fur", o.scene);
            fur.albedoColor = Color3.White();
            fur.roughness = 0.86;
            fur.metallic = 0;
            this.faunaMirror = new ThreeMirror(o.scene, this.fauna.group, fur, o.shadows);
            const f = this.fauna;
            f.onSound = (w, x, z) => {
                const d = Math.hypot(x - this.player.pos.x, z - this.player.pos.z);
                this.sfx.animal(w, 1 - d / (w === "gull" ? 90 : w === "roar" || w === "growl" ? 60 : w === "creep" || w === "hiss" ? 34 : w === "sing" ? 42 : 38));
            };
            f.onDrop = (id, n, x, y, z) => { this.resources.pickups.spawn(id, n, x, y, z); };
            f.onBlood = (x, y, z, n) => this.resources.burst(new Vector3(x, y, z), "flesh", n, 3);
            f.blocked = (x, z, r, y) => this.building.touches(x, z, r, y + 0.3);
            f.nearFire = (x, z, r) => this.structures.list.some((q) => q.lit && q.kind !== "raft_engine" && Math.hypot(q.x - x, q.z - z) < r);
            f.onHurtPlayer = (dmg, fx, fz, by, target) => {
                if (target !== this.netId) { this.net.hurtRemote?.(target, dmg, fx, fz, by); return; }
                this.hurtPlayer(dmg, fx, fz, by);
            };
        }
        this.turtles = new Turtles(this.natureRoot, o.shadows);
        this.saplings = new Saplings(o.vegetation, this.resources);
        this.stalkers = new Stalkers(this.natureRoot, o.vegetation.colliders);
        this.twins = new Twins(this.natureRoot, !!o.shadows);
        const speech = new Speech(this.natureRoot, () => this.player.pos); let words: readonly Line[] = [];
        this.sayAll = (dt) => { const t = this.twins.talking(dt); speech.set(t ? [...words, { id: 6, name: "The twins", more: false, ...t }] : words); };
        this.offshore = new Offshore(this.natureRoot);
        this.druids = new Druids(this.natureRoot, o.vegetation.colliders, o.shadows);
        this.druids.say = (t) => this.hud.message(t);
        if (PLANET.on) {
            const vl = this.villagers = new Villagers(this.natureRoot, o.vegetation.colliders, o.spawn, o.vegetation.nodes, [{ ...this.druids.centre, r: 14 }, ...o.springSpots.map((p) => ({ x: p.x, z: p.z, r: p.r ?? 5 }))], o.shadows);
            vl.say = (t) => this.hud.message(t);
            this.shrines = new Shrines(this.natureRoot, o.vegetation.colliders, o.spawn, o.vegetation.nodes, [{ ...this.druids.centre, r: 14 }, { ...vl.place, r: 30 }, ...o.springSpots.map((p) => ({ x: p.x, z: p.z, r: p.r ?? 5 }))], o.shadows);
            this.shrines.list.forEach((s, i) => this.structures.setBeacon(i, ...s.fire, s.size, false));
            const pr = this.projects = new Projects(this.natureRoot, o.vegetation.colliders, o.shadows, o.shadows, o.spawn); vl.projects = pr;
            this.structures.setBeacon(3, 0, -50, 0, 2.6, false, true); pr.onDone = (k) => vl.cheerFor(PLANS[k].done);
            vl.onTalk = (l) => { words = l; };
            this.twins.camp = { out: (x, z) => vl.out(x, z), way: (a, b) => vl.way(a, b), stroll: () => vl.stroll(), playing: () => vl.playing, play: () => vl.encore(), standing: () => vl.standing(), built: (b) => vl.built(b), stands: (a) => vl.stands(a), next: () => vl.next };
            this.twins.onCome = () => this.vr.haptic?.(0.4);
            vl.pieces = () => { const out: Seen[] = []; for (const p of this.building.pieces) { const g = p.group.position; out.push({ kind: p.kind, x: g.x, z: g.z, H: p.H, L: p.L, axis: p.axis }); } return out; };
            vl.things = () => this.structures.list;
            vl.bag = { count: (id) => this.inv.count(id), take: (id, n) => { this.inv.remove(id, n); }, give: (id, n) => this.give(id, n), name: (id, n) => { const w = ITEMS[id].name.toLowerCase(); return n > 1 && /(sapling|orchid|pot|coconut|diamond|torch)$/.test(w) ? w + (w.endsWith("ch") ? "es" : "s") : w; } };
            vl.garden = {
                trees: () => this.saplings.list, treeOk: (x, z) => !this.saplings.check(x, z) && this.saplings.free(x, z),
                tree: (x, z) => { const y = heightAt(x, z); if (this.saplings.plant(x, y, z) && Math.hypot(this.player.pos.x - x, this.player.pos.z - z) < 40) this.resources.burst(new Vector3(x, y + 0.1, z), "wood", 6, 2); },
                flowers: () => this.flowers.planted, flowerOk: (x, z) => !this.flowers.check(x, z),
                flower: (k, x, z) => { this.flowers.plant(k, x, heightAt(x, z), z); },
            };
            vl.field = {
                soil: (x, z) => this.farm.get(...bedCell(x, z)) ?? null,
                canTill: (x, z) => !this.farm.check(...bedCell(x, z)),
                act: (a, x, z, c) => { const [i, j] = bedCell(x, z), f = this.farm; if (a === "till") f.till(i, j); else if (a === "plant") f.plant(i, j, c); else if (a === "harvest") f.harvest(i, j); else if (a === "water") f.water(i, j); },
                fx: (a, x0, z0) => { const p = this.player.pos, x = nearBy(x0, p.x), z = nearBy(z0, p.z); if (Math.hypot(x - p.x, z - p.z) < 30) this.resources.burst(new Vector3(x, heightAt(x, z) + (a === "water" ? 0.3 : 0.1), z), a === "water" ? "water" : a === "harvest" ? "leaf" : "sand", a === "harvest" ? 6 : 4, a === "water" ? 0.8 : 1.1); },
            };
            vl.help = {
                beacon: (x, z) => { const s = this.shrines!; return { lit: s.list.filter((q) => q.lit).length, to: s.dark(x, z) }; },
                ore: (x, z) => { let b: { dx: number; dz: number } | null = null, d = 1e9; for (const n of o.vegetation.nodes) { if (n.kind !== "ore" || n.depleted) continue; const dx = nearBy(n.x, x) - x, dz = nearBy(n.z, z) - z, q = Math.hypot(dx, dz); if (q < d) { d = q; b = { dx, dz }; } } return b; },
                rain: () => { const w = this.weather; if (!w) return null; if (w.kind !== 0) return 0; const h = w.left / 62.5; return h < 12 ? h : null; },
                water: (x, z) => { let n = 0; for (const b of [...this.farm.beds.values()]) { const m = this.farm.mid(b); if (n > 29 || b.crop < 0 || b.grow >= 1 || b.wet > 0 || vl.owns(b.i + 0.5, b.j + 0.5) || Math.hypot(nearBy(m.x, x) - x, nearBy(m.z, z) - z) > 70) continue; n += this.farm.water(b.i, b.j); } return n; },
            };
            vl.flute = this.sfx.flutist();
            vl.onTake = () => this.sfx.pickup();
            vl.onGive = () => { this.sfx.craft(); this.vr.haptic?.(0.6); };
            this.building.keepOut = { x: vl.place.x, z: vl.place.z, r: 4.2, why: "This is the villagers' shelter: build a little further away" };
        }
        this.warp = new Warp(this.natureRoot, o.vegetation.colliders, !!o.shadows);
        this.warp.say = (t) => this.hud.message(t);
        this.warp.sfx = this.sfx;
        this.warp.voice = (line) => {
            if (line === "start") this.druids.sayItsMe(1);
            else {
                // (no recording of this one: the browser's own voice, pitched up, if it has one)
                try { const u = new SpeechSynthesisUtterance("Thanks for the help, everybody! Those pipes are fixed!"); u.pitch = 1.25; u.rate = 1.05; window.speechSynthesis?.speak(u); } catch { /* */ }
            }
        };
        this.warp.onExit = () => {
            // out of the pipe, next to it, facing it
            const P = this.warp.pipeAt, p = this.player;
            p.ride = null;
            if (P) {
                const a = (this.netId % 6) * 1.05, x = P.x + Math.sin(a) * 2.6, z = P.z + Math.cos(a) * 2.6;
                p.teleport(x, this.building.ground(x, z, P.y + 2), z, Math.atan2(x - P.x, z - P.z));
            }
            this.sfx.pipe8();
            this.hud.message(`You pop out of the pipe, back ${PLANET.on ? "on the planet" : "on the island"}.`);
        };
        this.guitar = new Guitar(this.sfx);
        this.flute = new Flute(this.sfx);
        this.drum = new Drum(this.sfx);
        this.slide = new Slide(this.natureRoot, o.vegetation.colliders, o.shadows);
        this.slide.say = (t) => this.hud.message(t);
        this.slide.sound = (k, v) => { if (k === "splash") this.sfx.splash(v); else if (k === "land") this.sfx.splash(0.6); else this.sfx.whoosh(); };
        this.boats = new Boats(this.natureRoot, !!o.shadows);
        this.player.roam = (x, z) => this.boats.list.some((b) => Math.hypot(b.x - x, b.z - z) < 30) || this.subs.list.some((b) => Math.hypot(b.x - x, b.z - z) < 30);
        // things set down on a deck (a drum, a torch, a box...) sail with the boat
        this.structures.deckSpot = (x, y, z, yaw) => this.boats.deckSpot(x, y, z, yaw);
        this.structures.deckWorld = (n, l, out) => this.boats.deckWorld(n, l, out);
        this.boats.surface = (x, z) => this.player.surfaceAt(x, z);
        this.boats.say = (t) => this.hud.message(t);
        this.boats.sfx = this.sfx as never;
        this.boats.shake = (a) => this.player.shake(a);
        // the flute's note buttons (touch screens): hold one to play it
        {
            const box = document.getElementById("flute-keys");
            if (box) NOTE_NAMES.forEach((n, i) => {
                const b = document.createElement("button"); b.type = "button"; b.textContent = i === 7 ? "Do'" : n;
                const end = () => { if (this.fluteKey === i) this.fluteKey = -1; b.classList.remove("on"); };
                b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.fluteKey = i; b.classList.add("on"); });
                b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end); b.addEventListener("lostpointercapture", end);
                box.appendChild(b);
            });
        }
        // raft engines switched on, on a boat's deck: the way they face (summed; a pair facing the same way is no faster)
        this.boats.engines = (b) => {
            let x = 0, z = 0, n = 0;
            for (const s of this.structures.list) if (s.kind === "raft_engine" && s.lit && s.deck?.n === b.nid) { x -= Math.sin(s.yaw); z -= Math.cos(s.yaw); n++; }
            if (!n) return null;
            const l = Math.hypot(x, z);
            return l < 0.05 ? null : { x: x / Math.max(l, n === 1 ? 1 : l), z: z / Math.max(l, n === 1 ? 1 : l) };
        };
        this.boats.onWreck = () => this.startWreck();
        this.subs = new Subs(this.natureRoot, !!o.shadows);
        this.subs.surface = (x, z) => this.player.surfaceAt(x, z);
        this.subs.say = (t) => this.hud.message(t);
        this.subs.sfx = this.sfx as never;
        this.subs.shake = (a) => this.player.shake(a);
        this.deepSea = new DeepSea(this.natureRoot);
        if (PLANET.on) { const rf = this.reef = new Reef(this.natureRoot); this.subs.blips = (x, z, r) => rf.blips(x, z, r); }
        this.openSea = new OpenSea(this.natureRoot, this.deepSea, o.vegetation.colliders);
        o.vegetation.groundShown = (x, z) => this.openSea.shows(x, z);
        this.openSea.onChange = () => o.vegetation.recull();
        this.gulls = new Gulls(this.natureRoot);
        this.penguins = new Penguins(this.natureRoot);
        this.penguins.chirp = (x, z, v) => this.sfx.at(x, heightAt(x, z) + 0.6, z, () => this.sfx.squawk(1, v > 0.9));
        this.butterflies = new Butterflies(this.natureRoot);

        // (the slide's tower platform and boats' decks are ground too)
        this.player.world = {
            ground: (x, z, y) => Math.max(this.building.ground(x, z, y), this.slide.ground(x, z, y ?? -1e9), this.boats.ground(x, z, y ?? 1e9), this.subs.ground(x, z, y ?? 1e9)),
            resolve: (x, z, r, feetY, out) => { this.building.resolve(x, z, r, feetY, out); this.boats.resolve(out.x, out.z, r, feetY, out); this.subs.resolve(out.x, out.z, r, feetY, out); },
        };
        this.invaders = new Invaders(this.natureRoot);
        {
            const C = this.druids.centre, a0 = 0.26; // (the ring's gap: the entrance, towards the sunrise)
            this.invaders.setSite(C.x, C.y, C.z, Math.atan2(-Math.cos(a0), -Math.sin(a0)));
        }
        this.invaders.say = (t) => this.hud.message(t);
        this.invaders.sfx = this.sfx;
        this.invaders.onJolt = () => { this.player.shake(0.7); this.vr.haptic?.(1); };
        this.druids.busy = () => this.invaders.running;
        this.druids.onCall = (c) => { if (c === "blue") this.invaders.hostStart(this.druids.players().map((q) => q.id)); };
        this.invaders.onSeat = (x, y, z, yaw) => {
            const p = this.player;
            this.invaders.setHome({ x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw });
            if (this.hud.inventoryOpen) this.setInventory(false);
            p.teleport(x, y, z, yaw); p.pitch = 0.45;
            p.ride = () => { if (!this.invaders.seated) return false; p.pos.set(x, y, z); return true; };
        };
        this.invaders.onRelease = () => {
            const h = this.invaders.homeSpot, p = this.player;
            if (h) p.teleport(h.x, h.y + 0.05, h.z, h.yaw);
        };
        this.warp.onFinished = () => {
            this.druids.setPhase("idle");
            this.hud.message("Bob waves goodbye and goes home. The sky clears.");
        };
        this.druids.myId = () => this.netId;
        this.druids.players = () => (this.net.targets?.() ?? [{ id: this.netId, x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z }]).filter((p) => Math.abs(p.x) < 500 && Math.abs(p.z) < 500);
        this.druids.drone = () => this.sfx.summonDrone();
        this.druids.sound = (k, v) => { if (k === "bonk") this.sfx.bonk(); else if (k === "hop") this.sfx.hop(v); else if (k === "poof") this.sfx.poof(v); else if (k === "touch") this.sfx.hum(v); else this.sfx.whoosh(); };
        this.offshore.sound = (k, v) => { if (k === "blow") this.sfx.blow(v); else if (k === "splash") this.sfx.bigSplash(v); else this.sfx.horn(v); };
        // (on the planet it makes no sound at all: you see it on the horizon, the ward lanterns turn blue, the villagers say so)
        this.stalkers.onSound = PLANET.on ? null : (w, x, z) => this.fauna.onSound?.(w, x, z);
        this.stalkers.safe = (x, y, z) => this.structures.warded(x, z) || this.structures.ceilingAt?.(x, y, z) != null;
        this.stalkers.onFar = () => this.villagers?.warn();
        this.twins.onSound = (w, x, z) => this.fauna.onSound?.(w, x, z);
        this.twins.nearFire = (x, z, r) => this.structures.list.some((q) => q.lit && q.kind !== "raft_engine" && Math.hypot(q.x - x, q.z - z) < r);
        this.stalkers.nearFire = (x, z, r) => this.structures.hearthNear(x, z, r) || this.structures.list.some((q) => q.lit && q.kind !== "raft_engine" && Math.hypot(q.x - x, q.z - z) < r);
        this.doors = new Doors(o.scene, this.building, o.shadows);
        this.paintings = new Paintings(o.scene, o.shadows);
        this.paintings.raftWorld = (n, key, l, out) => this.boats.raftWallWorld(n, key, l, out);
        this.building.afterRemove = (p, silent) => {
            // a doorway came down: its door drops out; pictures on a wall fall off
            const d = this.doors.wallGone(p.key);
            if (d && !silent) { const g = p.group.position; this.resources.pickups.spawn("door", 1, g.x + 0.6, this.building.ground(g.x + 0.6, g.z + 0.6, p.H + 0.5), g.z + 0.6); }
            // a railing came down: a torch standing on a post that is now gone drops to the ground
            if (p.kind === "railing") for (const s of [...this.structures.list]) {
                if (s.kind !== "torch" || Math.abs(s.y + StructureManager.POST_SINK - (p.H + RAIL_H + 0.11)) > 0.06) continue;
                if (this.building.railPostAt(s.x, s.z, s.y + StructureManager.POST_SINK, p)) continue;
                const onIt = p.axis === "x" ? Math.abs(s.z - p.j * CELL) < 0.05 && s.x > p.i * CELL - 0.05 && s.x < (p.i + 1) * CELL + 0.05
                    : Math.abs(s.x - p.i * CELL) < 0.05 && s.z > p.j * CELL - 0.05 && s.z < (p.j + 1) * CELL + 0.05;
                if (!onIt) continue;
                this.structures.remove(s, silent);
                if (!silent) this.resources.pickups.spawn("torch", 1, s.x, this.building.ground(s.x, s.z, p.H + 0.5), s.z);
            }
            for (const q of this.paintings.wallGone(p.key)) {
                if (silent) continue;
                const x = q.x + Math.sin(q.yaw) * 0.5, z = q.z + Math.cos(q.yaw) * 0.5;
                this.resources.pickups.spawn("picture_frame", 1, x, this.building.ground(x, z, q.y), z);
            }
        };
        this.saplings.onGrow = (p) => this.resources.burst(new Vector3(p.x, p.y + 0.6, p.z), "leaf", 8);
        {
            const q = o.vegetation.q, vr = isProbablyHeadset();
            this.flowers = new Flowers(o.scene, q.name === "low" ? 46 : 60, o.shadows, vr ? 1400 : q.name === "high" ? 3200 : 2400);
            this.resources.flowers = this.flowers;
            this.farm = new Farm(o.scene, q.name === "low" ? 46 : 64, q.name === "low" || vr);
            this.colliders = o.vegetation.colliders;
            this.shrubs = o.vegetation.shrubs;
            this.farm.blocked = (x, z) => this.bedBlocked(x, z);
            if (this.villagers) this.farm.theirs = (x, z) => this.villagers!.owns(x, z);
            this.farm.onRipe = (x, y, z) => { if (Math.hypot(x - this.player.pos.x, z - this.player.pos.z) < 30) this.resources.burst(new Vector3(x, y + 0.4, z), "leaf", 5); };
        }
        this.birds = new Birds(o.vegetation);
        this.natureRoot.add(this.prints.mesh, this.birds.group, this.flamingos.group);
        this.sealife = new SeaLife(this.natureRoot, !o.shadows);
        this.natureMirror = new ThreeMirror(o.scene, this.natureRoot, null, o.shadows, {
            custom: (m) => (m.name.startsWith("fish") ? fishMaterial(o.scene, FISH_WIGGLE[+m.name.slice(4)] ?? 0.1)
                : m.name === "skyMirror" ? skyMirrorMaterial(o.scene) : m.name === "woodSlab" ? deckMaterial(o.scene) : m.name === "woodWall" ? deckWallMaterial(o.scene) : m.name === "glass" ? glassMaterial(o.scene) : druidMaterial(o.scene, m)),
        });
        this.birds.sound = (k, v) => { if (k === "chirp") this.sfx.chirp(v); else this.sfx.flutter(v); };
        this.flamingos.sound = (k, v) => { if (k === "honk") this.sfx.honk(v); else this.sfx.flutter(v); };
        {
            const pk = this.resources.pickups, tu = this.turtles;
            tu.layEgg = (x, y, z) => pk.spawn("turtle_egg", 1, x, y, z)?.nid ?? null;
            tu.eggThere = (nid) => pk.byId.has(nid);
            tu.takeEgg = (nid) => { const p = pk.byId.get(nid); if (p) pk.remove(p); };
            tu.onSand = (x, y, z, n) => { if (Math.hypot(x - this.player.pos.x, z - this.player.pos.z) < 90) this.resources.burst(new Vector3(x, y, z), "sand", n, 2.2); };
            this.resources.onTreeHit = (x, z) => this.birds.treeHit(x, z);
            tu.onArrive = (x, z) => { if (!this.under.active && Math.hypot(x - this.player.pos.x, z - this.player.pos.z) < 170) this.hud.message("Sea turtles are coming ashore to nest. Watch them, but give them room."); };
        }
        this.under = new Underground({
            scene: this.ugRoot, player: o.player,
            present: (on) => this.onUnderground?.(on),
            message: (t) => this.hud.message(t), gain: () => {},
            give: (id, n) => { this.give(id, n); return n; },
            canFit: (id, n) => this.inv.canFit(id, n),
            burst: (p, fx, n) => this.resources.burst(new Vector3(p.x, p.y, p.z), fx as HitFx, n),
            sfx: { hit: (k) => this.sfx.hit(k as never), denied: () => this.sfx.denied(), pickup: () => this.sfx.pickup(), creak: () => this.sfx.creak(), swing: () => this.sfx.swing() },
        });
        this.map = new MapView();
        this.map.onClose = () => this.toggleMap(false);
        this.fishing = new Fishing(o.scene, () => o.scene.activeCamera!, {
            message: (m) => this.hud.message(m),
            splash: (x, y, z, n) => this.resources.burst(new Vector3(x, y, z), "water", n, 3.2),
            sound: (w) => this.sfx.fish(w),
            caught: (n) => {
                this.give("raw_fish", n);
                this.hud.message(n > 1 ? "You caught two fish!" : "You caught a fish!");
                this.vr.haptic?.(0.8);
                this.wearHeld();
            },
            prompt: (t) => { this.fishPrompt = t; },
        });
        this.fishing.surface = (x, z) => this.player.surfaceAt(x, z);
        this.player.onLand = (v) => {
            if (this.stats.dead || this.under.camp?.active || this.under.town?.active || this.under.lava?.active) return;
            const d = (v - 14) * 6;
            if (d < 1) return;
            this.stats.hurt(d, "fall");
            this.player.shake(Math.min(1, d / 40));
            this.sfx.hurt();
            this.vr.haptic?.(0.9);
            this.hud.message(d > 30 ? "A brutal landing!" : "Ouch, that hurt!");
        };
        // (a tree landing, a rock crumbling: heard from where it happens, whoever chopped or mined it)
        this.resources.onImpact = (x, _y, z, k) => {
            const d = Math.hypot(x - this.player.pos.x, z - this.player.pos.z);
            const near = Math.max(0, 1 - d / 40);
            this.player.shake(k * 1.6 * near);
            this.vr.haptic?.(Math.min(1, near * k));
            this.sfx.at(x, _y, z, () => this.sfx.thump(Math.max(0.3, k)));
        };
        this.resources.onCrumble = (x, _y, z, kind) => {
            const d = Math.hypot(x - this.player.pos.x, z - this.player.pos.z);
            this.player.shake(Math.max(0, 0.55 - d / 14));
            this.sfx.at(x, _y + 0.5, z, () => this.sfx.crumble(kind === "ore"));
        };
        this.hud.onClose = () => this.setInventory(false);
        this.hud.onUse = (slot) => { const it = this.inv.slots[slot]; if (it && ITEMS[it.id].armor) this.wearFromBag(slot); else this.eatSlot(slot); };
        this.hud.onTakeOff = (i) => this.takeOff(i);
        this.hud.onDrop = (slot, all) => this.dropSlot(slot, all);
        this.hud.onRespawn = () => this.respawn();
        this.hud.onCraft = (r) => this.craftRecipe(r);
        this.hud.onFuel = (n, kind) => this.addFuel(n, kind);
        this.hud.onXfer = (fromCont, slot) => this.transfer(fromCont, slot);
        this.hud.onChip = () => { if (this.equippedDef?.kind === "plan") this.cyclePiece(1); };
        this.input.onInventory = () => this.toggleInventory();
        this.input.onCraft = () => this.toggleCraft();
        this.input.onMap = () => this.toggleMap();
        this.input.onMute = () => { this.sfx.setMuted(!this.sfx.muted); this.hud.message(this.sfx.muted ? "Sound off" : "Sound on"); };
        this.stats.onHurt = () => {
            this.hud.flashHurt();
            if (this.hurtCd <= 0) { this.sfx.hurt(); this.hurtCd = 0.6; }
        };
        window.addEventListener("keydown", (e) => { if (e.code === "Escape" && this.hud.inventoryOpen && performance.now() - this.hud.openedAt > 400) this.setInventory(false); });
    }

    // ------------------------------------------------------------ armor
    wearFromBag(i: number) {
        const s = this.inv.slots[i], def = s ? ITEMS[s.id] : null;
        if (!s || !def?.armor) return;
        const wi = ARMOR_SLOTS.indexOf(def.armor.slot), cur = this.worn.slots[wi];
        this.worn.slots[wi] = s;
        this.inv.slots[i] = cur;
        this.inv.emit();
        this.worn.emit();
        this.sfx.pickup();
        this.hud.message(`Wearing ${def.name}. Armor ${this.armorPct}%.`);
    }
    takeOff(wi: number) {
        const s = this.worn.slots[wi];
        if (!s) return;
        if (this.inv.add(s.id, 1, s.dur) > 0) { this.hud.message("Your bag is full"); this.sfx.denied(); return; }
        this.worn.slots[wi] = null;
        this.worn.emit();
        this.sfx.pickup();
    }
    private wearArmor(dmg: number) {
        const n = Math.max(1, Math.round(dmg / 10));
        this.worn.slots.forEach((s, i) => {
            if (!s || s.dur === undefined) return;
            s.dur -= n;
            if (s.dur <= 0) { this.hud.message(`Your ${ITEMS[s.id].name} broke!`); this.sfx.tool_break(); this.worn.slots[i] = null; }
        });
        this.worn.emit();
    }

    // ------------------------------------------------------------ menus
    /** on a flat screen the board is the menu: the map is its Map tab (set by main) */
    /** builds, a little at a time behind the loading screen, what would hold the game up the first time it is needed */
    *warm(): Generator<void> {
        yield* this.view.warm();
        yield* this.resources.cuts.warm();
        yield* this.resources.pickups.warm();
        this.twins.preview = 4;
    }

    menuBoard: ((tab: "map" | "bag" | "craft") => void) | null = null;
    toggleMap(open = !this.map.open) {
        if (this.menuBoard && !this.vr.active) { if (!this.stats.dead && !this.sleeping) this.menuBoard("map"); return; }
        if (open && (this.stats.dead || this.sleeping)) return;
        if (open && this.hud.inventoryOpen) this.setInventory(false);
        this.map.setOpen(open);
        this.input.uiOpen = open || this.stats.dead || this.sleeping;
        if (open) { if (document.pointerLockElement) document.exitPointerLock(); }
        else if (!this.input.touch && !this.vr.active) this.input.requestLock();
    }

    toggleInventory() {
        if (this.stats.dead || this.sleeping) return;
        if (this.menuBoard && !this.vr.active && !this.hud.inventoryOpen) { this.menuBoard("bag"); return; }
        this.setInventory(!this.hud.inventoryOpen);
    }
    toggleCraft() {
        if (this.stats.dead || this.sleeping) return;
        if (this.menuBoard && !this.vr.active && !this.hud.inventoryOpen) { this.menuBoard("craft"); return; }
        if (this.hud.inventoryOpen && this.hud.tab === "craft") this.setInventory(false);
        else if (this.hud.inventoryOpen) this.hud.setTab("craft");
        else this.setInventory(true, "craft");
    }
    setInventory(open: boolean, tab: "bag" | "craft" = "bag") {
        this.hud.setInventory(open, tab);
        if (!open) this.openS = null;
        this.input.uiOpen = open || this.stats.dead || this.sleeping;
        if (open) { if (document.pointerLockElement) document.exitPointerLock(); }
        else if (!this.input.touch && !this.vr.active) this.input.requestLock();
    }

    /** Something hit the local player. `by` is an animal kind or a player's name. */
    hurtPlayer(dmg: number, fx: number, fz: number, by: string) {
        if (this.stats.dead || this.sleeping) return;
        const p = this.player, dx = p.pos.x - fx, dz = p.pos.z - fz, l = Math.hypot(dx, dz) || 1;
        p.vel.x += (dx / l) * 5;
        p.vel.z += (dz / l) * 5;
        this.stats.hurt(dmg * (1 - this.armorPct / 100), "attack");
        this.wearArmor(dmg);
        this.vr.haptic?.(1);
        this.player.shake(0.9);
        this.sfx.hurt();
        this.hud.message(`${by} hit you!`);
        if (this.stats.dead) this.stats.deathCause = `${by} killed you.`;
    }

    private eatSlot(i: number) {
        const s = this.inv.slots[i];
        if (!s) return;
        const f = ITEMS[s.id].food;
        if (!f) return;
        if (this.stats.hunger >= 99 && this.stats.thirst >= 99) { this.hud.message("You're not hungry or thirsty"); this.sfx.denied(); return; }
        this.stats.eat(f.hunger, f.thirst, f.health ?? 0);
        this.inv.takeAt(i, 1);
        this.view.eat();
        this.sfx.eat();
    }
    private dropSlot(i: number, all: boolean) {
        const s = this.inv.slots[i];
        if (!s) return;
        const out = this.inv.takeAt(i, all ? s.count : 1);
        if (out) this.dropInFront(out.id, out.count, out.dur);
    }
    private dropInFront(id: ItemId, count: number, dur?: number) {
        const p = this.player;
        const x = p.pos.x - Math.sin(p.yaw) * 1.3, z = p.pos.z - Math.cos(p.yaw) * 1.3;
        const y = Math.max(this.building.ground(x, z, this.player.pos.y + 0.5), -0.05);
        if (!this.resources.pickups.spawn(id, count, x, y, z, dur)) {
            this.inv.add(id, count, dur);
            this.hud.message("Too many items on the ground here");
        }
    }
    /** Puts items in the bag; whatever doesn't fit is dropped at your feet. */
    give(id: ItemId, n: number) {
        const left = this.inv.add(id, n);
        if (left > 0) this.dropInFront(id, left);
        this.hud.gain(id, n - left);
    }

    // ------------------------------------------------------------ crafting, stations, containers
    private craftRecipe(r: Recipe) {
        if (r.bench && !this.structures.nearBench(this.player.pos.x, this.player.pos.y, this.player.pos.z, BENCH_REACH)) {
            this.hud.message("You need to be near a workbench");
            this.sfx.denied();
            return;
        }
        if (craft(this.inv, r)) { this.villagers?.notice("craft"); this.sfx.craft(); this.hud.gain(r.out, r.count); this.hud.crafted(r.out); }
        else { this.hud.message(this.inv.canFit(r.out, r.count) < r.count ? "Inventory full" : "Missing materials"); this.sfx.denied(); }
    }
    private addFuel(n: number, kind?: "wood" | "coal") {
        const s = this.openS;
        if (!s) return;
        // (a chosen kind: only that; otherwise coal first, then wood)
        const coal = kind === "wood" ? 0 : Math.min(n, this.inv.count("coal")), wood = kind === "coal" ? 0 : Math.min(n, this.inv.count("wood"));
        if (kind && coal <= 0 && wood <= 0) { this.hud.message(`You have no ${kind}`); this.sfx.denied(); return; }
        if (coal <= 0 && wood <= 0) { this.hud.message("You need wood or coal"); this.sfx.denied(); return; }
        if (s.fuel >= MAX_FUEL - 1) { this.hud.message("It is full of fuel"); return; }
        if (coal > 0) { this.inv.remove("coal", coal); this.structures.addFuel(s, coal * COAL_BURN); }
        else { this.inv.remove("wood", wood); this.structures.addFuel(s, wood); }
        this.sfx.pickup();
    }
    private transfer(fromCont: boolean, slot: number) {
        const c = this.hud.cont;
        if (!c) return;
        const src = fromCont ? c : this.inv, dst = fromCont ? this.inv : c;
        if (src.sendTo(slot, dst) <= 0) { this.hud.message(fromCont ? "Your bag is full" : "That doesn’t go there"); this.sfx.denied(); }
    }
    private openStructure(s: Structure) {
        if (s.kind === "raft_engine") {
            s.lit = !s.lit;
            this.net.engine?.(s.nid, s.lit);
            if (s.lit) { this.sfx.craft(); this.hud.message(s.deck ? "The butterflies start beating their wings: the raft moves the way the engine faces. Steer with the oar." : "The butterflies beat their wings... set it on a raft and it will push it along."); }
            else { this.sfx.remove(); this.hud.message("The engine stops: the butterflies rest."); }
            return;
        }
        if (s.kind === "workbench") { this.setInventory(true, "craft"); return; }
        if (s.kind === "flag") { this.openFlag(s); return; }
        if (s.kind === "bed" || s.kind === "sleeping_bag") { this.useBed(s); return; }
        if (s.kind === "lounger") { if (this.lounger === s) this.getUp(); else this.lieOn(s); return; }
        if (s.kind === "drum") {
            if (this.drum.active === s) { this.drum.active = null; this.hud.message("You put the sticks down."); return; }
            this.drum.active = s; this.drum.hold = -1;
            this.hud.message(this.vr.active ? "Sticks in hand: hit the drum! The faster the stick comes down, the louder." : `Sticks in hand: ${this.input.touch ? "tap HIT" : "click"} to hit the drum; hold it a moment for a harder hit. ${this.keyLabel("E")} puts them down.`);
            return;
        }
        if (!s.inv) return;
        const user = this.net.inUse?.(s);
        if (user) { this.hud.message(`${user} is using this`); this.sfx.denied(); return; }
        const hint = s.kind === "flower_pot" ? "Put one of your flowers in the pot to plant it. Take it out again any time."
            : s.kind === "box" ? "Move things in and out. A box keeps its contents when you die."
            : s.kind === "campfire" ? "Put coconuts, meat and fish in the top row to cook them. Feed it wood to keep it burning."
            : "Put metal ore in the top row. Metal comes out below. Needs wood as fuel.";
        this.hud.openContainer(STRUCT_NAME[s.kind], s.inv, s.kind !== "box", hint);
        this.setInventory(true);
        this.openS = s;
    }
    private toggleDoor(d: Door) {
        const p = this.player.pos;
        this.doors.set(d, !d.open, this.doors.swingFrom(d, p.x, p.z));
        this.sfx.creak();
    }
    private takeDoor(d: Door) {
        if (!d.open) { const p = this.player.pos; this.doors.set(d, true, this.doors.swingFrom(d, p.x, p.z)); }
        this.doors.remove(d); this.give("door", 1); this.sfx.remove();
    }

    /** open the paint editor on a picture */
    private openPainting(p: Painting) {
        const user = this.net.inUse?.({ nid: p.nid } as Structure);
        if (user) { this.hud.message(`${user} is painting this`); this.sfx.denied(); return; }
        this.paintingNid = p.nid;
        // in VR you paint straight onto the picture on the wall
        if (this.vr.active && this.vr.paint) {
            const before = p.data;
            this.hud.message("Paint with the right trigger (squeeze harder for a thicker line). Palette above your right hand. Right stick: size · B: undo · A: eraser.");
            this.vr.paint(p, (data) => {
                this.paintingNid = null;
                if (!this.paintings.list.includes(p)) return;
                if (data !== null) { this.paintings.setData(p, data); this.sfx.place(); this.hud.message("Saved. Everybody can see your picture."); }
                else this.paintings.setData(p, before, true);     // cancelled: put the old picture back
            });
            return;
        }
        this.input.uiOpen = true;
        if (document.pointerLockElement) document.exitPointerLock();
        this.painter.show("Paint a picture", p.data, (data) => {
            this.paintingNid = null;
            if (data !== null && this.paintings.list.includes(p)) { this.paintings.setData(p, data); this.sfx.place(); this.hud.message("Saved. Everybody can see your picture."); }
            else if (data !== null) this.hud.message("That picture is gone (its wall came down).");
            this.input.uiOpen = this.hud.inventoryOpen || this.stats.dead || this.sleeping;
            if (!this.input.uiOpen && !this.input.touch && !this.vr.active) this.input.requestLock();
        });
    }

    /** paint a flag: the same editor as a picture's (in VR straight onto its cloth, held still and flat meanwhile) */
    private openFlag(s: Structure) {
        const c = s.cloth; if (!c) return;
        const user = this.net.inUse?.(s);
        if (user) { this.hud.message(`${user} is painting this flag`); this.sfx.denied(); return; }
        this.paintingNid = s.nid;
        const done = (data: string | null) => {
            this.paintingNid = null; this.structures.stillFlag = null;
            if (data !== null && this.structures.list.includes(s)) { this.structures.setFlag(s, data); this.sfx.place(); this.hud.message("Your flag is flying. Everybody can see it."); }
            else if (data === null) this.structures.setFlag(s, before, true);
        };
        const before = c.data;
        if (this.vr.active && this.vr.paint) {
            // (the cloth held flat: painted like a picture on a wall, from whichever side you stand)
            this.structures.stillFlag = s;
            const pl = clothPlane(c), e = this.vr.eye;
            const side = (e.x - pl.x) * pl.normal.x + (e.z - pl.z) * pl.normal.z >= 0 ? 1 : -1;
            const yaw = Math.atan2(pl.normal.x * side, pl.normal.z * side);
            const fake = { nid: s.nid, wall: "flag", x: pl.x, y: pl.y, z: pl.z, yaw, data: c.data, group: c.mesh as never, canvas: c.canvas, tex: c.tex, w: CLOTH_W, h: CLOTH_H } as Painting;
            this.hud.message("Paint your flag with the right trigger (squeeze harder for a thicker line). Palette above your right hand. Right stick: size · B: undo · A: eraser.");
            this.vr.paint(fake, done);
            return;
        }
        this.input.uiOpen = true;
        if (document.pointerLockElement) document.exitPointerLock();
        this.painter.show("Paint your flag", c.data, (data) => {
            done(data === null ? c.data : data);
            this.input.uiOpen = this.hud.inventoryOpen || this.stats.dead || this.sleeping;
            if (!this.input.uiOpen && !this.input.touch && !this.vr.active) this.input.requestLock();
        });
    }

    private takeDownPainting(p: Painting) {
        if (this.net.inUse?.({ nid: p.nid } as Structure)) { this.hud.message("Somebody is painting it"); this.sfx.denied(); return; }
        this.paintings.remove(p);
        this.give("picture_frame", 1);
        this.sfx.remove();
    }

    private pickupStructure(s: Structure) {
        if (s.inv && s.inv.slots.some(Boolean)) { this.hud.message(s.kind === "box" ? "Empty the box first" : "Take everything out first"); this.sfx.denied(); return; }
        if (s.kind === "table" && this.structures.onTable(s).length) { this.hud.message("Take the things off the table first"); this.sfx.denied(); return; }
        this.structures.remove(s);
        if (this.bed === s) this.bed = null;
        this.give(s.kind as ItemId, 1);
        this.sfx.remove();
    }
    private useBed(s: Structure) {
        this.bed = s; if (this.shrines) this.shrines.rest = -1;
        const h = this.clock.hour;
        const night = h >= 19.5 || h < 5.5;
        if (!night) { this.hud.message("Respawn point set. You can sleep here at night."); this.sfx.pickup(); return; }
        this.sleeping = true;
        this.input.uiOpen = true;
        this.hud.fade(true, "Sleeping…");
        this.sfx.sleep();
        setTimeout(() => {
            if (this.net.slept) this.net.slept();
            else this.clock.hour = 6.4;
            this.stats.hunger = Math.max(15, this.stats.hunger - 10);
            this.stats.thirst = Math.max(15, this.stats.thirst - 14);
            this.stats.health = Math.min(100, this.stats.health + (s.kind === "sleeping_bag" ? 18 : 30));
            this.stats.stamina = 100;
            this.hud.message(this.net.slept ? "Respawn point set. Morning comes when enough of you have slept." : "You slept until morning. Respawn point set.");
            this.hud.fade(false);
            setTimeout(() => { this.sleeping = false; this.input.uiOpen = this.hud.inventoryOpen || this.stats.dead; }, 900);
        }, 1500);
    }

    // ------------------------------------------------------------ death
    private onDeath() {
        this.deathHandled = true;
        this.net.died?.();
        const p = this.player;
        this.deathMark = { x: p.pos.x, z: p.pos.z };
        if (this.map.open) this.toggleMap(false);
        let dropped = 0;
        this.inv.slots.forEach((s, i) => {
            if (!s || s.id === "rock") return; // your first rock is yours for good: it never drops
            const a = (i / 24) * Math.PI * 2;
            const x = p.pos.x + Math.cos(a) * 0.9, z = p.pos.z + Math.sin(a) * 0.9;
            if (this.resources.pickups.spawn(s.id, s.count, x, Math.max(this.building.ground(x, z, p.pos.y + 0.5), -0.05), z, s.dur)) dropped++;
        });
        this.worn.slots.forEach((s, i) => {
            if (!s) return;
            const a = ((i + 0.5) / 3) * Math.PI * 2 + 0.5, x = p.pos.x + Math.cos(a) * 1.3, z = p.pos.z + Math.sin(a) * 1.3;
            if (this.resources.pickups.spawn(s.id, 1, x, Math.max(this.building.ground(x, z, p.pos.y + 0.5), -0.05), z, s.dur)) dropped++;
        });
        this.worn.clear();
        this.inv.clear();
        this.hud.setInventory(false);
        this.openS = null;
        this.input.uiOpen = true;
        if (document.pointerLockElement) document.exitPointerLock();
        this.sfx.death();
        this.hud.setBuild(null, false, false);
        this.hud.showDeath(this.stats.deathCause + (dropped ? " Your belongings are where you fell." : ""), this.shrines?.home ? `by ${this.shrines.list[this.shrines.rest].name.replace("The", "the")}` : this.hasBed);
    }

    respawn() {
        if (!this.stats.dead) return;
        this.under.exit(null, true);
        this.stats.reset();
        this.inv.add("rock", 1);
        const fire = this.shrines?.home;
        if (fire) this.player.respawn(fire.x, fire.z, fire.yaw);
        else if (this.hasBed) {
            const b = this.bed!;
            this.player.respawn(b.x + Math.cos(b.yaw) * 1.1, b.z - Math.sin(b.yaw) * 1.1, b.yaw + Math.PI / 2);
        } else this.player.respawn(this.spawn.x, this.spawn.z, this.spawn.yaw);
        this.hud.hideDeath();
        this.hud.select(0);
        this.input.uiOpen = false;
        this.deathHandled = false;
        if (!this.input.touch && !this.vr.active) this.input.requestLock();
    }

    // ------------------------------------------------------------ per-frame
    preUpdate() {
        this.poolClimb();
        this.player.canSprint = this.stats.canSprint;
        this.player.canJump = this.stats.stamina > 0.5;
    }

    update(dt: number, active: boolean) {
        const { player, stats, input, hud, view } = this;
        // (your ears, for sounds that happen somewhere: where your eyes are, facing where you look)
        {
            const e = this.vr.active ? this.vr.eye : player.eye, cp = Math.cos(player.pitch);
            const d = this.vr.active ? (this.vr.headDir ?? this.vr.dir) : { x: -Math.sin(player.yaw) * cp, y: Math.sin(player.pitch), z: -Math.cos(player.yaw) * cp };
            this.sfx.setListener(e.x, e.y, e.z, d.x, d.y, d.z);
        }
        this.handsInSand(dt);
        if (this.vrSwingT > 0) {
            this.vrSwingT -= dt;
            const hit = this.vr.tip && !this.under.active ? this.resources.touching(this.vr.tip, 0.35) : null;
            if (hit) { this.vrSwingT = 0; this.swingHit(hit); }
            else if (this.vrSwingT <= 0) this.swingHit();
        }
        // on a sun lounger: moving gets you up, and so does the lounger going away
        if (this.lounger) {
            this.loungeT += dt;
            const mv = Math.abs(this.input.move.x) + Math.abs(this.input.move.y) > 0.3 || this.input.jumpQueued;
            if (!this.structures.list.includes(this.lounger) || this.stats.dead || (mv && this.loungeT > 0.4)) { this.input.jumpQueued = false; this.getUp(); }
        }
        this.hurtCd -= dt; this.vrCd -= dt; this.meowCd -= dt; this.eatCd -= dt; this.seaCd -= dt; this.drinkCd -= dt;
        this.resources.update(dt, player.pos.x, player.pos.z);
        this.saplings.update(dt);
        this.doors.update(dt);
        this.paintings.update();
        this.building.update(dt);
        const ug = this.under;
        this.structures.update(dt, player.pos.x + (ug.active ? 1e6 : 0), player.pos.y, player.pos.z);
        this.sfx.setFire(this.structures.fireNear);
        this.sfx.setOcean(ug.active ? 0 : clamp(1 - Math.max(0, player.pos.y) / 9, 0, 1));
        {
            const def = this.equippedDef, torch = def?.id === "torch" && (!this.torchPlace || ug.active) && !stats.dead;
            this.structures.setHeldLight(torch, this.vr.active ? this.vr.eye : player.eye, dt, ug.active ? 2.1 : 1);
        }
        // the hands: their self-light fades with the daylight (full in the caves, where lanterns light them)
        view.drink(this.drinking && !hud.inventoryOpen);
        // (a torch in hand lights your hands warmly, as the flame light itself is kept off them)
        { const d = this.clock.day ?? 1; view.update(dt, player, ug.active ? 1 : 0.05 + 0.95 * d * d); }
        this.fishing.update(dt);
        {
            const h = this.clock.hour, p = player;
            this.fauna.update(dt, ug.active ? [{ id: this.netId, x: 1e6, y: 0, z: 1e6, sprint: false }] : this.net.targets ? this.net.targets() : [{ id: this.netId, x: p.pos.x, y: p.pos.y, z: p.pos.z, sprint: p.sprinting, yaw: p.yaw }], h < 5.8 || h > 19.5);
            this.faunaMirror.sync();
            const ts = ug.active ? [] : (this.net.targets ? this.net.targets() : [{ x: p.pos.x, y: p.pos.y, z: p.pos.z }]).filter((t) => Math.abs(t.x) < 5e5);
            const nightNow = h < 5.4 || h > 19.8;
            this.stalkers.update(dt, ts, nightNow); this.structures.wards(dt, this.stalkers.out);
            this.twins.update(dt, ts, nightNow, h, p.pos);
            if (this.villagers) {
                const T = this.twins, c = this.villagers.hearth; this.villagers.company = T.here && T.alpha > 0.5 ? { x: T.x, z: T.z, party: T.party, again: T.partied, wish: T.wish, base: T.base, quiet: T.quiet } : null;
                this.villagers.sisters = T.settled ? Object.assign(this.villagers.sisters ?? { x: T.x, z: T.z, yaw: T.yaw, rigs: T.rigs, home: null }, { home: T.home }) : null;
                this.structures.setHearth({ x: nearBy(c.x, p.pos.x), y: c.y, z: nearBy(c.z, p.pos.z) }, T.fire || ((T.settled || this.villagers.merry) && h > 18 && h < 22.3));
                const C = this.calendar!, sp = C.spell, w = this.weather; C.tick(h); this.reef?.update(dt, C.day); this.villagers.season = C.at; this.farm.pace = sp.grow;
                if (w) { w.mood.clear = sp.clear; w.mood.wet = sp.wet; w.mood.storm = sp.storm; w.mood.hold = sp.id === "lanterns" && h > 18.5 && h < 23.8; this.villagers.calm = w.kind === 0; }
                // (the finished well is a spring like the others; the tower's fire burns from dusk to dawn)
                const J = this.projects!, tw = J.done(TOWER) ? J.list[TOWER] : null, sp0 = this.resources.springs.springs, w0 = J.done(0) ? J.list[0] : null; J.update(h);
                if (this.wellAt !== w0) { if (this.wellAt) { const i = sp0.findIndex((q) => q.x === this.wellAt!.x && q.z === this.wellAt!.z); if (i >= 0) sp0.splice(i, 1); } if (w0) sp0.push({ x: w0.x, y: w0.y + 0.4, z: w0.z }); this.wellAt = w0; }
                this.structures.setBeacon(3, tw ? nearBy(tw.x, p.pos.x) : 0, tw ? tw.y + TOP - 0.34 : -50, tw ? nearBy(tw.z, p.pos.z) : 0, 2.6, !!tw && (h > 18 || h < 6));
                const S = this.shrines!; S.update(dt, h); S.list.forEach((s, i) => this.structures.setBeacon(i, nearBy(s.fire[0], p.pos.x), s.fire[1], nearBy(s.fire[2], p.pos.z), s.size, s.lit));
            }
            this.turtles.update(dt, h, ts);
            this.updateNature(dt, h, ug.active);
            this.natureMirror.sync();
        }
        if (this.deathMark && !stats.dead && Math.hypot(this.deathMark.x - player.pos.x, this.deathMark.z - player.pos.z) < 5) this.deathMark = null;
        {
            const b = this.hasBed ? this.bed! : null, rest = this.shrines?.home, home = rest ?? b;
            const mk: MapMarkers = {
                bed: home ? { x: home.x, z: home.z } : null, death: this.deathMark, home: PLANET.on ? (this.beach ??= findSpawn()) : null,
                springs: this.resources.springs.springs,
                camps: [...this.structures.list.filter((q) => (q !== b || !!rest) && q.kind !== "torch").map((q) => ({ x: q.x, z: q.z, kind: q.kind })), ...(this.shrines?.list ?? []).filter((q) => q.lit).map((q) => ({ x: q.x, z: q.z, kind: "campfire" }))],
                friends: this.mapExtras.friends?.() ?? [], pings: this.mapExtras.pings?.() ?? [],
            };
            this.map.update(player.pos.x, player.pos.z, player.yaw, mk);
        }
        if (this.fishing.active && (stats.dead || this.sleeping || hud.inventoryOpen || this.equippedDef?.tool?.model !== "rod"
            || Math.hypot(this.fishing.distanceFrom.x - player.pos.x, this.fishing.distanceFrom.z - player.pos.z) > 26)) this.fishing.cancel(stats.dead || this.sleeping);
        this.drinking = false;

        // footsteps, landings and splashes
        if (active && !stats.dead && !this.sleeping) {
            const swim = player.mode === "swim", sp = Math.hypot(player.vel.x, player.vel.z);
            if (player.mode === "walk" && player.onGround && sp > 0.6) {
                this.stepDist += sp * dt;
                if (this.stepDist > (player.sprinting ? 1.75 : 2.15)) {
                    this.stepDist = 0;
                    const h = heightAt(player.pos.x, player.pos.z);
                    this.sfx.step(player.waterDepth > 0.06 || this.building.inPool(player.pos.x, player.pos.z, player.pos.y) ? "water" : player.pos.y > h + 0.2 ? "wood" : h < 2.0 ? "sand" : "grass");
                }
            } else if (swim && sp > 0.5) {
                this.stepDist += sp * dt;
                if (this.stepDist > 2.6) { this.stepDist = 0; this.sfx.splash(0.35); }
            } else if (!player.onGround || sp < 0.3) this.stepDist = Math.min(this.stepDist, 1.2);
            if (!player.onGround) this.airVy = Math.min(this.airVy, player.vel.y);
            else if (!this.wasGround) {
                if (this.airVy < -4.5 && player.mode === "walk") {
                    if (player.waterDepth > 0.15) this.sfx.splash(0.7);
                    else { this.sfx.land(-this.airVy / 6); player.shake(Math.min(0.6, (-this.airVy - 4) * 0.08)); }
                }
                this.airVy = 0;
            }
            if (swim && !this.wasSwim) this.sfx.splash(1);
            const uw = player.underwater;
            if (!uw && this.wasUnder && this.stats.oxygen < 70) this.sfx.gasp(this.stats.oxygen < 25 ? 1 : 0.6);
            if (uw && this.stats.oxygen < 25 && !this.airWarned) { this.airWarned = true; this.hud.message(this.vr.active ? "You are running out of air! Swim up (A)." : "You are running out of air! Swim up (Space)."); }
            if (!uw || this.stats.oxygen > 40) this.airWarned = this.airWarned && uw;
            this.wasUnder = uw;
            this.wasGround = player.onGround;
            this.wasSwim = swim;
        }
        if (!active) { view.visible(false); return; }
        view.visible(!stats.dead && !this.vr.active && !this.warp.inLevel && !this.invaders.seated && !this.under.cat?.active && !this.under.camp?.active);

        const calm = !!this.under.camp?.active || !!this.under.locs?.active || !!this.under.town?.active;
        stats.godMode = player.mode === "fly" || calm;      // no hunger, thirst or falls in the campaign or the Locations places
        if (!stats.dead && !calm) stats.update({ dt, moving: player.moving && player.mode !== "fly", sprinting: player.sprinting && player.mode !== "fly", swimming: player.mode === "swim", jumped: player.jumped, underwater: player.underwater && !this.subs.mine });
        if (stats.dead && !this.deathHandled) this.onDeath();
        hud.setVitals(stats);

        // sitting in a car: the airstrip drives; E gets you out
        const air = this.under.air;
        if (air?.driving) {
            hud.setPrompt(null); this.hideBuildUi();
            view.visible(false);
            if (input.interactQueued) { input.interactQueued = false; const c = air.driving; air.exitCar(this.player); if (c) this.under.onEvent?.({ k: "cr", i: c.index, on: 0 }); }
            input.attackQueued = false; input.attackHeld = false; input.hotbarDelta = 0; input.hotbarSelect = null;
            return;
        }
        if (this.boats.atHelm && input.interactQueued) { input.interactQueued = false; this.tryLeaveHelm(); }
        // sitting in a submarine: nothing else to do but drive it (or ride), take the controls, or climb out at the surface
        if (this.subs.mine && !stats.dead && this.wreckT < 0) {
            const sb = this.subs.mine, E = this.keyLabel("E"), up = this.subs.surfaced(sb), drv = this.subs.seat === 0;
            const d0 = sb.seats[0], free = !drv && (d0 === null || !this.subs.present(d0));
            const R = `<b>${this.vr.active ? "X" : input.touch ? "⟳" : "R"}</b>`, clk = `<b>${this.vr.active ? "A" : input.touch ? "HIT" : "Click"}</b>`;
            // what I'm looking (or pointing) at: the light switch on the console; a treasure chest right by the sub
            const eye = this.eye, dir = this.dir;
            if (this.vr.active) { dir.copyFrom(this.vr.dir); eye.copyFrom(this.vr.eye); }
            else { eye.copyFrom(player.eye); const cp = Math.cos(player.pitch); dir.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp); }
            const sw = this.subs.switchHit(eye, dir) !== null;
            const ctr = this.subs.centre(sb, new Vector3()), chest = this.deepSea.near(ctr.x, ctr.y, ctr.z, 7), find = this.reef?.near(ctr.x, ctr.y, ctr.z, 6.5) ?? null;
            // (at the controls: drop a light here, or take the one beside you back)
            const mk = drv && this.reef ? this.reef.markNear(ctr.x, ctr.y, ctr.z, 7.5) : -1, lights = mk >= 0 ? "take the marker back" : drv && this.reef && this.inv.count("reef_marker") > 0 ? `drop a marker (${this.inv.count("reef_marker")})` : "";
            const flip = () => { this.subs.setLights(sb, !sb.lights); this.sfx.pickup(); this.vr.haptic?.(0.3); };
            // (VR: poke it with a finger)
            const poke = this.vr.active && [this.vr.handL, this.vr.handR].some((h) => !!h && this.subs.switchTouch(h));
            if (poke && !this.pokeWas) flip();
            this.pokeWas = poke;
            if (sw) hud.setPrompt("Lights", `${clk} or ${E} switch the floodlights ${sb.lights ? "off" : "on"}`, true);
            else if (chest) hud.setPrompt("Treasure chest", `${E} loot it`, true);
            else if (find) hud.setPrompt(ITEMS[FOUND[find.kind]].name, sb.cargo.length < RACK ? `${E} take it aboard (${sb.cargo.length} of ${RACK} jars full)` : "All four jars are full: take it up and climb out with it", sb.cargo.length < RACK);
            else hud.setPrompt("Submarine", `${up ? `${E} climb out${sb.cargo.length ? " with what you found" : ""}` : "Surface to open the hatch"}${lights ? ` &nbsp;·&nbsp; ${R} ${lights}` : ""}${free ? ` &nbsp;·&nbsp; ${R} take the controls` : ""}`, true);
            this.hideBuildUi(); view.visible(false);
            if (sw && input.attackQueued) { input.attackQueued = false; flip(); }
            if (input.interactQueued) { input.interactQueued = false; if (sw) flip(); else if (chest) this.lootDeep(chest); else if (find) { if (sb.cargo.length < RACK && this.reef!.take(find.i)) { this.subs.setCargo(sb, [...sb.cargo, find.kind]); this.sfx.pickup(); this.vr.haptic?.(0.5); } else this.sfx.denied(); } else this.leaveSub(); }
            if (input.rotateQueued) { input.rotateQueued = 0;
                if (mk >= 0 && this.inv.add("reef_marker", 1) === 0) { this.reef!.unmark(mk); this.sfx.pickup(); }
                else if (mk < 0 && lights) { if (this.reef!.mark(sb.x + Math.sin(sb.yaw) * 4.8, sb.z + Math.cos(sb.yaw) * 4.8)) { this.inv.remove("reef_marker", 1); this.sfx.place(); } else this.sfx.denied(); }
                else if (free && this.subs.takeControls()) this.subHint();
            }
            input.attackQueued = false; input.hotbarDelta = 0; input.hotbarSelect = null;
            return;
        }
        if (stats.dead || this.sleeping || this.wreckT >= 0 || this.warp.inLevel || this.invaders.seated) { hud.setPrompt(null); this.hideBuildUi(); return; }

        if (hud.inventoryOpen) {
            hud.setPrompt(null);
            this.hideBuildUi();
            hud.setBench(this.structures.nearBench(player.pos.x, player.pos.y, player.pos.z, BENCH_REACH));
            const s = this.openS;
            if (s) {
                if (Math.hypot(s.x - player.pos.x, s.z - player.pos.z) > 6.5 || !this.structures.list.includes(s)) this.setInventory(false);
                else if (s.inv && s.kind !== "box") hud.setFuel(s.fuel, MAX_FUEL, this.inv.count("wood") + this.inv.count("coal"), s.lit, s.prog > 0);
            }
            return;
        }

        // (playing the flute on a screen: while blowing, keys 1-8 are the notes, not the hotbar)
        if (this.equipped?.id === "flute" && input.attackHeld && input.hotbarSelect !== null && !this.vr.active) { this.flute.note = Math.max(0, Math.min(7, input.hotbarSelect)); input.hotbarSelect = null; }
        // hotbar
        if (input.hotbarSelect !== null) { hud.select(input.hotbarSelect); input.hotbarSelect = null; }
        if (input.hotbarDelta) { hud.select(hud.selected + input.hotbarDelta); input.hotbarDelta = 0; }
        const held = this.equipped;
        const def = held ? ITEMS[held.id] : null;
        view.setItem(this.drum.active && !this.vr.active ? "drumsticks" : held ? held.id : null);
        if ((held?.id ?? null) !== this.lastHeld) {
            this.lastHeld = held?.id ?? null;
            this.placeYaw = Math.round(player.yaw / STEP) * STEP; // new placeable: face the player
            this.hold = null;
            hud.setHold(0);
        }

        const eye = this.eye, dir = this.dir;
        ug.update(dt, player.eye, held ? held.id : null);
        if (this.vr.active) { dir.copyFrom(this.vr.dir); eye.copyFrom(this.vr.eye); this.assist = 1.7; }
        else {
            eye.copyFrom(player.eye);
            const cp = Math.cos(player.pitch);
            dir.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
            this.assist = input.touch ? 1.4 : 1;
        }
        // (round the planet: what you point at is where it looks to be)
        flatAim(eye, dir, heightAt, 9);

        // ---------------- a treasure chest (on an islet, in a wreck): walk or swim up to it and press E
        if (!this.boats.atHelm) {
            const tc = this.deepSea.near(eye.x, eye.y - 1.2, eye.z, 2.4);
            if (tc) {
                this.hideBuildUi();
                hud.setPrompt("Treasure chest", `${this.keyLabel("E")} open it`, true);
                if (input.interactQueued) { input.interactQueued = false; this.lootDeep(tc); }
                return;
            }
        }

        // ---------------- a torch is carried (and lights the way) until you switch it to placing mode
        {
            const isTorch = def?.id === "torch";
            if (input.modeQueued) {
                input.modeQueued = false;
                if (isTorch) {
                    this.torchPlace = !this.torchPlace;
                    hud.message(this.torchPlace ? "Placing mode: aim and click to plant the torch" : "Carrying the torch");
                    this.sfx.place();
                }
            }
            if (!isTorch || ug.active) this.torchPlace = false;
            // a right click with a torch in hand plants it where you aim, straight away (no placing mode needed)
            if (input.altQueued) {
                input.altQueued = false;
                if (isTorch && !ug.active && !this.torchPlace && !stats.dead) {
                    const aim = this.structures.updateGhost("torch", eye, dir, this.placeYaw);
                    this.structures.hideGhost();
                    if (aim.ok) { this.placeStructure("torch", aim); input.interactQueued = false; input.interactHeld = false; }
                    else if (aim.reason !== "Too far away") { hud.message(aim.reason); this.sfx.denied(); input.interactQueued = false; }
                }
            }
            if (def?.instrument) {
                if (input.rotateQueued) { this.guitar.chord = (this.guitar.chord + input.rotateQueued + CHORDS.length * 4) % CHORDS.length; input.rotateQueued = 0; hud.message(`Chord: ${this.guitar.chordName}`); }
                if (!this.guitarHinted) {
                    this.guitarHinted = true;
                    hud.message(this.vr.active ? "Guitar: strum it with the trigger. X, Y and the left trigger change the chord." : input.touch ? "Guitar: tap HIT to strum, ⟳ to change chord" : "Guitar: click to strum, R to change chord");
                }
            } else this.guitar.reset();
            // the flute: it sounds as long as you blow it
            document.body.classList.toggle("fluting", !!def?.flute && !this.vr.active);
            // (the guitar's chord button is the ⟳ of the build tools: shown while it is in your hands)
            document.body.classList.toggle("strumming", def?.id === "guitar" && !this.vr.active);
            {
                let breath = 0, note = this.flute.note, oct = false;
                if (def?.flute) {
                    if (this.vr.active) {
                        const v = this.flute.vrIn;
                        if (v?.mouth) { breath = v.breath > 0.06 ? 0.15 + 0.85 * v.breath : 0; note = v.bits; oct = v.oct; }
                    } else {
                        if (input.rotateQueued) { this.flute.note = (this.flute.note + input.rotateQueued + 32) % 8; input.rotateQueued = 0; hud.message(`Note: ${NOTE_NAMES[this.flute.note]}`); }
                        // (on a touch screen the eight note buttons play directly: hold one to blow that note)
                        if (this.fluteKey >= 0) this.flute.note = this.fluteKey;
                        breath = input.attackHeld || this.fluteKey >= 0 ? 0.75 : 0; note = this.flute.note; oct = input.wantsSprint;
                    }
                    // (blowing a flute is not hitting anything)
                    input.attackQueued = false;
                    if (!this.fluteHinted) {
                        this.fluteHinted = true;
                        hud.message(this.vr.active ? "Flute: bring it to your lips and squeeze the right trigger to blow. X, Y and the left trigger are your fingers; the left grip plays higher." : input.touch ? "Flute: hold a note button to play it (» held plays higher)" : "Flute: hold the mouse button to blow; keys 1-8 play the notes while you blow, Shift plays higher");
                    }
                }
                this.flute.update(dt, breath, note, oct, player.pos); if (breath > 0.1) this.villagers?.jam(dt);
            }
            document.body.classList.toggle("holdmode", isTorch && !ug.active);
            document.body.classList.toggle("placemode", this.torchPlace);
        }

        // ---------------- placing furniture / structures (not underground: a held torch just lights the way)
        if (ug.active && (def?.kind === "placeable" || def?.kind === "plan")) {
            this.building.hideGhost(); this.structures.hideGhost(); this.hideBuildUi();
            if (input.attackQueued) { hud.message("Too cramped to build down here"); this.sfx.denied(); input.attackQueued = false; }
        }
        if (!ug.active && def?.kind === "placeable" && def.place && (def.place !== "torch" || this.torchPlace)) {
            this.building.hideGhost();
            if (input.rotateQueued) { this.placeYaw += STEP * input.rotateQueued; input.rotateQueued = 0; }
            const aim = this.structures.updateGhost(def.place, eye, dir, this.placeYaw);
            const back = def.place === "torch" ? (this.vr.active ? " · Y carry it" : input.touch ? " · 🔥 carry it" : " · B carry it") : "";
            const keys = (this.vr.active ? "Trigger place · X rotate" : input.touch ? "HIT place · ⟳ rotate" : "Click place · R rotate") + back;
            hud.setBuild(`<b>${def.name}</b>${aim.ok ? "" : ` · ${aim.reason}`}<small>${keys}</small>`, true, false, !aim.ok);
            hud.setPrompt(null);
            if (input.attackQueued) {
                input.attackQueued = false;
                if (aim.ok) this.placeStructure(def.place, aim);
                else { hud.message(aim.reason); this.sfx.denied(); }
            }
            input.interactQueued = false;
            return;
        }
        this.structures.hideGhost();

        // ---------------- building plan
        if (!ug.active && def?.kind === "plan") {
            if (input.cycleDelta) { this.cyclePiece(input.cycleDelta); input.cycleDelta = 0; }
            const pc = PIECES[this.pieceIdx];
            // on (or looking at) a raft: build on the raft
            const ra = this.boats.raftAim(pc.kind, eye, dir, player.yaw);
            if (ra) { this.raftPlan(dt, ra, pc, eye, dir); return; }
            this.boats.showRaftGhost(null);
            const aim = this.building.updateGhost(pc.kind, eye, dir);
            const have = this.inv.count("wood");
            const keys = this.vr.active ? "Trigger place · Y change piece · hold A remove · X to stone" : input.touch ? "HIT place · tap here to change piece · hold USE to remove · ⟳ to stone" : "Click place · Q change piece · hold E remove · R to stone";
            hud.setBuild(`<b>${pc.name}</b> · <b class="cost">${pc.cost} wood</b> <span style="opacity:.7">(you have ${have})</span>${aim.show && !aim.ok ? ` · ${aim.reason}` : ""}<small>${aim.show || aim.ok ? keys : `${aim.reason} · ${keys}`}</small>`, false, true, (aim.show && !aim.ok) || have < pc.cost);
            if (input.attackQueued) {
                input.attackQueued = false;
                if (!aim.ok) { hud.message(aim.reason || "Can’t build there"); this.sfx.denied(); }
                else if (have < pc.cost) { hud.message(`You need ${pc.cost} wood`); this.sfx.denied(); }
                else { this.inv.remove("wood", pc.cost); this.building.place(aim); this.villagers?.notice("build"); this.sfx.place(); view.place(); this.vr.haptic?.(0.4); }
            }
            const hit = this.building.findPiece(eye, dir, 6);
            const toStone = this.vr.active ? "X" : input.touch ? "⟳" : this.keyLabel("R");
            if (hit) {
                const pp = hit.piece, stone = this.building.isStone(pp), cost = STONE_COST[pp.kind];
                const name = (stone ? "Stone " : "") + PIECE_INFO.find((p) => p.kind === pp.kind)!.name.toLowerCase().replace(/^./, (c) => (stone ? c : c.toUpperCase()));
                hud.setPrompt(name, `hold ${this.keyLabel("E")} to remove${stone || pp.kind === "pool" ? "" : ` &nbsp;·&nbsp; <b>${toStone}</b> turn to stone (${cost} stone, you have ${this.inv.count("stone")})`}`, true);
                this.runHold(dt, pp, () => {}, () => this.removePiece(pp));
                if (input.rotateQueued) {
                    input.rotateQueued = 0;
                    if (pp.kind === "pool") { hud.message("A pool stays wooden"); this.sfx.denied(); }
                    else if (stone) { hud.message("That is stone already"); this.sfx.denied(); }
                    else if (this.inv.count("stone") < cost) { hud.message(`You need ${cost} stone to turn this to stone`); this.sfx.denied(); }
                    else {
                        this.inv.remove("stone", cost);
                        this.building.upgrade(pp);
                        this.sfx.place();
                        view.place();
                        this.resources.burst(new Vector3(pp.group.position.x, pp.group.position.y + 1.2, pp.group.position.z), "stone", 10, 3);
                    }
                }
            } else { hud.setPrompt(null); this.runHold(dt, null, () => {}, () => {}); input.rotateQueued = 0; }
            input.interactQueued = false;
            return;
        }
        this.hideBuildUi();

        // ---------------- ordinary play: what are we looking at?
        const t = ug.active ? null : this.resources.findTarget(eye, dir, 3.2, this.assist);
        const st = ug.active ? null : this.structures.findTarget(eye, dir, 3.6, this.assist);
        const useStruct = st && (!t || st.dist < t.dist);
        const ugT: UgTarget | null = ug.target(eye, dir, def?.tool?.reach ?? 3.2, this.assist);
        const useUg = !!ugT && !useStruct && (ug.active || !t || ugT.dist < t.dist);
        // doors in doorways (and hanging a door: hold one and look at an empty doorway)
        const dt0 = ug.active ? null : this.doors.target(eye, dir, 3.2);
        const useDoor = !!dt0 && (!!dt0.door || def?.id === "door") && (!t || dt0.dist < t.dist + 0.3) && (!st || dt0.dist < st.dist);
        this.doors.showGhost(useDoor && dt0 && !dt0.door && def?.id === "door" ? dt0.piece : null);
        // ... and in rafts' doorways
        const rf0 = ug.active || useDoor ? null : this.boats.raftFind(eye, dir, 3.2);
        const rdoor = rf0 && rf0.p[0] === "e" && rf0.p[5] === "doorway" ? { b: rf0.b, key: `${rf0.p[1]}${rf0.p[2]},${rf0.p[3]},${rf0.p[4]}`, dist: rf0.dist } : null;
        const rdState = rdoor ? rdoor.b.raft!.doors.get(rdoor.key) : undefined;
        const useRaftDoor = !!rdoor && (rdState !== undefined || def?.id === "door") && (!t || rdoor.dist < t.dist + 0.3) && (!st || rdoor.dist < st.dist);
        const wh = ug.active || useDoor ? null : this.building.findPiece(eye, dir, 3.2);
        const useWin = !!wh && wh.piece.kind === "window" && (!t || wh.dist < t.dist + 0.3) && (!st || wh.dist < st.dist);
        // pictures on the walls; holding a frame shows where it would hang
        const pt = ug.active ? null : this.paintings.findTarget(eye, dir, 3.4);
        const usePaint = !!pt && (!t || pt.dist < t.dist) && (!st || pt.dist < st.dist) && !useUg;
        if (def?.frame && !ug.active && !usePaint) {
            // (a raft's wall, if that is nearer than a house's)
            const bh = this.building.findPiece(eye, dir, 3.6), rw = this.boats.raftWall(eye, dir, 3.6, 1.0, 0.78);
            this.frameAim = rw && (!bh || rw.dist < bh.dist) ? this.paintings.aimRaft(rw) : this.paintings.aim(eye, dir, bh);
        } else this.frameAim = null;
        this.paintings.showGhost(this.frameAim);
        // the standing stones on the hilltop
        const dz = ug.active ? null : this.druids.target(eye, dir, 3.2);
        const vt = ug.active ? null : this.villagers?.target(eye, dir, 3) ?? null;
        const useVill = !!vt && !useDoor && (!t || vt.dist < t.dist + 0.3) && (!st || vt.dist < st.dist);
        // the twins, out in the dark or at the camp
        const tw = ug.active ? null : this.twins.target(eye, dir), useTwins = !!tw && !useDoor && (!t || tw.dist < t.dist + 0.3) && (!st || tw.dist < st.dist) && (!vt || tw.dist < vt.dist);
        const sh = ug.active ? null : this.shrines?.target(eye, dir) ?? null, useShrine = !!sh && !useDoor && (!t || sh.dist < t.dist + 0.3) && (!st || sh.dist < st.dist);
        const pj = ug.active ? null : this.projects?.target(eye, dir) ?? null, useProject = !!pj && !useDoor && !useVill && (!t || pj.dist < t.dist + 0.3) && (!st || pj.dist < st.dist);
        const useStone = !!dz && !useDoor && (!t || dz.dist < t.dist + 0.3) && (!st || dz.dist < st.dist);
        // holding a boat: show where it would go in the water
        if (def?.boat && input.rotateQueued) { this.boatTurn += (Math.PI / 4) * input.rotateQueued; input.rotateQueued = 0; }
        this.boatAim = def?.boat && !ug.active && !this.boats.on ? this.boats.aim(eye, dir, player.yaw + (def.raft ? 0 : Math.PI / 2) + this.boatTurn, !!def.raft) : null;
        this.boats.showGhost(this.boatAim, performance.now() / 1000);
        // holding a submarine: where it would go
        if (def?.sub && input.rotateQueued) { this.boatTurn += (Math.PI / 4) * input.rotateQueued; input.rotateQueued = 0; }
        this.subAim = def?.sub && !ug.active && !this.boats.on ? this.subs.aim(eye, dir, player.yaw + this.boatTurn) : null;
        this.subs.showGhost(this.subAim, performance.now() / 1000);
        // a submarine: climb in through the hatch
        const sbt = ug.active || this.boats.atHelm ? null : this.subs.target(eye, dir, 4.5);
        // a bed on the farm (holding a hoe: the metre of ground it would till)
        const fm = ug.active ? null : this.farm.find(eye, dir, 3.6);
        const useBed = !!fm && !useStruct && !useUg && !useDoor && !useWin && !usePaint && !useStone && !useVill && !useTwins && (!t || fm.dist < t.dist + 0.1);
        const tillAt = def?.tool?.model === "hoe" && !ug.active && !useBed && !useStruct && !t ? this.farm.aim(eye, dir, def.tool.reach + 0.9) : null;
        this.farm.showGhost(tillAt, player.pos);
        const useSub = !!sbt && (!t || sbt.dist < t.dist) && (!st || sbt.dist < st.dist) && !useDoor;
        // a boat: climb aboard from outside; on deck, the wheel
        let bt = ug.active || this.boats.atHelm ? null : this.boats.target(eye, dir, 4.5);
        // (close beside a boat, from any side, with nothing else in view: use climbs aboard, no need to aim at it)
        if (!bt && !ug.active && !this.boats.on && !t && !st) { const nb = this.boats.nearHull(player.pos.x, player.pos.y, player.pos.z); if (nb) bt = { b: nb, what: "board", dist: 0.5 }; }
        const useBoat = !!bt && (!t || bt.dist < t.dist) && (!st || bt.dist < st.dist) && !useDoor && !(useSub && sbt && sbt.dist < bt.dist);
        if (useSub && sbt && !useBoat) {
            const sb = sbt.s, E = this.keyLabel("E"), n = sb.seats.filter((q) => q !== null).length;
            hud.setPrompt("Submarine", `${this.subs.surfaced(sb) ? `${E} climb in (${4 - n} of 4 seats free)` : "Under water: the hatch is shut"}${this.subs.occupied(sb) ? "" : ` &nbsp;·&nbsp; hold ${E} pack it up`}`, true);
            this.runHold(dt, sb, () => this.enterSub(sb), () => this.pickupSub(sb));
        } else if (useBoat && bt) {
            const b = bt.b, E = this.keyLabel("E");
            if (bt.what === "board") {
                hud.setPrompt(b.raft ? "Raft" : "Boat", `${E} climb aboard${this.boats.aboard(b) ? "" : ` &nbsp;·&nbsp; hold ${E} pack it up`}`, true);
                this.runHold(dt, b, () => { this.boats.board(b, player.pos, player.vel); player.mode = "walk"; player.lastY = player.pos.y; }, () => this.pickupBoat(b));
            } else {
                const busy = b.helm !== null && b.helm !== this.netId;
                hud.setPrompt(b.raft ? "Oar" : "Wheel", busy ? "Somebody else is steering" : `${E} take the ${b.raft ? "oar" : "wheel"}`, !busy);
                this.runHold(dt, b, () => { if (!busy) this.takeHelm(b); }, () => {});
            }
        } else if (useTwins) {
            hud.setPrompt("The twins", `${this.keyLabel("E")} ${this.twins.hint()}`, true);
            this.runHold(dt, null, () => {}, () => {});
            if (input.interactQueued) { input.interactQueued = false; this.twins.touch(); this.vr.haptic?.(0.4); }
        } else if (useVill && vt) {
            hud.setPrompt(vt.name, `${this.keyLabel("E")} ${this.villagers!.hint(vt.i)}`, true);
            this.runHold(dt, null, () => {}, () => {});
            if (input.interactQueued) { input.interactQueued = false; this.villagers!.talkTo(vt.i); this.vr.haptic?.(0.4); }
        } else if (useShrine && sh) {
            this.atShrine(sh.i, dt);
        } else if (useProject && pj) {
            this.atProject(pj.k, dt);
        } else if (useStone && dz) {
            const pr = this.druids.prompt(dz.i);
            hud.setPrompt(pr.name, pr.hint.replace(/^E /, `${this.keyLabel("E")} `), this.druids.phase === "idle");
            this.runHold(dt, null, () => {}, () => {});
            if (input.interactQueued && this.druids.phase === "idle") { input.interactQueued = false; this.druids.touch(dz.i); this.vr.haptic?.(0.5); }
        } else if (useRaftDoor && rdoor) {
            const { b, key } = rdoor, clk = `<b>${this.vr.active ? "Trigger" : this.input.touch ? "HIT" : "Click"}</b>`, me = player.pos;
            if (rdState !== undefined) {
                hud.setPrompt("Door", `${this.keyLabel("E")} ${rdState ? "close" : "open"} &nbsp;·&nbsp; hold ${this.keyLabel("E")} take it out`, true);
                this.runHold(dt, (b.nid + key) as never, () => { this.boats.raftDoor(b, key, rdState ? 0 : this.boats.raftDoorSwing(b, key, me.x, me.y, me.z)); this.sfx.creak(); },
                    () => { this.boats.raftDoor(b, key, null); this.give("door", 1); this.sfx.remove(); });
            } else {
                hud.setPrompt("Doorway", `${clk} hang the door here`, true);
                this.runHold(dt, null, () => {}, () => {});
                if (input.attackQueued) { input.attackQueued = false; this.boats.raftDoor(b, key, 0); this.inv.takeAt(hud.selected, 1); this.sfx.place(); view.place(); hud.message("Door hung. E opens and closes it."); }
            }
        } else if (useDoor && dt0) {
            const d = dt0.door, clk = `<b>${this.vr.active ? "Trigger" : this.input.touch ? "HIT" : "Click"}</b>`;
            if (d) {
                hud.setPrompt("Door", `${this.keyLabel("E")} ${d.open ? "close" : "open"} &nbsp;·&nbsp; hold ${this.keyLabel("E")} take it out`, true);
                this.runHold(dt, d, () => this.toggleDoor(d), () => this.takeDoor(d));
            } else {
                hud.setPrompt("Doorway", `${clk} hang the door here`, true);
                this.runHold(dt, null, () => {}, () => {});
                if (input.attackQueued) { input.attackQueued = false; if (this.doors.hang(dt0.piece.key)) { this.inv.takeAt(hud.selected, 1); this.sfx.place(); view.place(); hud.message("Door hung. E opens and closes it."); } }
            }
        } else if (usePaint && pt && !(useWin && wh && wh.dist < pt.dist)) {
            const p = pt.p;
            hud.setPrompt("Picture", `${this.keyLabel("E")} paint &nbsp;·&nbsp; hold ${this.keyLabel("E")} take it down (the picture is lost)`, true);
            this.runHold(dt, p, () => this.openPainting(p), () => this.takeDownPainting(p));
        } else if (useWin && wh) {
            const w = wh.piece, open = this.building.windowOpen(w);
            hud.setPrompt(this.building.isStone(w) ? "Stone window" : "Window", `${this.keyLabel("E")} ${open ? "close" : "open"}`, true);
            this.runHold(dt, w, () => { const p = this.player.pos; this.building.setWindow(w, !open, this.building.swingFrom(w, p.x, p.z)); this.sfx.creak(); }, () => {});
        } else if (useBed) {
            this.promptBed(fm!.bed, def);
            this.runHold(dt, fm!.bed, () => this.harvestBed(fm!.bed), () => this.clearBed(fm!.bed));
        } else if (useStruct) {
            const s = st!.s;
            this.promptStructure(s);
            this.runHold(dt, s, () => this.openStructure(s), () => this.pickupStructure(s));
        } else if (useUg && ugT) {
            this.runHold(dt, null, () => {}, () => {});
            const pr = ug.prompt(ugT, held ? held.id : null);
            hud.setPrompt(pr.name, pr.hint, pr.ok);
        } else {
            this.runHold(dt, null, () => {}, () => {});
            const an = ug.active ? null : this.fauna.raycast(eye, dir, 4.2, this.assist);
            const sk = ug.active ? null : this.stalkers.raycast(eye, dir, 4.2, this.assist);
            const click = `<b>${this.vr.active ? "Swing" : this.input.touch ? "HIT" : "Click"}</b>`;
            if (this.fishPrompt && def?.tool?.model === "rod") hud.setPrompt(this.fishPrompt, "", true);
            else if (an && (!t || an.dist < t.dist)) {
                const a = an.a, hostile = a.kind === "boar" && a.state === "chase";
                hud.setPrompt(`${a.def.name}  ${Math.max(1, Math.ceil(a.hp))}/${a.def.hp}`, def?.tool && an.dist <= def.tool.reach ? `${click} attack` : an.dist > (def?.tool?.reach ?? 0) ? "Move closer" : "", hostile);
            } else if (sk && (!an || sk.dist < an.dist) && (!t || sk.dist < t.dist)) hud.setPrompt("The Stalker", "It watches you", true);
            else if (this.boatAim) {
                const ba = this.boatAim;
                const turnKey = this.vr.active ? "X" : this.input.touch ? "⟳" : this.keyLabel("R");
                hud.setPrompt("Boat", `${ba.ok ? `${click} put it in the water` : ba.why} &nbsp;·&nbsp; <b>${turnKey}</b> turn it`, ba.ok);
            } else if (this.frameAim) {
                const fa = this.frameAim;
                hud.setPrompt(def!.name, fa.ok ? `${click} hang it here` : fa.reason, fa.ok);
            } else if (def?.flower !== undefined && !t) {
                const fa = this.flowerAim(eye, dir);
                hud.setPrompt(def.name, fa.why || `${click} plant it here`, !fa.why);
            } else if (tillAt) {
                const why = this.farm.check(tillAt.i, tillAt.j);
                hud.setPrompt("Hoe", why || `${click} turn this ground into soil`, !why);
            } else if (def?.can && t?.type === "spring") hud.setPrompt("Fresh spring", held!.dur === def.dur ? "Your can is full" : `${click} fill your watering can`, held!.dur !== def.dur);
            else if (def?.can && !t) hud.setPrompt(def.name, held!.dur ? "Aim at your farm to water it" : "Empty: fill it at a fresh spring", !!held!.dur);
            else if (def?.kind === "seed" && !t) {
                const sp = this.seedAim(eye, dir);
                hud.setPrompt("Sapling", sp.why || `${click} plant it here`, !sp.why);
            } else this.updatePrompt(t, def);
        }

        // Banana or Salmon: click picks things up, throws them, beats your chest
        if (ug.camp?.active) { if (input.attackQueued) { input.attackQueued = false; ug.camp.click(ugT?.kind === "camp" ? ugT.t : null); } input.attackHeld = false; }
        if ((ug.locs?.active || ug.town?.active) && input.attackQueued && (ugT?.kind === "locroom" || ugT?.kind === "townexit")) { input.attackQueued = false; ug.interact(ugT); }
        // hide & seek: clicking works as well as E for tagging a player or opening a box
        if (ug.active && ugT?.kind === "hide" && input.attackQueued && (ugT.t.w === "tag" || ugT.t.w === "box")) { input.attackQueued = false; ug.interact(ugT); }
        // cat house: click is a pounce, G is a meow
        if (ug.cat?.active) {
            if (input.attackQueued) { input.attackQueued = false; this.pounce(); }
            if (input.meowQueued) { input.meowQueued = false; this.meow(); }
        }
        input.meowQueued = false;
        // at the drum: a press raises the sticks, letting go hits (held longer, harder); nothing else happens with a click
        const dr = this.drum.active;
        if (dr) {
            if (Math.hypot(dr.x - player.pos.x, dr.z - player.pos.z) > 2.8 || !this.structures.list.includes(dr) || this.stats.dead) { this.drum.active = null; this.drum.hold = -1; }
            else if (!this.vr.active) {
                // (timed by the clock, not frames: a slow frame must not make a long press a soft hit)
                const now = performance.now() / 1000;
                if (input.attackHeld) { if (this.drum.hold < 0) this.drum.hold = now; }
                else if (this.drum.hold >= 0) {
                    // (where the crosshair is on the head: the middle booms deep, nearer the rim it rings higher)
                    const top = dr.y + DRUM_TOP, tt = dir.y < -0.05 ? (top - eye.y) / dir.y : -1;
                    const edge = tt > 0 ? Math.min(1, Math.hypot(eye.x + dir.x * tt - dr.x, eye.z + dir.z * tt - dr.z) / DRUM_R) : 0;
                    this.drum.strike(dr, 0.12 + Math.min(1, (now - this.drum.hold) / 0.5) * 0.88, edge); this.drum.hold = -1; view.place(); this.villagers?.jam(0.8);
                }
                input.attackQueued = false;
            } else input.attackQueued = false;
        }
        this.drum.update(dt);
        // primary action: swing a tool, or eat held food
        if (!this.drum.active && (input.attackQueued || input.attackHeld)) {
            if (def?.tool?.model === "rod") {
                if (input.attackQueued && !view.swinging && this.fishing.click(eye, dir)) view.swing();
            } else if (def?.tool && !view.swinging) { view.swing(); this.sfx.swing(); }
            else if (!def && input.attackQueued && this.sand?.active) { if (this.digWith(null, eye, dir, 2.6)) view.place(); }
            else if (held?.id === "sand" && input.attackQueued && this.sand?.active) this.pourSand(eye, dir);
            else if (def?.boat && input.attackQueued && !ug.active && !this.boats.on) {
                const ba = this.boatAim;
                if (!ba || !ba.ok) { hud.message(ba?.why || "Aim at open water"); this.sfx.denied(); }
                else {
                    this.boats.add(`b${this.netId}_${Math.random().toString(36).slice(2, 8)}`, ba.x, ba.z, ba.yaw, false, def.raft ? [["t", 0, 0]] : undefined);
                    this.inv.takeAt(hud.selected, 1); this.sfx.splash(0.9); view.place();
                    hud.message(def.raft ? "Raft in the water! Climb on with E, steer with the oar at the back, and build on it with the building plan." : "In the water! Look at it and press E to get in.");
                }
            }
            else if (def?.sub && input.attackQueued && !ug.active && !this.boats.on) {
                const sa = this.subAim;
                if (!sa || !sa.ok) { hud.message(sa?.why || "Aim at deep water"); this.sfx.denied(); }
                else {
                    this.subs.add(`s${this.netId}_${Math.random().toString(36).slice(2, 8)}`, sa.x, sa.z, sa.yaw);
                    this.inv.takeAt(hud.selected, 1); this.sfx.splash(0.9); view.place();
                    hud.message("Submarine in the water! Swim or walk up to it and press E to climb in through the hatch.");
                }
            }
            else if (def?.frame && input.attackQueued && !ug.active) {
                const fa = this.frameAim;
                if (!fa || !fa.ok) { hud.message(fa?.reason || "Aim at a plain wall"); this.sfx.denied(); }
                else { this.paintings.place(fa); this.villagers?.brought("picture_frame", player.pos.x, player.pos.z); this.inv.takeAt(hud.selected, 1); this.sfx.place(); view.place(); hud.message("Hung. Press E on it to paint a picture."); }
            }
            else if (def?.flower !== undefined && input.attackQueued && !ug.active) {
                const fa = this.flowerAim(eye, dir);
                if (fa.why) { hud.message(fa.why); this.sfx.denied(); }
                else {
                    this.flowers.plant(def.flower, fa.x, fa.y, fa.z);
                    this.villagers?.notice("plant"); this.villagers?.brought("flower", fa.x, fa.z);
                    this.inv.takeAt(hud.selected, 1); this.sfx.place(); view.place();
                    this.resources.burst(new Vector3(fa.x, fa.y + 0.05, fa.z), "leaf", 4, 1.2);
                }
            }
            else if (def?.kind === "seed" && input.attackQueued && !ug.active) {
                const sp = this.seedAim(eye, dir);
                if (sp.why) { hud.message(sp.why); this.sfx.denied(); }
                else {
                    const p = this.saplings.plant(sp.x, sp.y, sp.z);
                    if (p) { this.villagers?.notice("plant"); this.villagers?.brought("sapling", sp.x, sp.z); }
                    if (!p) { hud.message("Too many young trees already"); this.sfx.denied(); }
                    else { this.inv.takeAt(hud.selected, 1); this.sfx.place(); view.place(); this.resources.burst(new Vector3(sp.x, sp.y + 0.1, sp.z), "wood", 6, 2); hud.message("Planted. It will take about a day to grow into a big tree."); }
                }
            }
            else if (def?.can && input.attackQueued) this.pour(useBed ? fm!.bed : null, t);
            else if (def?.crop !== undefined && input.attackQueued && useBed && fm!.bed.crop < 0) this.plantBed(fm!.bed, def.crop);
            else if (def?.crop !== undefined && def.kind !== "food" && input.attackQueued) { hud.message(useBed ? "Something is growing here already" : "Make soil with a hoe first, then plant it there"); this.sfx.denied(); }
            else if (def?.instrument && input.attackQueued) { this.guitar.click(this.ivEye.set(player.pos.x, player.pos.y, player.pos.z)); view.place(); this.villagers?.jam(1); }
            else if (def?.kind === "food" && this.eatCd <= 0 && input.attackQueued) { this.eatCd = 0.9; this.eatSlot(hud.selected); }
            input.attackQueued = false;
        }

        // interact (pick up / forage / drink)
        if (useUg && ugT && input.interactQueued) { ug.interact(ugT); input.interactQueued = false; }
        if (!useStruct && !useWin && !useUg && !useDoor && !usePaint && !useStone && !useBoat && !useBed && (input.interactQueued || input.interactHeld)) this.interact(t, dt, input.interactQueued);
        input.interactQueued = false;
    }

    /** cat house: leap forward and swat; catches the mouse if it is close enough */
    pounce() {
        const cat = this.under.cat, p = this.player;
        if (!cat?.active || this.stats.dead) return;
        this.swings++;
        this.onPounce?.();
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        if (p.onGround) { p.vel.x += fx * 2.3; p.vel.z += fz * 2.3; p.vel.y = 3.4; p.onGround = false; }
        else { p.vel.x += fx * 1.6; p.vel.z += fz * 1.6; }
        this.sfx.swing();
        if (cat.swat(p.pos.x, p.pos.z, p.yaw)) this.vr.haptic?.(0.8);
    }
    meow() {
        if (!this.under.cat?.active || this.meowCd > 0) return;
        this.meowCd = 0.8; this.sfx.meow(0.9); this.onMeow?.();
    }
    meowCd = 0;
    onPounce: (() => void) | null = null;
    onMeow: (() => void) | null = null;

    /** VR: a trigger pull (swung = false) or a real swing of the arm (swung = true). */
    vrPrimary(swung: boolean) {
        if (this.stats.dead || this.sleeping || this.hud.inventoryOpen || this.warp.inLevel || this.invaders.seated || this.under.air?.driving) return;
        if (this.drum.active) return;   // (at the drum the sticks do the hitting: vr.ts)
        if (this.under.cat?.active) { if (!swung) this.pounce(); return; }
        if (this.under.camp?.active) { if (!swung) this.input.attackQueued = true; return; }
        const held = this.equipped, def = held ? ITEMS[held.id] : null;
        if (def?.tool && def.tool.model !== "rod") {
            if (this.vrCd > 0) return;
            this.vrCd = 0.42;
            this.sfx.swing();
            // in a headset the blow lands when the tool's head reaches something during the swing (below); not the moment the
            // hand starts moving, along wherever the controller points
            if (this.vr.active && this.vr.tip) { this.vrSwingT = 0.35; return; }
            this.swingHit();
            return;
        }
        if (!swung) this.input.attackQueued = true;
    }

    /** the building plan, aimed at a raft: the same pieces at the same prices, on the raft's own grid */
    private raftPlan(dt: number, ra: RaftAim, pc: { kind: PieceKind; name: string; cost: number }, eye: Vector3, dir: Vector3) {
        const { input, hud, view } = this;
        this.building.hideGhost();
        this.boats.showRaftGhost(ra);
        const have = this.inv.count("wood"), name = pc.kind === "foundation" ? "Raft section" : pc.name;
        const keys = this.vr.active ? "Trigger place · Y change piece · hold A remove" : input.touch ? "HIT place · tap here to change piece · hold USE to remove" : "Click place · Q change piece · hold E remove";
        hud.setBuild(`<b>${name}</b> · <b class="cost">${pc.cost} wood</b> <span style="opacity:.7">(you have ${have})</span>${ra.ok ? "" : ` · ${ra.reason}`}<small>${keys}</small>`, false, true, !ra.ok || have < pc.cost);
        if (input.attackQueued) {
            input.attackQueued = false;
            if (!ra.ok) { hud.message(ra.reason || "Can’t build there"); this.sfx.denied(); }
            else if (have < pc.cost) { hud.message(`You need ${pc.cost} wood`); this.sfx.denied(); }
            else { this.inv.remove("wood", pc.cost); this.boats.raftPlace(ra); this.sfx.place(); view.place(); this.vr.haptic?.(0.4); }
        }
        input.rotateQueued = 0;
        const hit = this.boats.raftFind(eye, dir, 6);
        if (hit) {
            const k = hit.p[0] === "t" ? "foundation" : hit.p[0] === "f" ? "floor" : hit.p[0] === "s" ? "stairs" : (hit.p[5] as PieceKind);
            const nm = k === "foundation" ? "Raft section" : PIECE_INFO.find((q) => q.kind === k)!.name;
            hud.setPrompt(nm, `hold ${this.keyLabel("E")} to remove`, true);
            this.runHold(dt, hit.b.nid + JSON.stringify(hit.p) as never, () => {}, () => {
                const why = this.boats.raftCanRemove(hit.b, hit.p);
                if (why) { hud.message(why); this.sfx.denied(); return; }
                this.boats.raftRemove(hit.b, hit.p);
                this.give("wood", Math.floor(PIECE_INFO.find((q) => q.kind === k)!.cost / 2));
                this.sfx.remove();
                // pictures on a wall that came down, and anything left with nothing under it, come back to you
                if (hit.p[0] === "e") for (const q of this.paintings.wallGone(`raft:${hit.b.nid}:${hit.p[1]}${hit.p[2]},${hit.p[3]},${hit.p[4]}`)) { this.give("picture_frame", 1); void q; }
                this.raftSettle(hit.b.nid);
            });
        } else { hud.setPrompt(null); this.runHold(dt, null, () => {}, () => {}); }
        input.interactQueued = false;
    }
    /** things set down on a raft that lost what they stood on (a floor, a railing's post) come back to whoever took it down */
    private raftSettle(n: string) {
        const posts = this.boats.raftRailPosts();
        for (const s of [...this.structures.list]) {
            if (s.deck?.n !== n) continue;
            const onPost = s.kind === "torch" && posts.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 0.08 && Math.abs(o.y - (s.y + StructureManager.POST_SINK)) < 0.1);
            if (onPost || this.boats.ground(s.x, s.z, s.y + 0.3) > s.y - 0.2) continue;
            if (s.inv) for (const it of s.inv.slots) if (it) this.give(it.id, it.count);
            this.structures.remove(s);
            if (this.bed === s) this.bed = null;
            this.give(s.kind as ItemId, 1);
        }
    }
    private hideBuildUi() {
        this.boats.showRaftGhost(null);
        this.paintings.showGhost(null);
        this.doors.showGhost(null);
        this.hud.setBuild(null, false, false);
        this.building.hideGhost();
        this.structures.hideGhost();
    }
    private keyLabel(k: string) { return `<b>${this.vr.active ? "A" : this.input.touch ? "USE" : k}</b>`; }
    private cyclePiece(d: number) {
        this.pieceIdx = (this.pieceIdx + d + PIECES.length * 4) % PIECES.length;
        this.sfx.pickup();
    }
    private wellAt: { x: number; z: number } | null = null;
    /** the board where the village builds: bring what it wants; or a tree of the orchard */
    private atProject(k: number, dt: number) {
        const J = this.projects!, E = this.keyLabel("E"), P = PLANS[k], word = (id: ItemId, n: number) => this.villagers!.bag!.name(id, n);
        if (J.done(k)) this.hud.setPrompt("Mango tree", J.fruit ? `${E} pick some` : "Picked. There will be more tomorrow", J.fruit);
        else {
            const left = J.wants(k), have = left.filter(([id]) => this.inv.count(id) > 0), list = left.map(([id, n]) => `${n} ${word(id, n)}`).join(", ");
            this.hud.setPrompt(P.name, have.length ? `${E} give ${have.map(([id, n]) => { const c = Math.min(n, this.inv.count(id)); return `${c} ${word(id, c)}`; }).join(", ")} (wanted: ${list})` : `Still wanted: ${list}`, have.length > 0);
        }
        this.runHold(dt, null, () => {}, () => {});
        if (!this.input.interactQueued) return; this.input.interactQueued = false;
        if (J.done(k)) { if (!J.fruit) return; J.pick(); this.give("mango", 4); this.sfx.pickup(); this.vr.haptic?.(0.4); return; }
        const left = new Map(J.wants(k)), n = P.need.map(([id]) => Math.min(left.get(id) ?? 0, this.inv.count(id)));
        if (!n.some(Boolean)) { this.sfx.denied(); return; }
        P.need.forEach(([id], j) => { if (n[j]) this.inv.remove(id, n[j]); }); this.sfx.place(); this.vr.haptic?.(0.6); this.villagers?.notice("build"); J.bring(k, n); this.villagers?.helped();
    }
    /** one of the old beacons: light it, take what lies in its bowl, or make it the place you come back to */
    private atShrine(i: number, dt: number) {
        const S = this.shrines!, s = S.list[i], E = this.keyLabel("E"), lamp = this.inv.count("lantern") > 0;
        this.hud.setPrompt(s.name, !s.lit ? (lamp ? `${E} light it with your lantern` : "Cold and dark. A lantern could light it") : S.full(i) ? `${E} see what is in the bowl` : S.rest === i ? "You rest here: you will wake up by this fire" : `${E} rest here (you will wake up by this fire)`, s.lit || lamp);
        this.runHold(dt, null, () => {}, () => {});
        if (!this.input.interactQueued) return; this.input.interactQueued = false;
        if (!s.lit) {
            if (!lamp) { this.sfx.denied(); return; }
            this.inv.remove("lantern", 1); S.light(i); this.sfx.place(); this.vr.haptic?.(0.8);
        } else if (S.full(i)) { const [id, n] = S.take(i); this.give(id, n); this.sfx.pickup(); this.vr.haptic?.(0.4); }
        else if (S.rest !== i) { S.rest = i; this.sfx.pickup(); this.vr.haptic?.(0.4); this.hud.message(`You will wake up at ${s.name.replace("The", "the")} now. Use a bed to change that.`); }
    }
    private placeStructure(kind: PlaceKind, aim: PlaceAim) {
        const s = this.structures.place(kind, aim);
        if (s) { this.villagers?.notice("build"); this.villagers?.brought(kind, s.x, s.z); }
        if (!s) return;
        this.inv.takeAt(this.hud.selected, 1);
        this.sfx.place();
        this.view.place();
        this.vr.haptic?.(0.4);
        if (kind === "bed" || kind === "sleeping_bag") if (this.shrines) this.shrines.rest = -1;
        if (kind === "bed") { this.bed = s; this.hud.message("Bed placed. This is now your respawn point."); }
        else if (kind === "sleeping_bag") { this.bed = s; this.hud.message("Sleeping bag rolled out. This is now your respawn point."); }
    }
    private removePiece(p: Piece) {
        const why = this.building.canRemove(p);
        if (why) { this.hud.message(why); this.sfx.denied(); return; }
        const cost = PIECE_INFO.find((q) => q.kind === p.kind)!.cost;
        this.building.remove(p);
        this.give("wood", Math.floor(cost / 2));
        this.sfx.remove();
    }

    /** Tap vs hold on E: a quick tap runs `onTap`, holding for a moment runs `onDone` (picking something up, say). */
    private runHold(dt: number, target: object | null, onTap: () => void, onDone: () => void) {
        const { input, hud } = this;
        if (!target) { if (this.hold) { this.hold = null; hud.setHold(0); } return; }
        if (input.interactQueued) { this.hold = { target, t: 0 }; input.interactQueued = false; }
        const h = this.hold;
        if (!h) return;
        if (h.target !== target) { this.hold = null; hud.setHold(0); return; }
        if (input.interactHeld) {
            h.t += dt;
            hud.setHold(h.t > 0.25 ? h.t / HOLD_TIME : 0);
            if (h.t >= HOLD_TIME) { this.hold = null; hud.setHold(0); onDone(); }
        } else {
            this.hold = null;
            hud.setHold(0);
            if (h.t < 0.45) onTap();
        }
    }

    private promptStructure(s: Structure) {
        const hint = (tap: string) => `${this.keyLabel("E")} ${tap} &nbsp;·&nbsp; hold ${this.keyLabel("E")} pick up`;
        let name = STRUCT_NAME[s.kind];
        if (s.kind === "campfire" || s.kind === "furnace") name += s.lit ? " (burning)" : "";
        if (s.kind === "drum") return this.hud.setPrompt(name, `${this.keyLabel("E")} ${this.drum.active === s ? "put the sticks down" : "take up the sticks"} &nbsp;·&nbsp; hold ${this.keyLabel("E")} pick up`, true);
        if (s.kind === "flag") return this.hud.setPrompt(name, `${this.keyLabel("E")} paint your flag &nbsp;·&nbsp; hold ${this.keyLabel("E")} take it down`, true);
        if (s.kind === "compass") return this.hud.setPrompt(name, `hold ${this.keyLabel("E")} pick up`, true);
        if (s.kind === "raft_engine") return this.hud.setPrompt(name + (s.lit ? " (running)" : ""), `${this.keyLabel("E")} switch ${s.lit ? "off" : "on"} &nbsp;·&nbsp; hold ${this.keyLabel("E")} pick up`, true);
        if (s.kind === "lounger") return this.hud.setPrompt(name, `${this.keyLabel("E")} ${this.lounger === s ? "get up" : "lie down"} &nbsp;·&nbsp; hold ${this.keyLabel("E")} pick up`, true);
        const tap = s.kind === "bed" || s.kind === "sleeping_bag" ? "sleep / set respawn" : s.kind === "workbench" ? "craft" : s.kind === "flower_pot" ? (s.inv?.slots[0] ? "change the flower" : "plant a flower") : "open";
        if (s.kind === "torch" || s.kind === "rug" || s.kind === "lantern" || s.kind === "ward_lantern" || s.kind === "table" || s.kind === "cat_bed") return this.hud.setPrompt(name, `hold ${this.keyLabel("E")} pick up`, true);
        this.hud.setPrompt(name, hint(tap), true);
    }

    private updatePrompt(t: Target | null, def: (typeof ITEMS)[ItemId] | null) {
        const click = `<b>${this.vr.active ? "Swing" : this.input.touch ? "HIT" : "Click"}</b>`;
        const key = (k: string, label: string) => `${this.keyLabel(k)} ${label}`;
        if (!t) return this.hud.setPrompt(null);
        switch (t.type) {
            case "pickup": {
                const d = ITEMS[t.pickup.id];
                return this.hud.setPrompt(d.name + (t.pickup.count > 1 ? ` ×${t.pickup.count}` : ""), key("E", "pick up"), true);
            }
            case "spring":
                return this.hud.setPrompt("Fresh spring", this.stats.thirst >= 99 ? "You are not thirsty" : key("E", "hold to drink"), true);
            case "node": {
                const n = t.node;
                if (n.gather === "berries") return this.hud.setPrompt(n.name, key("E", "pick berries"), true);
                const rate = def?.tool?.gather[n.gather] ?? 0;
                if (!def?.tool) return this.hud.setPrompt(n.name, "Equip a tool to gather", false);
                if (rate <= 0) return this.hud.setPrompt(n.name, "This tool can’t gather that", false);
                if (t.dist > def.tool.reach) return this.hud.setPrompt(n.name, "Move closer", false);
                return this.hud.setPrompt(n.name, `${click} gather ${GATHER_LABEL[n.gather]}`, true);
            }
            case "sea":
                return this.hud.setPrompt(null);
            case "log": {
                const name = t.log.palm ? "Fallen palm" : "Fallen tree", rate = def?.tool?.gather.wood ?? 0;
                if (!def?.tool) return this.hud.setPrompt(name, "Equip a tool to chop it up", false);
                if (rate <= 0) return this.hud.setPrompt(name, "This tool can’t chop wood", false);
                if (t.dist > def.tool.reach) return this.hud.setPrompt(name, "Move closer", false);
                return this.hud.setPrompt(name, `${click} chop it up for wood (${Math.ceil(t.log.wood)} left)`, true);
            }
            case "flower": {
                const f = FLOWERS[t.hit.k], plant = def?.flower !== undefined ? ` &nbsp;·&nbsp; ${click} plant yours here` : "";
                return this.hud.setPrompt(t.hit.planted ? `${f.name} (planted)` : f.name, key("E", t.hit.planted ? "pick it up" : "pick") + plant, true);
            }
        }
    }

    private interact(t: Target | null, dt: number, pressed: boolean) {
        const { hud, inv, stats } = this;
        if (!t) {
            const held = this.equipped;
            if (pressed && held && ITEMS[held.id].kind === "food" && this.eatCd <= 0) { this.eatCd = 0.9; this.eatSlot(hud.selected); }
            return;
        }
        if (t.type === "flower" && pressed) {
            const h = t.hit, id = FLOWERS[h.k].id as ItemId;
            if (this.inv.canFit(id, 1) <= 0) { this.hud.message("Inventory full"); this.sfx.denied(); return; }
            if (h.planted) { if (!this.flowers.unplant(h.planted.nid)) return; }
            else if (!this.flowers.pickWild(h.wild)) return;
            this.inv.add(id, 1); this.hud.gain(id, 1);
            this.sfx.pickup(); this.view.reach();
            this.resources.burst(new Vector3(h.x, h.y + 0.15, h.z), "leaf", 3, 1);
            return;
        }
        if (t.type === "pickup" && pressed) {
            const p = t.pickup;
            const fit = inv.canFit(p.id, p.count);
            if (fit <= 0) { hud.message("Inventory full"); this.sfx.denied(); return; }
            inv.add(p.id, fit, p.dur);
            hud.gain(p.id, fit);
            this.sfx.pickup();
            this.view.reach();
            this.vr.haptic?.(0.25);
            if (fit >= p.count) this.resources.pickups.remove(p);
            else this.resources.pickups.setCount(p, p.count - fit);
        } else if (t.type === "node" && t.node.gather === "berries" && pressed) {
            const n = 2 + Math.floor(Math.random() * 3);
            const fit = inv.canFit("berries", n);
            if (fit <= 0) { hud.message("Inventory full"); this.sfx.denied(); return; }
            inv.add("berries", fit);
            hud.gain("berries", fit);
            const fib = 1 + Math.floor(Math.random() * 2);
            if (inv.canFit("fiber", fib) >= fib) { inv.add("fiber", fib); hud.gain("fiber", fib); }
            this.resources.pick(t.node);
            this.sfx.pickup();
            this.view.reach();
            this.vr.haptic?.(0.25);
        } else if (t.type === "spring") {
            if (stats.thirst < 99) {
                stats.drink(18 * dt);
                this.drinking = true;
                if (this.drinkCd <= 0) { this.sfx.drink(); this.drinkCd = 0.38; }
            } else if (pressed) hud.message("You are not thirsty");
        } else if (t.type === "sea" && pressed && this.seaCd <= 0) {
            this.seaCd = 3;
            hud.message("Seawater is too salty to drink. Look for a freshwater spring.");
            this.sfx.denied();
        }
    }

    /** The moment a swing connects. */
    /** lie back on a sun lounger: your body on it, your eyes where a reclining head would be, free to look round */
    private lieOn(s: Structure) {
        if (this.net.lyingOn?.(s.x, s.z)) { this.hud.message("Somebody is lying there"); this.sfx.denied(); return; }
        const p = this.player, { seatY, hipZ, back } = LOUNGER;
        const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), at = (lz: number) => ({ x: s.x + sn * lz, z: s.z + cs * lz });
        // (the eyes a little above and in front of the backrest's cushion and the pillow)
        const hip = at(hipZ), head = at(hipZ - Math.sin(back) * 0.72 + 0.12);
        this.lounger = s; this.loungeYaw = s.yaw + Math.PI; this.loungeT = 0;
        p.eyeAt = { x: head.x, y: s.y + seatY + 0.22 + Math.cos(back) * 0.72, z: head.z };
        p.ride = () => {
            if (this.lounger !== s) return false;
            // (a lounger on a raft sails with it: follow it)
            const sn2 = Math.sin(s.yaw), cs2 = Math.cos(s.yaw), hx = s.x + sn2 * hipZ, hz = s.z + cs2 * hipZ, d = -Math.sin(back) * 0.72 + 0.12;
            p.pos.set(hx, s.y, hz);
            if (p.eyeAt) { p.eyeAt.x = hx + sn2 * d; p.eyeAt.z = hz + cs2 * d; p.eyeAt.y = s.y + seatY + 0.22 + Math.cos(back) * 0.72; }
            return true;
        };
        p.pos.set(hip.x, s.y, hip.z);
        p.yaw = this.loungeYaw; p.pitch = -0.15;
        this.sfx.creak();
        this.hud.message(`You lie back on the lounger. Move or press ${this.keyLabel("E")} to get up.`);
    }
    /** off the lounger, standing beside it */
    getUp() {
        const s = this.lounger; if (!s) return;
        this.lounger = null;
        const p = this.player;
        p.ride = null; p.eyeAt = null;
        const x = s.x + Math.cos(s.yaw) * 0.75, z = s.z - Math.sin(s.yaw) * 0.75;
        p.pos.set(x, this.building.ground(x, z, s.y + 0.6), z);
    }

    private swingHit(forced: Target | null = null) {
        const held = this.equipped;
        const def = held ? ITEMS[held.id] : null;
        if (!def?.tool || this.stats.dead) return;
        this.swings++;
        const { player } = this;
        const eye = this.vr.active ? this.vr.eye : player.eye;
        if (this.vr.active) this.dir.copyFrom(this.vr.dir);
        else {
            const cp = Math.cos(player.pitch);
            this.dir.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
        }
        if (def.tool.model === "rod") return;
        if (def.tool.model === "hoe" && !forced && this.hoe(eye)) return;
        const ug = this.under;
        const t = forced ?? (ug.active ? null : this.resources.findTarget(eye, this.dir, def.tool.reach, this.assist));
        const an = ug.active || forced ? null : this.fauna.raycast(eye, this.dir, def.tool.reach, this.assist);
        // a pickaxe-class swing: mining ore underground, or digging for the way down
        if (!forced && ug.swing(eye, this.dir, held!.id, t && (t.type === "node" || t.type === "log") ? t.dist : 99, this.assist)) { this.vr.haptic?.(0.6); this.wearHeld(); return; }
        const pl = forced ? null : this.net.rayPlayer?.(eye, this.dir, def.tool.reach) ?? null;
        if (pl && (!an || pl.dist < an.dist) && (!t || (t.type !== "node" && t.type !== "log") || pl.dist < t.dist)) {
            this.net.hitPlayer?.(pl.id, def.tool.dmg * (0.85 + Math.random() * 0.3));
            this.sfx.thwack();
            player.shake(0.35);
            this.resources.burst(eye.add(this.dir.scale(pl.dist)), "flesh", 7);
            this.vr.haptic?.(0.8);
            this.wearHeld();
            return;
        }
        const md = ug.active || forced ? null : this.druids.raycast(eye, this.dir, def.tool.reach);
        if (md !== null && (!an || md < an.dist) && (!t || (t.type !== "node" && t.type !== "log") || md < t.dist)) {
            this.druids.hit(def.tool.dmg, player.pos.x, player.pos.z);
            player.shake(0.3); this.resources.burst(eye.add(this.dir.scale(md)), "leaf", 8); this.vr.haptic?.(0.8);
            this.wearHeld();
            return;
        }
        if (an && (!t || (t.type !== "node" && t.type !== "log") || an.dist < t.dist)) { this.hitAnimal(an.a, def.tool.dmg); return; }
        if (!t && !forced && this.digWith(held!.id, eye, this.dir, def.tool.reach)) return;
        if (!t) { this.sfx.hit("leaf"); return; }
        this.vr.haptic?.(0.55);
        // a felled tree lying on the ground: chop it up for more wood until it is gone
        if (t.type === "log") {
            const rate = def.tool.gather.wood ?? 0;
            if (rate <= 0) { this.sfx.denied(); return; }
            let amount = Math.max(1, Math.round(rate * (0.8 + Math.random() * 0.4)));
            amount = Math.min(amount, Math.ceil(t.log.wood));
            const fit = this.inv.canFit("wood", amount);
            if (fit <= 0) { this.hud.message("Inventory full"); this.sfx.denied(); return; }
            this.inv.add("wood", fit);
            this.hud.gain("wood", fit);
            this.resources.burst(t.point, "wood", 11);
            this.player.shake(0.22);
            this.sfx.hit("wood");
            if (this.resources.chopLog(t.log, fit)) this.sfx.creak();
            this.wearHeld();
            return;
        }
        if (t.type !== "node" || t.node.gather === "berries") { this.sfx.hit("leaf"); return; }
        const n = t.node;
        const gk = n.gather as GatherKind;
        const rate = def.tool.gather[gk] ?? 0;
        if (rate <= 0) { this.sfx.denied(); return; }

        const item = GATHER_ITEM[gk];
        let amount = Math.max(1, Math.round(rate * (0.8 + Math.random() * 0.4)));
        amount = Math.min(amount, Math.ceil(n.left));
        const fit = this.inv.canFit(item, amount);
        if (fit <= 0) { this.hud.message("Inventory full"); this.sfx.denied(); return; }
        this.inv.add(item, fit);
        this.hud.gain(item, fit);
        if (n.kind === "palm" && Math.random() < 0.45) this.give("fiber", 1 + Math.floor(Math.random() * 3));
        const wasPlanted = n.pool !== undefined;
        const fx: HitFx = n.kind === "stone" ? "stone" : n.kind === "ore" ? "ore" : "wood";
        if (fx !== "wood") this.resources.burst(t.point, fx, 9);   // (a trunk's chips fly from its notch: resources.take)
        if (n.kind === "palm" || n.kind === "tree") this.resources.burst(t.point.add(new Vector3(0, 1.8 + Math.random() * 1.5, 0)), "leaf", 5);
        this.player.shake(fx === "wood" ? 0.22 : 0.3);
        this.sfx.hit(fx);
        this.villagers?.notice("chop");
        const emptied = this.resources.take(n, fit, player.pos.x, player.pos.z, false, t.point);
        if (emptied && n.fall) this.sfx.creak();
        // felling a tree sometimes shakes a sapling loose
        if (emptied && (n.kind === "palm" || n.kind === "tree") && Math.random() < (wasPlanted ? 0.4 : 0.12)) { this.give("sapling", 1); this.hud.message("A sapling fell out of the tree!"); }
        this.wearHeld();
    }

    // ------------------------------------------------------------ shelter (from a sandstorm)
    private shelterT = 0;
    private shelterNow = false;
    /** are you inside a building: walls most of the way round you, or a roof over you and walls on a good few sides */
    sheltered(dt: number): boolean {
        this.shelterT -= dt;
        if (this.shelterT > 0) return this.shelterNow;
        this.shelterT = 0.25;
        const p = this.player, e = new Vector3(p.pos.x, p.pos.y + 1.1, p.pos.z), d = new Vector3();
        let walls = 0;
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            d.set(Math.cos(a), 0, Math.sin(a));
            const h = this.building.findPiece(e, d, 7);
            if (h && (h.piece.kind === "wall" || h.piece.kind === "doorway" || h.piece.kind === "window")) walls++;
        }
        const roof = this.structures.ceilingAt?.(p.pos.x, p.pos.y, p.pos.z) != null;
        this.shelterNow = !p.cave && (walls >= 6 || (roof && walls >= 4));
        return this.shelterNow;
    }

    // ------------------------------------------------------------ pools
    private poolHint = false;
    /** swimming in a pool: jump at the edge to pull yourself up onto the deck (it is 2 m deep) */
    private poolClimb() {
        const p = this.player, b = this.building;
        if (p.mode !== "swim" || p.cave || b.poolWater(p.pos.x, p.pos.z) === null) return;
        if (!this.poolHint) { this.poolHint = true; this.hud.message(this.vr.active ? "Swim to the edge and press B to climb out" : "Swim to the edge and press Space to climb out"); }
        if (!this.input.jumpQueued) return;
        // (the way you face first, then round about)
        for (let k = 0; k < 16; k++) {
            const a = -p.yaw - Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
            for (const d of [0.6, 0.9, 1.2]) {
                const x = p.pos.x + Math.cos(a) * d, z = p.pos.z + Math.sin(a) * d;
                if (b.poolWater(x, z) !== null) continue;
                const g = b.ground(x, z, p.pos.y + 2.6);
                if (g < p.pos.y - 0.3 || g > p.pos.y + 2.4) continue;
                this.input.jumpQueued = false;
                p.teleport(x, g, z, p.yaw);
                p.mode = "walk";
                this.sfx.splash(0.4);
                return;
            }
        }
    }

    // ------------------------------------------------------------ the desert's sand
    /** dig where you are looking (a tool's swing, or your bare hands); true if some sand came up */
    private digWith(id: ItemId | null, eye: Vector3, dir: Vector3, reach: number): boolean {
        const sd = this.sand;
        if (!sd?.active) return false;
        const hit = sd.ray(eye, dir, reach);
        if (!hit) return false;
        if (!sd.diggable(hit.x, hit.z)) { this.hud.message("The sand out here just slides back in. Dig nearer the oasis."); return true; }
        // a pickaxe bites deepest, then an axe, a rock, a spear; hands scoop a little
        const tool = id ? ITEMS[id].tool : null;
        const pick = id?.includes("pickaxe"), axe = id?.includes("hatchet");
        const r = pick ? 1.0 : axe ? 0.9 : tool?.model === "rock" ? 0.8 : tool ? 0.65 : 0.5;
        const d = pick ? 0.5 : axe ? 0.38 : tool?.model === "rock" ? 0.3 : tool ? 0.22 : 0.15;
        return this.scoop(hit.x, hit.z, r, d, 0.6);
    }
    /** take sand out here (r: radius, d: depth); it goes into your pockets */
    private scoop(x: number, z: number, r: number, d: number, haptic: number): boolean {
        const v = this.sand!.dig({ x, z, r, d: -d });
        if (v <= 0) { this.hud.message("You can't dig any deeper here"); return true; }
        this.sandAcc += v;
        const n = Math.floor(this.sandAcc / SAND_PER);
        if (n > 0) {
            this.sandAcc -= n * SAND_PER;
            const fit = this.inv.canFit("sand", n);
            if (fit > 0) { this.inv.add("sand", fit); this.hud.gain("sand", fit); }
        }
        this.sfx.hit("leaf");
        this.vr.haptic?.(haptic);
        return true;
    }
    /** pour a handful of sand where you are looking: heap it up, fill a hole, dam a channel */
    private pourSand(eye: Vector3, dir: Vector3) {
        const sd = this.sand!, hit = sd.ray(eye, dir, 3.4);
        if (!hit) { this.hud.message("Aim at the sand"); this.sfx.denied(); return; }
        const v = sd.dig({ x: hit.x, z: hit.z, r: 0.65, d: 0.3 });
        if (v <= 0) { this.hud.message(sd.diggable(hit.x, hit.z) ? "It won't heap any higher" : "Pour it nearer the oasis"); this.sfx.denied(); return; }
        this.inv.takeAt(this.hud.selected, 1);
        this.sfx.place(); this.view.place();
    }
    /** a headset: hands (and a tool's head) pushed into the sand and dragged through it dig it out */
    private handsInSand(dt: number) {
        const sd = this.sand;
        if (!this.vr.active || !sd?.active) { this.sandProbe.clear(); return; }
        const probes: [string, Vector3 | null, boolean][] = [["l", this.vr.handL, false], ["r", this.vr.tip ? null : this.vr.handR, false], ["t", this.vr.tip, true]];
        for (const [key, p, tool] of probes) {
            if (!p) { this.sandProbe.delete(key); continue; }
            let s = this.sandProbe.get(key);
            if (!s) { s = { x: p.x, y: p.y, z: p.z, cd: 0 }; this.sandProbe.set(key, s); }
            const sp = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) / Math.max(dt, 1 / 120);
            s.x = p.x; s.y = p.y; s.z = p.z; s.cd -= dt;
            if (s.cd > 0 || sp < 0.35 || !sd.diggable(p.x, p.z)) continue;
            const g = groundAt(p.x, p.z);
            if (p.y > g + 0.03) continue;
            s.cd = tool ? 0.1 : 0.14;
            const id = this.equipped?.id ?? null, pick = !!id?.includes("pickaxe");
            this.scoop(p.x, p.z, tool ? (pick ? 0.6 : 0.48) : 0.32, Math.min(tool ? (pick ? 0.3 : 0.22) : 0.14, g - p.y + 0.08), tool ? 0.35 : 0.2);
        }
    }

    // ------------------------------------------------------------ boats
    /** true while I sit at a boat's helm (VR: the sticks steer it) */
    get boatHelm() { return this.boats.atHelm; }
    private takeHelm(b: Boat) {
        const p = this.player;
        if (p.ride || this.stats.dead) return;
        if (!this.boats.takeHelm(b)) { this.hud.message("Somebody else is steering"); this.sfx.denied(); return; }
        if (!this.vr.active) { p.yaw = b.yaw; p.pitch = 0; } // facing the bow
        p.ride = () => {
            if (this.input.jumpQueued) { this.input.jumpQueued = false; if (this.tryLeaveHelm()) return false; }
            return this.boats.carryHelm(p.pos, p);
        };
        const vr = this.vr.active, touch = this.input.touch;
        if (b.raft) this.hud.message(vr ? "At the oar: left stick steers, right trigger rows · A let go" : touch ? "At the oar: the stick rows and steers · USE let go" : "At the oar: W / S row, A / D steer, Shift row hard · E or Space let go");
        else this.hud.message(vr ? "At the wheel: left stick steers, right trigger fills the sails · A let go" : touch ? "At the wheel: the stick steers and sails · USE let go" : "At the wheel: W / S sails, A / D steer, Shift full sail · E or Space let go");
    }
    /** letting go of the wheel (E, Space, A): not once the storm has you, out past the reef - you hold on and ride it out */
    private tryLeaveHelm(): boolean {
        if (this.boats.storm > 0.1 && this.wreckT < 0) {
            this.hud.message("The sea is far too rough to let go of the wheel! Turn back for the island."); this.sfx.denied();
            return false;
        }
        this.leaveHelm();
        return true;
    }
    private leaveHelm() {
        const p = this.player;
        this.boats.leaveHelm();
        p.ride = null; p.onGround = true; p.vel.set(0, 0, 0); p.lastY = p.pos.y;
    }
    private pickupBoat(b: Boat) {
        if (this.boats.aboard(b)) { this.hud.message("Somebody is aboard"); this.sfx.denied(); return; }
        if (this.structures.list.some((s) => s.deck?.n === b.nid)) { this.hud.message("Take everything off the deck first"); this.sfx.denied(); return; }
        if (b.raft) {
            if (this.inv.add("raft", 1) > 0) { this.hud.message("No room in your pockets"); this.sfx.denied(); return; }
            // (what was built on it comes back as half its wood, as when you take a piece down)
            let wood = 0;
            for (const p of this.boats.raftPieces(b)) { const k = p[0] === "t" ? "foundation" : p[0] === "f" ? "floor" : p[0] === "s" ? "stairs" : (p[5] as PieceKind); wood += Math.floor((PIECE_INFO.find((q) => q.kind === k)?.cost ?? 0) / 2); }
            if (wood) this.give("wood", wood);
            for (const p of this.boats.raftPieces(b)) if (p[0] === "d") this.give("door", 1);
            for (const q of this.paintings.onRaft(b.nid)) { this.paintings.remove(q); this.give("picture_frame", 1); }
            this.boats.remove(b); this.sfx.pickup(); this.hud.message(wood ? `Raft packed up (and ${wood} wood back)` : "Raft packed up");
            return;
        }
        if (this.inv.add("boat", 1) > 0) { this.hud.message("No room in your pockets"); this.sfx.denied(); return; }
        this.boats.remove(b); this.sfx.pickup(); this.hud.message("Boat picked up");
    }

    // ------------------------------------------------------------ submarines
    private enterSub(sb: Sub) {
        const p = this.player;
        if (p.ride || this.stats.dead) return;
        const why = this.subs.enter(sb);
        if (why) { this.hud.message(why); this.sfx.denied(); return; }
        p.vel.set(0, 0, 0); p.mode = "walk";
        p.eyeAt = { x: p.pos.x, y: p.pos.y + 1, z: p.pos.z };
        if (!this.vr.active) { p.yaw = sb.yaw; p.pitch = -0.05; }
        p.ride = () => { if (!this.subs.mine || !p.eyeAt) return false; return this.subs.carry(p.pos, p.eyeAt, p); };
        this.subs.carry(p.pos, p.eyeAt, p);
        this.subHint();
    }
    private subHint() {
        const vr = this.vr.active, touch = this.input.touch;
        if (this.subs.seat === 0) this.hud.message(vr ? "At the controls: left stick up and down and slides sideways, right stick steers and drives (or the triggers) · A climb out at the surface" : touch ? "At the controls: the stick drives, JUMP rises, hold HIT to dive · USE climb out at the surface" : "At the controls: W / S ahead and astern, A / D steer, Space up, X or Q down, Shift full speed · E climb out at the surface");
        else this.hud.message(`You sit down in the submarine. ${vr ? "X" : touch ? "⟳" : "R"} takes the controls if nobody has them.`);
    }
    private leaveSub(force = false) {
        const p = this.player, sb = this.subs.mine;
        const why = this.subs.leave(p.pos, force);
        if (why) { this.hud.message(why); this.sfx.denied(); return; }
        p.ride = null; p.eyeAt = null; p.onGround = true; p.vel.set(0, 0, 0); p.lastY = p.pos.y; if (sb && !force) this.unload(sb);
    }
    /** what was found down there comes up with whoever climbs out first (what does not fit stays in the jars) */
    private unload(sb: Sub) {
        if (!sb.cargo.length) return; const left = sb.cargo.filter((k) => this.inv.add(FOUND[k], 1) > 0);
        if (left.length < sb.cargo.length) { this.subs.setCargo(sb, left); this.sfx.pickup(); }
    }
    private pickupSub(sb: Sub) {
        if (this.subs.occupied(sb)) { this.hud.message("Somebody is inside"); this.sfx.denied(); return; }
        this.unload(sb); if (sb.cargo.length) { this.hud.message("No room in your pockets"); this.sfx.denied(); return; }
        if (this.inv.add("submarine", 1) > 0) { this.hud.message("No room in your pockets"); this.sfx.denied(); return; }
        this.subs.remove(sb); this.sfx.pickup(); this.hud.message("Submarine picked up");
    }
    /** a treasure chest on the floor of the abyss, opened from a submarine beside it */
    private lootDeep(c: DeepChest) {
        this.deepSea.loot(c);
        this.sfx.creak();
        const got: string[] = [];
        for (const [id, n] of DeepSea.treasure(c.small)) {
            const it = ITEMS[id as ItemId]; if (!it) continue;
            const left = this.inv.add(id as ItemId, n);
            if (n - left > 0) got.push(`${n - left} ${it.name}`);
        }
        this.hud.message(got.length ? `Treasure! You found: ${got.join(", ")}` : "Your bag is full!");
        this.vr.haptic?.(0.7);
    }
    /** before the player moves: the submarines move (so whoever sits in one is put exactly in their seat this frame) */
    subsPre(dt: number) {
        const i = this.input, p = this.player;
        if (this.subs.mine && this.stats.dead) this.leaveSub(true);
        const drv = this.subHelm && !this.hud.inventoryOpen;
        // (diving: X or Q, or holding the mouse button / HIT; not Ctrl: Ctrl + W, Ctrl + S... are the browser's shortcuts)
        const rise = this.vr.active ? this.subRise : (i.jumpHeld ? 1 : 0) - (i.wantsSubDive || i.attackHeld ? 1 : 0);
        this.subs.update(dt, performance.now() / 1000, drv ? { x: i.move.x, y: i.move.y, rise, boost: i.wantsSprint, strafe: this.vr.active ? this.subStrafe : 0 } : { x: 0, y: 0, rise: 0, boost: false, strafe: 0 });
        if (this.subs.mine) i.jumpQueued = false;
        // the floodlights: the nearest sub with them on gets the two spot lights (bow, stern)
        let best: Sub | null = null, bd = 90;
        for (const s of this.subs.list) { if (!s.lights) continue; const d = Math.hypot(s.x - p.eye.x, s.y - p.eye.y, s.z - p.eye.z); if (d < bd) { bd = d; best = s; } }
        this.subLightK += ((best ? 1 : 0) - this.subLightK) * Math.min(1, dt * 5);
        const [F, B] = this.subLights;
        if (best) {
            // (each a few metres out along its beam: it lights the water and the floor ahead, not just the glass)
            const pos = new Vector3(), d = new Vector3();
            for (const [L, back, out] of [[F, false, 7], [B, true, 5]] as [typeof F, boolean, number][]) {
                this.subs.lightPose(best, back, pos, d); d.normalize();
                L.x = pos.x + d.x * out; L.y = pos.y + d.y * out; L.z = pos.z + d.z * out;
                if (!back) { this.subLamp[0] = pos.x; this.subLamp[1] = pos.y; this.subLamp[2] = pos.z; this.subLamp[3] = d.x; this.subLamp[4] = d.y; this.subLamp[5] = d.z; }
            }
        }
        F.power = 420 * this.subLightK; B.power = 220 * this.subLightK;
        this.subLamp[6] = this.subLightK;
        this.structures.extraLights = this.subLightK > 0.02 ? this.subLights : [];
    }

    // ------------------------------------------------------------ lost at sea: the giant wave, the black, the beach
    private startWreck() {
        if (this.wreckT >= 0) return;
        this.wreckT = 0; this.wreckStage = 0;
        document.getElementById("fade")?.classList.add("now");
        this.hud.fade(true, "");
        this.vr.haptic?.(1);
        this.fishing.cancel(true);
        if (this.hud.inventoryOpen) this.setInventory(false);
    }
    private updateWreck(dt: number) {
        if (this.wreckT < 0) return;
        const t0 = this.wreckT, t = (this.wreckT += dt), p = this.player;
        if (t0 < 0.3 && t >= 0.3) {
            // the boat is gone; you come round on the beach (everybody a little apart), the storm is over
            const b = this.boats.on, sm = this.subs.mine;
            // (out of a submarine: it washes up off the beach too)
            if (sm) { this.leaveSub(true); this.subs.respawn(sm); }
            this.wreckSub = !!sm;
            this.boats.leaveHelm();
            // (a raft washes back near the island, ready to go again; a boat is lost)
            this.wreckRaft = !!b?.raft;
            if (b?.raft) this.boats.respawnRaft(b); else if (b) this.boats.remove(b);
            this.boats.reset();
            this.weather?.calm(); this.net.calm?.();
            const s = this.spawn, k = (this.netId % 4) - 1.5, rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
            const x = s.x + rx * k * 2.4, z = s.z + rz * k * 2.4;
            this.wakeAt = { x, z, yaw: s.yaw };
            p.ride = null;
            p.teleport(x, this.wakeGround(x, z), z, s.yaw);
            p.ride = () => this.wakeRide();
            this.stats.hunger = Math.max(10, this.stats.hunger - 12); this.stats.thirst = Math.max(10, this.stats.thirst - 18);
        }
        if (t >= 4 && this.wreckStage === 0) { this.wreckStage = 1; this.lids(0); this.hud.fade(false); }
        if (t >= 4) { this.lids(lidOpen(t - 4)); this.eyeBlur = 9 * (1 - smooth01((t - 4) / 6.2)); }
        if (t >= 11) {
            this.wreckT = -1; this.eyeBlur = 0; this.lids(-1);
            document.getElementById("fade")?.classList.remove("now");
            this.hud.message(this.wreckSub ? "You wake up on the beach, soaked through. Your submarine washed up just off the beach." : this.wreckRaft ? "You wake up on the beach, soaked through. Your raft washed up just off the beach, ready to sail again." : "You wake up on the beach, soaked through. The boat is gone… but you still have all your things.");
        }
    }
    private wakeGround(x: number, z: number) { return Math.max(heightAt(x, z), this.building.ground(x, z, heightAt(x, z) + 1)); }
    /** lying on your back on the sand, then sitting up and getting to your feet */
    private wakeRide(): boolean {
        const p = this.player, t = this.wreckT, w = this.wakeAt;
        if (t < 0) return false;
        const up = smooth01((t - 8.4) / 2.4);
        const eyeH = 0.26 + (p.body.eye - 0.26) * up;
        p.pos.set(w.x, this.wakeGround(w.x, w.z) + eyeH - p.body.eye, w.z);
        p.vel.set(0, 0, 0);
        if (!this.vr.active) p.pitch = 1.25 * (1 - up);
        return t < 11;
    }
    /** the eyelids over the screen: -1 gone, 0 shut .. 1 open */
    private lids(o: number) {
        const el = (this.lidsEl ??= document.getElementById("lids"));
        if (!el) return;
        el.style.display = o < 0 ? "none" : "block";
        if (o >= 0) el.style.setProperty("--o", o.toFixed(3));
    }

    // ------------------------------------------------------------ Mario's warp pipe and the secret level
    private updateWarp(dt: number) {
        const w = this.warp, dr = this.druids, p = this.player;
        w.place(this.under.sites?.door ?? null);
        if (w.running) dr.away = true;
        const alive = dr.phase === "alive";
        w.setShown(alive && !dr.away);
        if (alive && !dr.away && w.pipeAt && !this.pipeHinted) { this.pipeHinted = true; this.hud.message("A green warp pipe has popped up by the old hut with the odd door. Lead Bob to it!"); }
        if (!alive) this.pipeHinted = false;
        // host: Mario has followed somebody to the pipe: in they all go (everybody near it)
        if (!w.remote && !w.running && alive && !dr.away && w.pipeAt) {
            const P = w.pipeAt, m = dr.marioPos();
            if (Math.hypot(m.x - P.x, m.z - P.z) < 4.5) {
                const pl = dr.players();
                if (pl.some((q) => Math.hypot(q.x - P.x, q.z - P.z) < 8)) {
                    dr.away = true;
                    w.hostStart(pl.filter((q) => Math.hypot(q.x - P.x, q.z - P.z) < 25).map((q) => q.id));
                }
            }
        }
        // in the level: the body waits on the island (hidden from the others), the keys / stick / buttons play the level
        if (w.inLevel && !p.ride) p.ride = () => this.warp.inLevel;
        const inp = this.input;
        // (VR: the screen goes up in front of your eyes, the way your head faces)
        const vr = this.vr.active && w.inLevel ? { on: true, head: this.vr.head ?? this.vr.eye, fwd: this.vr.headDir ?? this.vr.dir } : null;
        w.update(dt, { x: inp.move.x, jump: inp.jumpHeld || inp.move.y > 0.6, run: inp.wantsSprint }, vr);
    }

    /** footprints in the sand, and the birds and flamingos (which take off when someone comes too close) */
    private updateNature(dt: number, hour: number, away: boolean) {
        const p = this.player, me = p.pos, onIsland = !away && inSeaWorld(me.x, me.z) && me.y < Math.max(0, heightAt(me.x, me.z)) + 60;
        // butterflies by day round you (in the morning they come out, at dusk they are gone)
        // (none of the island's own life up in the frozen north)
        const north = Math.hypot(me.x, me.z) > ICE_R0 - 200;
        this.butterflies.update(dt, me, Math.max(0, Math.min(1, (hour - 6.5) / 1.5, (19 - hour) / 1.5)), !onIsland || !!p.cave || north);
        const W = this.walkers; W.length = 0;
        const threats: { x: number; z: number; fast: boolean }[] = [];
        if (onIsland) {
            if (!this.stats.dead && p.mode === "walk" && !p.cave) W.push({ key: "me", x: me.x, y: me.y, z: me.z, kind: "foot", fast: p.sprinting });
            threats.push({ x: me.x, z: me.z, fast: p.sprinting });
            for (const o of this.resources.others() as { id?: number; x: number; y?: number; z: number }[]) {
                if (Math.abs(o.x) > 500 || Math.abs(o.z) > 500) continue;
                const y = o.y ?? heightAt(o.x, o.z);
                W.push({ key: "p" + (o.id ?? 0), x: o.x, y, z: o.z, kind: "foot" });
                threats.push({ x: o.x, z: o.z, fast: false });
            }
            this.fauna.animals.forEach((a, i) => {
                if (a.kind === "crab" || a.state === "dead" || Math.abs(a.x - me.x) > 80 || Math.abs(a.z - me.z) > 80) return;
                W.push({ key: "a" + i, x: a.x, y: a.y, z: a.z, kind: a.kind === "boar" ? "hoof" : "paw" });
                threats.push({ x: a.x, z: a.z, fast: true });
            });
            for (const t of this.turtles.adults) if (t.st >= 1 && t.st <= 5) W.push({ key: "t" + t.id, x: t.x, y: heightAt(t.x, t.z), z: t.z, kind: "flipper" });
        }
        this.prints.update(dt, W);
        this.flowers.update(dt, me.x, me.z, onIsland && !north);
        this.farm.update(dt, me.x, me.z, onIsland && !north, hour, this.weather?.rain ?? 0);
        if (!PLANET.on) { this.openSea.update(dt, me, !onIsland || !!p.cave); this.penguins.update(dt, me, !onIsland || !!p.cave); }
        // seagulls out at sea by day: over the nearest islet, or round you
        { const atSea = onIsland && !p.cave && Math.hypot(me.x, me.z) > 560 && hour > 6 && hour < 19.5; this.gulls.update(dt, atSea ? this.openSea.nearest(me) ?? me : null, atSea); }
        this.prints.mesh.visible = onIsland;
        this.birds.update(dt, me, threats, (this.weather?.rain ?? 0) > 0.35 ? 0 : hour, onIsland && !north);
        this.flamingos.update(dt, me, threats, hour, onIsland && !north);
        // sea life: only near the sea. Some nights (about one in three) the sea glows: the host / solo player decides at dusk
        if (!this.net.bioRemote) {
            if (this.bioHour >= 0 && this.bioHour < 19.6 && hour >= 19.6) { this.bioTonight = Math.random() < 0.35; this.net.bio?.(this.bioTonight); }
            if (this.bioHour >= 0 && this.bioHour < 5.6 && hour >= 5.6) { this.bioTonight = false; this.net.bio?.(false); }
            this.bioHour = hour;
        }
        {
            const nearSea = onIsland && (p.underwater || heightAt(me.x, me.z) < 6);
            const waders = nearSea && p.waterDepth > 0.05 && !this.stats.dead ? [{ x: me.x, y: me.y, z: me.z, moving: p.moving }] : [];
            if (nearSea) for (const o of this.resources.others() as { x: number; y?: number; z: number }[]) if (Math.abs(o.x) < 500 && heightAt(o.x, o.z) < -0.05) waders.push({ x: o.x, y: o.y ?? 0, z: o.z, moving: true });
            const night = hour < 5.6 || hour > 19.3;
            this.sealife.bioTarget = this.bioTonight && night ? 1 : 0;
            this.sealife.update(dt, me, nearSea ? [{ x: me.x, y: me.y, z: me.z }] : [], waders, nearSea);
        }
        // weather: rain stops under a roof (and in the caves, and under water); the sky, sea and plants follow the host's weather
        this.roofT -= dt;
        if (this.roofT <= 0) { this.roofT = 0.4; this.roofed = onIsland && this.structures.ceilingAt?.(me.x, me.y, me.z) != null; }
        // boats, and the storm out at sea (it only ever blows round whoever is far out)
        this.boats.setSelf(me.x, me.z);
        // (a compass anywhere on the deck you are on: set on it, or simply standing on it)
        { const on = this.boats.on; this.boats.compass = !!on && this.structures.list.some((s) => s.kind === "compass" && (s.deck?.n === on.nid || (Math.hypot(s.x - on.x, s.z - on.z) < 14 && Math.abs(s.y - on.y) < 4 && this.boats.deckSpot(s.x, s.y + 0.05, s.z, 0)?.n === on.nid))); }
        {
            const bx0 = me.x, by0 = me.y, bz0 = me.z;
            this.boats.update(dt, performance.now() / 1000, { x: this.input.move.x, y: this.input.move.y, boost: this.input.wantsSprint }, me, p,
                (!p.ride || this.boats.atHelm) && !this.stats.dead && !this.sleeping && p.mode !== "fly", !onIsland || !!p.cave || this.stats.dead || this.wreckT >= 0 || (!!this.subs.mine && this.subs.mine.depth > 1.5));
            // the boat moved after the player did this frame: the eyes go with it
            if (this.boats.on) { p.eye.x += me.x - bx0; p.eye.y += me.y - by0; p.eye.z += me.z - bz0; }
        }
        this.updateWreck(dt);
        const wx = this.weather;
        if (wx) {
            wx.sea = this.boats.storm;
            const local = onIsland && !p.cave;
            wx.update(dt, this.vr.active ? this.vr.eye : p.eye, local, this.roofed, p.underwater);
            this.structures.wind = wx.wind;
            this.druids.update(dt, me, onIsland && !p.cave);
            this.villagers?.update(dt, me, hour, !onIsland || !!p.cave);
            this.sayAll(dt);
            this.updateWarp(dt);
            // the water slide: walk into its ladder or its chute to get on
            if (onIsland && !p.ride && !this.stats.dead && !this.sleeping) {
                const go = this.slide.check(me, p.yaw, this.input.move.y || (this.input.interactQueued ? 1 : 0));
                if (go === "slide") {
                    this.slide.beginRide();
                    p.ride = (d) => this.slide.ride(d, p.pos, p.vel, p, this.vr.active);
                    this.hud.message("Wheee!");
                } else if (go === "ladder") {
                    this.slide.beginClimb();
                    p.ride = (d) => this.slide.climb(d, p.pos, p.vel, this.input.move.y, this.input.jumpHeld);
                }
            }
            // the alien invasion: the cannon points where you look (your head in VR); click / trigger fires
            {
                const iv = this.invaders, inp = this.input;
                const e = this.vr.active ? this.vr.head ?? this.vr.eye : p.eye;
                this.ivEye.set(e.x, e.y, e.z);
                if (this.vr.active) { const d = this.vr.headDir ?? this.vr.dir; this.ivDir.set(d.x, d.y, d.z); }
                else { const cp = Math.cos(p.pitch); this.ivDir.set(-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp); }
                iv.update(dt, this.ivEye, this.ivDir, iv.seated && !this.stats.dead && (inp.attackHeld || inp.attackQueued));
                if (iv.seated) inp.attackQueued = false;
                this.clock.dawn = iv.sky;
            }
            if (!PLANET.on) this.offshore.tick(hour, wx.kind === 0);
            if (onIsland && !PLANET.on) this.offshore.atSea(dt, me);
            this.offshore.update(dt, me, performance.now() / 1000, wx.rough, 1 - (this.clock.day ?? 1), !onIsland || !!p.cave);
            this.sfx.setWeather(local && !p.underwater ? wx.rain : 0, local ? Math.max(0, Math.min(1, (wx.wind - 1.4) / 2.8)) : 0, this.roofed, dt);
        }
    }

    // ------------------------------------------------------------ the farm
    private bedBlocked(x: number, z: number): string {
        const k = this.building.keepOut, y = heightAt(x, z), near: unknown[] = [];
        if (k && Math.hypot(PLANET.on ? nearBy(x, k.x) - k.x : x - k.x, PLANET.on ? nearBy(z, k.z) - k.z : z - k.z) < k.r) return k.why;
        if (this.building.ground(x, z, y + 1) > y + 0.25) return "Not on a building";
        this.colliders.near(x, z, 0.5, near as never);
        if (near.length) return "Too close to something";
        for (const b of this.shrubs) if (Math.abs(b.x - x) < 1.5 && Math.hypot(b.x - x, b.z - z) < 1.5) return "A bush is in the way";
        for (const s of this.structures.list) if (Math.abs(s.x - x) < 1.1 && Math.abs(s.z - z) < 1.1 && Math.abs(s.y - y) < 2) return "Something stands here";
        for (const p of this.saplings.list) if (Math.hypot(p.x - x, p.z - z) < 1.1) return "A tree is growing here";
        for (const p of this.flowers.planted) if (Math.abs(p.x - x) < 0.6 && Math.abs(p.z - z) < 0.6) return "Somebody planted a flower here";
        return "";
    }
    /** a swing of the hoe: true if it was for the ground */
    private hoe(eye: Vector3): boolean {
        if (this.under.active) return false;
        const f = this.farm, c = f.aim(eye, this.dir, 4.1);
        if (!c || this.fauna.raycast(eye, this.dir, 3.2, this.assist) || f.get(c.i, c.j)?.crop === undefined && f.find(eye, this.dir, 3.6)) return false;
        const why = f.check(c.i, c.j);
        if (why) { this.hud.message(why); this.sfx.denied(); return true; }
        f.till(c.i, c.j);
        const m = f.mid(c, eye), at = new Vector3(m.x, m.y + 0.1, m.z);
        this.resources.burst(at, "sand", 9, 2); this.resources.burst(at, "leaf", 5, 1.6);
        this.sfx.remove(); this.vr.haptic?.(0.5); this.player.shake(0.15); this.villagers?.notice("plant");
        // new ground often has something growing wild in it: a kind you have none of yet, if there is one; for sure, if you have none at all
        const have = (k: number) => this.inv.count(CROPS[k].item) > 0 || [...f.beds.values()].some((b) => b.crop === k && !f.theirs?.(b.i + 0.5, b.j + 0.5));
        const none = CROPS.map((_c, k) => k).filter((k) => !have(k));
        if (Math.random() < (none.length === CROPS.length ? 1 : none.length ? 0.4 : 0.15)) {
            const from = none.length ? none : CROPS.map((_c, k) => k), k = none.length === CROPS.length ? 0 : from[Math.floor(Math.random() * from.length)];
            this.give(CROPS[k].item, k === 4 ? 1 : 2);
            this.hud.message(`${CROPS[k].name} were growing wild here! Hold one and click the soil to plant it.`.replace("Wheat were", "Wheat was").replace("Corn were", "Corn was"));
        }
        this.wearHeld();
        return true;
    }
    private promptBed(b: Bed, def: import("./items").ItemDef | null) {
        const E = this.keyLabel("E"), click = `<b>${this.vr.active ? "Trigger" : this.input.touch ? "HIT" : "Click"}</b>`, wet = b.wet > 0, theirs = !!this.farm.theirs?.(b.i + 0.5, b.j + 0.5), own = theirs ? "The villagers' " : "";
        const water = !wet && def?.can ? `${click} water it` : "";
        if (b.crop < 0) {
            const hint = def?.crop !== undefined ? `${click} plant ${CROPS[def.crop].name.toLowerCase()}` : water || "Hold a potato, wheat or another crop to plant it";
            return this.hud.setPrompt(theirs ? "The villagers' field" : wet ? "Watered soil" : "Soil", theirs ? (def?.crop !== undefined || water ? hint : "They will plant something here") : `${hint} &nbsp;·&nbsp; hold ${E} let it grow over`, true);
        }
        const c = CROPS[b.crop], name = theirs ? own + c.name.toLowerCase() : c.name;
        if (b.grow >= 1) return this.hud.setPrompt(`${name}, ripe`, `${E} harvest`, true);
        this.hud.setPrompt(`${name}, ${Math.floor(b.grow * 100)}% grown`, `${water || (wet ? "Watered: growing fast" : "Dry: grows twice as fast when watered")}${theirs ? "" : ` &nbsp;·&nbsp; hold ${E} pull it up`}`, true);
    }
    private plantBed(b: Bed, crop: number) {
        if (!this.farm.plant(b.i, b.j, crop)) return;
        const m = this.farm.mid(b, this.player.pos);
        this.inv.takeAt(this.hud.selected, 1); this.sfx.place(); this.view.place(); this.vr.haptic?.(0.3);
        this.resources.burst(new Vector3(m.x, m.y + 0.1, m.z), "sand", 5, 1.2);
        this.villagers?.notice("plant");
        if (b.wet <= 0 && !this.farmHint) { this.farmHint = true; this.hud.message("Planted. It grows by itself, and twice as fast if you water it with a watering can."); }
    }
    private farmHint = false;
    private colliders: Vegetation["colliders"];
    private shrubs: Vegetation["shrubs"];
    private harvestBed(b: Bed) {
        if (b.crop < 0) return;
        if (b.grow < 1) { this.hud.message(`Not ripe yet: ${Math.floor(b.grow * 100)}% grown`); return; }
        const c = CROPS[b.crop], [lo, hi] = c.yield, m = this.farm.mid(b, this.player.pos);
        if (!this.farm.harvest(b.i, b.j)) return;
        this.give(c.item, lo + Math.floor(Math.random() * (hi - lo + 1)) + (this.calendar?.spell.extra ?? 0));
        this.sfx.pickup(); this.view.reach(); this.vr.haptic?.(0.35);
        this.resources.burst(new Vector3(m.x, m.y + c.h * 0.4, m.z), "leaf", 9, 1.6); this.resources.burst(new Vector3(m.x, m.y + 0.08, m.z), "sand", 4, 1);
    }
    /** pull up what is growing (you get the one you planted back), or let bare soil grow over again */
    private clearBed(b: Bed) {
        if (b.crop >= 0 && b.grow >= 1) { this.harvestBed(b); return; }
        if (this.farm.theirs?.(b.i + 0.5, b.j + 0.5)) { this.hud.message("This is the villagers' field: leave it to grow"); return; }
        const crop = b.crop;
        if (crop >= 0) { this.farm.harvest(b.i, b.j, true); this.farm.onEvent?.({ k: "fh", i: b.i, j: b.j }); this.give(CROPS[crop].item, 1); }
        else this.farm.clear(b.i, b.j);
        this.sfx.remove(); this.view.reach();
    }
    /** the watering can: over a bed it pours, at a spring it fills */
    private pour(b: Bed | null, t: Target | null) {
        const s = this.equipped;
        if (!s) return;
        const max = ITEMS[s.id].dur ?? 1, has = s.dur ?? max;
        if (!b && t?.type === "spring") {
            if (has >= max) { this.hud.message("Your can is full"); return; }
            s.dur = max; this.inv.changed(); this.sfx.splash(0.5); this.view.place(); this.vr.haptic?.(0.3);
            return;
        }
        if (!b) { this.hud.message(has ? "Aim at your farm to water it" : "Empty: fill it at a fresh spring"); return; }
        if (has <= 0) { this.hud.message("The can is empty: fill it at a fresh spring"); this.sfx.denied(); return; }
        if (!this.farm.water(b.i, b.j)) { this.hud.message("The soil is wet already"); return; }
        s.dur = has - 1; this.inv.changed();
        const m = this.farm.mid(b, this.player.pos);
        this.resources.burst(new Vector3(m.x, m.y + 0.45, m.z), "water", 16, 1.5);
        this.sfx.splash(0.35); this.view.place(); this.vr.haptic?.(0.25);
    }
    /** something another player did on the farm */
    farmEvent(e: { k: string; i: number; j: number; c?: number }) {
        if (!Number.isInteger(e.i) || !Number.isInteger(e.j)) return;
        const f = this.farm;
        if (e.k === "ft") f.till(e.i, e.j, true); else if (e.k === "fc") f.clear(e.i, e.j, true); else if (e.k === "fh") f.harvest(e.i, e.j, true);
        else if (e.k === "fo") f.water(e.i, e.j, true); else if (e.k === "fp" && Number.isInteger(e.c)) f.plant(e.i, e.j, e.c!, true);
    }

    /** where a sapling would go: the ground along the view ray (natural terrain only) */
    private seedAim(eye: Vector3, dir: Vector3): { x: number; y: number; z: number; why: string } {
        let x = 0, y = 0, z = 0, found = false;
        for (let t = 0.6; t <= 4.4; t += 0.1) {
            x = eye.x + dir.x * t; y = eye.y + dir.y * t; z = eye.z + dir.z * t;
            const h = heightAt(x, z);
            if (y <= h + 0.05) { y = h; found = true; break; }
        }
        if (!found) return { x, y, z, why: "Aim at open ground" };
        if (this.building.ground(x, z, y + 1) > y + 0.25) return { x, y, z, why: "Not on a building" };
        return { x, y, z, why: this.saplings.check(x, z) };
    }

    /** where a flower would go: the ground along the view ray (natural terrain, not on buildings) */
    private flowerAim(eye: Vector3, dir: Vector3): { x: number; y: number; z: number; why: string } {
        let x = 0, y = 0, z = 0, found = false;
        for (let t = 0.5; t <= 4.2; t += 0.05) {
            x = eye.x + dir.x * t; y = eye.y + dir.y * t; z = eye.z + dir.z * t;
            const h = heightAt(x, z);
            if (y <= h + 0.02) { y = h; found = true; break; }
        }
        if (!found) return { x, y, z, why: "Aim at the ground" };
        if (this.building.ground(x, z, y + 1) > y + 0.25) return { x, y, z, why: "Flowers grow in the ground, not on floors" };
        return { x, y, z, why: this.flowers.check(x, z) };
    }

    private hitAnimal(a: Animal, dmg: number) {
        const p = this.player;
        if (this.fauna.remote) { // the host owns the animals
            this.net.hitAnimal?.(this.fauna.indexOf(a), dmg * (0.85 + Math.random() * 0.3), p.pos.x, p.pos.z);
            this.fauna.hurtFx(a);
            this.sfx.thwack();
            p.shake(0.35);
            this.wearHeld();
            return;
        }
        const killed = this.fauna.damage(a, dmg * (0.85 + Math.random() * 0.3), p.pos.x, p.pos.z);
        this.sfx.thwack();
        this.vr.haptic?.(0.8);
        p.shake(0.35);
        if (killed) this.hud.message(`${a.def.name} down. Pick up the meat${a.def.extra ? " and hide" : ""}.`);
        this.wearHeld();
    }

    private wearHeld() {
        const e = this.equipped;
        if (!e || e.dur === undefined) return;
        const name = ITEMS[e.id].name;
        if (this.inv.wear(this.hud.selected)) {
            const left = this.equipped;
            this.hud.message(left && left.id === e.id ? `One ${name.toLowerCase()} crumbled (${left.count} left)` : `Your ${name} broke!`);
            this.sfx.tool_break();
            this.fishing.cancel(true);
        } else if (e.dur === 10 || e.dur === 3) this.hud.message(`Your ${name} is wearing out`);
    }
}

const smooth01 = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** coming round: the eyes flicker open, close again, open a little more ... and stay open */
const LID_KEYS = [[0, 0], [0.9, 0], [1.6, 0.22], [2.1, 0.03], [2.5, 0.03], [3.3, 0.45], [3.7, 0.16], [4.1, 0.2], [5.4, 1]];
function lidOpen(t: number) {
    for (let i = 1; i < LID_KEYS.length; i++) {
        const [t1, v1] = LID_KEYS[i], [t0, v0] = LID_KEYS[i - 1];
        if (t <= t1) return v0 + (v1 - v0) * smooth01((t - t0) / (t1 - t0));
    }
    return 1;
}
