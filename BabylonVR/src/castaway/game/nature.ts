// Small touches that make the island feel lived in. All of it is local to each player (nothing goes over the network: every
// client sees its own footprints and birds, made from the same shared positions).
//  - Footprints: anything walking on the beach leaves prints in the sand (people, boars, jaguars, turtles' flipper tracks).
//    They fade after a minute or so; down by the water the waves wash them away much sooner.
//  - Birds: little birds hop and peck about on the ground and sit up in the palms and jungle trees. Walk up to them (or run, or
//    chop their tree) and they burst up with a rattle of wings and settle somewhere else a little way off.
// Babylon port: Castaway's code, drawn by render/mirror.ts (which reads the instanced meshes' matrices and colours, and the
// footprints' fade from userData.instanceAlpha).
import * as THREE from 'three';
import { Mesher } from '../net/playerModel';
import { heightAt, slopeAt, normalAt, SEA_LEVEL } from '../world/island';
import type { Vegetation } from '../world/vegetation';

export interface Walker { key: string; x: number; y: number; z: number; kind: 'foot' | 'hoof' | 'paw' | 'flipper'; fast?: boolean }

const PRINT = { foot: [0.055, 0.125, 0.72, 0.11], hoof: [0.03, 0.04, 0.42, 0.09], paw: [0.045, 0.05, 0.6, 0.1], flipper: [0.07, 0.2, 0.32, 0.36] } as const;
const SAND_TOP = 2.2;   // above this the ground is grass

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _nn: [number, number, number] = [0, 1, 0];
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** the footprints' per-print fade (Castaway's instanced attribute), mirrored into the alpha the Babylon side draws */
class Fade {
  readonly array: Float32Array; readonly alpha: Float32Array;
  constructor(n: number) { this.array = new Float32Array(n); this.alpha = new Float32Array(n); }
  set needsUpdate(_v: boolean) { /* read every frame */ }
  setX(i: number, v: number) { this.array[i] = v; this.alpha[i] = v * 0.68; }
  getX(i: number) { return this.array[i]; }
  clear() { this.array.fill(0); this.alpha.fill(0); }
}

export class Footprints {
  readonly mesh: THREE.InstancedMesh;
  private readonly N = 420;
  private fade: Fade;
  private life = new Float32Array(this.N);
  private max = new Float32Array(this.N);
  private next = 0;
  private live = 0;
  private track = new Map<string, { x: number; z: number; side: number; seen: number }>();
  private frame = 0;

  constructor() {
    const geo = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
    this.fade = new Fade(this.N);
    const mat = new THREE.MeshStandardMaterial({ color: '#6a5134', roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.N);
    this.mesh.userData.instanceAlpha = this.fade.alpha;
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.N; i++) this.mesh.setMatrixAt(i, zero);
  }

  /** a print at (x, z) facing yaw (radians, 0 = north) */
  private stamp(x: number, z: number, yaw: number, sx: number, sz: number) {
    const h = heightAt(x, z);
    if (h > SAND_TOP || h < SEA_LEVEL + 0.02) return;
    const i = this.next; this.next = (this.next + 1) % this.N;
    normalAt(x, z, _nn); _n.set(_nn[0], _nn[1], _nn[2]);
    _q.setFromUnitVectors(_up, _n).multiply(_q2.setFromAxisAngle(_up, yaw));
    _m.compose(_p.set(x, h + 0.012, z), _q, _s.set(sx, 1, sz));
    this.mesh.setMatrixAt(i, _m); this.mesh.instanceMatrix.needsUpdate = true;
    // close to the water the waves soon smooth them over
    this.life[i] = this.max[i] = h < 0.45 ? 10 + Math.random() * 6 : 60 + Math.random() * 30;
    this.fade.setX(i, 1); this.fade.needsUpdate = true;
    this.live = Math.min(this.N, this.live + 1);
  }

  update(dt: number, walkers: Walker[]) {
    this.frame++;
    for (const w of walkers) {
      const t = this.track.get(w.key);
      if (!t) { this.track.set(w.key, { x: w.x, z: w.z, side: 1, seen: this.frame }); continue; }
      t.seen = this.frame;
      const dx = w.x - t.x, dz = w.z - t.z, d = Math.hypot(dx, dz);
      if (d > 6) { t.x = w.x; t.z = w.z; continue; }           // teleported / respawned
      const P = PRINT[w.kind], stride = P[2] * (w.fast ? 1.3 : 1);
      if (d < stride) continue;
      t.x = w.x; t.z = w.z;
      const ground = heightAt(w.x, w.z);   // (only when a step is due: this ran for every animal in every frame)
      if (w.y > ground + 0.35 || ground > SAND_TOP) continue;  // in the air, or off the sand
      const yaw = Math.atan2(-dx, -dz), rx = Math.cos(yaw), rz = -Math.sin(yaw);   // right of the direction of travel
      if (w.kind === 'flipper') { for (const s of [-1, 1]) this.stamp(w.x + rx * P[3] * s, w.z + rz * P[3] * s, yaw + s * 0.5, P[0], P[1]); }
      else if (w.kind === 'foot') { t.side = -t.side; this.stamp(w.x + rx * P[3] * t.side, w.z + rz * P[3] * t.side, yaw + t.side * 0.08, P[0], P[1]); }
      else for (const s of [-1, 1]) this.stamp(w.x + rx * P[3] * s + (s > 0 ? dx / d * 0.12 : 0), w.z + rz * P[3] * s + (s > 0 ? dz / d * 0.12 : 0), yaw, P[0], P[1]);
    }
    if (this.frame % 120 === 0) for (const [k, t] of this.track) if (this.frame - t.seen > 120) this.track.delete(k);
    if (!this.live) return;
    let any = false, n = 0;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      n++;
      this.life[i] -= dt;
      const f = this.life[i] <= 0 ? 0 : Math.min(1, this.life[i] / (this.max[i] * 0.35));
      if (Math.abs(f - this.fade.getX(i)) > 0.01 || f === 0) { this.fade.setX(i, f); any = true; }
    }
    this.live = n;
    if (any) this.fade.needsUpdate = true;
  }

  clear() { this.life.fill(0); this.fade.clear(); this.live = 0; this.track.clear(); }
}

