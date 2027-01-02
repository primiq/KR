// What the village builds together once everybody has a house: a well, a little orchard, and a light on a tower that can be
// seen from far off. One at a time. The villagers choose the place (world/villagers.ts, siteFor), and a board stands there;
// anybody brings what it needs, and it grows before your eyes in three steps. Only the places and how much has been brought are
// kept and sent (the world's save and the host), never the pieces. The tower's fire is drawn by game/structures.ts (setBeacon).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ItemId } from '../game/items';
import { col, tint } from './calendar';
import { sarsen } from './druids';
import { heightAt } from './island';
import { near } from './planet';
import { buildBush } from './plants';
import type { Collider, ColliderGrid } from './vegetation';

type V = [number, number, number];
export interface Plan { name: string; /** how much room, and how near and far from their fire */ r: number; lo: number; hi: number; /** how uneven the ground may be */ rough: number; need: [ItemId, number][]; /** how they ask for it, and what they say when it stands */ ask: string; done: string }
export const PLANS: Plan[] = [
  { name: 'The well', r: 1.9, lo: 7, hi: 24, rough: 0.5, need: [['stone', 150], ['wood', 60]], ask: 'The spring is so far for short legs. Could we dig a WELL? Bring stone and wood to the board, and we will do the rest.', done: 'WATER! Out of the ground! Drink, drink, it is cold and it is ours!' },
  { name: 'The orchard', r: 5.4, lo: 11, hi: 38, rough: 1.5, need: [['sapling', 6], ['fiber', 60]], ask: 'Tuft had a dream about fruit trees, in rows. Could we have an ORCHARD? It wants saplings, and fibre to tie them up.', done: 'Look, look, they have fruit on them! Pick one! Pick two!' },
  { name: 'The night light', r: 2.3, lo: 8, hi: 34, rough: 0.8, need: [['wood', 200], ['stone', 80], ['torch', 4]], ask: 'You walk far, friend. We would like a LIGHT on a tower, so you can always find us in the dark. The board says what it wants.', done: 'Now you will always find us. Wherever you are, look for the light.' },
];
export const TOWER = 2, TOP = 5.3, WELL_RIM = 0.62;
/** how far along, 0 to 1 */
export const progress = (k: number, have: number[]) => PLANS[k].need.reduce((s, [, n], j) => s + Math.min(1, (have[j] ?? 0) / n), 0) / PLANS[k].need.length;

