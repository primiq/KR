// The planet's little calendar: flower days, rain days, lantern nights, over and over. It counts midnights (the host's count is
// everybody's, the world's save keeps it) and leans on what is there already: how long the sky stays clear, how fast things grow,
// how often the villagers swap. Festoon is what the villagers hang up round their camp for it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Spell { id: 'flowers' | 'rain' | 'lanterns'; days: number; /** how long clear skies and rain last, and how often rain is a storm */ clear: number; wet: number; storm: number; /** how fast crops grow, and what a harvest gives on top */ grow: number; extra: number }
export const SPELLS: Spell[] = [
  { id: 'flowers', days: 5, clear: 1.3, wet: 0.8, storm: 0.08, grow: 1, extra: 1 },
  { id: 'rain', days: 4, clear: 0.4, wet: 1.5, storm: 0.16, grow: 1.35, extra: 0 },
  { id: 'lanterns', days: 4, clear: 1.5, wet: 0.7, storm: 0.05, grow: 1, extra: 0 },
];
export const ROUND = SPELLS.reduce((n, s) => n + s.days, 0);
/** which spell a day falls in, and its how manieth day (from 0) */
export function spellOf(day: number): { k: number; n: number } { let d = ((Math.floor(day) % ROUND) + ROUND) % ROUND; for (let k = 0; k < SPELLS.length; k++) { if (d < SPELLS[k].days) return { k, n: d }; d -= SPELLS[k].days; } return { k: 0, n: 0 }; }

export class Calendar {
  day = 0; private hour = -1;
  /** the clock went on (a night slept through too; a guest's clock put right by a little is not a day) */
  tick(hour: number) { if (this.hour >= 0 && hour < this.hour && (hour - this.hour + 24) % 24 < 20) this.day++; this.hour = hour; }
  get at() { return spellOf(this.day); }
  get spell() { return SPELLS[this.at.k]; }
  set(v: unknown) { const n = Math.floor(Number(v)); this.day = n > 0 && n < 1e6 ? n : 0; this.hour = -1; }
}

type V = [number, number, number];
export const col = (hex: string): V => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
export const tint = (g0: THREE.BufferGeometry, c: V | ((x: number, y: number, z: number) => V)) => { const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) a.set(typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i)) : c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
/** a paper lantern hanging from y = 0 */
function paper(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []; for (let i = 0; i <= 14; i++) { const t = i / 14, r = 0.035 + 0.075 * Math.sin(Math.PI * (0.08 + t * 0.84)) * (i % 2 ? 0.95 : 1); pts.push(new THREE.Vector2(r, -0.06 - t * 0.2)); }
  return mergeGeometries([tint(new THREE.LatheGeometry(pts, 14), (_x, y) => { const k = 0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, Math.max(0, (-y - 0.06) / 0.2))); return [k, k * 0.55, k * 0.2]; }), ...[-0.055, -0.262].map((y) => { const g = new THREE.CylinderGeometry(0.037, 0.037, 0.014, 10); g.translate(0, y, 0); return tint(g, col('#5a3d24')); })])!;
}
/** a little bunch of flowers on the string */
function posy(seed: number): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [], hues = ['#e9a3b4', '#f4efe2', '#f2c65a', '#b79be0', '#d9687f'].map(col), leaf = ['#4f7a34', '#6a9440'].map(col);
  for (let i = 0; i < 6; i++) { const g = new THREE.SphereGeometry(0.05, 5, 4); g.scale(0.35, 0.12, 1); g.translate(0, 0, 0.045); g.rotateX(0.5); g.rotateY(i * 1.05 + seed); g.translate(0, -0.02, 0); P.push(tint(g, leaf[i % 2])); }
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + seed, c = hues[(i + Math.floor(seed * 3)) % 5], x = Math.cos(a) * 0.035, z = Math.sin(a) * 0.035, y = -0.03 - 0.03 * (i % 3); for (let k = 0; k < 5; k++) { const g = new THREE.SphereGeometry(0.016, 5, 4); g.translate(x + Math.cos(k * 1.257) * 0.018, y + Math.sin(k * 1.257) * 0.018, z); P.push(tint(g, c)); } const m = new THREE.SphereGeometry(0.011, 5, 4); m.translate(x, y, z); P.push(tint(m, col('#f2c65a'))); }
  return mergeGeometries(P)!;
}

