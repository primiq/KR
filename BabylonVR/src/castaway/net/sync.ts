// Glue between the game and a Session: turns local world changes into events, applies other players' events,
// builds / applies the join snapshot and drives the remote avatars. Ported from Castaway (same event keys).
import { onPlanet, wrap } from "../world/planet";
import { type Scene, Vector3 } from "@babylonjs/core";
import type { Game } from "../game/game";
import type { FaunaTarget } from "../game/fauna";
import type { Structure } from "../game/structures";
import { heightAt } from "../world/island";
import { Avatars, playerColor } from "./avatars";
import { parseOutfit } from "./outfit";
import { F_LEVEL } from "../world/warp";
import { F_LOUNGE } from "../game/structures";
import { buildNo, type PlayerInfo, type PState, Session, type VRPoseData } from "./session";
import { applyWorld, captureWorld, packInv, unpackInv } from "./world";

export class WorldSync {
    readonly avatars: Avatars;
    private lastSent = "";
    private lastOpen: Structure | null = null;
    private lastPaint: string | null = null;
    private stationT = 0;
    onLost: ((why: string, fatal?: boolean) => void) | null = null;
    onChat: ((from: string, id: number, text: string) => void) | null = null;
    /** set by the VR layer: head and hand poses of this player, or null outside a headset */
    vrPose: (() => VRPoseData | null) | null = null;
    private pings: { x: number; z: number; name: string; color: string; t: number }[] = [];
    /** container nid -> player id who has it open */
    private users = new Map<string, number>();
    /** host: player id -> when they went to bed */
    private votes = new Map<number, number>();
    private orig: { sound: Game["fauna"]["onSound"]; blood: Game["fauna"]["onBlood"]; kill: Game["fauna"]["onKill"] } | null = null;
    private lastHitter = 0;
    private slowTick = 0;
    private seatTmp = { x: 0, y: 0, z: 0, yaw: 0 };
    private carT = 0;

