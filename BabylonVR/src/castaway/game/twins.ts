// The Twins: two small pale sisters who fade into view somewhere in the dark, holding hands and singing "la la la la".
// Walk up to them and they wait for you: talk to them (E), and on the planet you can ask them to the villagers' camp. They come,
// the villagers are beside themselves (world/villagers.ts, `company`): flower crowns, a fire, and Pip plays for them while they
// dance. They stay for a day and a night's start, wander about with the villagers, and fade again with a goodbye.
// By day they ask for a house of their own: if it stands before midnight they stay for good, as two more villagers (state `home`:
// from then on world/villagers.ts moves them, `sisters`, and there are no ghosts left to meet).
// The host simulates, clients mirror: where they are, what they are at (`mode`) and how far the welcome party has come.
import * as THREE from 'three';
import { heightAt, slopeAt } from '../world/island';
import { near, PLANET } from '../world/planet';
import type { Need } from '../world/villagers';
import { buildTwin, TWIN_ARM, TWIN_HIP, TWIN_SHOULDER, type TwinRig } from '../world/twinsModel';

type TState = 'hidden' | 'show' | 'fade' | 'guest' | 'home';
const CODES: TState[] = ['hidden', 'show', 'fade', 'guest', 'home'];
/** what the two are doing: standing hand in hand, dancing in a ring of two, sitting, waving */
export const enum Mode { Stand, Dance, Sit, Wave }
type P = [number, number];
interface Spot { x: number; y: number; z: number }

/** hours they stay, and how long the welcome goes on at most (s) */
export const STAY = 24, PARTY_MAX = 220;
/** when in the party the fire is lit, and when Pip begins (s) */
export const FIRE_AT = 15, TUNE_AT = 20;
/** what they say: to somebody who did not run away, to an invitation, as guests, at the end */
const HELLO = ['Oh! You did not run away.', 'Everybody runs away. We only want somebody to sing with.'];
const COMING = 'A camp? With a fire, and a flute? Yes! Yes please! We will meet you there.', NO_CAMP = 'Thank you for stopping. We will sing for you again another night.', BYE = 'It was the best day we ever had. Thank you for asking us!';
const CHAT = ['They made us crowns! Real flowers!', 'He played it just for us. Did you hear?', 'We have never stayed up for the daytime before. It is so bright!', 'The little ones asked if we eat grass. We do not.', 'Nobody ever asked us to stay before you did.', 'My sister wants to dance again. So do I.'];
const ASK = 'We do not want to go back to the dark. Would you build us a house of our own? If it stands before midnight, we will stay for good!', LATE = 'It is getting late. Midnight is not far off now...', MISSED = 'That was midnight. Thank you for trying. Find us in the dark again, and come and ask us once more?';
const WISHES: Record<Need, string> = { floor: 'It starts with a Foundation, anywhere near the camp. Before midnight, please!', walls: 'A floor, for us! Now it needs walls, all the way round.', door: 'It wants a Doorway too, so that we can come and go like everybody else.', roof: 'Only a roof now! We have never heard the rain from inside.', bed: '', light: '', none: '' };
const NEEDS: Need[] = ['floor', 'walls', 'door', 'roof'];
export const SAYS = [...HELLO, COMING, NO_CAMP, BYE, ...CHAT, ASK, LATE, MISSED, ...NEEDS.map((n) => WISHES[n])];
const S_COMING = 2, S_NO = 3, S_BYE = 4, S_CHAT = 5, S_ASK = S_CHAT + CHAT.length, S_LATE = S_ASK + 1, S_MISSED = S_ASK + 2, S_WISH = S_ASK + 3;

/** the villagers' camp, as the twins see it */
export interface Camp {
  /** a place in the shelter's own frame, and the way round the houses between two places */
  out: (x: number, z: number) => P; way: (a: P, b: P) => P[];
  /** somewhere to go by day, and what to look at there */
  stroll: () => { at: P; face: P } | null;
  /** is a tune being played; have one played for them */
  playing: () => boolean; play: () => void;
  /** every finished room near the camp, its squares as x, z, x, z... (null: nobody has looked yet); the first finished house with
   *  none of these squares in it; does a house stand here; what the one being built needs next */
  standing: () => number[] | null; built: (but: number[]) => P | null; stands: (at: P) => boolean | null; next: () => Need;
}
/** by the fire: where they dance, where they come in from, the fire itself */
const FLOOR: P = [0.45, -5.3], GATE: P = [1.5, -17], RING: P = [0.3, -3.1];
const turn = (a: number, b: number, k: number) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + Math.max(-k, Math.min(k, d)); };
const ease = (a: number, b: number, k: number) => a + (b - a) * k;