// ------------------------------------------------------------------------------------------------ birds
type BState = 'ground' | 'perch' | 'fly';
interface Bird {
  x: number; y: number; z: number; yaw: number; st: BState; kind: number; flock: number;
  fx: number; fy: number; fz: number; tx: number; ty: number; tz: number; t: number; dur: number;
  hop: number; peck: number; rest: number; perch: number; flap: number; scale: number;
}
const COLORS = ['#c9b79a', '#8a6440', '#d8b02c', '#d23b2b', '#2fa64a', '#2b6fd2'];   // sandpiper, sparrow, finch, parrots
const CAP = 40;

function birdBody() {
  const m = new Mesher();
  m.sph(0.055, '#ffffff', 0, 0.07, 0, 0.9, 0.85, 1.45, 8);          // body
  m.sph(0.038, '#ffffff', 0, 0.115, -0.07, 1, 1, 1, 8);             // head
  m.add(new THREE.ConeGeometry(0.012, 0.035, 5).rotateX(-Math.PI / 2), '#3a3020', 0, 0.112, -0.115);   // beak
  m.box(0.05, 0.01, 0.07, '#d9d9d9', 0, 0.08, 0.085, -0.25);        // tail
  for (const s of [-1, 1]) { m.box(0.006, 0.05, 0.006, '#4a3a2a', s * 0.02, 0.02, 0); m.sph(0.008, '#111111', s * 0.024, 0.125, -0.085, 1, 1, 1, 4); }
  return m.build(false);
}

export class Birds {
  readonly group = new THREE.Group();
  private list: Bird[] = [];
  private body: THREE.InstancedMesh;
  private wingL: THREE.InstancedMesh;
  private wingR: THREE.InstancedMesh;
  private spawnT = 0;
  private flocks = 0;
  private d = new THREE.Object3D();
  private w = new THREE.Object3D();
  private c = new THREE.Color();
  /** play a sound at a spot (volume already scaled by distance) */
  sound: ((kind: 'chirp' | 'flutter', vol: number) => void) | null = null;