    constructor(
        private game: Game,
        readonly session: Session,
        scene: Scene,
        shadows: boolean,
        private clock: { hour: number },
        surfaceAt: (x: number, z: number) => number,
    ) {
        this.avatars = new Avatars(scene, shadows);
        this.avatars.surfaceAt = surfaceAt;
        const { resources, building, structures } = game;
        const id = session.myId;
        resources.pickups.idPrefix = `p${id}-`;
        structures.idPrefix = `s${id}-`;

        // ---- local changes -> events
        resources.onNode = (n, h) => session.sendEvent({ k: "n", i: resources.nodeId(n), l: +n.left.toFixed(2), x: +h.x.toFixed(1), z: +h.z.toFixed(1) });
        resources.onLog = (i, wood) => session.sendEvent({ k: "lg", i, l: +wood.toFixed(2) });
        resources.pickups.onSpawn = (p) => session.sendEvent({ k: "ps", n: p.nid, id: p.id, c: p.count, d: p.dur, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
        resources.pickups.onRemove = (p) => session.sendEvent({ k: "pr", n: p.nid });
        resources.pickups.onCount = (p) => session.sendEvent({ k: "pc", n: p.nid, c: p.count });
        building.onPlace = (p) => session.sendEvent({ k: "bp", t: p.kind, i: p.i, j: p.j, a: p.axis, H: +p.H.toFixed(3), L: p.L, d: p.dir });
        building.onRemove = (p) => session.sendEvent({ k: "br", t: p.kind, i: p.i, j: p.j, a: p.axis, L: p.L });
        building.onUpgrade = (p) => session.sendEvent({ k: "bs", t: p.kind, i: p.i, j: p.j, a: p.axis, L: p.L });
        building.onWindow = (p, o, s) => session.sendEvent({ k: "bw", i: p.i, j: p.j, a: p.axis, L: p.L, o: o ? 1 : 0, s });
        structures.onPlace = (s) => session.sendEvent({ k: "sp", n: s.nid, t: s.kind, x: +s.x.toFixed(2), y: +s.y.toFixed(3), z: +s.z.toFixed(2), r: +s.yaw.toFixed(3), d: s.deck ?? 0 });
        structures.onRemove = (s) => session.sendEvent({ k: "sr", n: s.nid });
        structures.onFlag = (s) => session.sendEvent({ k: "sf", n: s.nid, d: s.cloth?.data ?? "" });

        game.netId = id;
        game.under.onEvent = (e) => session.sendEvent(e);
        game.flowers.idPrefix = `f${id}-`;
        game.paintings.idPrefix = `pt${id}-`;
        game.paintings.onPlace = (p) => { const [x, y, z, r] = p.raft ? p.raft.l : [p.x, p.y, p.z, p.yaw]; session.sendEvent({ k: "ga", n: p.nid, w: p.wall, x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), r: +r.toFixed(4), d: p.data }); };
        game.paintings.onRemove = (p) => session.sendEvent({ k: "gd", n: p.nid });
        game.paintings.onPaint = (p) => session.sendEvent({ k: "gp", n: p.nid, d: p.data });
        game.doors.onHang = (d) => session.sendEvent({ k: "da", key: d.key, o: d.open ? 1 : 0, s: d.sign });
        game.doors.onToggle = (d) => session.sendEvent({ k: "dt", key: d.key, o: d.open ? 1 : 0, s: d.sign });
        game.doors.onRemove = (d) => session.sendEvent({ k: "dx", key: d.key });
        game.saplings.onPlant = (p) => session.sendEvent({ k: "pl", s: p.slot, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), r: +p.rot.toFixed(2), a: Math.round(p.age) });
        if (game.villagers) { game.villagers.remote = !session.isHost; game.villagers.onFish = (d) => session.sendEvent({ k: "vk", d }); game.villagers.onTune = (s) => session.sendEvent({ k: "vt", s }); game.villagers.onPlots = (p) => session.sendEvent({ k: "vp", p }); game.villagers.onChore = (c) => session.sendEvent({ k: "vj", ...c }); game.villagers.onBasket = (c, d) => session.sendEvent({ k: "vb", c, d }); }
        game.farm.onEvent = (e) => session.sendEvent(e);
        if (game.reef) game.reef.onEvent = (e) => session.sendEvent({ k: "rf", ...e });
        if (game.projects) { const pr = game.projects; pr.onBring = (i, n) => session.sendEvent({ k: "pg", i, n }); pr.onSite = session.isHost ? () => session.sendEvent({ k: "pw", p: pr.pack() }) : null; }
        if (game.shrines) game.shrines.onLight = (i) => session.sendEvent({ k: "ob", i });
        game.flowers.onPickWild = (i) => session.sendEvent({ k: "fw", i });
        game.flowers.onPlant = (p) => session.sendEvent({ k: "fa", n: p.nid, s: p.k, x: +p.x.toFixed(2), y: +p.y.toFixed(3), z: +p.z.toFixed(2), r: +p.rot.toFixed(2) });
        game.flowers.onUnplant = (p) => session.sendEvent({ k: "fd", n: p.nid });
        game.net.hitPlayer = (to, dmg) => session.sendEvent({ k: "ph", to, d: +dmg.toFixed(1), x: +game.player.pos.x.toFixed(1), z: +game.player.pos.z.toFixed(1) });
        game.net.rayPlayer = (eye, dir, reach) => this.rayPlayer(eye, dir, reach);
        game.net.lyingOn = (x, z) => { for (const [id, st] of this.session.states) if (id !== this.session.myId && (st.flags & F_LOUNGE) && Math.hypot(st.x - x, st.z - z) < 0.7) return true; return false; };
        // ---- wildlife: the host simulates, clients mirror
        const fauna = game.fauna;
        if (!session.isHost) { fauna.remote = true; game.turtles.remote = true; game.stalkers.remote = true; game.twins.remote = true; game.twins.onTouch = () => session.sendEvent({ k: "ti" }); }
        // the stone circle and Mario: the host runs him; touches and hits come from anybody
        {
            const dr = game.druids;
            dr.remote = !session.isHost;
            dr.players = () => {
                const out = [{ id: session.myId, x: game.player.pos.x, y: game.player.pos.y, z: game.player.pos.z }];
                for (const [pid, st] of session.states) if (pid !== session.myId) out.push({ id: pid, x: st.x, y: st.y, z: st.z });
                return out.filter((p) => Math.abs(p.x) < 500 && Math.abs(p.z) < 500);
            };
            dr.onTouch = (i) => session.sendEvent({ k: "zt", i });
            dr.onPhase = session.isHost ? (p) => session.sendEvent({ k: "zp", p }) : null;
            dr.onHit = session.isHost ? null : (d) => session.sendEvent({ k: "zh", d: +d.toFixed(1), x: +game.player.pos.x.toFixed(1), z: +game.player.pos.z.toFixed(1) });
        }
        // the warp pipe and the secret level: the host decides who goes in and when it is over, and runs Mario
        {
            const w = game.warp;
            w.remote = !session.isHost; w.myId = session.myId;
            w.onEvent = (e) => session.sendEvent({ k: "ml", ...e });
            game.guitar.onStrum = (e) => session.sendEvent({ k: "gs", ...e });
            game.flute.onPlay = (e) => session.sendEvent({ k: "fl", ...e });
            game.net.engine = (n, on) => session.sendEvent({ k: "en", n, l: on ? 1 : 0 });
            game.drum.onHit = (e) => session.sendEvent({ k: "dr", ...e });
            if (game.under.desert) game.under.desert.onEvent = (e) => session.sendEvent(e);
            w.present = (pid) => pid === session.myId || session.players.has(pid);
            w.who = (pid) => ({ name: session.players.get(pid)?.name ?? (pid === session.myId ? "You" : "Friend"), color: playerColor(pid) });
        }
        // the alien invasion: the host marches the ships and decides the hits; everybody shoots and sees everybody's lasers
        {
            const iv = game.invaders;
            iv.remote = !session.isHost; iv.myId = session.myId;
            iv.onEvent = (e) => session.sendEvent({ k: "iv", ...e });
            iv.who = (pid) => ({ name: session.players.get(pid)?.name ?? (pid === session.myId ? "You" : "Friend"), color: playerColor(pid) });
            iv.aimOf = (pid) => { const st = session.states.get(pid); return st ? { yaw: st.yaw, pitch: st.pitch } : null; };
        }
        // boats: whoever is at the helm moves one; seats go to whoever sits down first
        {
            const bo = game.boats;
            bo.myId = session.myId;
            bo.onEvent = (e) => session.sendEvent({ k: "bo", ...e });
            bo.present = (pid) => pid === session.myId || session.players.has(pid);
            game.net.calm = () => { if (!session.isHost) session.sendEvent({ k: "bo", op: "calm" }); };
            // submarines: seats go to whoever sits first, the driver moves it
            const su = game.subs;
            su.myId = session.myId;
            su.onEvent = (e) => session.sendEvent({ k: "su", ...e });
            su.present = (pid) => pid === session.myId || session.players.has(pid);
            game.deepSea.onEvent = (e) => session.sendEvent({ k: "dp", ...e });
        }
        // gone down the warp pipe (the secret level): their body is not on the island
        this.avatars.three.hideIf = (flags) => (flags & F_LEVEL) !== 0;
        // weather, whales and ships: the host decides, the others follow
        game.offshore.remote = !session.isHost;
        if (session.isHost) {
            game.offshore.onWhale = (x, z, h, seed) => session.sendEvent({ k: "wh", x: Math.round(x), z: Math.round(z), h: +h.toFixed(3), s: seed });
            game.offshore.onShip = (a, d, p) => session.sendEvent({ k: "sx", a: +a.toFixed(4), d, p: Math.round(p) });
        }
        if (game.weather) {
            game.weather.remote = !session.isHost;
            game.weather.onChange = session.isHost ? (s, l) => session.sendEvent({ k: "we", s, l: Math.round(l) }) : null;
        }
        game.net.targets = () => this.targets();
        game.net.bioRemote = !session.isHost;
        if (session.isHost) game.net.bio = (on) => session.sendEvent({ k: "bi", v: on ? 1 : 0 });
        game.net.hitAnimal = (i, dmg, px, pz) => session.sendEvent({ k: "ah", i, d: +dmg.toFixed(1), x: +px.toFixed(1), z: +pz.toFixed(1) });
        game.net.hurtRemote = (to, dmg, fx, fz, by) => session.sendEvent({ k: "hurt", to, d: dmg, x: +fx.toFixed(1), z: +fz.toFixed(1), by });
        if (session.isHost) {
            const sound = fauna.onSound, blood = fauna.onBlood;
            this.orig = { sound, blood, kill: fauna.onKill };
            fauna.onSound = (w, x, z) => { sound?.(w, x, z); session.sendEvent({ k: "as", w, x: +x.toFixed(1), z: +z.toFixed(1) }); };
            fauna.onBlood = (x, y, z, n) => { blood?.(x, y, z, n); session.sendEvent({ k: "ab", x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), n }); };
            fauna.onKill = (a) => session.sendEvent({ k: "ak", i: fauna.indexOf(a), by: this.lastHitter, nm: a.def.name });
            session.onFast = () => {
                const near = (x: number, z: number) => this.targets().some((t) => (onPlanet(t.x, t.z) ? Math.hypot(wrap(t.x - x), wrap(t.z - z)) : Math.hypot(t.x - x, t.z - z)) < 135);
                session.sendEvent({ k: "an", r: fauna.exportState(near) });
                session.sendEvent({ k: "sk", r: game.stalkers.exportState() });
                if (game.under.air) session.sendEvent({ k: "bl", r: game.under.air.balloons.exportState() });
                if (game.under.cat) session.sendEvent({ k: "ts", r: game.under.cat.exportState() });
                if (game.druids.phase === "alive" || game.druids.phase === "dying") session.sendEvent({ k: "zm", r: game.druids.exportState() });
                session.sendEvent({ k: "tw", r: game.twins.exportState() });
                const tu = game.turtles.exportState(); if (tu.length) session.sendEvent({ k: "tu", r: tu });
                // the weather, for anyone who joined since it started
                if (++this.slowTick % 40 === 0) {
                    if (game.weather) session.sendEvent({ k: "we", s: game.weather.kind, l: Math.round(game.weather.left) });
                    if (game.calendar) session.sendEvent({ k: "dy", d: game.calendar.day });
                    session.sendEvent({ k: "bi", v: game.bioTonight ? 1 : 0 });
                    session.sendEvent({ k: "zp", p: game.druids.phase });
                    const sh = game.offshore.shipState; if (sh) session.sendEvent({ k: "sx", a: sh.a, d: sh.d, p: Math.round(sh.p) });
                }
            };
        }