export class Twins {
  readonly group = new THREE.Group();
  remote = false;
  state: TState = 'hidden';
  x = 0; z = 0; y = 0; yaw = 0; alpha = 0;
  mode = Mode.Stand;
  /** the welcome party: seconds into it (-1: not now), had it already; the camp's fire; hours they still stay */
  party = -1; partied = false; fire = false; left = 0;
  /** how far you have got talking to them; what they said last (counted, so that the same words can come twice) */
  talked = 0; private said = 0; private line = -1;
  camp: Camp | null = null;
  /** they have asked for a house (by midnight); which squares had one already; their own house, once they live in it */
  wish = false; base: number[] = []; home: P | null = null;
  private chase = 0; private look = 0; private lost = 0; private late = false;
  onSound: ((s: 'sing', x: number, z: number) => void) | null = null;
  nearFire: ((x: number, z: number, r: number) => boolean) | null = null;
  /** somebody else's world: pressing E is the host's to answer */
  onTouch: (() => void) | null = null;
  /** they come as guests (for the sound and the villagers) */
  onCome: (() => void) | null = null;
  private girls: TwinRig[] = [];
  private mat: THREE.MeshStandardMaterial;
  private clock = 0; private t = 0; private life = 20; private cool = 50; private sing = 0; private wait = 0;
  private phase: 'leave' | 'come' | 'stay' | 'bye' = 'stay'; private path: P[] = []; private pick = 0; private songs = 0; private since = 0; private hour = -1; private chat = 0;
  private face: number | null = null;
  private net?: { x: number; z: number; yaw: number; st: number; a: number };
  // (the picture: how fast they go, the dance's turn, how far down they sit, the words over their heads)
  private me: Spot = { x: 0, y: 0, z: 0 }; private was: P = [0, 0]; private v = 0; private step = 0; private spin = 0; private dance = 0; private sit = 0; private wave = 0; private flick = 1;
  private bubble: { text: string; left: number } | null = null;

