// The planet's three old beacons, far round the other side from your beach: a tower of flat stones on a hill, a ring of stones
// by the water, and three giants leaning together. All are dark at first. Light one with a lantern and it burns for good (for
// everybody: the world's save keeps it): you can rest there (come back to it instead of your bed), something is left for you in
// its bowl every day, moonflowers open round it at night, and the Stalker keeps away from its fire.
// The fires themselves are drawn by game/structures.ts (setBeacon). Where they stand comes from the map, the same for everybody.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ItemId } from '../game/items';
import type { Collider, ColliderGrid } from './vegetation';
import { sarsen } from './druids';
import { heightAt, riverDist, slopeAt } from './island';
import { near } from './planet';

export interface Shrine { name: string; x: number; y: number; z: number; yaw: number; lit: boolean; /** its fire (on the map) and how big */ fire: [number, number, number]; size: number; /** what you touch */ bowl: [number, number, number] }
type Spot = { x: number; z: number };
export const SHRINE_NAMES = ['The Old Beacon', 'The Moon Gate', 'The Leaning Giants'];
/** what may lie in each one's bowl */
export const FINDS: [ItemId, number][][] = [
  [['metal', 4], ['coal', 8], ['diamond', 1], ['metal_ore', 12]],
  [['flower_paradise', 2], ['coconut', 3], ['turtle_egg', 2], ['leather', 4]],
  [['pumpkin', 2], ['corn', 4], ['sapling', 3], ['flower_orchid', 2]],
];
const FAR = 230, APART = 190, BLOOMS = 14, REST = 20;
const gap = (a: Spot, b: Spot) => Math.hypot(near(a.x, b.x) - b.x, near(a.z, b.z) - b.z);

/** where the three stand: far from `home` and from each other, on dry level ground: the highest, one by the water, one between the trees */
export function shrineSpots(home: Spot, height: (x: number, z: number) => number, clear: (x: number, z: number) => boolean): Spot[] {
  const all: (Spot & { h: number; flat: number; wet: number })[] = [];
  for (let x = -396; x <= 396; x += 12) for (let z = -396; z <= 396; z += 12) {
    const h = height(x, z); if (h < 2.6 || gap({ x, z }, home) < FAR) continue;
    let flat = 0; for (let k = 0; k < 8; k++) flat = Math.max(flat, Math.abs(height(x + Math.cos(k * 0.785) * 3.2, z + Math.sin(k * 0.785) * 3.2) - h)); if (flat > 1.1 || !clear(x, z)) continue;
    let wet = 99; for (let r = 10; r < 46 && wet > 90; r += 6) for (let k = 0; k < 8; k++) if (height(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r) < 0) { wet = r; break; }
    all.push({ x, z, h, flat, wet });
  }
  const out: Spot[] = [], worth = [(q: (typeof all)[0]) => q.h * 2 - q.flat * 12, (q: (typeof all)[0]) => -Math.abs(q.wet - 16) - q.flat * 14 - Math.max(0, q.h - 7) * 2, (q: (typeof all)[0]) => -q.flat * 20 - Math.abs(q.h - 9) * 0.6];
  for (const w of worth) for (const apart of [APART, APART * 0.6, 40]) { let b: (typeof all)[0] | null = null, top = -1e9; for (const q of all) if (w(q) > top && out.every((o) => gap(o, q) > apart)) { top = w(q); b = q; } if (b) { out.push({ x: b.x, z: b.z }); break; } }
  return out;
}