const join = (l: THREE.BufferGeometry[]) => mergeGeometries(l)!;
const wood = ['#7d6247', '#8a7256', '#6b5038'].map(col);
const beam = (a: V, b: V, r: number, c: V, seg = 7) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r * 0.9, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return tint(g, (x, y, z) => { const k = 0.78 + 0.3 * Math.abs(Math.sin(x * 31 + y * 9 + z * 27)); return [c[0] * k, c[1] * k, c[2] * k]; }); };
const plank = (w: number, h: number, d: number, at: V, rot: V, c: V) => { const g = new THREE.BoxGeometry(w, h, d); g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot))); g.translate(...at); return tint(g, c); };
const stone = (w: number, h: number, d: number, at: V, yaw: number, seed: number) => { const g = sarsen(w, h, d, seed).toNonIndexed(); g.rotateY(yaw); g.translate(...at); return g; };
/** a fruit tree: trunk and boughs, a crown of the bushes' leaves, and its fruit hanging round the rim */
function fruitTree(seed: number, fine: boolean): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry; fruit: THREE.BufferGeometry } {
  let s = seed * 7919 + 13; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), P: THREE.BufferGeometry[] = [], F: THREE.BufferGeometry[] = [], C: THREE.BufferGeometry[] = [];
  P.push(beam([0, -0.2, 0], [0.05, 1.15, 0.03], 0.09, wood[2], 8)); for (let i = 0; i < 5; i++) { const a = i * 2.4 + r(), l = 0.4 + r() * 0.25; P.push(beam([0.05, 0.9 + (i % 3) * 0.07, 0.03], [Math.cos(a) * l, 1.6 + r() * 0.4, Math.sin(a) * l], 0.04, wood[0], 5)); }
  for (const [k, y, q] of [[0, 0.95, 0.9], [1, 1.25, 0.72]]) { const g0 = buildBush(k ? 8 : 3, 'plain', !fine), g = g0.index ? g0.toNonIndexed() : g0; for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(n)) g.deleteAttribute(n); g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new THREE.Vector3()); g.translate(-c.x, 0, -c.z); g.scale(q, q * 0.95, q); g.rotateY(seed * 1.9 + k * 2); g.translate(0, y, 0); C.push(g); }
  for (let i = 0; i < 10; i++) { const a = i * 2.4 + r() * 0.5, q = 0.72 + r() * 0.24, g = new THREE.SphereGeometry(0.052, 9, 7); g.scale(0.9, 1.2, 0.85); const x = Math.cos(a) * q, z = Math.sin(a) * q, y = 1.12 + r() * 0.5; g.translate(x, y, z); F.push(tint(g, (_x, v) => { const k = Math.max(0, Math.min(1, 0.5 + (v - y) * 9)); return [0.66 - 0.14 * k, 0.27 - 0.15 * k, 0.03]; }), beam([x, y + 0.05, z], [x * 0.94, y + 0.2, z * 0.94], 0.005, wood[2], 3)); }
  return { trunk: join(P), crown: mergeGeometries(C)!, fruit: join(F) };
}
/** the three steps of each: what is wood (or leaves), and what is rock */
function steps(k: number, fine: boolean): { paint: (THREE.BufferGeometry | null)[]; leaf?: (THREE.BufferGeometry | null)[]; rock: (THREE.BufferGeometry | null)[]; fruit?: THREE.BufferGeometry } {
  if (k === 0) {
    const R: THREE.BufferGeometry[] = [], top: THREE.BufferGeometry[] = []; for (const [row, n] of [[0, 9], [1, 9]] as const) for (let i = 0; i < n; i++) { const a = ((i + row * 0.5) / n) * 6.283; (row ? top : R).push(stone(0.56, 0.42, 0.34, [Math.cos(a) * 0.74, -0.14 + row * 0.36, Math.sin(a) * 0.74], -a + Math.PI / 2, 3 + i * 1.9 + row * 40)); }
    const frame = [beam([-0.98, -0.2, 0], [-0.98, 2.05, 0], 0.06, wood[0]), beam([0.98, -0.2, 0], [0.98, 2.05, 0], 0.06, wood[1]), beam([-1.12, 1.62, 0], [1.12, 1.62, 0], 0.045, wood[2])], roof: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) roof.push(plank(2.5, 0.03, 0.2, [0, 2.28 - i * 0.105, s * (0.06 + i * 0.15)], [s * 0.61, 0, (i % 2 ? 1 : -1) * 0.006], wood[i % 3].map((v) => v * 0.95) as V));
    const pail = new THREE.CylinderGeometry(0.15, 0.12, 0.24, 12, 1, true); pail.translate(0.1, 1.0, 0); roof.push(tint(pail, wood[1]), beam([0.1, 1.12, 0], [0.1, 1.62, 0], 0.008, col('#b8a470'), 4), plank(0.34, 0.05, 0.05, [0.1, 1.11, 0], [0, 0, 0], wood[2]));
    const coil = new THREE.CylinderGeometry(0.085, 0.085, 0.5, 9); coil.rotateZ(Math.PI / 2); coil.translate(0.1, 1.62, 0); roof.push(tint(coil, (x) => { const q = 0.7 + 0.3 * Math.sin(x * 190); return [0.48 * q, 0.37 * q, 0.16 * q]; }));
    const water = new THREE.CircleGeometry(0.72, 20); water.rotateX(-Math.PI / 2); water.translate(0, 0.44, 0); roof.push(tint(water, col('#1b5a6b')));
    return { paint: [null, join(frame), join(roof)], rock: [join(R), join(top), null] };
  }
  if (k === 1) {
    const beds: THREE.BufferGeometry[] = [], young: THREE.BufferGeometry[] = [], sprigs: THREE.BufferGeometry[] = [], full: THREE.BufferGeometry[] = [], crowns: THREE.BufferGeometry[] = [], fruit: THREE.BufferGeometry[] = [];
    TREES.forEach(([x, z], i) => {
      const m = new THREE.SphereGeometry(0.62, 12, 6); m.scale(1, 0.16, 1); m.translate(x, 0, z); beds.push(tint(m, col('#4a3523'))); beds.push(beam([x + 0.2, -0.2, z], [x + 0.17, 1.15, z], 0.025, wood[1], 5));
      const t = fruitTree(i + 1, fine), small = (g: THREE.BufferGeometry) => { const q = g.clone(); q.scale(0.36, 0.5, 0.36); q.translate(x, 0, z); return q; }; young.push(small(t.trunk)); sprigs.push(small(t.crown));
      for (const [g, l] of [[t.trunk, full], [t.crown, crowns], [t.fruit, fruit]] as const) { g.translate(x, 0, z); l.push(g); }
    });
    return { paint: [join(beds), join(young), join(full)], leaf: [null, mergeGeometries(sprigs)!, mergeGeometries(crowns)!], rock: [null, null, null], fruit: join(fruit) };
  }
  const foot: THREE.BufferGeometry[] = [], legs: THREE.BufferGeometry[] = [], mid: THREE.BufferGeometry[] = [], top: THREE.BufferGeometry[] = [], C: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]], at = (i: number, y: number): V => { const q = 1.25 - y * 0.115; return [C[i % 4][0] * q, y, C[i % 4][1] * q]; };
  C.forEach((_, i) => { const p = at(i, 0); foot.push(stone(0.62, 0.5, 0.62, [p[0], -0.25, p[2]], i, 71 + i)); legs.push(beam(at(i, -0.1), at(i, 2.5), 0.085, wood[i % 3])); mid.push(beam(at(i, 2.4), at(i, 4.72), 0.075, wood[i % 3]), beam(at(i, 0.5), at(i + 1, 2.3), 0.04, wood[2]), beam(at(i, 2.5), at(i + 1, 2.5), 0.05, wood[1]), beam(at(i + 1, 2.6), at(i, 4.4), 0.04, wood[0])); });
  for (let i = 0; i < 9; i++) top.push(plank(0.2, 0.05, 1.9, [-0.84 + i * 0.21, 4.74, 0], [0, (i % 3 - 1) * 0.008, 0], wood[i % 3])); for (let i = 0; i < 4; i++) { const a = C[i], b = C[(i + 1) % 4]; top.push(beam([a[0] * 0.88, 4.7, a[1] * 0.88], [a[0] * 0.88, 5.5, a[1] * 0.88], 0.04, wood[0]), beam([a[0] * 0.88, 5.45, a[1] * 0.88], [b[0] * 0.88, 5.45, b[1] * 0.88], 0.035, wood[1])); }
  const pts = [[0.02, 0], [0.3, 0.02], [0.5, 0.2], [0.58, 0.36], [0.5, 0.37], [0.36, 0.26], [0.02, 0.22]].map(([a, b]) => new THREE.Vector2(a, b)), bowl = new THREE.LatheGeometry(pts, 16).toNonIndexed(); bowl.deleteAttribute('uv'); bowl.translate(0, 4.77, 0);
  return { paint: [join(legs), join(mid), join(top)], rock: [join(foot), null, bowl] };
}
const TREES: [number, number][] = [[-2.9, -1.6], [0, -1.6], [2.9, -1.6], [-2.9, 1.6], [0, 1.6], [2.9, 1.6]];
const BUMPS: [number, number, number][][] = [[[0, 0, 0.95]], TREES.map(([x, z]) => [x, z, 0.22] as [number, number, number]), [[-1.2, -1.2, 0.3], [1.2, -1.2, 0.3], [1.2, 1.2, 0.3], [-1.2, 1.2, 0.3]]];