  constructor(scene: THREE.Object3D, fine = true) {
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, color: new THREE.Color(0.72, 0.72, 0.72), transparent: true, opacity: 0, roughness: 0.82, emissive: new THREE.Color('#9fb4d6'), emissiveIntensity: 0 });
    this.mat.userData.liveEmissive = this.mat.userData.prepass = true;
    this.girls = [buildTwin(0, fine, this.mat), buildTwin(1, fine, this.mat)];
    this.girls.forEach((g) => { g.root.traverse((o) => { o.castShadow = false; }); this.group.add(g.root); });
    this.group.visible = false;
    scene.add(this.group);
  }

  get active() { return this.state !== 'hidden' && this.state !== 'home'; }
  /** they live here now */
  get settled() { return this.state === 'home'; }
  get rigs() { return this.girls; }
  get quiet() { return !this.bubble; }
  /** they are the villagers' guests, and at the camp */
  get here() { return this.state === 'guest' && this.left > 0; }
  private dist(q: { x: number; z: number }) { return PLANET.on ? Math.hypot(near(q.x, this.x) - this.x, near(q.z, this.z) - this.z) : Math.hypot(q.x - this.x, q.z - this.z); }

  /** `me`: whose eyes this is for; `hour`: the game's clock */
  update(dt: number, targets: Spot[], night: boolean, hour = 12, me: Spot = targets[0] ?? this.me) {
    this.clock += dt; this.me = me;
    const sdt = Math.min(dt, 0.1), h = this.hour < 0 ? 0 : (hour - this.hour + 24) % 24; this.hour = hour;
    if (this.remote) { this.puppet(sdt); this.apply(sdt); return; }
    if (this.state === 'hidden') {
      this.cool -= sdt;
      if (night && this.cool <= 0 && targets.length) this.trySpawn(targets);
    } else if (this.state === 'guest') this.guest(sdt, targets, h < 20 ? h : 0);
    else if (this.state === 'home') this.keepHouse(sdt);
    else {
      let d = Infinity, best: Spot | null = null;
      for (const q of targets) { const e = this.dist(q); if (e < d) { d = e; best = q; } }
      // (somebody close by, or talking to them: they wait a while)
      const shy = d > 9 || this.wait > (this.talked ? 90 : 50); if (shy) this.t += sdt; else this.wait += sdt;
      if (this.state === 'show') {
        this.alpha = Math.min(1, this.alpha + sdt / 3);
        this.sing -= sdt;
        if (this.sing <= 0 && this.alpha > 0.5 && d > 7.5) { this.onSound?.('sing', this.x, this.z); this.sing = 6.5 + Math.random() * 3; }
        if (best) this.yaw = turn(this.yaw, this.toward(best), sdt * 1.6);
        if (this.t > this.life || (shy && d <= 9) || !night || (shy && this.nearFire?.(this.x, this.z, 12)) || d > 45) { this.state = 'fade'; this.t = 0; }
      } else {
        this.alpha -= sdt / 2.2;
        if (this.alpha <= 0) this.hide();
      }
    }
    this.apply(sdt);
  }
  private toward(q: { x: number; z: number }) { return PLANET.on ? Math.atan2(near(q.x, this.x) - this.x, near(q.z, this.z) - this.z) : Math.atan2(q.x - this.x, q.z - this.z); }
  private hide() { this.alpha = 0; this.state = 'hidden'; this.cool = (this.partied ? 500 : 80) + Math.random() * 100; this.talked = 0; this.wait = 0; this.left = 0; this.party = -1; this.partied = false; this.fire = false; this.mode = Mode.Stand; this.wish = this.late = false; this.base = []; this.home = null; this.chase = 0; }

  private trySpawn(targets: Spot[]) {
    const T = targets[Math.floor(Math.random() * targets.length)];
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, r = 13 + Math.random() * 8;
      const x = T.x + Math.sin(a) * r, z = T.z + Math.cos(a) * r;
      if (heightAt(x, z) < 1.2 || slopeAt(x, z) > 0.35 || this.nearFire?.(x, z, 16)) continue;
      this.x = x; this.z = z; this.y = heightAt(x, z); this.yaw = Math.atan2(T.x - x, T.z - z);
      this.state = 'show'; this.t = 0; this.alpha = 0; this.life = 30 + Math.random() * 14; this.sing = 2 + Math.random() * 2; this.talked = 0; this.wait = 0; this.mode = Mode.Stand;
      return;
    }
    this.cool = 10;
  }

  // ---------------------------------------------------------------- talking to them
  /** what pressing E does now */
  hint(): string { return this.state === 'guest' ? 'talk' : this.talked === 0 ? 'say hello' : this.talked === 1 ? 'go on' : this.camp ? 'invite them to the camp' : 'wave goodbye'; }
  /** the two of them, if you are looking their way within reach */
  target(eye: Spot, dir: Spot, reach = 3.6): { dist: number } | null {
    if (!this.group.visible || this.alpha < 0.3 || this.state === 'fade' || (this.state === 'guest' && this.phase === 'leave' && !this.remote)) return null;
    const p = this.group.position, x = p.x - eye.x, y = p.y + 0.65 - eye.y, z = p.z - eye.z, t = x * dir.x + y * dir.y + z * dir.z;
    return t > 0.1 && t < reach && Math.hypot(x - dir.x * t, (y - dir.y * t) * 0.7, z - dir.z * t) < 0.62 ? { dist: t } : null;
  }
  /** E: a guest in somebody's world asks the host */
  touch() { if (this.remote) { this.onTouch?.(); return; } this.answer(); }
  answer() {
    if (this.state === 'guest') { if (this.phase !== 'stay' || this.party >= 0) return; const n = this.wish && this.camp ? NEEDS.indexOf(this.camp.next()) : -1; this.speak(n >= 0 && this.chat++ % 3 < 2 ? S_WISH + n : S_CHAT + this.chat++ % CHAT.length); return; }
    if (this.state !== 'show') return;
    this.wait = 0;
    if (this.talked < 2) { this.speak(this.talked++); return; }
    if (!this.camp) { this.speak(S_NO); this.mode = Mode.Wave; this.state = 'fade'; this.alpha = 2.2; this.t = 0; return; }
    this.speak(S_COMING); this.welcome(STAY); this.phase = 'leave'; this.mode = Mode.Wave;
  }
  /** they are guests from now on, for so many hours */
  private welcome(hours: number) { this.wish = this.late = false; this.base = []; this.home = null; this.chase = 0; this.state = 'guest'; this.left = hours; this.party = -1; this.partied = false; this.fire = false; this.t = 0; this.path = []; this.songs = 0; this.pick = 0; this.face = null; this.onCome?.(); }
  private speak(k: number) { this.line = k; this.said = (this.said + 1) % 50; this.bubble = { text: SAYS[k], left: 2.5 + SAYS[k].length * 0.06 }; }
  /** what stands over their heads this frame */
  talking(dt: number): { text: string; x: number; y: number; z: number } | null {
    const b = this.bubble; if (!b) return null; b.left -= dt; if (b.left <= 0 || !this.group.visible) { this.bubble = null; return null; }
    const p = this.group.position; return Math.hypot(p.x - this.me.x, p.z - this.me.z) > 32 ? null : { text: b.text, x: p.x, y: p.y + 1.32 - this.sit * 0.25, z: p.z };
  }

  // ---------------------------------------------------------------- guests at the camp
  private go(to: P) { this.path = [...(this.camp?.way([this.x, this.z], to) ?? []), to]; }
  /** along the way they have to go: true when there */
  private walk(dt: number, v: number): boolean {
    while (this.path.length) {
      const [x, z] = this.path[0], d = Math.hypot(x - this.x, z - this.z); if (d < 0.1) { this.path.shift(); continue; }
      const k = Math.min(d, v * dt); this.yaw = turn(this.yaw, Math.atan2(x - this.x, z - this.z), dt * 4); this.x += ((x - this.x) / d) * k; this.z += ((z - this.z) / d) * k; this.y = heightAt(this.x, this.z); return false;
    }
    return true;
  }
  private guest(dt: number, targets: Spot[], hours: number) {
    const C = this.camp, h = this.hour, dark = h > 18.2 || h < 6.4; if (!C) { this.hide(); return; }
    this.t += dt; if (this.phase !== 'leave') this.alpha = Math.min(1, this.alpha + dt / 2.5); this.left = Math.max(0.001, this.left - hours);
    const ring = C.out(...RING), floor = C.out(...FLOOR);
    if (this.phase === 'leave') {
      // (off hand in hand towards the camp; gone in the dark, and there at its edge a moment later, if it is far)
      if (this.t < 3) return; this.mode = Mode.Stand;
      if (Math.hypot(ring[0] - this.x, ring[1] - this.z) < 42 && this.alpha >= 1) { this.phase = 'come'; this.go(floor); return; }
      if (!this.path.length) this.path = [[PLANET.on ? near(ring[0], this.x) : ring[0], PLANET.on ? near(ring[1], this.z) : ring[1]]];
      this.walk(dt, 1.5); if (this.t > 6) this.alpha -= dt / 2.5;
      if (this.alpha <= 0) { this.alpha = 0; [this.x, this.z] = C.out(...GATE); this.y = heightAt(this.x, this.z); this.was = [this.x, this.z]; this.phase = 'come'; this.go(floor); }
      return;
    }
    if (this.phase === 'come') { if (this.walk(dt, 1.35)) { this.phase = 'stay'; this.t = 0; } return; }
    if (this.phase === 'bye') { this.mode = Mode.Wave; if (this.t > 6) { this.state = 'fade'; this.t = 0; this.fire = this.fire && dark; } return; }
    if (this.wish && (this.look -= dt) <= 0) { this.look = 0.5; const c = C.built(this.base); if (c && this.left > 0.01) { this.settle(c); return; } }
    if (this.left <= 0.01) { this.phase = 'bye'; this.t = 0; this.party = -1; this.path = []; this.speak(this.wish ? S_MISSED : S_BYE); this.wish = false; return; }
    if (this.party >= 0) { this.celebrate(dt, ring, floor); return; }
    if (this.wish && !this.late && h > 22) { this.late = true; this.speak(S_LATE); }
    this.since += hours;
    // the welcome, as soon as somebody is there to see it; and once more on their second evening
    const seen = targets.some((q) => Math.hypot((PLANET.on ? near(q.x, ring[0]) : q.x) - ring[0], (PLANET.on ? near(q.z, ring[1]) : q.z) - ring[1]) < 27);
    if (seen && (!this.partied || (this.since > 9 && h > 18.3 && h < 19.6))) { this.party = 0; this.songs = 0; this.since = 0; this.go(floor); return; }
    if (!dark) this.fire = false; else if (this.partied) this.fire = true;
    if (!this.wish && this.partied && h > 6.8 && h < 19 && this.ask(dt, targets)) return;
    // (by the fire after dark, or wherever there is music; by day about the village)
    const tune = C.playing(), want = tune ? 'floor' : dark ? 'fire' : 'day'; if (this.place !== want) { this.place = want; this.pick = 0; }
    this.pick -= dt;
    if (this.pick <= 0) {
      this.pick = want === 'day' ? 24 + Math.random() * 24 : 1e9; const s = want === 'day' ? C.stroll() : null, at = s?.at ?? (want === 'fire' ? C.out(0.5, -4.5) : floor), f = s?.face ?? ring;
      this.face = Math.atan2(f[0] - at[0], f[1] - at[1]); this.after = want === 'floor' ? Mode.Dance : want === 'fire' ? Mode.Sit : [Mode.Stand, Mode.Wave, Mode.Sit, Mode.Dance][Math.floor(Math.random() * 4)]; this.go(at);
    }
    if (!this.walk(dt, 0.95)) { this.mode = Mode.Stand; return; }
    this.mode = this.after; if (this.face !== null) this.yaw = turn(this.yaw, this.face, dt * 2.5);
  }
  private place = ''; private after = Mode.Stand;
  /** by day, after the party: over to whoever is near, and the big question */
  private ask(dt: number, targets: Spot[]): boolean {
    this.chase += dt; if (this.chase < 0) return false;
    let d = 40, to: P | null = null; for (const q of targets) { const e = this.dist(q); if (e < d && Math.abs(q.y - heightAt(q.x, q.z)) < 4) { d = e; to = PLANET.on ? [near(q.x, this.x), near(q.z, this.z)] : [q.x, q.z]; } }
    if (!to) { this.chase = 0; return false; }
    const late = this.chase > 25; if (late && d > 14) { this.chase = -40; this.pick = 0; return false; }
    if (d > 3 && !late) {
      if ((this.look -= dt) <= 0) { this.look = 1.5; const k = Math.max(0, 1 - 2.2 / d); this.go([this.x + (to[0] - this.x) * k, this.z + (to[1] - this.z) * k]); }
      this.mode = Mode.Stand; this.walk(dt, 1.5); return true;
    }
    const base = this.camp!.standing(); if (!base) return false;
    this.wish = true; this.base = base; this.late = false; this.left = 24 - this.hour; this.path = []; this.speak(S_ASK);
    this.face = Math.atan2(to[0] - this.x, to[1] - this.z); this.after = Mode.Wave; this.place = 'day'; this.pick = 15; return true;
  }
  /** the house stands: they stay */
  private settle(at: P) { this.state = 'home'; this.home = at; this.wish = this.fire = false; this.party = -1; this.left = 0; this.bubble = null; this.path = []; this.lost = 0; this.onCome?.(); }
  /** living here: if their house is pulled down, the next one that is finished is theirs */
  private keepHouse(dt: number) {
    const C = this.camp; if (!C || (this.look -= dt) > 0) return; this.look = 1;
    if (!this.home) { this.home = C.built(this.base); return; }
    const s = C.stands(this.home); if (s === null) return; this.lost = s ? 0 : this.lost + 1; if (this.lost < 5) return;
    const b = C.standing(); if (b) { this.home = null; this.base = b; this.lost = 0; }
  }
  /** the villagers come running, the elder lights the fire, Pip plays twice and the two dance */
  private celebrate(dt: number, ring: P, floor: P) {
    const C = this.camp!; this.party += dt; const t = this.party, there = this.walk(dt, 1.35);
    if (t > FIRE_AT) this.fire = true;
    if (there) this.yaw = turn(this.yaw, Math.atan2(ring[0] - floor[0], ring[1] - floor[1]), dt * 3);
    const tune = C.playing(); if (tune) this.pick = 0; else if (this.songs) this.pick += dt;
    if (!tune && t > TUNE_AT && this.songs < 2 && (!this.songs || this.pick > 5)) { this.songs++; this.pick = 0; C.play(); }
    this.mode = !there ? Mode.Stand : tune && t > TUNE_AT ? Mode.Dance : Mode.Wave;
    if (t > PARTY_MAX || (this.songs >= 2 && !tune && this.pick > 5)) { this.party = -1; this.partied = true; this.pick = 0; this.place = ''; this.speak(S_CHAT + this.chat++ % CHAT.length); }
  }

  // ---------------------------------------------------------------- the picture
  /** frames still to stand there unseen behind the loading screen, so that their first night does not hold the game up */
  preview = 0;
  private apply(dt: number) {
    if (this.preview > 0 && this.state === 'hidden') { this.preview--; this.mat.opacity = 0.004; this.group.position.set(this.me.x, this.me.y, this.me.z); for (const g of this.girls) for (const m of [g.crown, ...g.lids]) m.visible = true; this.group.visible = true; return; }
    this.group.visible = this.active && this.alpha > 0.01;
    if (!this.group.visible) { this.was = [this.x, this.z]; return; }
    const k = this.clock, guest = this.state === 'guest', K = Math.min(1, dt * 5), moved = Math.hypot(this.x - this.was[0], this.z - this.was[1]); this.was = [this.x, this.z];
    this.v = ease(this.v, moved > 3 || dt <= 0 ? 0 : Math.min(2, moved / dt), K); const walk = Math.min(1, this.v / 0.9); this.step += dt * (4 + this.v * 4.5) * walk;
    // (see-through and now and then a stutter, like a bad signal, until they are somebody's guests: then nearly solid)
    this.flick = guest ? 1 : Math.random() < 0.02 ? 0.45 : Math.min(1, this.flick + dt * 5); const a = Math.min(1, this.alpha), solid = guest && this.phase !== 'leave' ? 1 : 0.8, dark = 1 - Math.max(0, Math.min(1, Math.min(this.hour - 5.5, 19.5 - this.hour)));
    this.mat.opacity = a * solid * this.flick * (guest ? 1 : 0.94 + 0.06 * Math.sin(k * 2.3)); this.mat.emissiveIntensity = dark * (guest ? 0.035 : 0.085);
    this.dance = ease(this.dance, this.mode === Mode.Dance ? 1 : 0, K * 0.6); this.sit = ease(this.sit, this.mode === Mode.Sit ? 1 : 0, K * 0.7); this.wave = ease(this.wave, this.mode === Mode.Wave ? 1 : 0, K);
    this.spin += dt * 1.55 * this.dance; const float = guest ? 0 : 0.07 + Math.sin(k * 1.4) * 0.035, D = this.dance;
    const gx = PLANET.on ? near(this.x, this.me.x) : this.x, gz = PLANET.on ? near(this.z, this.me.z) : this.z; this.group.position.set(gx, this.y + float, gz);
    const mx = this.me.x - gx, mz = this.me.z - gz, close = Math.hypot(mx, mz) < 7;
    // hand in hand: they stand so far apart that the hands just meet
    const apart = 0.235, low = Math.asin((apart - TWIN_SHOULDER) / TWIN_ARM), crowned = guest && (this.partied || this.party > 11);
    this.girls.forEach((g, i) => {
      const s = i ? 1 : -1, c = Math.cos(this.yaw), n = Math.sin(this.yaw), ph = this.spin + (i ? Math.PI : 0), sy = Math.sin(this.step + i * 0.35), beat = Math.abs(Math.sin(this.spin * 3.1)), t = k + i * 1.7;
      // (+Z is where they look: the one at s = 1 is on their own left)
      const sx = s * apart * c, sz = -s * apart * n, R = 0.3, dx = Math.sin(ph) * R, dz = Math.cos(ph) * R, x = ease(sx, dx, D), z = ease(sz, dz, D), ground = guest ? heightAt(this.x + x, this.z + z) - this.y : 0;
      g.root.position.set(x, ground - this.sit * 0.27 + D * beat * 0.045 + walk * 0.012 * Math.abs(sy), z);
      g.root.rotation.set(walk * 0.05, this.yaw + Math.atan2(Math.sin(ph + Math.PI - this.yaw), Math.cos(ph + Math.PI - this.yaw)) * D, Math.sin(t * 0.9) * 0.018 + D * 0.05 * Math.sin(this.spin * 3.1));
      // (sitting, the gown lies round her)
      g.skirt.scale.set(1 + this.sit * 0.16, 1 - this.sit * 0.28, 1 + this.sit * 0.36); g.skirt.position.set(0, 0.645 + this.sit * 0.012, this.sit * 0.012);
      g.body.scale.y = 1 + 0.006 * Math.sin(t * 2);
      // the head: to you when you are near, about otherwise; laughing back in the dance
      const look = close && D < 0.5 ? Math.max(-1, Math.min(1, turn(0, Math.atan2(mx - x, mz - z) - this.yaw, 9))) : 0.3 * Math.sin(t * 0.37) * Math.sin(t * 0.21 + 1);
      g.head.rotation.y = ease(g.head.rotation.y, look * (1 - D), K); g.head.rotation.x = ease(g.head.rotation.x, close && D < 0.5 ? -Math.atan2(0.5, Math.max(1, Math.hypot(mx, mz))) * 0.8 : -0.12 * D + 0.03 * Math.sin(t), K); g.head.rotation.z = s * 0.05 * Math.sin(t * 0.6) + 0.07 * D * Math.sin(this.spin * 3.1 + i);
      for (const j of [0, 1]) {
        const e = j ? 1 : -1, inner = e !== s, A = g.arms[j].rotation, w = inner ? 0 : this.wave, swing = (j ? -1 : 1) * sy * 0.35 * walk;
        const rx = inner ? swing * 0.25 : ease(swing, -0.25, w), rz = inner ? e * low : ease(e * (0.1 + 0.02 * Math.sin(t * 1.3)), e * (2.35 + 0.3 * Math.sin(k * 7 + i)), w), lap = this.sit * (inner ? 0.25 : 0.75);
        // (in the dance both hands reach across to her sister's)
        A.x = ease(rx - lap, -Math.acos(Math.min(1, 0.03 / TWIN_ARM)) * 0.97, D); A.z = ease(rz, -e * 0.02, D);
        const l = (j ? -1 : 1) * sy, L = g.legs[j]; L.rotation.x = -l * 0.5 * walk * (1 - this.sit) - this.sit * 1.5 - D * 0.35 * Math.sin(this.spin * 3.1 + (j ? 1.57 : -1.57)); L.position.y = TWIN_HIP + Math.max(0, l) * 0.02 * walk ; L.position.z = this.sit * 0.03;
      }
      g.crown.visible = crowned; const shut = (k * 0.9 + i * 1.3) % 3.7 < 0.11; for (const l of g.lids) l.visible = shut;
    });
  }

  // ---------------------------------------------------------------- saved and shared
  /** for the world's save: hours they still stay, and whether they had their welcome */
  pack(): number[] | null {
    if (!this.here && !this.settled) return null; const how = this.settled ? 2 : this.wish ? 1 : 0, d = [+this.left.toFixed(2), this.partied ? 1 : 0];
    return how ? [...d, how, this.home ? 1 : 0, this.home?.[0] ?? 0, this.home?.[1] ?? 0, ...this.base] : d;
  }
  unpack(d: unknown) {
    if (this.remote) return; if (this.state === 'guest' || this.settled) this.hide(); const C = this.camp; if (!C || !Array.isArray(d)) return;
    const l = Number(d[0]), n = d.slice(2).map(Number), ok = n.length >= 4 && n.every(Number.isFinite), base = ok ? n.slice(4, 404) : [];
    if (ok && n[0] === 2) { this.settle([n[2], n[3]]); this.home = n[1] ? [n[2], n[3]] : null; this.base = base; this.partied = true; this.alpha = 1; [this.x, this.z] = this.home ?? C.out(...FLOOR); return; }
    if (!(l > 0.01) || l > STAY) return;
    this.welcome(l); this.wish = ok && n[0] === 1; this.base = base; this.partied = !!(d as unknown[])[1]; this.phase = 'stay'; this.alpha = 1; [this.x, this.z] = C.out(...FLOOR); this.y = heightAt(this.x, this.z); this.was = [this.x, this.z]; this.place = ''; this.hour = -1;
  }
  exportState(): number[] { return this.state === 'hidden' ? [] : [+this.x.toFixed(2), +this.z.toFixed(2), +this.yaw.toFixed(2), CODES.indexOf(this.state), +Math.min(1, this.alpha).toFixed(2), this.mode, this.party < 0 ? -1 : +this.party.toFixed(1), (this.fire ? 1 : 0) + (this.partied ? 2 : 0), +this.left.toFixed(2), this.talked, this.said * 100 + this.line + 1, (this.wish ? 1 : 0) + (this.home ? 2 : 0), this.home?.[0] ?? 0, this.home?.[1] ?? 0]; }
  importState(r: number[]) {
    if (!Array.isArray(r) || r.some((v) => !Number.isFinite(v))) return;
    if (!r.length) { if (this.net) this.net.st = 0; this.left = 0; this.party = -1; this.fire = this.partied = this.wish = false; this.home = null; return; }
    const [x, z, yaw, st, a, mode = 0, party = -1, bits = 0, left = 0, talked = 0, word = 0, own = 0, hx = 0, hz = 0] = r;
    this.wish = !!(own & 1); this.home = own & 2 ? [hx, hz] : null;
    if (this.state === 'hidden') { this.x = x; this.z = z; this.yaw = yaw; }
    this.mode = Math.max(0, Math.min(3, mode)) as Mode; if (party < 0 || Math.abs(party - this.party) > 1.5) this.party = party; this.fire = !!(bits & 1); this.partied = !!(bits & 2); this.left = left; this.talked = talked;
    // (something new said; not what was said before you came)
    const n = Math.floor(word / 100), l = (word % 100) - 1; if (this.net && n !== this.said && SAYS[l]) this.speak(l); this.said = n; this.line = l;
    this.net = { x, z, yaw, st, a };
  }
  private puppet(dt: number) {
    const n = this.net; if (!n) return;
    const st = CODES[n.st] ?? 'hidden';
    if (st === 'hidden') { this.state = 'hidden'; this.alpha = 0; return; }
    if (this.state === 'hidden') { this.x = n.x; this.z = n.z; this.alpha = 0; }
    if (st === 'guest' && this.state !== 'guest') this.onCome?.();
    if (this.party >= 0) this.party += dt;
    // (a long way at once: they are at the camp now)
    const k = Math.hypot(n.x - this.x, n.z - this.z) > 8 ? 1 : Math.min(1, dt * 6);
    this.x += (n.x - this.x) * k; this.z += (n.z - this.z) * k;
    this.yaw = turn(this.yaw, n.yaw, dt * 5); this.y = heightAt(this.x, this.z);
    this.alpha += (n.a - this.alpha) * Math.min(1, dt * 6); this.state = st; this.phase = 'stay';
  }
  /** the host left and this game goes on without them: guests stay guests */
  promote() {
    this.remote = false; this.net = undefined;
    if (this.settled) { this.lost = 0; if (!this.home) this.base = this.camp?.standing() ?? []; return; }
    if (this.state === 'guest' && this.left > 0) { if (this.wish) { const b = this.camp?.standing(); this.wish = !!b; this.base = b ?? []; } this.phase = 'stay'; this.party = -1; this.path = []; this.place = ''; return; }
    this.hide(); this.group.visible = false; this.cool = 60;
  }
}