const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
const join = (l: THREE.BufferGeometry[]) => { const q = l.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; }); return mergeGeometries(q)!; };
/** a stone bowl on a stump of rock, its rim at `h` */
const bowl = (x: number, z: number, h: number, r: number, seed: number) => {
  const pts = [[0.02, -0.3], [0.5, -0.28], [0.86, -0.14], [1, 0], [0.86, 0.01], [0.66, -0.1], [0.02, -0.15]].map(([a, b]) => new THREE.Vector2(a * r, b * r * 1.3));
  return [put(sarsen(r * 1.15, h, r * 1.15, seed), x, -0.15, z), put(new THREE.LatheGeometry(pts, 18), x, h, z)];
};
/** each one's stones in its own frame (front: -z), where its fire and its bowl are, and what you bump into */
function build(k: number): { geo: THREE.BufferGeometry; fire: [number, number, number]; size: number; bowl: [number, number, number]; cols: [number, number, number][] } {
  const P: THREE.BufferGeometry[] = [];
  if (k === 0) {
    let y = -0.4; for (let i = 0; i < 9; i++) { const w = 2.5 - i * 0.15, h = 0.62 - i * 0.02; P.push(put(sarsen(w, h, w * 0.92, 11 + i * 3.7), Math.sin(i * 2.3) * 0.07, y, Math.cos(i * 1.7) * 0.07, 0, i * 1.13, 0)); y += h * 0.9; }
    P.push(...bowl(0, 0, y + 0.3, 0.72, 5).slice(1), ...bowl(0, -2.15, 0.62, 0.4, 8));
    return { geo: join(P), fire: [0, y + 0.16, 0], size: 3.4, bowl: [0, 0.65, -2.15], cols: [[0, 0, 1.3], [0, -2.15, 0.35]] };
  }
  if (k === 1) {
    const R = 2.3, n = 13, cols: [number, number, number][] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, h = 1.22, g = sarsen(0.72, h, 0.78, 31 + i * 2.9); g.translate(0, -h / 2, 0); P.push(put(g, Math.cos(a) * R, 1.95 + Math.sin(a) * R, 0, 0, 0, a)); }
    for (const s of [-1, 1]) for (const d of [1.3, 2.3]) cols.push([s * d, 0, 0.5]);
    P.push(...bowl(0, 0, 0.72, 0.55, 9)); cols.push([0, 0, 0.45]);
    return { geo: join(P), fire: [0, 0.66, 0], size: 1.5, bowl: [0, 0.72, 0], cols };
  }
  const cols: [number, number, number][] = [[0, 0, 0.45]];
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + Math.PI / 3 + (i * Math.PI * 2) / 3, h = 6 - i * 0.35, r = 2.35, g = sarsen(1.5 - i * 0.1, h, 0.95, 60 + i * 9); g.rotateX(-0.36); P.push(put(g, Math.cos(a) * r, -0.5, Math.sin(a) * r, 0, Math.atan2(Math.cos(a), Math.sin(a)), 0)); cols.push([Math.cos(a) * r, Math.sin(a) * r, 0.75]); }
  P.push(...bowl(0, 0, 0.72, 0.55, 9));
  return { geo: join(P), fire: [0, 0.66, 0], size: 1.5, bowl: [0, 0.72, 0], cols };
}
/** a moonflower: its stalk and leaves, and its open head */
function flower(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const S: THREE.BufferGeometry[] = [put(new THREE.CylinderGeometry(0.007, 0.011, 0.3, 5), 0, 0.15, 0)], H: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) { const g = new THREE.SphereGeometry(0.07, 6, 4); g.scale(0.4, 0.08, 1); g.translate(0, 0, 0.07); S.push(put(g, 0, 0.03 + i * 0.03, 0, -0.5, i * 2.1, 0)); }
  for (let i = 0; i < 7; i++) { const g = new THREE.SphereGeometry(0.06, 7, 5); g.scale(0.42, 0.1, 1); g.translate(0, 0, 0.058); H.push(put(g, 0, 0.31, 0, -0.55, (i / 7) * Math.PI * 2, 0)); }
  H.push(put(new THREE.SphereGeometry(0.018, 7, 5), 0, 0.325, 0)); return [join(S), join(H)];
}

export class Shrines {
  readonly group = new THREE.Group(); readonly list: Shrine[] = [];
  /** one is lit (for the others in the game) */
  onLight: ((i: number) => void) | null = null;
  /** this player's own: where you rest (-1: your bed), hours until each bowl has something again */
  rest = -1; private wait = SHRINE_NAMES.map(() => 0); private hour = -1;
  private heads: THREE.Object3D[][] = []; private open = SHRINE_NAMES.map(() => -1);