  constructor(private veg: Vegetation) {
    const b = birdBody();
    this.body = new THREE.InstancedMesh(b.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true }), CAP);
    const wg = new THREE.BoxGeometry(0.11, 0.006, 0.07).translate(0.055, 0, 0);
    const wm = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
    this.wingL = new THREE.InstancedMesh(wg, wm, CAP); this.wingR = new THREE.InstancedMesh(wg, wm, CAP);
    for (const m of [this.body, this.wingL, this.wingR]) { m.count = 0; m.frustumCulled = false; this.group.add(m); }
  }

  private place(x: number, z: number) {
    const h = heightAt(x, z);
    return h > SEA_LEVEL + 0.15 && slopeAt(x, z) < 0.45 ? h : null;
  }

  private spawnFlock(px: number, pz: number, day: boolean) {
    const perches = this.veg.perches;
    const f = ++this.flocks;
    if (Math.random() < (day ? 0.45 : 1)) {
      // a few up in a tree
      for (let k = 0; k < 12; k++) {
        const p = perches[Math.floor(Math.random() * perches.length)];
        if (!p || p.node.depleted) continue;
        const d = Math.hypot(p.x - px, p.z - pz);
        if (d < 14 || d > 60) continue;
        const n = 1 + Math.floor(Math.random() * 3), kind = p.palm ? 1 + Math.floor(Math.random() * 2) : 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n && this.list.length < CAP; i++) {
          const a = Math.random() * 6.28, r = 0.3 + Math.random() * 0.7;
          this.list.push(this.make(p.x + Math.cos(a) * r, p.y + Math.random() * 0.3, p.z + Math.sin(a) * r, 'perch', kind, f, perches.indexOf(p)));
        }
        return;
      }
      return;
    }
    // a little flock on the ground
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.28, r = 18 + Math.random() * 35, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r, h = this.place(x, z);
      if (h === null) continue;
      const kind = h < SAND_TOP ? 0 : Math.random() < 0.5 ? 1 : 2, n = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n && this.list.length < CAP; i++) {
        const bx = x + (Math.random() - 0.5) * 3, bz = z + (Math.random() - 0.5) * 3, bh = this.place(bx, bz);
        if (bh !== null) this.list.push(this.make(bx, bh, bz, 'ground', kind, f, -1));
      }
      return;
    }
  }

  private make(x: number, y: number, z: number, st: BState, kind: number, flock: number, perch: number): Bird {
    return { x, y, z, yaw: Math.random() * 6.28, st, kind, flock, fx: x, fy: y, fz: z, tx: x, ty: y, tz: z, t: 0, dur: 1, hop: Math.random() * 2, peck: 0, rest: 20 + Math.random() * 40, perch, flap: Math.random() * 6, scale: kind >= 3 ? 1.6 : kind === 0 ? 1.05 : 0.9 };
  }

  /** send a bird (and its flock) flying away from (ax, az) */
  private scare(b: Bird, ax: number, az: number) {
    const flock = this.list.filter((q) => q.flock === b.flock && q.st !== 'fly');
    // somewhere to go: a tree crown away from the trouble, otherwise open ground further off
    let dest: { x: number; y: number; z: number; perch: number } | null = null;
    const away = Math.atan2(b.z - az, b.x - ax);
    const perches = this.veg.perches;
    for (let k = 0; k < 20 && !dest; k++) {
      const i = Math.floor(Math.random() * perches.length), p = perches[i];
      if (!p || p.node.depleted) continue;
      const d = Math.hypot(p.x - b.x, p.z - b.z), da = Math.abs(Math.atan2(Math.sin(Math.atan2(p.z - b.z, p.x - b.x) - away), Math.cos(Math.atan2(p.z - b.z, p.x - b.x) - away)));
      if (d > 18 && d < 70 && da < 1.2 && Math.hypot(p.x - ax, p.z - az) > 16) dest = { x: p.x, y: p.y, z: p.z, perch: i };
    }
    for (let k = 0; k < 12 && !dest; k++) {
      const a = away + (Math.random() - 0.5) * 1.4, r = 22 + Math.random() * 25, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r, h = this.place(x, z);
      if (h !== null) dest = { x, y: h, z, perch: -1 };
    }
    for (const q of flock) {
      if (!dest) { q.rest = -1; continue; }   // nowhere to go: they just leave (despawned below)
      q.st = 'fly'; q.fx = q.x; q.fy = q.y; q.fz = q.z;
      const a = Math.random() * 6.28, r = dest.perch >= 0 ? Math.random() * 0.7 : Math.random() * 2.5;
      q.tx = dest.x + Math.cos(a) * r; q.tz = dest.z + Math.sin(a) * r;
      q.ty = dest.perch >= 0 ? dest.y + Math.random() * 0.3 : heightAt(q.tx, q.tz);
      q.perch = dest.perch;
      q.t = -Math.random() * 0.25; q.dur = Math.hypot(q.tx - q.x, q.tz - q.z) / (6 + Math.random() * 2) + 0.4;
      q.rest = 25 + Math.random() * 40;
    }
  }

  /** a tree was chopped: anything sitting in it flies off */
  treeHit(x: number, z: number) {
    for (const b of this.list) if (b.st === 'perch' && Math.hypot(b.x - x, b.z - z) < 3) { this.scare(b, x, z); }
  }

  update(dt: number, me: { x: number; y: number; z: number }, threats: { x: number; z: number; fast: boolean }[], hour: number, active: boolean) {
    const day = hour > 5.5 && hour < 19.6;
    if (!active) { if (this.list.length) this.list = []; this.draw(); return; }
    // keep a few birds around the player: more by day, a handful asleep in the trees at night
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 2;
      for (let i = this.list.length - 1; i >= 0; i--) { const b = this.list[i]; if (Math.hypot(b.x - me.x, b.z - me.z) > 95 || b.rest < -0.5) this.list.splice(i, 1); }
      const want = day ? 16 : 4;
      if (this.list.length < want && Math.hypot(me.x, me.z) < 380) this.spawnFlock(me.x, me.z, day);
    }
    for (const b of this.list) {
      b.flap += dt;
      if (b.st === 'fly') {
        b.t += dt;
        if (b.t < 0) continue;
        const k = Math.min(1, b.t / b.dur), e = k * k * (3 - 2 * k);
        const nx = b.fx + (b.tx - b.fx) * e, nz = b.fz + (b.tz - b.fz) * e;
        const apex = Math.min(9, 2 + b.dur * 1.6);
        const ny = b.fy + (b.ty - b.fy) * e + Math.sin(k * Math.PI) * apex;
        if (Math.hypot(nx - b.x, nz - b.z) > 1e-4) b.yaw = Math.atan2(-(nx - b.x), -(nz - b.z));
        b.x = nx; b.y = ny; b.z = nz;
        if (k >= 1) { b.st = b.perch >= 0 ? 'perch' : 'ground'; b.y = b.ty; b.hop = 0.5 + Math.random(); }
        continue;
      }
      // anyone coming close?
      for (const q of threats) {
        const d = Math.hypot(q.x - b.x, q.z - b.z), R = b.st === 'perch' ? (q.fast ? 4 : 0) : q.fast ? 13 : 7;
        if (d < R) {
          const v = Math.max(0, 1 - Math.hypot(b.x - me.x, b.z - me.z) / 40);
          this.sound?.('flutter', v * 0.9);
          this.scare(b, q.x, q.z); break;
        }
      }
      if ((b.st as BState) === 'fly') continue;
      b.rest -= dt;
      if (b.st === 'ground') {
        b.hop -= dt; b.peck = Math.max(0, b.peck - dt);
        if (b.hop <= 0) {
          b.hop = 0.4 + Math.random() * 1.8;
          if (Math.random() < 0.4) b.peck = 0.35;
          else {
            const a = b.yaw + (Math.random() - 0.5) * 2.4, r = 0.12 + Math.random() * 0.3, x = b.x - Math.sin(a) * r, z = b.z - Math.cos(a) * r, h = this.place(x, z);
            if (h !== null) { b.yaw = a; b.fx = b.x; b.fz = b.z; b.fy = b.y; b.tx = x; b.tz = z; b.ty = h; b.t = 0; b.dur = 0.18; }
          }
        }
        if (b.dur === 0.18 && b.t < b.dur) {
          b.t += dt; const k = Math.min(1, b.t / b.dur);
          b.x = b.fx + (b.tx - b.fx) * k; b.z = b.fz + (b.tz - b.fz) * k; b.y = b.fy + (b.ty - b.fy) * k + Math.sin(k * Math.PI) * 0.07;
          if (k >= 1) b.dur = 1;
        }
        // after a while a ground flock wanders off into a tree
        if (b.rest < 0) { b.rest = 30 + Math.random() * 40; if (Math.random() < 0.35) this.scare(b, b.x - Math.sin(b.yaw), b.z - Math.cos(b.yaw)); }
      } else {
        if (b.perch >= 0 && this.veg.perches[b.perch]?.node.depleted) { this.scare(b, b.x, b.z); continue; }   // the tree came down
        b.hop -= dt;
        if (b.hop <= 0) { b.hop = 1 + Math.random() * 4; b.yaw += (Math.random() - 0.5) * 2; }
        if (b.rest < 0) { b.rest = 30 + Math.random() * 40; if (Math.random() < 0.5) this.scare(b, b.x - Math.sin(b.yaw), b.z - Math.cos(b.yaw)); }
      }
      // (no song: the little birds sat unseen in the trees and the beeps had nothing to go with them)
    }
    this.draw();
  }

  private draw() {
    const d = this.d, w = this.w;
    let n = 0;
    for (const b of this.list) {
      if (b.st === 'fly' && b.t < 0) { /* still on the ground, about to go */ }
      d.position.set(b.x, b.y, b.z);
      const pitch = b.peck > 0 ? -0.6 * Math.sin((b.peck / 0.35) * Math.PI) : b.st === 'fly' ? 0.15 : 0;
      d.rotation.set(pitch, b.yaw, 0, 'YXZ');
      d.scale.setScalar(b.scale);
      d.updateMatrix();
      this.body.setMatrixAt(n, d.matrix);
      this.c.set(COLORS[b.kind]); this.body.setColorAt(n, this.c);
      const flying = b.st === 'fly' && b.t >= 0;
      const flap = flying ? Math.sin(b.flap * 34) * 0.9 + 0.2 : -1.25;   // folded along the body when sitting
      for (const [mesh, s] of [[this.wingR, 1], [this.wingL, -1]] as const) {
        w.position.set(s * 0.035, 0.09, -0.01);
        w.rotation.set(0, flying ? 0 : s * 1.35, s * flap * (flying ? 1 : 0.15), 'YXZ');
        w.scale.set(s, 1, 1);
        w.updateMatrix();
        _m.multiplyMatrices(d.matrix, w.matrix);
        mesh.setMatrixAt(n, _m);
        this.c.set(COLORS[b.kind]).multiplyScalar(0.7); mesh.setColorAt(n, this.c);
      }
      n++;
    }
    for (const m of [this.body, this.wingL, this.wingR]) {
      m.count = n; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

// ------------------------------------------------------------------------------------------------ flamingos
// Flocks of flamingos wade in the shallows by day, as flocks: they drift slowly along together, most of them feeding with the head
// upside down in the water and sweeping, a few resting on one leg with the head laid back on the body, preening, now and then one
// stretching its wings. Come near and the whole flock grows wary: necks up straight, heads turning, honking, walking away from you.
// Come closer (or run at them) and they take off one after another: a run across the water on beating wings, then off with the
// neck stretched out ahead and the legs trailing, to come down legs first further along the shore, braking with spread wings and a
// few running steps. Local to each player, like the small birds.
type FlState = 'wade' | 'feed' | 'rest' | 'preen' | 'stretch' | 'alert' | 'fly';
interface Flamingo {
  x: number; y: number; z: number; yaw: number; st: FlState;
  /** time left in this state (flying: time since it set off, negative while it waits its turn) */
  t: number; tx: number; tz: number; flock: number;
  /** flight: from, lift-off point, to, the flight's length (s), and its own place in the flock (offset) */
  fx: number; fy: number; fz: number; lx: number; lz: number; ty: number; dur: number; ox: number; oz: number;
  flap: number; s: number;
  /** the pose, eased towards each state's: body pitch, neck (lower, middle, upper, turn), head (pitch, turn), legs (hip, ankle:
   *  left, right), wings open 0..1, step phase, which leg it rests on, how much it is walking 0..1 */
  pitch: number; nA: number; nB: number; nC: number; ny: number; hd: number; hy: number;
  hip: [number, number]; knee: [number, number]; wing: number; phase: number; side: number; moving: number;
}
interface FlFlock { id: number; cx: number; cz: number; gx: number; gz: number; head: number; moveT: number; alert: number; ax: number; az: number; calmT: number }
const FL_CAP = 30;
/** neck segment lengths (lower, middle, upper), the leg's two halves, the body's centre above the feet */
const NA = 0.28, NB = 0.28, NC = 0.22, LEG = 0.46, BODY_Y = 0.99;
/** the take-off run (s) and the landing run (s) */
const RUN = 1.1, LAND = 0.7;

/** a flamingo in parts, each drawn as one instanced mesh for the whole flock (pivots at their joints) */
function flamingoParts() {
  const pink = '#f7a8ba', deep = '#ee6f90', pale = '#fbcbd5', black = '#1c1317', leg = '#ea7f99', foot = '#de6684';
  // the body (head towards -z), pivot in its middle: a long egg, a paler breast, the folded wings along the back (deeper pink
  // coverts, the black flight feathers showing at the rear) and a short tapered tail
  const torso = new Mesher();
  torso.sph(0.19, pink, 0, 0, 0, 0.78, 0.66, 1.3, 14);
  torso.sph(0.14, pale, 0, -0.035, -0.1, 0.82, 0.68, 0.95, 10);
  for (const sd of [-1, 1]) {
    torso.sph(0.15, deep, sd * 0.062, 0.045, 0.04, 0.58, 0.5, 1.4, 10);
    torso.sph(0.075, black, sd * 0.05, 0.06, 0.25, 0.5, 0.32, 1.55, 8);
  }
  torso.cyl(0.018, 0.085, 0.17, pink, 0, 0.03, 0.3, 1, 0.7, 8, Math.PI / 2);
  // three neck segments, each from its lower joint up (a ball at the top hides the joint)
  const seg = (L: number, r0: number, r1: number) => { const m = new Mesher(); m.cyl(r1, r0, L, pink, 0, L / 2, 0, 1, 1, 8); m.sph(r1 * 1.05, pink, 0, L, 0, 1, 1, 1, 7); return m.build(false); };
  const neckA = seg(NA, 0.036, 0.029), neckB = seg(NB, 0.029, 0.025), neckC = seg(NC, 0.025, 0.023);
  // the head (pivot where it meets the neck, looking along -z): pale, yellow eyes, and the bill: a pale base running forward, then
  // bent sharply down, its outer half black
  const head = new Mesher();
  head.sph(0.046, pale, 0, 0.025, -0.02, 0.85, 0.9, 1.25, 10);
  head.cyl(0.017, 0.024, 0.075, '#f2e4d8', 0, 0.019, -0.1, 1, 0.85, 7, -1.75);
  head.cyl(0.007, 0.016, 0.08, black, 0, -0.012, -0.155, 1, 0.8, 7, -2.6);
  for (const sd of [-1, 1]) head.sph(0.0095, '#f2c23a', sd * 0.034, 0.035, -0.04, 1, 1, 1, 6);
  // a leg: from the hip to the backward-bending joint (the ankle), then the shin and the webbed foot
  const legU = new Mesher();
  legU.sph(0.034, pink, 0, -0.02, 0, 1, 1.3, 1, 7);
  legU.cyl(0.013, 0.015, LEG, leg, 0, -LEG / 2, 0, 1, 1, 6);
  legU.sph(0.021, foot, 0, -LEG, 0, 1, 1, 1, 6);
  const legL = new Mesher();
  legL.cyl(0.011, 0.012, LEG, leg, 0, -LEG / 2, 0, 1, 1, 6);
  legL.sph(0.05, foot, 0, -LEG - 0.005, -0.035, 0.75, 0.14, 1.25, 8);
  // a spread wing (span along +x, about 0.7 m): pink coverts, then the black flight feathers at the tip and along the trailing edge
  const wingM = new Mesher();
  const shape = (pts: number[][]) => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) sh.lineTo(q[0], q[1]); return new THREE.ShapeGeometry(sh).rotateX(Math.PI / 2).scale(1.15, 1, 1.15); };
  wingM.add(shape([[0, -0.07], [0.16, -0.1], [0.36, -0.07], [0.48, -0.02], [0.44, 0.04], [0.32, 0.07], [0.2, 0.11], [0.06, 0.12], [0, 0.1]]), '#f38aa4');
  wingM.add(shape([[0, -0.04], [0.14, -0.06], [0.3, -0.04], [0.3, 0.02], [0.14, 0.05], [0, 0.04]]).translate(0, -0.001, 0), pale);
  wingM.add(shape([[0.34, -0.065], [0.5, -0.04], [0.62, 0.0], [0.6, 0.03], [0.5, 0.05], [0.44, 0.06], [0.4, 0.04]]).translate(0, 0.002, 0), black);
  wingM.add(shape([[0.06, 0.1], [0.2, 0.1], [0.34, 0.06], [0.44, 0.05], [0.4, 0.1], [0.24, 0.15], [0.08, 0.15]]).translate(0, -0.002, 0), black);
  const built = { torso: torso.build(false), neckA, neckB, neckC, head: head.build(false), legU: legU.build(false), legL: legL.build(false), wing: wingM.build(false) };
  (built.wing.material as THREE.Material).side = THREE.DoubleSide;
  return built;
}