const POLES: V[] = [[-3.4, 2.15, -2.3], [3.4, 2.15, -2.3], [-3.2, 2.05, 2.1], [3.2, 2.05, 2.1]], RISING = 16;
/** strings on four poles round the camp, with flowers on them or lanterns; and lanterns let go into the night */
export class Festoon {
  readonly group = new THREE.Group();
  private lamps: THREE.Object3D[] = []; private posies: THREE.Object3D[] = []; private sky: THREE.Object3D[] = []; private glow: THREE.MeshStandardMaterial; private was = -1; private up = false; private t = 0; private from: V;
  /** `out`: a place in the shelter's frame on the map; `ground`: its height */
  constructor(out: (x: number, z: number) => [number, number], ground: (x: number, z: number) => number) {
    const at = (p: V): THREE.Vector3 => { const [x, z] = out(p[0], p[2]); return new THREE.Vector3(x, ground(x, z) + p[1], z); }, wood = col('#7d6247'), rope = col('#b8a470'), still: THREE.BufferGeometry[] = [], O = at([0, 0, 0]);
    const line = (a: THREE.Vector3, b: THREE.Vector3, r: number, c: V) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r * 1.15, d.length(), r > 0.02 ? 7 : 4); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); const m = a.clone().add(b).multiplyScalar(0.5).sub(O); g.translate(m.x, m.y, m.z); still.push(tint(g, c)); };
    const tops = POLES.map((p, k) => { const top = at(p), foot = at([p[0] * 0.97, -0.25, p[2] * 0.97]); line(foot, top.clone().add(new THREE.Vector3(0, 0.08, 0)), 0.03, wood.map((v) => v * (0.85 + k * 0.08)) as V); return top; }), ridge = at([0, 1.62, -1.35]), spans: [THREE.Vector3, THREE.Vector3][] = [[tops[0], ridge], [ridge, tops[1]], [tops[0], tops[2]], [tops[1], tops[3]]];
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), lamp = paper(), bunch = [0.3, 1.9].map(posy); this.glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, emissive: '#ff6a06', emissiveIntensity: 0 }); this.glow.userData.liveEmissive = true;
    spans.forEach(([a, b], s) => {
      const sag = 0.1 * a.distanceTo(b), p = (t: number) => a.clone().lerp(b, t).add(new THREE.Vector3(0, -4 * sag * t * (1 - t), 0)), n = 12; for (let i = 0; i < n; i++) line(p(i / n), p((i + 1) / n), 0.006, rope);
      const put = (g: THREE.BufferGeometry, m: THREE.Material, t: number, l: THREE.Object3D[], k: number) => { const q = new THREE.Mesh(g, m); q.position.copy(p(t)); q.rotation.y = k * 1.7; q.userData.k = 0.9 + ((k * 0.37) % 1) * 0.3; this.group.add(q); l.push(q); };
      for (let i = 0; i < 4; i++) put(lamp, this.glow, (i + 0.5) / 4, this.lamps, s * 4 + i); for (let i = 0; i < 9; i++) put(bunch[i % 2], mat, (i + 0.5) / 9, this.posies, s * 9 + i);
    });
    const frame = new THREE.Mesh(mergeGeometries(still)!, mat); frame.position.copy(O); this.group.add(frame);
    for (let i = 0; i < RISING; i++) { const q = new THREE.Mesh(lamp, this.glow); q.scale.setScalar(0.001); this.group.add(q); this.sky.push(q); } const f = at([0.3, 1.2, -3.1]); this.from = [f.x, f.y, f.z]; this.dress(-1);
  }
  private dress(k: number) { if (k === this.was) return; this.was = k; for (const m of this.lamps) m.scale.setScalar(k === 2 ? m.userData.k : 0.001); for (const m of this.posies) m.scale.setScalar(k === 0 ? m.userData.k : 0.001); }
  /** `up`: there is somebody with a house to put it up; `k`: which spell it is */
  update(dt: number, hour: number, up: boolean, k: number, calm: boolean) {
    this.group.visible = up; if (!up) return; this.dress(k); this.t += dt; const night = hour > 18.6 || hour < 5.6, to = night && k === 2 ? 0.42 + 0.04 * Math.sin(this.t * 2.3) : 0; this.glow.emissiveIntensity += (to - this.glow.emissiveIntensity) * Math.min(1, dt * 1.5);
    const fly = k === 2 && calm && hour > 20 && hour < 23.6; if (!fly && !this.up) return; this.up = false;
    // (each goes up by itself, wanders off on the wind and burns out; nobody lets go of another one once it is late)
    this.sky.forEach((m, i) => { const T = 96, s = this.t / T + i / RISING, n = Math.floor(s), f = s - n; if (m.userData.n !== n) { m.userData.n = n; m.userData.on = fly; } const q = m.userData.on ? Math.min(1, f * 30) * Math.min(1, (1 - f) * 6) * 1.5 : 0; m.scale.setScalar(Math.max(0.001, q)); if (!q) return; this.up = true; const a = i * 2.4 + n, r = 1 + f * 22; m.position.set(this.from[0] + Math.cos(a) * r * 0.5 + f * 26 + Math.sin(this.t * 0.4 + i) * 0.5, this.from[1] + f * 62, this.from[2] + Math.sin(a) * r + Math.cos(this.t * 0.33 + i) * 0.5); m.rotation.y = this.t * 0.2 + i; });
  }
}