        // ---- remote events -> world
        session.onEvent = (from, e) => this.apply(from, e);
        // (players on different versions: whoever is behind is told to reload; the room still works as far as it can)
        const versions = (p: PlayerInfo) => {
            const mine = buildNo(__CASTAWAY_VERSION__), theirs = buildNo(p.bv);
            if (!mine || !theirs || mine === theirs) return;
            game.hud.message(theirs > mine ? `${p.name} has a newer version of the game: reload the page to update (your game is saved).` : `${p.name} is on an older version of the game: they should reload the page.`);
        };
        session.onJoin = (p) => { game.hud.message(`${p.name} joined you`); versions(p); };
        for (const p of session.players.values()) if (p.id !== session.myId) versions(p);
        session.onLeave = (p) => {
            game.hud.message(`${p.name} left`);
            for (const [k, u] of this.users) if (u === p.id) this.users.delete(k);
            this.votes.delete(p.id);
            game.under.air?.remoteGone(p.id);
        };
        session.snapshot = () => captureWorld(this.game);
        session.getHour = () => clock.hour;
        session.onPeriodic = () => this.broadcastStations();
        session.onHour = (h) => this.setHour(h);
        session.onDisconnect = (why, fatal) => {
            this.avatars.clear();
            this.detach();
            if (this.onLost) this.onLost(why, fatal);
            else game.hud.message(`${why}. You are playing solo now.`);
        };
        // ---- the host decides when nodes grow back (and never under anyone's nose)
        resources.autoRespawn = session.isHost;
        resources.others = () => this.avatars.positions;
        if (session.isHost) resources.onRespawn = (n) => session.sendEvent({ k: "nr", i: resources.nodeId(n) });
        // ---- containers: one user at a time
        game.net.inUse = (st) => {
            const u = this.users.get(st.nid);
            return u !== undefined && u !== session.myId ? session.players.get(u)?.name ?? "Someone" : null;
        };
        // ---- sleeping: morning comes when enough players have slept
        game.net.slept = () => { if (session.isHost) this.vote(0); else session.sendEvent({ k: "zz" }); };
        game.net.died = () => session.sendEvent({ k: "dd" });
        game.mapExtras.friends = () => this.avatars.positions.map((a) => ({ x: a.x, z: a.z, name: a.name, color: playerColor(a.id) }));
        game.mapExtras.pings = () => {
            const t = performance.now();
            this.pings = this.pings.filter((p) => t - p.t < 20000);
            return this.pings.map((p) => ({ x: p.x, z: p.z, name: p.name, color: p.color, age: (t - p.t) / 1000 }));
        };
        this.avatars.onStep = (x, y, z) => {
            const d = Math.hypot(x - game.player.pos.x, z - game.player.pos.z);
            if (d > 30) return;
            const h = heightAt(x, z);
            game.sfx.step(-h > 0.06 ? "water" : y > h + 0.2 ? "wood" : h < 2.0 ? "sand" : "grass", 0.75 * (1 - d / 30));
        };
    }

    /** Stop mirroring (session ended). The world stays as it is. */
    detach() {
        const { resources, building, structures } = this.game;
        resources.onNode = null;
        resources.onLog = null;
        resources.pickups.onSpawn = resources.pickups.onRemove = resources.pickups.onCount = null;
        building.onPlace = building.onRemove = building.onUpgrade = null;
        building.onWindow = null;
        structures.onPlace = structures.onRemove = structures.onFlag = null;
        this.game.under.onEvent = null;
        this.game.saplings.onPlant = null;
        this.game.farm.onEvent = null;
        if (this.game.shrines) this.game.shrines.onLight = null;
        if (this.game.reef) this.game.reef.onEvent = null;
        if (this.game.projects) this.game.projects.onBring = this.game.projects.onSite = null;
        if (this.game.villagers) { this.game.villagers.remote = false; this.game.villagers.onFish = null; this.game.villagers.onTune = null; this.game.villagers.onPlots = null; this.game.villagers.onChore = null; this.game.villagers.onBasket = null; }
        this.game.paintings.onPlace = this.game.paintings.onRemove = this.game.paintings.onPaint = null;
        this.game.doors.onHang = this.game.doors.onToggle = this.game.doors.onRemove = null;
        this.game.flowers.onPickWild = this.game.flowers.onPlant = this.game.flowers.onUnplant = null;
        this.game.netId = 0;
        this.game.net = {};
        this.game.mapExtras = {};
        const f = this.game.fauna;
        if (f.remote) f.promote();
        if (this.game.turtles.remote) this.game.turtles.promote();
        if (this.game.stalkers.remote) this.game.stalkers.promote();
        if (this.game.twins.remote) this.game.twins.promote();
        this.game.twins.onTouch = null;
        if (this.game.weather) { this.game.weather.remote = false; this.game.weather.onChange = null; }
        this.game.offshore.remote = false; this.game.offshore.onWhale = this.game.offshore.onShip = null;
        { const iv = this.game.invaders; iv.remote = false; iv.onEvent = null; iv.myId = 0; iv.aimOf = () => null; iv.who = (pid) => ({ name: pid === 0 ? "You" : "Friend", color: "#ffd23f" }); }
        this.game.guitar.onStrum = null;
        this.game.flute.onPlay = null;
        this.game.drum.onHit = null;
        if (this.game.under.desert) this.game.under.desert.onEvent = null;
        this.game.deepSea.onEvent = null;
        { const su = this.game.subs; su.onEvent = null; su.present = () => true; for (const sb of su.list) sb.seats = sb.seats.map((q) => (q === su.myId ? 0 : null)); su.myId = 0; }
        { const bo = this.game.boats; bo.onEvent = null; bo.present = () => true; for (const b of bo.list) b.helm = b === bo.on && bo.atHelm ? 0 : null; bo.myId = 0; }
        { const w = this.game.warp; w.remote = false; w.onEvent = null; w.present = () => true; w.who = () => ({ name: "You", color: "#3cb043" }); w.myId = 0; }
        { const dr = this.game.druids; dr.remote = false; dr.onTouch = null; dr.onPhase = null; dr.onHit = null; dr.players = () => [{ id: 0, x: this.game.player.pos.x, y: this.game.player.pos.y, z: this.game.player.pos.z }]; }
        if (this.orig) { f.onSound = this.orig.sound; f.onBlood = this.orig.blood; f.onKill = this.orig.kill; this.orig = null; }
        this.session.onFast = null;
        resources.autoRespawn = true;
        resources.others = () => [];
        resources.onRespawn = null;
    }

    /** Host: a player went to bed. */
    private vote(id: number) {
        const s = this.session, t = performance.now();
        this.votes.set(id, t);
        for (const [k, at] of this.votes) if (t - at > 25000 || !s.players.has(k)) this.votes.delete(k);
        const need = Math.ceil(s.players.size / 2), n = this.votes.size;
        if (n >= need) {
            this.votes.clear();
            this.clock.hour = 6.4;
            s.sendEvent({ k: "hr", h: 6.4 });
        } else {
            const m = `${s.players.get(id)?.name ?? "Someone"} is sleeping (${n}/${need} needed for morning)`;
            this.game.hud.message(m);
            s.sendEvent({ k: "zm", m });
        }
    }

    private setHour(h: number) {
        const a = this.clock;
        let d = h - a.hour;
        if (d > 12) d -= 24;
        if (d < -12) d += 24;
        if (Math.abs(d) > 0.08) a.hour = (h + 24) % 24;
        else a.hour = (a.hour + d * 0.5 + 24) % 24;
    }

    applySnapshot(snap: any) { applyWorld(this.game, snap); }

    // ------------------------------------------------------------------ remote events
    private apply(from: number, e: any) {
        const g = this.game, r = g.resources;
        switch (e.k) {
            case "n": {
                const n = r.nodeAt(e.i);
                if (!n) break;
                const hitter = this.avatars.positions.find((a) => a.id === from);
                const hx = hitter?.x ?? e.x, hz = hitter?.z ?? e.z;
                if (n.gather !== "berries" && e.l > 0) this.hitFx(n, hx, hz);
                r.applyNode(n, e.l, hx, hz);
                break;
            }
            case "lg": r.applyLog(e.i, e.l); break;
            case "ps": if (!r.pickups.byId.has(e.n)) r.pickups.spawn(e.id, e.c, e.x, e.y, e.z, e.d ?? undefined, e.n, true); break;
            case "pr": { const p = r.pickups.byId.get(e.n); if (p) r.pickups.remove(p, true); break; }
            case "pc": { const p = r.pickups.byId.get(e.n); if (p) p.count = e.c; break; }
            case "bp": g.building.placeRemote(e.t, e.i, e.j, e.a, e.H, e.L ?? 0, e.d ?? 0); break;
            case "bs": { const p = g.building.find(e.t, e.i, e.j, e.a, e.L ?? 0); if (p) g.building.upgrade(p, true); break; }
            case "bw": {
                const p = g.building.find("window", e.i, e.j, e.a, e.L ?? 0);
                if (p) {
                    g.building.setWindow(p, !!e.o, e.s < 0 ? -1 : 1, true);
                    if (Math.hypot(g.player.pos.x - p.group.position.x, g.player.pos.z - p.group.position.z) < 20) g.sfx.creak();
                }
                break;
            }
            case "br": { const p = g.building.find(e.t, e.i, e.j, e.a, e.L ?? 0); if (p) g.building.remove(p, true); break; }
            case "sp": if (!g.structures.list.some((s) => s.nid === e.n)) g.structures.place(e.t, { ok: true, reason: "", x: e.x, y: e.y, z: e.z, yaw: e.r }, e.n, true, e.d && typeof e.d.n === "string" && Array.isArray(e.d.l) ? e.d : null); break;
            case "sr": { const s = g.structures.list.find((q) => q.nid === e.n); if (s && g.openStruct !== s) g.structures.remove(s, true); break; }
            case "ss": this.applyStation(e); break;
            case "sa": for (const row of e.list) this.applyStation(row); break;
            case "an": if (!this.session.isHost) g.fauna.importState(e.r); break;
            case "tu": if (!this.session.isHost) g.turtles.importState(e.r); break;
            case "ah": {
                const a = this.session.isHost ? g.fauna.animals[e.i] : undefined;
                if (a && a.state !== "dead") { this.lastHitter = from; g.fauna.damage(a, Math.min(150, e.d), e.x, e.z); }
                break;
            }
            case "as": if (!this.session.isHost) g.fauna.onSound?.(e.w, e.x, e.z); break;
            case "ab": {
                if (this.session.isHost) break;
                r.burst(new Vector3(e.x, e.y, e.z), "flesh", e.n);
                let best: (typeof g.fauna.animals)[number] | null = null, bd = 2.5;
                for (const a of g.fauna.animals) { const d = Math.hypot(a.x - e.x, a.z - e.z); if (d < bd) { bd = d; best = a; } }
                if (best) g.fauna.hurtFx(best);
                break;
            }
            case "ak": if (e.by === this.session.myId && !this.session.isHost) g.hud.message(`${e.nm} down. Pick up the meat.`); break;
            // (damage from a hit: never more than the hardest hit in the game, whatever was sent)
            case "hurt": if (e.to === this.session.myId && typeof e.d === "number") g.hurtPlayer(Math.max(0, Math.min(60, e.d)), e.x, e.z, String(e.by ?? "Someone").slice(0, 24)); break;
            case "ph": if (e.to === this.session.myId && this.session.pvp && typeof e.d === "number") g.hurtPlayer(Math.max(0, Math.min(60, e.d)), e.x, e.z, this.session.players.get(from)?.name ?? "Someone"); break;
            case "chat": {
                if (typeof e.t !== "string") break;
                e.t = e.t.slice(0, 120);
                const name = this.session.players.get(from)?.name ?? "?";
                this.avatars.say(from, e.t);
                this.onChat?.(name, from, e.t);
                g.hud.message(`${name}: ${e.t}`);
                break;
            }
            case "nr": { const n = r.nodeAt(e.i); if (n && !this.session.isHost) r.respawnNode(n); break; }
            case "so": this.users.set(e.n, from); break;
            case "sc": if (this.users.get(e.n) === from) this.users.delete(e.n); break;
            case "hr": if (!this.session.isHost) this.clock.hour = e.h; break;
            case "zz": if (this.session.isHost) this.vote(from); break;
            case "zm": if (e.m) g.hud.message(e.m); else if (!this.session.isHost) g.druids.importState(e.r); break;
            case "zt": g.druids.touch(+e.i, from, true); break;
            case "zp": if (!this.session.isHost && ["idle", "summon", "alive", "dying"].includes(e.p)) g.druids.setPhase(e.p, true); break;
            case "zh": if (this.session.isHost) g.druids.damage(+e.d || 0, +e.x || 0, +e.z || 0); break;
            case "dd": g.hud.message(`${this.session.players.get(from)?.name ?? "Someone"} died`); break;
            case "lk": { const p = this.session.players.get(from), o = parseOutfit(e.l); if (p && o) p.look = o; break; }
            case "cm": case "cc": case "cd": case "ce": g.under.remote(e); break;
            // (an old beacon lit by anybody)
            // (what the village builds: a new place for it, from the host; things brought by anybody)
            case "pw": if (from === 0 && !this.session.isHost) g.projects?.unpack(e.p); break;
            // (the sea floor: a find taken, a light dropped or taken up again)
            case "rf": g.reef?.net(e); break;
            case "pg": g.projects?.bring(Number(e.i), e.n, true); break;
            case "dy": if (from === 0) g.calendar?.set(e.d); break;
            case "ob": g.shrines?.light(Number(e.i), true); break;
            case "ft": case "fc": case "fp": case "fh": case "fo": g.farmEvent(e); break;
            case "fw": g.flowers.pickWild(e.i, true); break;
            case "fa": g.flowers.plant(e.s, e.x, e.y, e.z, { nid: e.n, rot: e.r, remote: true }); break;
            case "fd": g.flowers.unplant(e.n, true); break;
            case "we": if (!this.session.isHost && (e.s === 0 || e.s === 1 || e.s === 2)) g.weather?.setRemote(e.s, Number(e.l) || 0); break;
            case "bi": if (!this.session.isHost) g.bioTonight = !!e.v; break;
            case "pl": g.saplings.plant(e.x, e.y, e.z, { slot: e.s, rot: e.r, age: e.a, remote: true }); break;
            // (Pip takes up the flute: the host says what it plays)
            case "vt": if (from === 0 && typeof e.s === "number") g.villagers?.playTune(Math.round(e.s)); break;
            // (the villagers' fields: where, who does what, and their basket: taken from by anybody, filled only by the host)
            case "vp": if (from === 0) g.villagers?.setPlots(e.p); break;
            case "vj": if (from === 0) g.villagers?.told(e); break;
            case "vb": if (Number.isInteger(e.c) && (e.d === -1 || (from === 0 && typeof e.d === "number"))) g.villagers?.addCrop(e.c, Math.round(e.d), true); break;
            // (fish into or out of the villagers' bucket: one taken by anybody, a catch only by the host)
            case "vk": if (e.d === -1 || (from === 0 && typeof e.d === "number")) g.villagers?.addFish(Math.round(e.d), true); break;
            case "da": g.doors.hang(e.key, { open: !!e.o, sign: e.s, remote: true }); break;
            case "dt": { const d = g.doors.at(e.key); if (d) { g.doors.set(d, !!e.o, e.s, true); if (Math.hypot(g.player.pos.x - d.group.position.x, g.player.pos.z - d.group.position.z) < 20) g.sfx.creak(); } break; }
            case "dx": { const d = g.doors.at(e.key); if (d) g.doors.remove(d, true); break; }
            case "ga": g.paintings.place({ x: e.x, y: e.y, z: e.z, yaw: e.r, wall: e.w }, { nid: e.n, data: e.d, remote: true }); break;
            case "gd": { const p = g.paintings.list.find((q) => q.nid === e.n); if (p) g.paintings.remove(p, true); break; }
            case "sf": { const s = g.structures.list.find((q) => q.nid === e.n); if (s && typeof e.d === "string") g.structures.setFlag(s, e.d, true); break; }
            case "gp": { const p = g.paintings.list.find((q) => q.nid === e.n); if (p && typeof e.d === "string") g.paintings.setData(p, e.d, true); break; }
            // (somebody in the game talks to the twins: the host answers for them)
            case "ti": if (this.session.isHost) g.twins.answer(); break;
            case "tw": if (!this.session.isHost) g.twins.importState(e.r); break;
            case "sk": if (!this.session.isHost) g.stalkers.importState(e.r); break;
            case "wh": if (!this.session.isHost) g.offshore.startWhale(+e.x, +e.z, +e.h, +e.s); break;
            case "sx": if (!this.session.isHost && !g.offshore.shipActive) g.offshore.startShip(+e.a, e.d < 0 ? -1 : 1, +e.p || 0); break;
            case "iv": g.invaders.net(e, from); break;
            case "dr": if (typeof e.x === "number" && typeof e.v === "number") g.drum.remote({ x: e.x, y: e.y, z: e.z, v: Math.max(0, Math.min(1, e.v)) }, g.player.pos, g.structures.list); break;
            case "sd": if (typeof e.x === "number" && typeof e.z === "number" && typeof e.r === "number" && typeof e.d === "number") g.under.desert?.remote({ x: e.x, z: e.z, r: Math.min(1.5, Math.abs(e.r)), d: Math.max(-0.6, Math.min(0.6, e.d)) }); break;
            case "sg": if (from === 0) g.under.desert?.green(); break;
            case "sw": {
                // a sand worm somebody out in the dunes saw: show it here too if you are out there near it
                const w = g.under.desert?.worm, me = g.player.pos;
                if (w && !w.busy && g.under.desert?.active && [e.ax, e.az, e.bx, e.bz, e.h].every((v) => typeof v === "number") && Math.hypot(me.x - e.ax, me.z - e.az) < 400) w.begin({ ax: e.ax, az: e.az, bx: e.bx, bz: e.bz, h: Math.max(8, Math.min(30, e.h)) });
                break;
            }
            case "sz": if (from === 0) g.under.desert?.storm?.remote(!!e.on, +e.l || 0); break;
            case "fl": if (typeof e.m === "number" && typeof e.x === "number") g.flute.remote(from, e); break;
            case "en": { const s = typeof e.n === "string" ? g.structures.list.find((q) => q.nid === e.n && q.kind === "raft_engine") : null; if (s) s.lit = !!e.l; break; }
            case "gs": if (typeof e.x === "number" && Array.isArray(e.s)) g.guitar.remote(e, Math.hypot(g.player.pos.x - e.x, g.player.pos.y - e.y, g.player.pos.z - e.z)); break;
            case "su": g.subs.net(e, from); break;
            case "dp": g.deepSea.net(e); break;
            case "bo": if (e.op === "calm") { if (this.session.isHost && g.weather && g.weather.kind !== 0) g.weather.set(0); } else g.boats.net(e, from); break;
            case "cr": if (e.on) { const c = g.under.air?.cars[e.i]; if (c && c !== g.under.air?.driving) { g.under.air?.remote.set(e.i, from); c.driver = from; } } else g.under.air?.remoteLeave(e.i); break;
            case "cs": g.under.air?.remoteDrive(from, e.r); break;
            case "bl": if (!this.session.isHost) g.under.air?.balloons.importState(e.r); break;
            case "ts": if (!this.session.isHost) g.under.cat?.importState(e.r); break;
            case "mc": g.under.cat?.mouseCaught(false); if (e.n) g.hud.message(`${e.n} caught the mouse!`); break;
            case "mt": g.under.cat?.importThrow(e.r); break;
            case "mh": if (e.t === this.session.myId && g.under.cat?.active) { g.sfx.meow(0.5); g.hud.message(`${e.n ?? "Somebody"} bonked you with the mouse!`); g.vr.haptic?.(0.6); } break;
            case "mw": { const c = g.under.cat; if (c?.active) { const d = Math.hypot(e.x - g.player.pos.x, e.z - g.player.pos.z); if (d < 14) g.sfx.meow(Math.max(0.15, 1 - d / 14)); } break; }
            case "qc": case "qr": case "qs": case "qd": case "qx": case "qz": case "qn": case "qy": case "qi": case "qb": case "qt": case "qm": case "qp": case "qk": g.under.camp?.net(e, from); break;
            case "tp": case "td": case "tx": case "tb": g.under.trial?.net(e, from); break;
            case "vs": case "vf": case "vd": case "vh": g.under.lava?.net(e, from); break;
            case "hs": case "hf": case "he": g.under.hide?.net(e); break;
            case "hb": g.under.hide?.net({ ...e, from }); break;
            case "ml": g.warp.net(e, from); break;
            case "mp": this.addPing(from, this.session.players.get(from)?.name ?? "Someone", playerColor(from), e.x, e.z); break;
        }
    }

    private hitFx(n: { kind: string; x: number; y: number; z: number; offs: number[] }, hx: number, hz: number) {
        const g = this.game, p = g.player.pos;
        if (Math.hypot(n.x - p.x, n.z - p.z) > 35) return;
        const fx = n.kind === "stone" ? "stone" : n.kind === "ore" ? "ore" : "wood";
        const dx = hx - n.x, dz = hz - n.z, l = Math.hypot(dx, dz) || 1;
        g.resources.burst(new Vector3(n.x + (dx / l) * 0.5, n.y + (n.offs[0] ?? 1) + 0.6, n.z + (dz / l) * 0.5), fx, 8);
        // (from the rock or the tree, not in your own ears)
        g.sfx.at(n.x, n.y + 1, n.z, () => g.sfx.hit(fx));
    }

    private applyStation(e: any) {
        const g = this.game;
        const s = g.structures.list.find((q) => q.nid === e.n);
        if (!s || g.openStruct === s) return; // never fight the player who has it open
        s.fuel = e.f;
        s.lit = !!e.l;
        s.prog = e.p;
        if (e.i && s.inv) unpackInv(s.inv, e.i);
    }

    private stationState(s: Structure) { return { n: s.nid, f: +s.fuel.toFixed(1), l: s.lit ? 1 : 0, p: +s.prog.toFixed(1), i: packInv(s.inv) }; }

    private broadcastStations() {
        const list = this.game.structures.list.filter((s) => s.inv).map((s) => this.stationState(s));
        if (list.length) this.session.sendEvent({ k: "sa", list });
    }

    /** While the player has a station/box open, share its contents whenever they change; once more when it closes. */
    private shareOpenStation(dt: number) {
        const open = this.game.openStruct;
        this.stationT += dt;
        if (open !== this.lastOpen && this.lastOpen && this.game.structures.list.includes(this.lastOpen)) this.session.sendEvent({ k: "ss", ...this.stationState(this.lastOpen) });
        if (open !== this.lastOpen) {
            if (this.lastOpen) { this.session.sendEvent({ k: "sc", n: this.lastOpen.nid }); this.users.delete(this.lastOpen.nid); }
            if (open) { this.session.sendEvent({ k: "so", n: open.nid }); this.users.set(open.nid, this.session.myId); }
        }
        this.lastOpen = open;
        // a picture being painted is locked the same way
        const pn = this.game.paintingNid;
        if (pn !== this.lastPaint) {
            if (this.lastPaint) { this.session.sendEvent({ k: "sc", n: this.lastPaint }); this.users.delete(this.lastPaint); }
            if (pn) { this.session.sendEvent({ k: "so", n: pn }); this.users.set(pn, this.session.myId); }
            this.lastPaint = pn;
        }
        if (!open || this.stationT < 0.25) return;
        this.stationT = 0;
        const st = this.stationState(open);
        const key = JSON.stringify([st.f, st.i]);
        if (key !== this.lastSent) { this.lastSent = key; this.session.sendEvent({ k: "ss", ...st }); }
    }

    /** Everyone the animals might go after, local player first. */
    private targets(): FaunaTarget[] {
        const p = this.game.player;
        const out: FaunaTarget[] = [{ id: this.session.myId, x: p.pos.x, y: p.pos.y, z: p.pos.z, sprint: p.sprinting, yaw: p.yaw }];
        if (this.session.isHost) {
            for (const [id, st] of this.session.states) {
                if (id === 0 || st.flags & 4) continue;
                out.push({ id, x: st.x, y: st.y, z: st.z, sprint: (st.flags & 1) !== 0, yaw: st.yaw });
            }
        }
        return out;
    }

    private rayPlayer(eye: Vector3, dir: Vector3, reach: number): { id: number; name: string; dist: number } | null {
        if (!this.session.pvp) return null;
        let best: { id: number; name: string; dist: number } | null = null;
        for (const a of this.avatars.positions) {
            const st = this.session.states.get(a.id);
            if (!st || st.flags & 4) continue;
            for (const [h, rad] of [[0.5, 0.4], [1.3, 0.32]] as const) {
                const lx = a.x - eye.x, ly = a.y + h - eye.y, lz = a.z - eye.z;
                const tca = lx * dir.x + ly * dir.y + lz * dir.z;
                const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
                if (tca < 0 || d2 > rad * rad) continue;
                const t = tca - Math.sqrt(rad * rad - d2);
                if (t < reach && (!best || t < best.dist)) best = { id: a.id, name: a.name, dist: Math.max(0, t) };
            }
        }
        return best;
    }

    private addPing(from: number, name: string, color: string, x: number, z: number) {
        this.pings = this.pings.filter((p) => p.name !== name);
        this.pings.push({ x, z, name, color, t: performance.now() });
        this.avatars.addPing(x, z, color);
        this.game.sfx.ping();
        if (from !== this.session.myId) this.game.hud.message(`${name} marked a location`);
    }

    /** Mark a spot on the map for everyone (the VR map). */
    pingAt(x: number, z: number) {
        const me = this.session.players.get(this.session.myId);
        this.addPing(this.session.myId, me?.name ?? "You", playerColor(this.session.myId), x, z);
        this.session.sendEvent({ k: "mp", x: +x.toFixed(1), z: +z.toFixed(1) });
    }

    /** Mark the spot you are looking at for everyone. */
    sendPing(eye: Vector3, dir: Vector3) {
        for (let t = 1; t < 220; t += 1.5) {
            const x = eye.x + dir.x * t, y = eye.y + dir.y * t, z = eye.z + dir.z * t;
            if (y <= this.game.building.ground(x, z, y) + 0.05) {
                const me = this.session.players.get(this.session.myId);
                this.addPing(this.session.myId, me?.name ?? "You", playerColor(this.session.myId), x, z);
                this.session.sendEvent({ k: "mp", x: +x.toFixed(1), z: +z.toFixed(1) });
                return;
            }
        }
        this.game.hud.message("Point at the ground to ping");
        this.game.sfx.denied();
    }

    sendChat(text: string) { this.session.sendEvent({ k: "chat", t: text }); }

    // ------------------------------------------------------------------ per frame
    update(dt: number) {
        const g = this.game, p = g.player, s = this.session;
        if (s.closed) return;
        const held = g.equipped;
        const st: PState = {
            x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch,
            spd: g.walkSpeed, item: held ? held.id : "", swing: g.swings,
            flags: (p.sprinting && !g.boats.atHelm ? 1 : 0) | (p.mode === "swim" ? 2 : 0) | (g.stats.dead ? 4 : 0) | (g.isSleeping ? 8 : 0) | (g.drinking ? 32 : 0) | (g.warp.inLevel ? F_LEVEL : 0) | (g.slide.riding ? 536870912 : 0) | (g.under.air?.driving || g.subs.mine ? 64 : 0) | (g.under.cat?.active ? 16 : 0) | (g.under.hide?.active ? 128 : 0) | ((g.under.hide?.hiddenMe ?? -1) >= 0 ? 256 : 0) | (g.under.trial?.active ? 512 : 0) | (g.under.trial?.inRoom ? 1024 : 0) | (g.under.camp?.flags ?? 0) | (g.under.locs?.active ? 65536 : 0) | (g.under.town?.active ? 131072 | (g.under.town.index << 18) : 0) | (g.dive?.active ? 2048 : 0) | (g.dive?.active && g.dive.phase === "chute" ? 4096 : 0),
            hp: g.stats.health, arm: g.armorCode,
        };
        const pose = this.vrPose?.() ?? null;
        if (pose) { st.v = pose; st.yaw = pose.h[3]; st.pitch = pose.h[4]; }
        // lying on a sun lounger: the body faces the lounger's foot, whichever way you look; no headset pose (it would stand you up)
        if (g.lounger) { st.flags |= F_LOUNGE; st.yaw = g.loungeYaw; st.v = null; }
        s.setMyState(st);
        s.update(dt);
        this.pushApart(dt);
        // a player driving a car rides the (smoothed) car, not their own laggy position packets
        this.carT -= dt;
        if (this.carT <= 0) { this.carT = 0.1; const cs = g.under.air?.driveState(); if (cs) s.sendEvent({ k: "cs", r: cs }); }
        const air = g.under.air;
        if (air) for (const [pid, ps] of s.states) if (pid !== s.myId && (ps.flags & 64) && air.seatOf(pid, this.seatTmp)) { ps.x = this.seatTmp.x; ps.y = this.seatTmp.y; ps.z = this.seatTmp.z; ps.yaw = this.seatTmp.yaw; ps.pitch = 0; }
        // a player in a submarine sits exactly in their seat
        for (const [pid, ps] of s.states) if (pid !== s.myId && (ps.flags & 64) && g.subs.seatOf(pid, this.seatTmp)) { ps.x = this.seatTmp.x; ps.y = this.seatTmp.y; ps.z = this.seatTmp.z; ps.yaw = this.seatTmp.yaw; ps.pitch = 0; }
        // a player on a boat's deck rides along with it
        for (const [pid, ps] of s.states) { ps.deck = false; if (pid !== s.myId && g.boats.deckOf(pid, this.seatTmp)) { ps.x = this.seatTmp.x; ps.y = this.seatTmp.y; ps.z = this.seatTmp.z; ps.deck = true; if (!ps.v) ps.yaw = this.seatTmp.yaw; } }
        this.avatars.sync(s.players, s.states, s.myId, dt, p.pos);
        this.shareOpenStation(dt);
    }

    /** Players are soft bodies: standing inside someone gently slides you apart (each client moves only itself). */
    private pushApart(dt: number) {
        const g = this.game, p = g.player;
        if (g.stats.dead || g.isSleeping || p.mode === "fly") return;
        for (const a of this.avatars.positions) {
            const st = this.session.states.get(a.id);
            if (!st || st.flags & 12) continue;
            if (Math.abs(p.pos.y - a.y) > 1.4) continue;
            const dx = p.pos.x - a.x, dz = p.pos.z - a.z, d = Math.hypot(dx, dz);
            if (d >= 0.7) continue;
            const nx = d > 0.01 ? dx / d : Math.cos(this.session.myId * 2.1), nz = d > 0.01 ? dz / d : Math.sin(this.session.myId * 2.1);
            const push = Math.min(0.06, (0.7 - d) * Math.min(1, dt * 6));
            p.pos.x += nx * push;
            p.pos.z += nz * push;
        }
    }

    /** Guests arrive a short walk from the host's spawn, each on their own bearing, always on dry land. */
    spawnOffset(spawn: { x: number; z: number; yaw: number }) {
        const id = this.session.myId;
        if (!id) return;
        let x = spawn.x, z = spawn.z;
        for (let k = 0; k < 24; k++) {
            const a = id * 2.4 + k * 0.7, r = 6 + (id % 3) * 3 + (k >> 3) * 5;
            const cx = spawn.x + Math.cos(a) * r, cz = spawn.z + Math.sin(a) * r, h = heightAt(cx, cz);
            if (h > 0.6 && h < 12) { x = cx; z = cz; break; }
        }
        this.game.player.respawn(x, z, spawn.yaw);
    }
}

export { Session };