  constructor(root: THREE.Object3D, colliders: ColliderGrid, home: Spot, nodes: Spot[], taken: (Spot & { r: number })[], shadows: boolean) {
    const tmp: Collider[] = [], free = (x: number, z: number) => { if (riverDist(x, z) < 9 || slopeAt(x, z) > 0.5 || taken.some((t) => gap(t, { x, z }) < t.r + 12)) return false; tmp.length = 0; colliders.near(x, z, 7.5, tmp); return !tmp.some((c) => Math.hypot(c.x - x, c.z - z) < 7.5) && !nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 7.5); };
    const mat = new THREE.MeshStandardMaterial({ name: 'druidRock' }), green = new THREE.MeshStandardMaterial({ color: '#3f6a3c', roughness: 0.8 }), glow = new THREE.MeshStandardMaterial({ color: '#cfe0ff', roughness: 0.6, emissive: '#7fa8ff', emissiveIntensity: 0.9 }), [stalk, head] = flower();
    shrineSpots(home, heightAt, free).forEach((p, k) => {
      const b = build(k), yaw = Math.atan2(near(p.x, home.x) - home.x, near(p.z, home.z) - home.z), c = Math.cos(yaw), s = Math.sin(yaw), at = (q: [number, number, number]): [number, number, number] => [p.x + q[0] * c + q[2] * s, y + q[1], p.z - q[0] * s + q[2] * c];
      // (its front looks the way you come from)
      let y = heightAt(p.x, p.z); for (let n = 0; n < 6; n++) y = Math.min(y, heightAt(p.x + Math.cos(n * 1.05) * 1.6, p.z + Math.sin(n * 1.05) * 1.6) + 0.15);
      const m = new THREE.Mesh(b.geo, mat); m.position.set(p.x, y, p.z); m.rotation.y = yaw; m.castShadow = m.receiveShadow = shadows; this.group.add(m);
      for (const [cx, cz, r] of b.cols) { const q = at([cx, 0, cz]); colliders.add({ x: q[0], z: q[2], r } as Collider); }
      this.list.push({ name: SHRINE_NAMES[k], x: p.x, y, z: p.z, yaw, lit: false, fire: at(b.fire), size: b.size, bowl: at(b.bowl) });
      const heads: THREE.Object3D[] = [];
      for (let n = 0; n < BLOOMS; n++) { const a = n * 2.4 + k, r = 3.3 + ((n * 0.618) % 1) * 2.4, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, h = heightAt(x, z); for (const g of [stalk, head]) { const f = new THREE.Mesh(g, g === head ? glow : green); f.position.set(x, h, z); f.rotation.y = a * 3; this.group.add(f); heads.push(f); } }
      this.heads.push(heads);
    });
    root.add(this.group); this.bloom(0, 99);
  }
  /** the moonflowers: shut by day, open at night, and only where the fire burns */
  private bloom(hour: number, dt: number) {
    const night = hour > 19.4 || hour < 5.6;
    this.list.forEach((s, k) => {
      const to = s.lit ? 1 : 0, was = this.open[k], now = was < 0 ? 0 : was + Math.max(-dt / 6, Math.min(dt / 6, to * (night ? 1 : 0.4) - was)); if (now === was) return; this.open[k] = now;
      this.heads[k].forEach((m, n) => { const q = n % 2 ? Math.max(0.001, (now - 0.4) / 0.6) : Math.max(0.001, Math.min(1, now / 0.4)), v = q * (1.1 + ((n * 0.37) % 1) * 0.7); m.scale.set(v, n % 2 ? v : Math.max(0.001, Math.min(1, now / 0.4)) * (1.1 + (((n + 1) * 0.37) % 1) * 0.7), v); });
    });
  }
  update(dt: number, hour: number) {
    if (this.hour >= 0) { const h = (hour - this.hour + 24) % 24; if (h < 20) this.wait = this.wait.map((w) => Math.max(0, w - h)); } this.hour = hour; this.bloom(hour, dt);
  }
  /** the one in front of you */
  target(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, reach = 3.4): { i: number; dist: number } | null {
    let b: { i: number; dist: number } | null = null;
    this.list.forEach((s, i) => { const x = near(s.bowl[0], eye.x) - eye.x, y = s.bowl[1] - eye.y, z = near(s.bowl[2], eye.z) - eye.z, t = x * dir.x + y * dir.y + z * dir.z; if (t > 0.1 && t < reach && Math.hypot(x - dir.x * t, y - dir.y * t, z - dir.z * t) < 0.65 && (!b || t < b.dist)) b = { i, dist: t }; });
    return b;
  }
  light(i: number, remote = false): boolean { const s = this.list[i]; if (!s || s.lit) return false; s.lit = true; if (!remote) this.onLight?.(i); return true; }
  full(i: number) { return this.list[i].lit && this.wait[i] <= 0; }
  /** what lies in its bowl today */
  take(i: number, r = Math.random()): [ItemId, number] { this.wait[i] = REST; return FINDS[i][Math.min(FINDS[i].length - 1, Math.floor(r * FINDS[i].length))]; }
  /** where you wake up, if you rest at one: a few steps in front of it */
  get home(): { x: number; z: number; yaw: number } | null { const s = this.list[this.rest]; return s?.lit ? { x: s.x - Math.sin(s.yaw) * 4.4, z: s.z - Math.cos(s.yaw) * 4.4, yaw: s.yaw + Math.PI } : null; }
  /** the way to the nearest dark one (null: all are lit) */
  dark(x: number, z: number): { dx: number; dz: number } | null { let b: { dx: number; dz: number } | null = null, d = 1e9; for (const s of this.list) { if (s.lit) continue; const dx = near(s.x, x) - x, dz = near(s.z, z) - z, q = Math.hypot(dx, dz); if (q < d) { d = q; b = { dx, dz }; } } return b; }

  pack() { return this.list.reduce((n, s, i) => n | (s.lit ? 1 << i : 0), 0); }
  unpack(v: unknown) { const n = Number(v) || 0; this.list.forEach((s, i) => { s.lit = !!(n & (1 << i)); }); }
  packMine() { return [this.rest, ...this.wait.map((w) => +w.toFixed(1))]; }
  unpackMine(v: unknown) { const a = Array.isArray(v) ? v.map(Number) : []; this.rest = a[0] >= 0 && a[0] < this.list.length ? Math.floor(a[0]) : -1; this.wait = this.wait.map((_, i) => (a[i + 1] > 0 && a[i + 1] <= 24 ? a[i + 1] : 0)); }
}