export interface Site { x: number; y: number; z: number; yaw: number; have: number[] }
interface Seen { root: THREE.Group; parts: THREE.Object3D[][]; fruit: THREE.Object3D | null; board: THREE.Object3D; cols: Collider[]; shown: number }
export class Projects {
  readonly group = new THREE.Group(); readonly list: Site[] = []; private seen: Seen[] = [];
  /** somebody brought things; the host has a new place (for the others in the game) */
  onBring: ((k: number, n: number[]) => void) | null = null; onSite: (() => void) | null = null; onDone: ((k: number) => void) | null = null;
  /** this player's own: hours until the orchard has fruit for them again */
  private ripe = 0; private hour = -1;
  private paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }); private leaf = new THREE.MeshStandardMaterial({ name: 'orchardLeaf' }); private rock = new THREE.MeshStandardMaterial({ name: 'druidRock' });
  constructor(root: THREE.Object3D, private colliders: ColliderGrid, private shadows: boolean, private fine: boolean, seen: { x: number; z: number }) {
    root.add(this.group);
    // (a speck of leaf and of wood where you begin: so that their shaders are ready long before anything is built)
    const g = fruitTree(1, false); for (const [q, m] of [[g.crown, this.leaf], [g.trunk, this.paint]] as const) { const s = new THREE.Mesh(q, m); s.scale.setScalar(0.004); s.position.set(seen.x + 1, heightAt(seen.x + 1, seen.z) + 0.02, seen.z); root.add(s); }
  }

  /** the one being built now (-1: none yet, or all done) */
  get open() { const k = this.list.length - 1; return k >= 0 && !this.done(k) ? k : -1; }
  /** the next one that has no place yet (-1: one is being built, or there are no more) */
  get next() { return this.open < 0 && this.list.length < PLANS.length ? this.list.length : -1; }
  done(k: number) { const s = this.list[k]; return !!s && progress(k, s.have) >= 1; }

  add(s: { x: number; z: number; yaw: number; have?: number[] }, remote = false) {
    const k = this.list.length, P = PLANS[k]; if (!P) return; const c = Math.cos(s.yaw), n = Math.sin(s.yaw), at = (x: number, z: number): [number, number] => [s.x + x * c + z * n, s.z - x * n + z * c], y = heightAt(s.x, s.z), have = P.need.map(([, top], j) => Math.max(0, Math.min(top, Math.floor(Number(s.have?.[j]) || 0))));
    const root = new THREE.Group(); root.position.set(s.x, y, s.z); root.rotation.y = s.yaw; this.group.add(root);
    const put = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = this.shadows; root.add(q); return q; };
    const S = steps(k, this.fine), parts = [0, 1, 2].map((i) => [S.paint[i] && put(S.paint[i]!, this.paint), S.rock[i] && put(S.rock[i]!, this.rock), S.leaf?.[i] && put(S.leaf[i]!, this.leaf)].filter(Boolean) as THREE.Object3D[]), fruit = S.fruit ? put(S.fruit, this.paint) : null;
    // (on a slope, each tree and leg would hang or sink: the whole goes by the middle, its feet reach into the ground)
    const bx = 0, bz = -P.r - 0.3, B = at(bx, bz), by = heightAt(...B) - y, board = put(join([beam([bx - 0.36, by - 0.2, bz], [bx - 0.36, by + 1.15, bz], 0.035, wood[0]), beam([bx + 0.36, by - 0.2, bz], [bx + 0.36, by + 1.15, bz], 0.035, wood[1]), ...[0, 1, 2].map((i) => plank(0.92, 0.17, 0.03, [bx, by + 0.66 + i * 0.18, bz - 0.04], [0, 0, (i - 1) * 0.012], wood[i].map((v) => v * 1.25) as V)), plank(0.1, 0.1, 0.5, [bx + 0.75, by + 0.05, bz], [0, 0.3, 0], wood[1]), plank(0.1, 0.1, 0.5, [bx + 0.88, by + 0.05, bz + 0.05], [0, 0.2, 0], wood[0]), plank(0.1, 0.1, 0.5, [bx + 0.82, by + 0.15, bz], [0, 0.5, 0], wood[2])]), this.paint);
    const cols = BUMPS[k].map(([x, z, r]) => { const p = at(x, z), q = { x: p[0], z: p[1], r } as Collider; this.colliders.add(q); return q; });
    this.list.push({ x: s.x, y, z: s.z, yaw: s.yaw, have }); this.seen.push({ root, parts, fruit, board, cols, shown: -1 }); this.show(k); if (!remote) this.onSite?.();
  }
  private show(k: number) {
    const v = this.seen[k], p = progress(k, this.list[k].have), n = p >= 1 ? 3 : p >= 0.6 ? 2 : p >= 0.2 ? 1 : 0; if (v.shown === n) return; v.shown = n;
    // (the young trees make way for the big ones)
    v.parts.forEach((l, i) => l.forEach((m) => { m.visible = i < n && !(k === 1 && i === 1 && n === 3); })); v.board.visible = n < 3; if (v.fruit) v.fruit.visible = n === 3 && this.ripe <= 0;
  }
  /** what one still wants */
  wants(k: number): [ItemId, number][] { return PLANS[k].need.map(([id, n], j) => [id, n - this.list[k].have[j]] as [ItemId, number]).filter((q) => q[1] > 0); }
  bring(k: number, n: number[], remote = false) {
    const s = this.list[k]; if (!s || this.done(k) || !Array.isArray(n)) return; PLANS[k].need.forEach(([, top], j) => { const q = Math.floor(Number(n[j]) || 0); if (q > 0) s.have[j] = Math.min(top, s.have[j] + q); });
    if (!remote) this.onBring?.(k, n); this.show(k); if (this.done(k)) this.onDone?.(k);
  }
  /** what is in front of you: a board, or a tree with fruit on it */
  target(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, reach = 3.2): { k: number; dist: number } | null {
    let b: { k: number; dist: number } | null = null;
    const look = (k: number, lx: number, ly: number, lz: number, r: number) => { const s = this.list[k], c = Math.cos(s.yaw), n = Math.sin(s.yaw), wx = s.x + lx * c + lz * n, wz = s.z - lx * n + lz * c, x = near(wx, eye.x) - eye.x, y = s.y + ly - eye.y, z = near(wz, eye.z) - eye.z, t = x * dir.x + y * dir.y + z * dir.z; if (t > 0.1 && t < reach && Math.hypot(x - dir.x * t, (y - dir.y * t) * 0.7, z - dir.z * t) < r && (!b || t < b.dist)) b = { k, dist: t }; };
    const o = this.open; if (o >= 0) look(o, 0, 0.85, -PLANS[o].r - 0.3, 0.6); if (this.done(1)) for (const [x, z] of TREES) look(1, x, 1.5, z, 0.8); return b;
  }
  get fruit() { return this.ripe <= 0; }
  pick() { this.ripe = 20; if (this.seen[1]?.fruit) this.seen[1].fruit.visible = false; }
  update(hour: number) { if (this.hour >= 0) { const h = (hour - this.hour + 24) % 24; if (h < 20 && this.ripe > 0) { this.ripe = Math.max(0, this.ripe - h); const f = this.seen[1]?.fruit; if (f && this.ripe <= 0) f.visible = this.done(1); } } this.hour = hour; }

  pack() { return this.list.map((s) => [+s.x.toFixed(2), +s.z.toFixed(2), +s.yaw.toFixed(3), ...s.have]); }
  unpack(d: unknown) {
    for (const v of this.seen) { this.group.remove(v.root); for (const c of v.cols) this.colliders.remove(c); } this.list.length = this.seen.length = 0;
    for (const r of Array.isArray(d) ? d.slice(0, PLANS.length) : []) { if (!Array.isArray(r) || ![r[0], r[1], r[2]].every((q) => Number.isFinite(q) && Math.abs(q) < 1e4)) break; this.add({ x: r[0], z: r[1], yaw: r[2], have: r.slice(3) }, true); }
  }
  packMine() { return +this.ripe.toFixed(1); }
  unpackMine(v: unknown) { const n = Number(v); this.ripe = n > 0 && n <= 24 ? n : 0; const f = this.seen[1]?.fruit; if (f) f.visible = this.done(1) && this.ripe <= 0; }
}