const _fq = new THREE.Quaternion(), _fq2 = new THREE.Quaternion(), _fv = new THREE.Vector3(), _fs = new THREE.Vector3(1, 1, 1);
const _fx = new THREE.Vector3(1, 0, 0), _fy = new THREE.Vector3(0, 1, 0), _fz = new THREE.Vector3(0, 0, 1);
const _foldQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.35, -1.4, 0, 'YXZ'));
const _M = new THREE.Matrix4(), _T = new THREE.Matrix4(), _A = new THREE.Matrix4(), _B = new THREE.Matrix4(), _C = new THREE.Matrix4(), _H = new THREE.Matrix4(),
  _U = new THREE.Matrix4(), _W = new THREE.Matrix4(), _L = new THREE.Matrix4(), _O = new THREE.Matrix4(), _MX = new THREE.Matrix4().makeScale(-1, 1, 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => k * k * (3 - 2 * k);
/** a local joint: move to (x, y, z), then turn about x by `rx` (and about y by `ry` first) */
function joint(out: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry = 0) {
  _fq.setFromAxisAngle(_fy, ry).multiply(_fq2.setFromAxisAngle(_fx, rx));
  return out.compose(_fv.set(x, y, z), _fq, _fs.set(1, 1, 1));
}

export class Flamingos {
  readonly group = new THREE.Group();
  private list: Flamingo[] = [];
  private flocks = new Map<number, FlFlock>();
  private parts: Record<'torso' | 'neckA' | 'neckB' | 'neckC' | 'head' | 'legU' | 'legL' | 'wing', THREE.InstancedMesh>;
  private spawnT = 3;
  private nFlock = 0;
  sound: ((kind: 'honk' | 'flap', vol: number) => void) | null = null;

  constructor() {
    const b = flamingoParts();
    const inst = (m: THREE.Mesh, n: number) => { const im = new THREE.InstancedMesh(m.geometry, m.material as THREE.Material, n); im.count = 0; im.frustumCulled = false; this.group.add(im); return im; };
    this.parts = {
      torso: inst(b.torso, FL_CAP), neckA: inst(b.neckA, FL_CAP), neckB: inst(b.neckB, FL_CAP), neckC: inst(b.neckC, FL_CAP), head: inst(b.head, FL_CAP),
      legU: inst(b.legU, FL_CAP * 2), legL: inst(b.legL, FL_CAP * 2), wing: inst(b.wing, FL_CAP * 2),
    };
  }

  /** ankle-deep water, flat enough to wade in */
  private shallow(x: number, z: number) { const h = heightAt(x, z); return h < -0.12 && h > -0.55 && slopeAt(x, z) < 0.12 ? h : null; }

  private findShallows(cx: number, cz: number, r0: number, r1: number, away?: number) {
    for (let k = 0; k < 40; k++) {
      const a = away !== undefined ? away + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2, r = r0 + Math.random() * (r1 - r0);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (this.shallow(x, z) !== null) return { x, z };
    }
    return null;
  }

  private newBird(x: number, y: number, z: number, flock: number, yaw: number): Flamingo {
    return {
      x, y, z, yaw, st: 'feed', t: Math.random() * 6, tx: x, tz: z, flock, fx: x, fy: y, fz: z, lx: x, lz: z, ty: y, dur: 1,
      ox: (Math.random() - 0.5) * 6, oz: (Math.random() - 0.5) * 6, flap: Math.random() * 6, s: 0.92 + Math.random() * 0.16,
      pitch: 0, nA: -0.35, nB: 0.8, nC: -0.7, ny: 0, hd: 0.26, hy: 0, hip: [0, 0], knee: [0, 0], wing: 0, phase: Math.random() * 6,
      side: Math.random() < 0.5 ? -1 : 1, moving: 0,
    };
  }

  private spawnFlock(px: number, pz: number) {
    const c = this.findShallows(px, pz, 25, 80); if (!c) return;
    const id = ++this.nFlock, n = 6 + Math.floor(Math.random() * 8), head = Math.random() * Math.PI * 2;
    this.flocks.set(id, { id, cx: c.x, cz: c.z, gx: c.x, gz: c.z, head, moveT: 2, alert: 0, ax: 0, az: 0, calmT: 0 });
    for (let i = 0; i < n && this.list.length < FL_CAP; i++) {
      for (let k = 0; k < 8; k++) {
        const x = c.x + (Math.random() - 0.5) * 7, z = c.z + (Math.random() - 0.5) * 7, h = this.shallow(x, z);
        if (h === null) continue;
        const b = this.newBird(x, h, z, id, head + (Math.random() - 0.5) * 1.2);
        b.ox = x - c.x; b.oz = z - c.z;
        this.list.push(b);
        break;
      }
    }
  }

  /** the flock takes off, one bird after another, and flies off away from (ax, az) to shallows further along */
  private flyOff(fl: FlFlock, ax: number, az: number) {
    const birds = this.list.filter((q) => q.flock === fl.id && q.st !== 'fly');
    const dest = this.findShallows(fl.cx, fl.cz, 45, 95, Math.atan2(fl.cz - az, fl.cx - ax));
    if (dest) { fl.cx = fl.gx = dest.x; fl.cz = fl.gz = dest.z; }
    fl.alert = 0;
    birds.forEach((q, i) => {
      if (!dest) { q.t = -99; return; }        // nowhere to go: they leave (removed below)
      const tx = dest.x + q.ox, tz = dest.z + q.oz, h = this.shallow(tx, tz) ?? heightAt(tx, tz);
      // the run: straight away from the danger, a little spread
      const away = Math.atan2(q.z - az, q.x - ax) + (Math.random() - 0.5) * 0.5;
      q.st = 'fly'; q.fx = q.x; q.fy = q.y; q.fz = q.z; q.tx = tx; q.tz = tz; q.ty = Math.max(h, -0.55);
      q.lx = q.x + Math.cos(away) * 3.6; q.lz = q.z + Math.sin(away) * 3.6;
      q.yaw = Math.atan2(-Math.cos(away), -Math.sin(away));
      q.t = -(i / birds.length) * 1.4 - Math.random() * 0.3;
      q.dur = Math.hypot(tx - q.lx, tz - q.lz) / 7.5 + 1.5;
      q.flap = Math.random();
    });
  }

  /** where a calm bird of the flock goes next: its own place round the flock's (slowly drifting) centre */
  private place(b: Flamingo, fl: FlFlock) {
    for (let k = 0; k < 6; k++) {
      const x = fl.gx + b.ox + (Math.random() - 0.5) * 1.5, z = fl.gz + b.oz + (Math.random() - 0.5) * 1.5;
      if (this.shallow(x, z) !== null) { b.tx = x; b.tz = z; return; }
    }
    b.tx = b.x; b.tz = b.z;
  }

  update(dt: number, me: { x: number; z: number }, threats: { x: number; z: number; fast: boolean }[], hour: number, active: boolean) {
    const day = hour > 6 && hour < 19;
    if (!active || !day) {
      if (this.list.length && (!active || this.list.every((b) => b.st !== 'fly'))) { this.list = []; this.flocks.clear(); }
      this.draw(); return;
    }
    const sdt = Math.min(dt, 0.1);
    this.spawnT -= sdt;
    if (this.spawnT <= 0) {
      this.spawnT = 4;
      this.list = this.list.filter((b) => b.t > -50 && Math.hypot(b.x - me.x, b.z - me.z) < 130);
      for (const id of [...this.flocks.keys()]) if (!this.list.some((b) => b.flock === id)) this.flocks.delete(id);
      if (this.list.length < 8) this.spawnFlock(me.x, me.z);
    }
    // ---- each flock: drifts slowly along the shallows, and watches for danger
    for (const fl of this.flocks.values()) {
      const birds = this.list.filter((b) => b.flock === fl.id && b.st !== 'fly');
      if (!birds.length) continue;
      let cx = 0, cz = 0;
      for (const b of birds) { cx += b.x; cz += b.z; }
      fl.cx = cx / birds.length; fl.cz = cz / birds.length;
      // the nearest danger, and how close is too close (walking, or running at them)
      let near = Infinity, nx = 0, nz = 0, fast = false;
      for (const q of threats) { const d = Math.hypot(q.x - fl.cx, q.z - fl.cz); if (d < near) { near = d; nx = q.x; nz = q.z; fast = q.fast; } }
      const edge = Math.min(...birds.map((b) => Math.hypot(nx - b.x, nz - b.z)));
      if (edge < (fast ? 13 : 7.5)) {
        const v = Math.max(0, 1 - Math.hypot(fl.cx - me.x, fl.cz - me.z) / 55);
        this.sound?.('honk', v * 0.7); this.sound?.('flap', v);
        this.flyOff(fl, nx, nz);
        continue;
      }
      if (edge < (fast ? 24 : 15)) {
        // wary: heads up, honking, walking off away from it together
        if (fl.alert <= 0) { this.sound?.('honk', Math.max(0, 1 - Math.hypot(fl.cx - me.x, fl.cz - me.z) / 50) * 0.5); }
        fl.alert = 6; fl.ax = nx; fl.az = nz;
        const a = Math.atan2(fl.cz - nz, fl.cx - nx);
        const go = this.findShallows(fl.cx, fl.cz, 5, 9, a);
        if (go) { fl.gx = go.x; fl.gz = go.z; }
      } else if (fl.alert > 0) {
        fl.alert -= sdt;
        if (fl.alert <= 0) for (const b of birds) { b.st = 'wade'; b.t = 1 + Math.random() * 3; }
      }
      // calm: every so often the flock drifts on a few metres, in roughly the way it was going
      if (fl.alert <= 0) {
        fl.moveT -= sdt;
        if (fl.moveT <= 0) {
          fl.moveT = 9 + Math.random() * 12;
          fl.head += (Math.random() - 0.5) * 1.4;
          let go = this.findShallows(fl.cx, fl.cz, 3, 7, fl.head);
          if (!go) { fl.head += Math.PI; go = this.findShallows(fl.cx, fl.cz, 3, 7, fl.head); }
          if (go) { fl.gx = go.x; fl.gz = go.z; }
        }
      }
    }

    for (const b of this.list) {
      b.flap += sdt;
      if (b.st === 'fly') { this.flight(b, sdt); this.pose(b, sdt); continue; }
      const fl = this.flocks.get(b.flock);
      const wary = !!fl && fl.alert > 0;
      if (wary && b.st !== 'alert') { b.st = 'alert'; b.t = 99; b.side = Math.random() < 0.5 ? -1 : 1; }
      if (wary) {
        // walking off with the others, head up and turning
        if (Math.hypot(b.tx - (fl!.gx + b.ox * 0.6), b.tz - (fl!.gz + b.oz * 0.6)) > 1.5) {
          const x = fl!.gx + b.ox * 0.6, z = fl!.gz + b.oz * 0.6;
          if (this.shallow(x, z) !== null) { b.tx = x; b.tz = z; }
        }
        if (Math.random() < sdt * 0.12) this.sound?.('honk', Math.max(0, 1 - Math.hypot(b.x - me.x, b.z - me.z) / 45) * 0.3);
      } else {
        b.t -= sdt;
        if (b.t <= 0) {
          // left alone: mostly feeding as the flock drifts, some just wading along, now and then a rest on one leg (more of it
          // in the heat of the day), a preen, a good stretch of the wings
          const midday = hour > 11 && hour < 15 ? 0.12 : 0;
          const r = Math.random();
          if (fl) this.place(b, fl);
          if (r < 0.5 - midday) { b.st = 'feed'; b.t = 6 + Math.random() * 9; }
          else if (r < 0.72 - midday) { b.st = 'wade'; b.t = 3 + Math.random() * 4; }
          else if (r < 0.86) { b.st = 'rest'; b.t = 10 + Math.random() * 14; b.side = Math.random() < 0.5 ? -1 : 1; b.tx = b.x; b.tz = b.z; }
          else if (r < 0.95) { b.st = 'preen'; b.t = 3 + Math.random() * 4; b.side = Math.random() < 0.5 ? -1 : 1; b.tx = b.x; b.tz = b.z; }
          else { b.st = 'stretch'; b.t = 2.4; b.flap = 0; b.tx = b.x; b.tz = b.z; }
          if (Math.random() < 0.06) this.sound?.('honk', Math.max(0, 1 - Math.hypot(b.x - me.x, b.z - me.z) / 45) * 0.3);
        } else if (fl && (b.st === 'feed' || b.st === 'wade') && Math.hypot(b.tx - b.x, b.tz - b.z) < 0.1) this.place(b, fl);
      }
      // walking: a stately wade, slower while feeding, brisk when wary; a little room kept from the others
      let dx = b.tx - b.x, dz = b.tz - b.z;
      for (const o of this.list) {
        if (o === b || o.st === 'fly') continue;
        const ex = b.x - o.x, ez = b.z - o.z, d = Math.hypot(ex, ez);
        if (d < 0.8 && d > 1e-3) { dx += (ex / d) * (0.8 - d) * 2; dz += (ez / d) * (0.8 - d) * 2; }
      }
      const l = Math.hypot(dx, dz);
      const speed = b.st === 'wade' ? 0.4 : b.st === 'feed' ? 0.13 : b.st === 'alert' ? 0.75 : 0;
      if (l > 0.08 && speed > 0) {
        const step = Math.min(l, speed * sdt), nx = b.x + (dx / l) * step, nz = b.z + (dz / l) * step;
        if (this.shallow(nx, nz) !== null) { b.x = nx; b.z = nz; }
        // (feeding, it faces where it is going; wary, it faces away from the danger as it goes)
        let dy = Math.atan2(-dx, -dz) - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        b.yaw += dy * Math.min(1, sdt * 2.5);
        b.phase += (step / (b.st === 'alert' ? 0.36 : 0.3)) * Math.PI;
        b.moving = Math.min(1, b.moving + sdt * 4);
      } else {
        b.moving = Math.max(0, b.moving - sdt * 4);
        // feeding without walking: it treads, stirring up the mud (marching on the spot)
        if (b.st === 'feed') b.phase += sdt * 2.2;
      }
      b.y = this.shallow(b.x, b.z) ?? b.y;
      this.pose(b, sdt);
    }
    this.draw();
  }

  /** a flight: the run across the water, the flight, the landing (b.t: seconds since it set off) */
  private flight(b: Flamingo, dt: number) {
    b.t += dt;
    if (b.t < 0) return;
    if (b.t < RUN) {
      // the take-off run: faster and faster across the water, wings beating
      const k = b.t / RUN, e = k * k;
      b.x = lerp(b.fx, b.lx, e); b.z = lerp(b.fz, b.lz, e); b.y = b.fy + Math.max(0, k - 0.7) * 1.2;
      b.phase += dt * (8 + 10 * k);
      b.moving = 1;
      return;
    }
    const u = b.t - RUN;
    if (u < b.dur) {
      const k = u / b.dur, e = smooth(k);
      const nx = lerp(b.lx, b.tx, e), nz = lerp(b.lz, b.tz, e);
      if (Math.hypot(nx - b.x, nz - b.z) > 1e-4) {
        let dy = Math.atan2(-(nx - b.x), -(nz - b.z)) - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        b.yaw += dy * Math.min(1, dt * 3);
      }
      b.x = nx; b.z = nz;
      const peak = Math.min(12, 2.5 + b.dur * 0.9);
      b.y = lerp(b.fy + 0.36, b.ty, e) + Math.pow(Math.sin(k * Math.PI), 0.7) * peak;
      b.moving = 0;
      return;
    }
    // touched down: a few running steps, wings still up, slowing to a walk
    const w = u - b.dur;
    if (w < LAND) {
      const k = w / LAND;
      b.x -= Math.sin(b.yaw) * dt * 3 * (1 - k); b.z -= Math.cos(b.yaw) * dt * 3 * (1 - k);
      b.y = this.shallow(b.x, b.z) ?? b.ty;
      b.phase += dt * 14 * (1 - k);
      b.moving = 1 - k;
      return;
    }
    b.st = 'alert'; b.t = 99; b.tx = b.x; b.tz = b.z; b.y = this.shallow(b.x, b.z) ?? b.ty;
    const fl = this.flocks.get(b.flock);
    if (fl) fl.alert = Math.max(fl.alert, 3);
  }

  /** ease the bird's joints towards what it is doing */
  private pose(b: Flamingo, dt: number) {
    const t = b.flap, k = Math.min(1, dt * 4), mv = b.moving, ph = b.phase;
    // standing: the neck in its S (leaning forward from the chest, back, then forward again), the head level
    let pitch = 0, nA = -0.35 + 0.03 * Math.sin(t * 0.7), nB = 0.8, nC = -0.7, ny = 0.12 * Math.sin(t * 0.31), habs = 0, hy = 0, wing = 0;
    const hip: [number, number] = [0, 0], knee: [number, number] = [0, 0];
    // a stride: one leg forward as the other goes back, the lifted one folding back at the ankle; the neck bobs with each step
    const stepL = Math.sin(ph), stepR = Math.sin(ph + Math.PI);
    hip[0] = 0.38 * stepL * mv; hip[1] = 0.38 * stepR * mv;
    knee[0] = -1.0 * Math.max(0, -Math.cos(ph)) * mv; knee[1] = -1.0 * Math.max(0, Math.cos(ph)) * mv;
    nA += 0.08 * Math.sin(ph * 2) * mv;
    let legK = Math.min(1, dt * 12);
    const flying = b.st === 'fly' && b.t >= 0;
    switch (b.st) {
      case 'feed':
        // body tipped forward, the neck curved right down, the head upside down in the water, sweeping side to side
        pitch = -0.5; nA = -1.5; nB = -0.62; nC = -0.42; habs = -3.05; hy = 0.5 * Math.sin(t * 1.7); ny = 0.12 * Math.sin(t * 0.9);
        if (mv < 0.1) { hip[0] = 0.12 * Math.sin(ph); hip[1] = -hip[0]; knee[0] = -0.5 * Math.max(0, Math.sin(ph)); knee[1] = -0.5 * Math.max(0, -Math.sin(ph)); }
        break;
      case 'rest': {
        // on one leg, the other folded up under the body; the neck laid back in a coil, the head resting on its back
        const i = b.side < 0 ? 0 : 1;
        hip[i] = -0.55; knee[i] = 2.6; hip[1 - i] = 0; knee[1 - i] = 0;
        nA = 0.3 + 0.02 * Math.sin(t * 0.8); nB = 1.75; nC = -0.25; habs = -0.15; ny = 0; legK = k;
        break;
      }
      case 'preen':
        // the neck bent round to the side, the bill working through the feathers of the back and wing
        nA = 0.25; nB = 1.35; nC = 0.6; ny = b.side * 1.45 + 0.15 * Math.sin(t * 5); habs = 1.2 + 0.35 * Math.sin(t * 7); hy = b.side * 0.4;
        wing = 0.06 + 0.04 * Math.sin(t * 3);
        break;
      case 'stretch':
        // wings spread and beaten slowly a couple of times, the neck up
        wing = Math.min(1, b.flap * 2.5) * Math.min(1, Math.max(0, (2.4 - b.flap) * 2.5)); nA = -0.05; nB = 0.2; nC = -0.2;
        break;
      case 'alert':
        // the neck straight up, tall, the head turning to look about
        nA = -0.06; nB = 0.1; nC = -0.06; habs = 0; hy = 0.7 * Math.sin(t * 1.3 + b.side) * (0.5 + 0.5 * Math.sin(t * 0.37));
        break;
      case 'fly':
        if (!flying) { nA = -0.06; nB = 0.1; nC = -0.06; break; }   // waiting its turn: on the alert
        {
          const u = b.t - RUN;
          if (u < 0) {
            // the run: leaning forward, neck out, wings beating hard
            pitch = -0.25; nA = -1.1; nB = 0.05; nC = 0.05; habs = 0; wing = 1;
          } else if (u < b.dur) {
            // flying: the neck stretched out ahead, the legs trailing straight behind; coming in to land the legs swing down,
            // the body rears up and the wings brake
            const land = Math.max(0, (u - (b.dur - 1.3)) / 1.3);
            pitch = 0.35 * land; nA = -1.5 + 0.5 * land; nB = 0; nC = 0; habs = 0; wing = 1;
            hip[0] = hip[1] = lerp(-1.48, 0.55, smooth(land)); knee[0] = knee[1] = lerp(0, -0.25, land);
            legK = k;
          } else {
            // the landing run
            pitch = 0.2; nA = -0.6; nB = 0.3; nC = -0.2; habs = 0; wing = 0.8;
          }
        }
        break;
    }
    b.pitch = lerp(b.pitch, pitch, k);
    b.nA = lerp(b.nA, nA, k); b.nB = lerp(b.nB, nB, k); b.nC = lerp(b.nC, nC, k); b.ny = lerp(b.ny, ny, k);
    // (the head is set by where it should point, whatever the neck is doing)
    b.hd = lerp(b.hd, habs - (pitch + nA + nB + nC), k); b.hy = lerp(b.hy, hy, k);
    for (let i = 0; i < 2; i++) { b.hip[i] = lerp(b.hip[i], hip[i], legK); b.knee[i] = lerp(b.knee[i], knee[i], legK); }
    b.wing = lerp(b.wing, wing, Math.min(1, dt * (flying ? 8 : 4)));
  }

  private draw() {
    let n = 0;
    const P = this.parts;
    const put = (mesh: THREE.InstancedMesh, i: number, m: THREE.Matrix4) => mesh.setMatrixAt(i, m);
    for (const b of this.list) {
      if (b.t < -50) continue;
      const flying = b.st === 'fly' && b.t >= 0;
      // the bird: its feet at (x, y, z), facing yaw
      _fq.setFromAxisAngle(_fy, b.yaw);
      _M.compose(_fv.set(b.x, b.y, b.z), _fq, _fs.set(b.s, b.s, b.s));
      // the body bobs a little with each step, and breathes; feeding it sinks a little on its legs
      const bob = 0.012 * Math.abs(Math.sin(b.phase)) * b.moving + 0.004 * Math.sin(b.flap * 1.3) - (b.st === 'feed' ? 0.04 : 0);
      _T.multiplyMatrices(_M, joint(_O, 0, BODY_Y + bob, 0, b.pitch));
      put(P.torso, n, _T);
      // the neck from the front of the chest, in three segments, and the head on it
      _A.multiplyMatrices(_T, joint(_O, 0, 0.07, -0.2, b.nA, b.ny)); put(P.neckA, n, _A);
      _B.multiplyMatrices(_A, joint(_O, 0, NA, 0, b.nB)); put(P.neckB, n, _B);
      _C.multiplyMatrices(_B, joint(_O, 0, NB, 0, b.nC)); put(P.neckC, n, _C);
      _H.multiplyMatrices(_C, joint(_O, 0, NC, 0, b.hd, b.hy)); put(P.head, n, _H);
      // the legs: from the hip under the body, the shin from the ankle
      for (let i = 0; i < 2; i++) {
        const sd = i === 0 ? -1 : 1;
        _U.multiplyMatrices(_M, joint(_O, sd * 0.055, BODY_Y - 0.06 + bob, 0.03, b.hip[i]));
        put(P.legU, n * 2 + i, _U);
        _L.multiplyMatrices(_U, joint(_O, 0, -LEG, 0, b.knee[i]));
        put(P.legL, n * 2 + i, _L);
      }
      // the wings: hidden while folded (the folded wings are part of the body), opening out to spread and beat (slow, deep
      // beats in flight; the left one is the right one mirrored)
      const flapA = flying ? Math.sin(b.flap * (b.t < RUN ? 15 : 12)) * 0.75 : b.st === 'stretch' ? Math.sin(b.flap * 3) * 0.45 + 0.2 : 0;
      _fq2.setFromAxisAngle(_fz, flapA);
      const q = _foldQ.clone().slerp(_fq2, b.wing), show = smooth(Math.min(1, b.wing / 0.25));
      for (let i = 0; i < 2; i++) {
        const sd = i === 0 ? -1 : 1;
        _W.multiplyMatrices(_T, _O.compose(_fv.set(sd * 0.09, 0.06, -0.04), q, _fs.set(show, show, show)));
        if (sd < 0) _W.multiply(_MX);
        put(P.wing, n * 2 + i, _W);
      }
      n++;
    }
    P.torso.count = P.neckA.count = P.neckB.count = P.neckC.count = P.head.count = n;
    P.legU.count = P.legL.count = P.wing.count = n * 2;
    for (const m of Object.values(P)) m.instanceMatrix.needsUpdate = true;
  }
}
